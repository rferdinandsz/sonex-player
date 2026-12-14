import React from 'react';
import ReactDOM from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import type {
  AlbumDetail,
  ArtistDetail,
  DownloadProgress,
  HomeSection,
  ImportPlaylistResult,
  LyricsResult,
  MusicBackend,
  RemotePlaylistDetail,
  SearchResults,
  SearchSource,
  Track,
} from '@player/core';
import { AppShell, readFirebaseConfigFromEnv } from '@player/ui';
import { MobileLocalStore } from './local-idb.js';
import { MobileOfflineStore } from './offline-idb.js';

const offlineStore = new MobileOfflineStore();
const localStore = new MobileLocalStore();

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const PLATFORM_API_URL =
  env?.VITE_PLATFORM_API_URL || (Capacitor.isNativePlatform() ? 'http://10.0.2.2:3456' : '');
const firebaseConfig = readFirebaseConfigFromEnv(env);

function createHttpBackend(baseUrl: string): MusicBackend {
  const cleanBase = baseUrl.replace(/\/$/, '');

  const apiFetch = async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const res = await fetch(`${cleanBase}${path}`, init);
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
    }
    return (await res.json()) as T;
  };

  return {
    getHomeFeed: () => apiFetch<HomeSection[]>('/api/home'),
    search: (query: string, source?: SearchSource) => {
      const params = new URLSearchParams({ q: query });
      if (source) params.set('source', source);
      return apiFetch<SearchResults>(`/api/search?${params.toString()}`);
    },
    getTrendingSearches: () => apiFetch<string[]>('/api/trending-searches'),
    getSearchSuggestions: (query: string) =>
      apiFetch<string[]>(`/api/search-suggestions?q=${encodeURIComponent(query)}`),
    getPlaylist: (playlistId: string) =>
      apiFetch<RemotePlaylistDetail>(`/api/playlist/${encodeURIComponent(playlistId)}`),
    getArtist: (artistId: string) =>
      apiFetch<ArtistDetail>(`/api/artist/${encodeURIComponent(artistId)}`),
    getAlbum: (albumId: string) =>
      apiFetch<AlbumDetail>(`/api/album/${encodeURIComponent(albumId)}`),
    resolvePlaylistUrl: (url: string) =>
      apiFetch<ImportPlaylistResult>('/api/import/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      }),
    translateLyrics: (lines: string[], targetLang: string, romanize?: boolean) =>
      apiFetch<string[]>('/api/lyrics/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lines, targetLang, romanize }),
      }),
    getUpNext: (videoId: string) =>
      apiFetch<Track[]>(`/api/upnext/${encodeURIComponent(videoId)}`),
    getLyrics: (videoId: string, title?: string, artist?: string) => {
      const params = new URLSearchParams();
      if (title) params.set('title', title);
      if (artist) params.set('artist', artist);
      const qs = params.toString();
      return apiFetch<LyricsResult | null>(
        `/api/lyrics/${encodeURIComponent(videoId)}${qs ? `?${qs}` : ''}`
      );
    },
    async getPlayableStreamUrl(videoId: string) {
      if (videoId.startsWith('local_')) {
        const localUrl = await localStore.getAudioUrl(videoId);
        if (localUrl) return localUrl;
        throw new Error('Local audio file not found.');
      }
      const offlineUrl = await offlineStore.getOfflineAudioUrl(videoId);
      if (offlineUrl) return offlineUrl;
      return `${cleanBase}/stream/${encodeURIComponent(videoId)}`;
    },
    listDownloads: () => offlineStore.listDownloads(),
    downloadTrack: (
      track: Track,
      onProgress?: (progress: DownloadProgress) => void
    ) => offlineStore.downloadTrack(cleanBase, track, onProgress),
    removeDownload: (videoId: string) => offlineStore.removeDownload(videoId),
    getLocalLibrary: () => localStore.getState(),
    importLocalFiles: (files: File[]) => localStore.importFiles(files),
    removeLocalTrack: (trackId: string) => localStore.removeTrack(trackId),
  };
}

const backend = createHttpBackend(PLATFORM_API_URL);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppShell
      backend={backend}
      platformApiUrl={PLATFORM_API_URL}
      firebaseConfig={firebaseConfig}
    />
  </React.StrictMode>
);
