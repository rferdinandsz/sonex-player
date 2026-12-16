import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { StreamData } from '@player/core';
import type { YtmService } from './service.js';

const MAX_CHUNK_BYTES = 1024 * 1024; // 1 MB bounded upstream chunks

function parseRangeHeader(
  rangeHeader: string,
  totalLength: number
): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;

  let start = match[1] ? Number(match[1]) : 0;
  let end = match[2] ? Number(match[2]) : totalLength - 1;

  if (!match[1] && match[2]) {
    const suffix = Number(match[2]);
    start = Math.max(0, totalLength - suffix);
    end = totalLength - 1;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalLength) {
    return null;
  }

  end = Math.min(end, totalLength - 1, start + MAX_CHUNK_BYTES - 1);
  if (end < start) return null;

  return { start, end };
}

async function resolveTotalLength(
  stream: StreamData,
  signal: AbortSignal
): Promise<number | null> {
  if (stream.contentLength && stream.contentLength > 0) {
    return stream.contentLength;
  }
  const probe = await fetch(stream.url, {
    headers: { Range: 'bytes=0-0' },
    signal,
  });
  await probe.body?.cancel();
  if (!probe.ok && probe.status !== 206) return null;
  const contentRange = probe.headers.get('content-range');
  const totalMatch = contentRange?.match(/\/(\d+)$/);
  if (totalMatch) {
    const parsed = Number(totalMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

export async function handleAudioStreamProxy(
  ytm: YtmService,
  videoId: string,
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (!videoId || !/^[a-zA-Z0-9_-]{4,64}$/.test(videoId)) {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid track ID' }));
    return;
  }

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  });

  try {
    let stream = await ytm.resolveStream(videoId, false);

    // Serve assembled HLS/local cached audio cleanly with full byte-range support
    if (stream.localFilePath && fs.existsSync(stream.localFilePath)) {
      const stat = await fsp.stat(stream.localFilePath);
      const totalLength = stat.size;
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const parsed = parseRangeHeader(rangeHeader, totalLength);
        if (!parsed) {
          res.writeHead(416, {
            'Content-Range': `bytes */${totalLength}`,
            'Access-Control-Allow-Origin': '*',
          });
          res.end();
          return;
        }
        res.writeHead(206, {
          'Content-Type': stream.mimeType,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(parsed.end - parsed.start + 1),
          'Content-Range': `bytes ${parsed.start}-${parsed.end}/${totalLength}`,
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        fs.createReadStream(stream.localFilePath, { start: parsed.start, end: parsed.end }).pipe(res);
        return;
      }

      res.writeHead(200, {
        'Content-Type': stream.mimeType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(totalLength),
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(stream.localFilePath).pipe(res);
      return;
    }

    let totalLength = await resolveTotalLength(stream, controller.signal);

    if (!totalLength) {
      ytm.invalidateStream(videoId);
      stream = await ytm.resolveStream(videoId, true);
      totalLength = await resolveTotalLength(stream, controller.signal);
    }

    if (!totalLength) {
      res.writeHead(502, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
      res.end(JSON.stringify({ error: 'Unable to determine audio length' }));
      return;
    }

    const fetchChunk = async (start: number, end: number): Promise<Response> => {
      let resp = await fetch(stream.url, {
        headers: { Range: `bytes=${start}-${end}` },
        signal: controller.signal,
      });
      if (resp.status === 403 || resp.status === 410) {
        await resp.body?.cancel();
        ytm.invalidateStream(videoId);
        stream = await ytm.resolveStream(videoId, true);
        resp = await fetch(stream.url, {
          headers: { Range: `bytes=${start}-${end}` },
          signal: controller.signal,
        });
      }
      return resp;
    };

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const parsed = parseRangeHeader(rangeHeader, totalLength);
      if (!parsed) {
        res.writeHead(416, {
          'Content-Range': `bytes */${totalLength}`,
          'Access-Control-Allow-Origin': '*',
        });
        res.end();
        return;
      }

      const upstream = await fetchChunk(parsed.start, parsed.end);
      if (!upstream.ok && upstream.status !== 206) {
        res.writeHead(upstream.status, {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(JSON.stringify({ error: `Upstream returned ${upstream.status}` }));
        return;
      }

      res.writeHead(206, {
        'Content-Type': upstream.headers.get('content-type') ?? stream.mimeType,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(parsed.end - parsed.start + 1),
        'Content-Range': `bytes ${parsed.start}-${parsed.end}/${totalLength}`,
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
      });

      if (req.method === 'HEAD' || !upstream.body) {
        await upstream.body?.cancel();
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as any);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      });
      nodeStream.pipe(res);
      return;
    }

    // Non-range GET/HEAD: stream full content via bounded 1MB upstream chunks
    res.writeHead(200, {
      'Content-Type': stream.mimeType,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(totalLength),
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    for (let offset = 0; offset < totalLength; offset += MAX_CHUNK_BYTES) {
      if (controller.signal.aborted || res.destroyed) return;
      const end = Math.min(offset + MAX_CHUNK_BYTES - 1, totalLength - 1);
      const upstream = await fetchChunk(offset, end);
      if (!upstream.ok && upstream.status !== 206) {
        res.destroy();
        return;
      }
      if (!upstream.body) break;
      const reader = upstream.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (controller.signal.aborted || res.destroyed) {
          await reader.cancel();
          return;
        }
        if (!res.write(value)) {
          await new Promise<void>((resolve) => res.once('drain', resolve));
        }
      }
    }
    res.end();
  } catch (err) {
    if (controller.signal.aborted) return;
    if (!res.headersSent) {
      res.writeHead(502, {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      });
    }
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Stream proxy failure',
      })
    );
  }
}
