import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import {
  EQ_BAND_FREQUENCIES,
  type CustomAudioSettings,
  type DownloadFormat,
  type DownloadProgress,
  type DownloadQuality,
  type Track,
} from '@player/core';
import ffmpegStatic from 'ffmpeg-static';
import type { YtmService } from './service.js';

const CHUNK_BYTES = 1024 * 1024;

export const FORMAT_MIME_MAP: Record<DownloadFormat, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  mp4: 'video/mp4',
};

function runFfmpeg(args: string[]): Promise<void> {
  const bin = ffmpegStatic;
  if (!bin || !fs.existsSync(bin)) {
    return Promise.reject(new Error('ffmpeg binary not found in ffmpeg-static'));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-300)}`));
      }
    });
  });
}

function atempoChain(rate: number): string[] {
  const filters: string[] = [];
  let r = Math.min(4, Math.max(0.25, rate));
  while (r > 2.0) {
    filters.push('atempo=2.0');
    r /= 2.0;
  }
  while (r < 0.5) {
    filters.push('atempo=0.5');
    r /= 0.5;
  }
  filters.push(`atempo=${r.toFixed(5)}`);
  return filters;
}

export function buildAudioFilterChain(settings: CustomAudioSettings): string {
  const filters: string[] = [];
  const rate = Math.min(1.5, Math.max(0.5, settings.playbackRate || 1));
  const pitch = Math.min(6, Math.max(-6, settings.pitchSemitones ?? 0));

  if (!settings.preservesPitch && Math.abs(rate - 1) > 0.01) {
    filters.push('aresample=48000', `asetrate=48000*${rate.toFixed(5)}`, 'aresample=48000');
  } else {
    if (Math.abs(pitch) > 0.05) {
      const k = Math.pow(2, pitch / 12);
      filters.push(
        'aresample=48000',
        `asetrate=48000*${k.toFixed(5)}`,
        'aresample=48000',
        ...atempoChain(1 / k)
      );
    }
    if (Math.abs(rate - 1) > 0.01) {
      filters.push(...atempoChain(rate));
    }
  }

  for (let i = 0; i < EQ_BAND_FREQUENCIES.length; i++) {
    const gain = settings.eqGains[i] ?? 0;
    if (Math.abs(gain) > 0.1) {
      const freq = EQ_BAND_FREQUENCIES[i];
      filters.push(`equalizer=f=${freq}:t=o:w=1:g=${gain.toFixed(1)}`);
    }
  }

  const reverb = Math.min(1, Math.max(0, settings.reverbMix || 0));
  if (reverb > 0.02) {
    filters.push(
      `aecho=0.8:${(0.45 + 0.4 * reverb).toFixed(2)}:60|113|170:${(0.42 * reverb).toFixed(2)}|${(0.3 * reverb).toFixed(2)}|${(0.2 * reverb).toFixed(2)}`
    );
  }

  return filters.join(',');
}

function getCodecArgs(format: DownloadFormat, quality: DownloadQuality): string[] {
  const kbps = quality === 'best' ? '320' : quality;
  switch (format) {
    case 'mp3':
      return ['-codec:a', 'libmp3lame', '-b:a', `${kbps}k`, '-id3v2_version', '3', '-f', 'mp3'];
    case 'm4a':
      return ['-codec:a', 'aac', '-b:a', `${kbps}k`, '-f', 'mp4'];
    case 'opus':
      return ['-codec:a', 'libopus', '-b:a', `${quality === 'best' ? '192' : kbps}k`, '-f', 'ogg'];
    case 'flac':
      return ['-codec:a', 'flac', '-f', 'flac'];
    case 'wav':
      return ['-codec:a', 'pcm_s16le', '-f', 'wav'];
    case 'mp4':
      return ['-codec:a', 'aac', '-b:a', `${kbps}k`, '-f', 'mp4'];
  }
}

async function fetchStreamToTempFile(
  ytm: YtmService,
  trackId: string,
  tempSourcePath: string,
  onProgress?: (progress: DownloadProgress) => void
): Promise<number> {
  let stream = await ytm.resolveStream(trackId, false);
  if (stream.localFilePath && fs.existsSync(stream.localFilePath)) {
    const stat = await fsp.stat(stream.localFilePath);
    await fsp.copyFile(stream.localFilePath, tempSourcePath);
    onProgress?.({
      videoId: trackId,
      progress: 0.85,
      loadedBytes: stat.size,
      totalBytes: stat.size,
      status: 'downloading',
    });
    return stat.size;
  }

  let totalBytes = stream.contentLength ?? 0;

  if (!totalBytes) {
    const probe = await fetch(stream.url, { headers: { Range: 'bytes=0-0' } });
    await probe.body?.cancel();
    const match = probe.headers.get('content-range')?.match(/\/(\d+)$/);
    totalBytes = match ? Number(match[1]) : 0;
  }

  if (!totalBytes) {
    throw new Error('Could not determine audio stream size');
  }

  const handle = await fsp.open(tempSourcePath, 'w');
  let loadedBytes = 0;

  try {
    for (let offset = 0; offset < totalBytes; offset += CHUNK_BYTES) {
      const end = Math.min(offset + CHUNK_BYTES - 1, totalBytes - 1);
      let resp = await fetch(stream.url, {
        headers: { Range: `bytes=${offset}-${end}` },
      });

      if (resp.status === 403 || resp.status === 410) {
        await resp.body?.cancel();
        ytm.invalidateStream(trackId);
        stream = await ytm.resolveStream(trackId, true);
        resp = await fetch(stream.url, {
          headers: { Range: `bytes=${offset}-${end}` },
        });
      }

      if (!resp.ok && resp.status !== 206) {
        throw new Error(`Download failed with status ${resp.status}`);
      }

      const buffer = Buffer.from(await resp.arrayBuffer());
      await handle.write(buffer, 0, buffer.length, offset);
      loadedBytes += buffer.length;

      onProgress?.({
        videoId: trackId,
        progress: Math.min(0.85, (loadedBytes / totalBytes) * 0.85),
        loadedBytes,
        totalBytes,
        status: 'downloading',
      });
    }
  } finally {
    await handle.close();
  }

  return totalBytes;
}

export async function downloadTrackWithFormat(
  ytm: YtmService,
  track: Track,
  outputPath: string,
  options: { format?: DownloadFormat; quality?: DownloadQuality } = {},
  onProgress?: (progress: DownloadProgress) => void,
  localThumbPath?: string
): Promise<{ fileSizeBytes: number; format: DownloadFormat; mimeType: string }> {
  const format: DownloadFormat = options.format ?? 'mp3';
  const quality: DownloadQuality = options.quality ?? '192';
  const tempSourcePath = `${outputPath}.src.part`;
  const tempOutPath = `${outputPath}.conv.part`;
  const tempThumbPath = localThumbPath ?? `${outputPath}.thumb.jpg`;

  try {
    ytm.spotify.registerTrackMeta(track);
    const totalBytes = await fetchStreamToTempFile(ytm, track.id, tempSourcePath, onProgress);

    onProgress?.({
      videoId: track.id,
      progress: 0.9,
      loadedBytes: totalBytes,
      totalBytes,
      status: 'converting',
    });

    let hasThumb = fs.existsSync(tempThumbPath);
    if (!hasThumb && track.thumbnailUrl) {
      try {
        const imgRes = await fetch(track.thumbnailUrl, {
          signal: AbortSignal.timeout(5000),
        });
        if (imgRes.ok) {
          await fsp.writeFile(tempThumbPath, Buffer.from(await imgRes.arrayBuffer()));
          hasThumb = true;
        }
      } catch {
        hasThumb = false;
      }
    }

    const baseMetadata = [
      '-metadata',
      `title=${track.title}`,
      '-metadata',
      `artist=${track.artist}`,
      ...(track.album ? ['-metadata', `album=${track.album}`] : []),
    ];
    const codecArgs = getCodecArgs(format, quality);
    const supportsAttachedCover = format === 'mp3' || format === 'm4a' || format === 'flac';

    if (hasThumb && supportsAttachedCover) {
      try {
        await runFfmpeg([
          '-y',
          '-i',
          tempSourcePath,
          '-i',
          tempThumbPath,
          '-map',
          '0:a',
          '-map',
          '1:0',
          '-codec:v',
          'mjpeg',
          '-disposition:v:0',
          'attached_pic',
          '-metadata:s:v',
          'title=Album cover',
          '-metadata:s:v',
          'comment=Cover (front)',
          ...codecArgs,
          ...baseMetadata,
          tempOutPath,
        ]);
      } catch {
        await runFfmpeg(['-y', '-i', tempSourcePath, '-vn', ...codecArgs, ...baseMetadata, tempOutPath]);
      }
    } else if (format === 'mp4' && hasThumb) {
      await runFfmpeg([
        '-y',
        '-loop',
        '1',
        '-i',
        tempThumbPath,
        '-i',
        tempSourcePath,
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-codec:v',
        'libx264',
        '-tune',
        'stillimage',
        '-pix_fmt',
        'yuv420p',
        '-shortest',
        ...codecArgs,
        ...baseMetadata,
        tempOutPath,
      ]).catch(async () => {
        await runFfmpeg(['-y', '-i', tempSourcePath, '-vn', ...codecArgs, ...baseMetadata, tempOutPath]);
      });
    } else {
      await runFfmpeg(['-y', '-i', tempSourcePath, '-vn', ...codecArgs, ...baseMetadata, tempOutPath]);
    }

    await fsp.rename(tempOutPath, outputPath);
    const stat = await fsp.stat(outputPath);

    onProgress?.({
      videoId: track.id,
      progress: 1,
      loadedBytes: stat.size,
      totalBytes: stat.size,
      status: 'completed',
    });

    return {
      fileSizeBytes: stat.size,
      format,
      mimeType: FORMAT_MIME_MAP[format],
    };
  } finally {
    await fsp.unlink(tempSourcePath).catch(() => undefined);
    await fsp.unlink(tempOutPath).catch(() => undefined);
    if (!localThumbPath) {
      await fsp.unlink(tempThumbPath).catch(() => undefined);
    }
  }
}

export async function downloadTrackAsMp3(
  ytm: YtmService,
  track: Track,
  outputMp3Path: string,
  onProgress?: (progress: DownloadProgress) => void,
  localThumbPath?: string
): Promise<{ fileSizeBytes: number }> {
  const res = await downloadTrackWithFormat(
    ytm,
    track,
    outputMp3Path,
    { format: 'mp3', quality: '192' },
    onProgress,
    localThumbPath
  );
  return { fileSizeBytes: res.fileSizeBytes };
}

export async function exportAudioWithEffects(
  sourceFilePath: string,
  outputPath: string,
  options: {
    track: Track;
    format: Exclude<DownloadFormat, 'mp4'>;
    quality: DownloadQuality;
    startSeconds?: number;
    endSeconds?: number;
    audioSettings: CustomAudioSettings;
  }
): Promise<{ fileSizeBytes: number }> {
  const tempOut = `${outputPath}.fx.part`;
  const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error'];

  if (options.startSeconds && options.startSeconds > 0) {
    args.push('-ss', options.startSeconds.toFixed(2));
  }
  args.push('-i', sourceFilePath);
  if (
    options.endSeconds &&
    options.endSeconds > (options.startSeconds ?? 0)
  ) {
    args.push('-t', (options.endSeconds - (options.startSeconds ?? 0)).toFixed(2));
  }

  const filterChain = buildAudioFilterChain(options.audioSettings);
  args.push('-vn');
  if (filterChain) {
    args.push('-af', filterChain);
  }
  args.push(
    ...getCodecArgs(options.format, options.quality),
    '-metadata',
    `title=${options.track.title}`,
    '-metadata',
    `artist=${options.track.artist}`,
    ...(options.track.album ? ['-metadata', `album=${options.track.album}`] : []),
    tempOut
  );

  try {
    await runFfmpeg(args);
    await fsp.rename(tempOut, outputPath);
    const stat = await fsp.stat(outputPath);
    return { fileSizeBytes: stat.size };
  } finally {
    await fsp.unlink(tempOut).catch(() => undefined);
  }
}

export async function rewriteAudioFileTags(
  filePath: string,
  tags: { title: string; artist: string; album?: string; coverFilePath?: string }
): Promise<void> {
  if (!fs.existsSync(filePath)) {
    throw new Error('Audio file not found on disk');
  }
  const ext = filePath.split('.').pop()?.toLowerCase() ?? 'mp3';
  const tempOut = `${filePath}.tag.part.${ext}`;
  const args: string[] = ['-y', '-hide_banner', '-loglevel', 'error', '-i', filePath];

  const hasCover =
    Boolean(tags.coverFilePath) &&
    fs.existsSync(tags.coverFilePath!) &&
    (ext === 'mp3' || ext === 'm4a' || ext === 'flac');

  if (hasCover) {
    args.push(
      '-i',
      tags.coverFilePath!,
      '-map',
      '0:a',
      '-map',
      '1:0',
      '-codec:a',
      'copy',
      '-codec:v',
      'mjpeg',
      '-disposition:v:0',
      'attached_pic'
    );
  } else {
    args.push('-map', '0:a', '-codec:a', 'copy');
  }

  if (ext === 'mp3') {
    args.push('-id3v2_version', '3');
  }

  args.push(
    '-metadata',
    `title=${tags.title}`,
    '-metadata',
    `artist=${tags.artist}`,
    '-metadata',
    `album=${tags.album ?? ''}`,
    tempOut
  );

  try {
    await runFfmpeg(args);
    await fsp.rename(tempOut, filePath);
  } finally {
    await fsp.unlink(tempOut).catch(() => undefined);
  }
}
