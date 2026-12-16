# SoneX

A sleek, cross-platform music platform powered by **NetchX** — built with **Electron + React + TypeScript** for Desktop (Windows/macOS/Linux) and **Capacitor** for Android/Mobile Web.

## Features

- **Multi-Source Streaming & Library Sync:** Stream YouTube Music & SoundCloud, connect your **YouTube Music** or **Spotify** browser session (Chrome & Microsoft Edge supported) to import likes & playlists, and play local audio folders.
- **SoneX Cloud Sync & Playback Continuity:** Sign in with Email, Google, or Apple (Firebase Auth + Firestore) to sync liked songs, playlists, search history, preferences, EQ settings, listening stats, and **Continue Listening** position across devices.
- **Studio Sound & Visuals:** 10-band Graphic EQ, Speed & Pitch controls, Reverb, 8D Spatial Audio, adaptive album-cover backgrounds, synced & translated lyrics, and live visualizers.
- **Floating Mini-Player:** Always-on-top mini window with seek scrubber, volume, likes, and expandable Queue / Lyrics drawer.
- **Jams & Social:** Shared listening rooms (Jams), Friends activity, Listener Leaderboard, SoneX Wrapped, and Wi-Fi Phone Remote.
- **Offline Downloads & Audio Export:** Save tracks locally and export trimmed audio with FX.

## Workspace Structure

- `packages/core` — Shared domain types, queue/repeat/shuffle logic, LRC parser, SemVer update evaluator, and config
- `packages/ytm-service` — Streaming resolution, search, home feed, Spotify/SoundCloud integrations, MP3/FX export, and HTTP platform server
- `packages/ui` — Shared React UI, Web Audio FX pipeline, Firebase platform client, and per-user local cache
- `apps/desktop` — Electron desktop app with local proxy, tray, mini-player, and auto-updater
- `apps/server` — Companion HTTP & WebSocket server (`PORT=3456`)
- `apps/mobile` — Mobile Web / PWA & Capacitor Android app

## Quick Start

```bash
pnpm install
```

### 1. Environment Setup (For Contributors / Self-Hosting)

Copy the `.env.example` files and fill in your own Firebase / server configuration (`.env` files are gitignored):
- Desktop: `cp apps/desktop/.env.example apps/desktop/.env`
- Mobile/Web: `cp apps/mobile/.env.example apps/mobile/.env`
- Server (optional Spotify catalog keys): `cp apps/server/.env.example apps/server/.env`

### 2. Firebase Firestore Rules

Deploy the security rules in [firestore.rules](./firestore.rules) to your Firebase Console **Firestore Database → Rules** so user profiles, libraries, Jams, and release config are properly protected.

### 3. Run in Development

```bash
# Electron Desktop App
pnpm dev:desktop

# Or Companion Server + Mobile Web (two terminals)
pnpm dev:server
pnpm dev:web
```

### 4. Build Production Windows Installer

```bash
pnpm --filter @player/desktop dist:win
```

## License

Licensed under the [MIT License](./LICENSE).
