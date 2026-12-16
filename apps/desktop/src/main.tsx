import React from 'react';
import ReactDOM from 'react-dom/client';
import type { MusicBackend } from '@player/core';
import { AppShell, readFirebaseConfigFromEnv } from '@player/ui';

declare global {
  interface Window {
    electronMusicApi?: MusicBackend;
  }
}

const fallbackBackend: MusicBackend = {
  async getHomeFeed() {
    throw new Error('Electron bridge unavailable. Launch inside Electron desktop.');
  },
  async search() {
    throw new Error('Electron bridge unavailable.');
  },
  async getPlaylist() {
    throw new Error('Electron bridge unavailable.');
  },
  async getUpNext() {
    return [];
  },
  async getLyrics() {
    return null;
  },
  async getPlayableStreamUrl() {
    throw new Error('Electron bridge unavailable.');
  },
};

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
const backend = window.electronMusicApi ?? fallbackBackend;
const platformApiUrl = env?.VITE_PLATFORM_API_URL || 'http://127.0.0.1:3456';
const firebaseConfig = readFirebaseConfigFromEnv(env);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppShell
      backend={backend}
      platformApiUrl={platformApiUrl}
      firebaseConfig={firebaseConfig}
    />
  </React.StrictMode>
);
