import { parseBlob, selectCover } from 'music-metadata';
import {
  formatTime,
  type LocalLibraryState,
  type Track,
} from '@player/core';

const DB_NAME = 'hidara_local_v1';
const DB_VERSION = 1;
const TRACKS_STORE = 'local_tracks';
const BLOBS_STORE = 'local_blobs';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(TRACKS_STORE)) {
        db.createObjectStore(TRACKS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        db.createObjectStore(BLOBS_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB failed'));
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IDB request failed'));
  });
}

export class MobileLocalStore {
  private audioUrls = new Map<string, string>();
  private artUrls = new Map<string, string>();

  async getState(): Promise<LocalLibraryState> {
    const db = await openDb();
    const tx = db.transaction(TRACKS_STORE, 'readonly');
    const items = (await txPromise(tx.objectStore(TRACKS_STORE).getAll())) as Array<
      Track & { coverBlob?: Blob }
    >;
    db.close();

    const tracks: Track[] = items
      .map((item) => {
        let thumbnailUrl = '';
        if (item.coverBlob) {
          let url = this.artUrls.get(item.id);
          if (!url) {
            url = URL.createObjectURL(item.coverBlob);
            this.artUrls.set(item.id, url);
          }
          thumbnailUrl = url;
        }
        const { coverBlob: _c, ...rest } = item;
        return { ...rest, thumbnailUrl };
      })
      .sort((a, b) => a.title.localeCompare(b.title));

    return {
      folders: [],
      tracks,
    };
  }

  async getAudioUrl(trackId: string): Promise<string | null> {
    if (!trackId.startsWith('local_')) return null;
    const cached = this.audioUrls.get(trackId);
    if (cached) return cached;

    const db = await openDb();
    const tx = db.transaction(BLOBS_STORE, 'readonly');
    const rec = (await txPromise(tx.objectStore(BLOBS_STORE).get(trackId))) as
      | { id: string; blob: Blob }
      | undefined;
    db.close();

    if (!rec?.blob) return null;
    const url = URL.createObjectURL(rec.blob);
    this.audioUrls.set(trackId, url);
    return url;
  }

  async importFiles(files: File[]): Promise<LocalLibraryState> {
    for (const file of files) {
      const id = `local_${file.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}_${file.size}`;
      const base = file.name.replace(/\.[^.]+$/, '');
      let title = base;
      let artist = 'Local File';
      let album: string | undefined;
      let durationSeconds: number | undefined;
      let coverBlob: Blob | undefined;

      try {
        const meta = await parseBlob(file, { duration: true });
        if (meta.common.title?.trim()) title = meta.common.title.trim();
        if (meta.common.artist?.trim()) artist = meta.common.artist.trim();
        if (meta.common.album?.trim()) album = meta.common.album.trim();
        if (typeof meta.format.duration === 'number' && Number.isFinite(meta.format.duration)) {
          durationSeconds = Math.round(meta.format.duration);
        }
        const cover = selectCover(meta.common.picture);
        if (cover?.data) {
          coverBlob = new Blob([new Uint8Array(cover.data)], {
            type: cover.format || 'image/jpeg',
          });
        }
      } catch {
        // Keep filename fallback
      }

      const trackRecord: Track & { coverBlob?: Blob } = {
        id,
        title,
        artist,
        album,
        durationSeconds,
        durationLabel: durationSeconds ? formatTime(durationSeconds) : undefined,
        thumbnailUrl: '',
        source: 'local',
        coverBlob,
      };

      const db = await openDb();
      const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
      await Promise.all([
        txPromise(tx.objectStore(TRACKS_STORE).put(trackRecord)),
        txPromise(tx.objectStore(BLOBS_STORE).put({ id, blob: file })),
      ]);
      db.close();
    }

    return this.getState();
  }

  async removeTrack(trackId: string): Promise<LocalLibraryState> {
    const audioUrl = this.audioUrls.get(trackId);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      this.audioUrls.delete(trackId);
    }
    const artUrl = this.artUrls.get(trackId);
    if (artUrl) {
      URL.revokeObjectURL(artUrl);
      this.artUrls.delete(trackId);
    }

    const db = await openDb();
    const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
    await Promise.all([
      txPromise(tx.objectStore(TRACKS_STORE).delete(trackId)),
      txPromise(tx.objectStore(BLOBS_STORE).delete(trackId)),
    ]);
    db.close();

    return this.getState();
  }
}
