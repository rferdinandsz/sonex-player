import {
  type DownloadProgress,
  type DownloadedTrack,
  type Track,
} from '@player/core';

const DB_NAME = 'hidara_offline_v1';
const DB_VERSION = 1;
const TRACKS_STORE = 'tracks';
const BLOBS_STORE = 'blobs';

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

export class MobileOfflineStore {
  private objectUrls = new Map<string, string>();
  private inFlight = new Map<string, Promise<DownloadedTrack>>();

  async listDownloads(): Promise<DownloadedTrack[]> {
    const db = await openDb();
    const tx = db.transaction(TRACKS_STORE, 'readonly');
    const items = await txPromise(tx.objectStore(TRACKS_STORE).getAll());
    db.close();
    return (items as DownloadedTrack[]).sort((a, b) => b.downloadedAt - a.downloadedAt);
  }

  async getOfflineAudioUrl(videoId: string): Promise<string | null> {
    const cachedUrl = this.objectUrls.get(videoId);
    if (cachedUrl) return cachedUrl;

    const db = await openDb();
    const tx = db.transaction(BLOBS_STORE, 'readonly');
    const record = (await txPromise(tx.objectStore(BLOBS_STORE).get(videoId))) as
      | { id: string; blob: Blob }
      | undefined;
    db.close();

    if (!record?.blob) return null;
    const url = URL.createObjectURL(record.blob);
    this.objectUrls.set(videoId, url);
    return url;
  }

  async downloadTrack(
    baseUrl: string,
    track: Track,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<DownloadedTrack> {
    const existingList = await this.listDownloads();
    const existing = existingList.find((d) => d.id === track.id);
    if (existing) {
      onProgress?.({
        videoId: track.id,
        progress: 1,
        loadedBytes: existing.fileSizeBytes,
        totalBytes: existing.fileSizeBytes,
        status: 'completed',
      });
      return existing;
    }

    const pending = this.inFlight.get(track.id);
    if (pending) return pending;

    const job = this.performDownload(baseUrl, track, onProgress).finally(() => {
      this.inFlight.delete(track.id);
    });
    this.inFlight.set(track.id, job);
    return job;
  }

  private async performDownload(
    baseUrl: string,
    track: Track,
    onProgress?: (progress: DownloadProgress) => void
  ): Promise<DownloadedTrack> {
    const cleanBase = baseUrl.replace(/\/$/, '');
    const params = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      thumb: track.thumbnailUrl,
    });
    const mp3Url = `${cleanBase}/api/download-mp3/${encodeURIComponent(track.id)}?${params.toString()}`;

    try {
      onProgress?.({
        videoId: track.id,
        progress: 0.25,
        loadedBytes: 0,
        status: 'converting',
      });

      const res = await fetch(mp3Url);
      if (!res.ok) {
        throw new Error(`MP3 download failed (${res.status})`);
      }

      const blob = await res.blob();
      const record: DownloadedTrack = {
        ...track,
        downloadedAt: Date.now(),
        fileSizeBytes: blob.size,
        mimeType: 'audio/mpeg',
      };

      const db = await openDb();
      const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
      await Promise.all([
        txPromise(tx.objectStore(TRACKS_STORE).put(record)),
        txPromise(tx.objectStore(BLOBS_STORE).put({ id: track.id, blob })),
      ]);
      db.close();

      onProgress?.({
        videoId: track.id,
        progress: 1,
        loadedBytes: blob.size,
        totalBytes: blob.size,
        status: 'completed',
      });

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
    const existingUrl = this.objectUrls.get(videoId);
    if (existingUrl) {
      URL.revokeObjectURL(existingUrl);
      this.objectUrls.delete(videoId);
    }
    const db = await openDb();
    const tx = db.transaction([TRACKS_STORE, BLOBS_STORE], 'readwrite');
    await Promise.all([
      txPromise(tx.objectStore(TRACKS_STORE).delete(videoId)),
      txPromise(tx.objectStore(BLOBS_STORE).delete(videoId)),
    ]);
    db.close();
  }
}
