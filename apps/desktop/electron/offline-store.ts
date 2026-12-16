import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import {
  sanitizeFilename,
  type DownloadFormat,
  type DownloadProgress,
  type DownloadQuality,
  type DownloadedTrack,
  type Track,
} from '@player/core';
import {
  downloadTrackWithFormat,
  FORMAT_MIME_MAP,
  type YtmService,
} from '@player/ytm-service';
import { serveAudioFileWithRange, serveImageFile } from './file-server.js';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

export class OfflineDiskStore {
  private readonly metaDir: string;
  private readonly mp3Dir: string;
  private readonly indexPath: string;
  private indexCache: DownloadedTrack[] | null = null;
  private readonly inFlight = new Map<string, Promise<DownloadedTrack>>();

  constructor(metaDir: string, mp3Dir: string) {
    this.metaDir = metaDir;
    this.mp3Dir = mp3Dir;
    this.indexPath = path.join(metaDir, 'index.json');
  }

  getDownloadsDir(): string {
    return this.mp3Dir;
  }

  private thumbPath(videoId: string): string {
    return path.join(this.metaDir, `${videoId}.jpg`);
  }

  private buildOutputPath(track: Track, format: DownloadFormat = 'mp3'): string {
    const baseName = sanitizeFilename(`${track.title} - ${track.artist}`, track.id);
    const candidate = path.join(this.mp3Dir, `${baseName}.${format}`);
    if (!fs.existsSync(candidate)) {
      return candidate;
    }
    return path.join(this.mp3Dir, `${baseName} (${track.id}).${format}`);
  }

  async getFilePath(videoId: string): Promise<string | null> {
    if (!VALID_ID_RE.test(videoId)) return null;
    const list = await this.listDownloads();
    const match = list.find((d) => d.id === videoId);
    return match?.filePath && fs.existsSync(match.filePath) ? match.filePath : null;
  }

  private async ensureDirs(): Promise<void> {
    await Promise.all([
      fsp.mkdir(this.metaDir, { recursive: true }),
      fsp.mkdir(this.mp3Dir, { recursive: true }),
    ]);
  }

  async listDownloads(): Promise<DownloadedTrack[]> {
    if (this.indexCache) {
      return [...this.indexCache];
    }
    await this.ensureDirs();
    try {
      const raw = await fsp.readFile(this.indexPath, 'utf8');
      const parsed = JSON.parse(raw) as DownloadedTrack[];
      const verified: DownloadedTrack[] = [];
      for (const item of parsed) {
        if (
          VALID_ID_RE.test(item.id) &&
          item.filePath &&
          fs.existsSync(item.filePath)
        ) {
          verified.push(item);
        }
      }
      this.indexCache = verified;
      return [...verified];
    } catch {
      this.indexCache = [];
      return [];
    }
  }

  private async saveIndex(items: DownloadedTrack[]): Promise<void> {
    await this.ensureDirs();
    this.indexCache = items;
    const tmp = `${this.indexPath}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(items, null, 2), 'utf8');
    await fsp.rename(tmp, this.indexPath);
  }

  async hasAudio(videoId: string): Promise<boolean> {
    if (!VALID_ID_RE.test(videoId)) return false;
    const list = await this.listDownloads();
    const match = list.find((d) => d.id === videoId);
    return Boolean(match?.filePath && fs.existsSync(match.filePath));
  }

  async downloadTrack(
    ytm: YtmService,
    track: Track,
    onProgress?: (progress: DownloadProgress) => void,
    format: DownloadFormat = 'mp3',
    quality: DownloadQuality = '192'
  ): Promise<DownloadedTrack> {
    if (!VALID_ID_RE.test(track.id)) {
      throw new Error('Invalid track ID for download');
    }

    const existingList = await this.listDownloads();
    const existing = existingList.find((d) => d.id === track.id);
    if (
      existing?.filePath &&
      fs.existsSync(existing.filePath) &&
      (existing.format ?? 'mp3') === format
    ) {
      onProgress?.({
        videoId: track.id,
        progress: 1,
        loadedBytes: existing.fileSizeBytes,
        totalBytes: existing.fileSizeBytes,
        status: 'completed',
      });
      return existing;
    }

    const pendingKey = `${track.id}:${format}`;
    const pending = this.inFlight.get(pendingKey);
    if (pending) return pending;

    const job = this.performDownload(ytm, track, format, quality, onProgress).finally(() => {
      this.inFlight.delete(pendingKey);
    });
    this.inFlight.set(pendingKey, job);
    return job;
  }

  private async performDownload(
    ytm: YtmService,
    track: Track,
    format: DownloadFormat,
    quality: DownloadQuality,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<DownloadedTrack> {
    await this.ensureDirs();
    const outputPath = this.buildOutputPath(track, format);
    const localThumb = this.thumbPath(track.id);

    try {
      if (track.thumbnailUrl && !fs.existsSync(localThumb)) {
        try {
          const imgRes = await fetch(track.thumbnailUrl, {
            signal: AbortSignal.timeout(5000),
          });
          if (imgRes.ok) {
            await fsp.writeFile(localThumb, Buffer.from(await imgRes.arrayBuffer()));
          }
        } catch {
          // Optional offline artwork
        }
      }

      const { fileSizeBytes, mimeType } = await downloadTrackWithFormat(
        ytm,
        track,
        outputPath,
        { format, quality },
        onProgress,
        fs.existsSync(localThumb) ? localThumb : undefined
      );

      const record: DownloadedTrack = {
        ...track,
        downloadedAt: Date.now(),
        fileSizeBytes,
        mimeType: mimeType || FORMAT_MIME_MAP[format],
        format,
        filePath: outputPath,
      };

      const current = await this.listDownloads();
      const nextList = [record, ...current.filter((d) => d.id !== track.id)];
      await this.saveIndex(nextList);

      return record;
    } catch (err) {
      onProgress?.({
        videoId: track.id,
        progress: 0,
        loadedBytes: 0,
        status: 'error',
        error: err instanceof Error ? err.message : 'Download failed',
      });
      throw err;
    }
  }

  async removeDownload(videoId: string): Promise<void> {
    if (!VALID_ID_RE.test(videoId)) return;
    const current = await this.listDownloads();
    const target = current.find((d) => d.id === videoId);
    const next = current.filter((d) => d.id !== videoId);
    await this.saveIndex(next);

    if (target?.filePath) {
      await fsp.unlink(target.filePath).catch(() => undefined);
    }
    await fsp.unlink(this.thumbPath(videoId)).catch(() => undefined);
  }

  async serveLocalAudio(
    videoId: string,
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<boolean> {
    if (!VALID_ID_RE.test(videoId)) return false;
    const list = await this.listDownloads();
    const meta = list.find((d) => d.id === videoId);
    if (!meta?.filePath) return false;
    return serveAudioFileWithRange(meta.filePath, meta.mimeType, req, res);
  }

  async serveLocalThumb(videoId: string, res: http.ServerResponse): Promise<boolean> {
    if (!VALID_ID_RE.test(videoId)) return false;
    return serveImageFile(this.thumbPath(videoId), res);
  }
}
