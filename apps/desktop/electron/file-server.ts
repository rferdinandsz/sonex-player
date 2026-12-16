import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { parseHttpByteRange } from '@player/core';

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.webm': 'audio/webm',
  '.wma': 'audio/x-ms-wma',
};

export function guessAudioMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] ?? 'audio/mpeg';
}

export async function serveAudioFileWithRange(
  filePath: string,
  mimeType: string | undefined,
  req: http.IncomingMessage,
  res: http.ServerResponse
): Promise<boolean> {
  if (!filePath || !fs.existsSync(filePath)) return false;

  const stat = await fsp.stat(filePath);
  const totalSize = stat.size;
  const resolvedMime = mimeType || guessAudioMimeType(filePath);

  const commonHeaders: Record<string, string> = {
    'Content-Type': resolvedMime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges',
    'X-Sonex-Offline': '1',
  };

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const parsed = parseHttpByteRange(rangeHeader, totalSize);
    if (!parsed) {
      res.writeHead(416, {
        'Content-Range': `bytes */${totalSize}`,
        'Access-Control-Allow-Origin': '*',
      });
      res.end();
      return true;
    }

    res.writeHead(206, {
      ...commonHeaders,
      'Content-Length': String(parsed.end - parsed.start + 1),
      'Content-Range': `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
    });

    if (req.method === 'HEAD') {
      res.end();
      return true;
    }

    fs.createReadStream(filePath, { start: parsed.start, end: parsed.end }).pipe(res);
    return true;
  }

  res.writeHead(200, {
    ...commonHeaders,
    'Content-Length': String(totalSize),
  });

  if (req.method === 'HEAD') {
    res.end();
    return true;
  }

  fs.createReadStream(filePath).pipe(res);
  return true;
}

export async function serveImageFile(
  filePath: string,
  res: http.ServerResponse
): Promise<boolean> {
  if (!filePath || !fs.existsSync(filePath)) return false;
  const stat = await fsp.stat(filePath);
  res.writeHead(200, {
    'Content-Type': 'image/jpeg',
    'Content-Length': String(stat.size),
    'Access-Control-Allow-Origin': '*',
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}
