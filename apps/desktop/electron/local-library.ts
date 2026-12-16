import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type http from 'node:http';
import path from 'node:path';
import { parseFile, selectCover } from 'music-metadata';
import {
  formatTime,
  type LocalFolder,
  type LocalLibraryState,
  type LocalTagEditInput,
  type Track,
} from '@player/core';
import { rewriteAudioFileTags } from '@player/ytm-service';
import { serveAudioFileWithRange, serveImageFile } from './file-server.js';

const AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.flac',
  '.m4a',
  '.aac',
  '.ogg',
  '.opus',
  '.wav',
  '.wma',
  '.webm',
]);

interface StoredLocalTrack extends Track {
  filePath: string;
  folderPath: string;
}

interface StoredLocalIndex {
  folders: LocalFolder[];
  tracks: StoredLocalTrack[];
}

function makeLocalTrackId(filePath: string): string {
  const digest = crypto
    .createHash('sha1')
    .update(path.resolve(filePath).toLowerCase())
    .digest('hex')
    .slice(0, 16);
  return `local_${digest}`;
}

function fallbackTitleArtist(filePath: string): { title: string; artist: string } {
  const base = path.basename(filePath, path.extname(filePath));
  const sepIdx = base.indexOf(' - ');
  if (sepIdx > 0) {
    return {
      artist: base.slice(0, sepIdx).trim() || 'Local Artist',
      title: base.slice(sepIdx + 3).trim() || base,
    };
  }
  const parentName = path.basename(path.dirname(filePath));
  return {
    title: base,
    artist: parentName || 'Local File',
  };
}

async function collectAudioFiles(dir: string): Promise<string[]> {
  const results: string[] = [];
  const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectAudioFiles(full)));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (AUDIO_EXTENSIONS.has(ext)) {
        results.push(full);
      }
    }
  }
  return results;
}

export class LocalLibraryStore {
  private readonly baseDir: string;
  private readonly artDir: string;
  private readonly indexPath: string;
  private stateCache: StoredLocalIndex | null = null;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
    this.artDir = path.join(baseDir, 'art');
    this.indexPath = path.join(baseDir, 'index.json');
  }

  private async ensureDirs(): Promise<void> {
    await Promise.all([
      fsp.mkdir(this.baseDir, { recursive: true }),
      fsp.mkdir(this.artDir, { recursive: true }),
    ]);
  }

  private artPath(trackId: string): string {
    return path.join(this.artDir, `${trackId}.jpg`);
  }

  private async loadIndex(): Promise<StoredLocalIndex> {
    if (this.stateCache) return this.stateCache;
    await this.ensureDirs();
    try {
      const raw = await fsp.readFile(this.indexPath, 'utf8');
      const parsed = JSON.parse(raw) as StoredLocalIndex;
      const validTracks = (parsed.tracks ?? []).filter(
        (t) => t.filePath && fs.existsSync(t.filePath)
      );
      this.stateCache = {
        folders: parsed.folders ?? [],
        tracks: validTracks,
      };
      return this.stateCache;
    } catch {
      this.stateCache = { folders: [], tracks: [] };
      return this.stateCache;
    }
  }

  private async saveIndex(state: StoredLocalIndex): Promise<void> {
    await this.ensureDirs();
    this.stateCache = state;
    const tmp = `${this.indexPath}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(state, null, 2), 'utf8');
    await fsp.rename(tmp, this.indexPath);
  }

  async getState(baseServerUrl?: string): Promise<LocalLibraryState> {
    const idx = await this.loadIndex();
    return {
      folders: [...idx.folders],
      tracks: idx.tracks.map((t) => ({
        ...t,
        thumbnailUrl:
          baseServerUrl && fs.existsSync(this.artPath(t.id))
            ? `${baseServerUrl}/local-art/${encodeURIComponent(t.id)}`
            : '',
      })),
    };
  }

  async hasTrack(trackId: string): Promise<boolean> {
    if (!trackId.startsWith('local_')) return false;
    const idx = await this.loadIndex();
    const found = idx.tracks.find((t) => t.id === trackId);
    return Boolean(found && fs.existsSync(found.filePath));
  }

  async addAndScanFolder(
    folderPath: string,
    baseServerUrl?: string
  ): Promise<LocalLibraryState> {
    const resolved = path.resolve(folderPath);
    const idx = await this.loadIndex();
    const existing = idx.folders.find(
      (f) => path.resolve(f.path).toLowerCase() === resolved.toLowerCase()
    );
    if (!existing) {
      idx.folders.push({
        path: resolved,
        name: path.basename(resolved) || resolved,
        trackCount: 0,
        addedAt: Date.now(),
      });
    }
    await this.saveIndex(idx);
    return this.rescanAll(baseServerUrl);
  }

  async removeFolder(
    folderPath: string,
    baseServerUrl?: string
  ): Promise<LocalLibraryState> {
    const resolved = path.resolve(folderPath).toLowerCase();
    const idx = await this.loadIndex();
    const nextFolders = idx.folders.filter(
      (f) => path.resolve(f.path).toLowerCase() !== resolved
    );
    const nextTracks = idx.tracks.filter(
      (t) => path.resolve(t.folderPath).toLowerCase() !== resolved
    );
    await this.saveIndex({ folders: nextFolders, tracks: nextTracks });
    return this.getState(baseServerUrl);
  }

  async rescanAll(baseServerUrl?: string): Promise<LocalLibraryState> {
    await this.ensureDirs();
    const idx = await this.loadIndex();
    const existingById = new Map(idx.tracks.map((t) => [t.id, t]));
    const nextTracks: StoredLocalTrack[] = [];
    const seenIds = new Set<string>();
    const updatedFolders: LocalFolder[] = [];

    for (const folder of idx.folders) {
      if (!fs.existsSync(folder.path)) {
        updatedFolders.push({ ...folder, trackCount: 0 });
        continue;
      }

      const files = await collectAudioFiles(folder.path);
      let folderCount = 0;

      for (const filePath of files) {
        const id = makeLocalTrackId(filePath);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        folderCount += 1;

        const prev = existingById.get(id);
        if (prev && prev.durationSeconds !== undefined) {
          nextTracks.push({ ...prev, folderPath: folder.path });
          continue;
        }

        const fallback = fallbackTitleArtist(filePath);
        let title = fallback.title;
        let artist = fallback.artist;
        let album: string | undefined;
        let durationSeconds: number | undefined;

        try {
          const meta = await parseFile(filePath, { duration: true });
          if (meta.common.title?.trim()) title = meta.common.title.trim();
          if (meta.common.artist?.trim()) {
            artist = meta.common.artist.trim();
          } else if (meta.common.artists && meta.common.artists.length > 0) {
            artist = meta.common.artists.join(', ');
          }
          if (meta.common.album?.trim()) album = meta.common.album.trim();
          if (typeof meta.format.duration === 'number' && Number.isFinite(meta.format.duration)) {
            durationSeconds = Math.round(meta.format.duration);
          }

          const cover = selectCover(meta.common.picture);
          if (cover?.data && !fs.existsSync(this.artPath(id))) {
            await fsp.writeFile(this.artPath(id), Buffer.from(cover.data));
          }
        } catch {
          // Keep filename fallback when metadata tags cannot be parsed
        }

        nextTracks.push({
          id,
          title,
          artist,
          album,
          durationSeconds,
          durationLabel: durationSeconds ? formatTime(durationSeconds) : undefined,
          thumbnailUrl: '',
          source: 'local',
          filePath,
          folderPath: folder.path,
        });
      }

      updatedFolders.push({ ...folder, trackCount: folderCount });
    }

    nextTracks.sort((a, b) => a.title.localeCompare(b.title));
    await this.saveIndex({ folders: updatedFolders, tracks: nextTracks });
    return this.getState(baseServerUrl);
  }

  async serveLocalAudio(
    trackId: string,
    req: http.IncomingMessage,
    res: http.ServerResponse
  ): Promise<boolean> {
    const idx = await this.loadIndex();
    const track = idx.tracks.find((t) => t.id === trackId);
    if (!track) return false;
    return serveAudioFileWithRange(track.filePath, undefined, req, res);
  }

  async serveLocalArt(trackId: string, res: http.ServerResponse): Promise<boolean> {
    if (!/^local_[a-f0-9]{16}$/.test(trackId)) return false;
    return serveImageFile(this.artPath(trackId), res);
  }

  async getFilePath(trackId: string): Promise<string | null> {
    const idx = await this.loadIndex();
    const found = idx.tracks.find((t) => t.id === trackId);
    return found && fs.existsSync(found.filePath) ? found.filePath : null;
  }

  async editTrackTags(
    input: LocalTagEditInput,
    baseServerUrl?: string
  ): Promise<LocalLibraryState> {
    const idx = await this.loadIndex();
    const target = idx.tracks.find((t) => t.id === input.trackId);
    if (!target) {
      throw new Error('Local track not found');
    }

    await rewriteAudioFileTags(target.filePath, {
      title: input.title.trim() || target.title,
      artist: input.artist.trim() || target.artist,
      album: input.album?.trim() || undefined,
      coverFilePath: input.coverFilePath,
    });

    if (input.coverFilePath && fs.existsSync(input.coverFilePath)) {
      await fsp.copyFile(input.coverFilePath, this.artPath(target.id)).catch(() => undefined);
    }

    const updatedTracks = idx.tracks.map((t) =>
      t.id === input.trackId
        ? {
            ...t,
            title: input.title.trim() || t.title,
            artist: input.artist.trim() || t.artist,
            album: input.album?.trim() || undefined,
          }
        : t
    );

    await this.saveIndex({ folders: idx.folders, tracks: updatedTracks });
    return this.getState(baseServerUrl);
  }
}
