<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./packages/ui/src/assets/sonex-logo.png" width="340" />
  <img src="./packages/ui/src/assets/sonex-tile.png" alt="SoneX Logo" width="128" />
</picture>

# SoneX

**Next-Generation Cross-Platform Music Player & Social Audio Stage**  
*Powered by **NetchX** — Stream freely. Feel every beat.*

[![Version](https://img.shields.io/badge/version-0.9.0--beta.1-7c3aed?style=for-the-badge)](https://github.com/rferdinandsz/sonex-releases/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-06b6d4?style=for-the-badge)](./LICENSE)
[![Built With](https://img.shields.io/badge/Electron%20%2B%20React%20%2B%20TypeScript-0f172a?style=for-the-badge&logo=electron&logoColor=38bdf8)](#workspace-architecture)
[![Platform](https://img.shields.io/badge/Windows%20%7C%20Web%20%7C%20Android-1e293b?style=for-the-badge)](#quick-start)

[Download Beta (Windows)](https://github.com/rferdinandsz/sonex-releases/releases) • [Features](#key-features) • [Architecture](#workspace-architecture) • [Quick Start](#quick-start) • [License](./LICENSE)

</div>

---

## Overview

**SoneX** unifies streaming across YouTube Music, SoundCloud, Spotify libraries, and your local audio collection inside a dark glassmorphic interface with real-time Web Audio DSP, cross-device cloud sync, live listening rooms (**Jams**), and an always-on-top **Mini-Player**.

---

## Key Features

| Category | Capabilities |
| :--- | :--- |
| **Multi-Source Playback** | Unified search & playback across **YouTube Music**, **SoundCloud**, **Spotify** links/library sync, and **Local Folders** (`MP3`, `FLAC`, `WAV`, `M4A`, `OGG`, `OPUS`). |
| **Library Sync & Import** | Connect **YouTube Music** or **Spotify** via Chrome / Microsoft Edge browser sign-in, import Google Takeout JSON, or resolve playlist URLs and Exportify CSVs. |
| **SoneX Account & Continuity** | Sign in with Email, Google, or Apple (Firebase Auth + Firestore) to sync liked songs, playlists, search history, preferences, 10-band EQ, Wrapped stats, and **Continue Listening** playback position across devices. |
| **Studio DSP & Visuals** | **10-band Graphic EQ**, custom Speed & Pitch (Slowed + Reverb), 8D Spatial Audio, Bass Boost, adaptive album-cover backgrounds, live frequency visualizer, and multi-format **Trim & FX Audio Export**. |
| **Lyrics & Now Playing Stage** | Time-synced lyrics (LRCLIB + YouTube Music fallback), instant translation & romanization, clickable seek-to-line lyrics, and selectable Now Playing visual themes. |
| **Desktop Experience** | Frameless custom title bar, **Floating Mini-Player** (with scrub bar, volume, lyrics & queue drawers), System Tray controls, Wi-Fi Phone Remote, and in-app auto/force updates. |
| **Jams & Social** | Real-time shared listening rooms with synchronized playback & live chat, Listener Leaderboard, Friends now-playing status, and **SoneX Wrapped**. |

---

## Workspace Architecture

SoneX is organized as a **pnpm + TypeScript** monorepo sharing core domain logic and UI across Desktop, Server, and Mobile:

```text
sonex-player/
├── packages/
│   ├── core/          # Domain types, queue/shuffle/repeat engine, LRC parser, SemVer updater
│   ├── ytm-service/   # Streaming proxy, search, Spotify & SoundCloud services, MP3/FX export, HTTP/WS server
│   └── ui/            # Shared React UI, Web Audio FX pipeline, Firebase client, per-user local cache
├── apps/
│   ├── desktop/       # Electron desktop app (Windows NSIS & Portable builds, local proxy, tray, mini-player)
│   ├── server/        # Companion HTTP + WebSocket server for Mobile/Web & server-side catalog proxying
│   └── mobile/        # Responsive PWA & Capacitor Android wrapper sharing @player/ui
├── firestore.rules    # Production Firebase Firestore security rules
└── LICENSE            # MIT License
```

---

## Quick Start

### Prerequisites

- **Node.js** `>= 20.0.0`
- **pnpm** `>= 9.0.0`

### 1. Install Dependencies

```bash
pnpm install
```

### 2. Configure Environment Variables

Copy the example templates and fill in your own Firebase Web App credentials (all `.env` files are gitignored):

```bash
# Desktop App (Firebase Auth/Firestore & optional remote server/manifest URLs)
cp apps/desktop/.env.example apps/desktop/.env

# Mobile / Web App (optional)
cp apps/mobile/.env.example apps/mobile/.env

# Companion Server (optional server-side Spotify catalog credentials)
cp apps/server/.env.example apps/server/.env
```

### 3. Deploy Firestore Security Rules

Copy [firestore.rules](./firestore.rules) into **Firebase Console → Firestore Database → Rules** so user profiles, usernames, private libraries, Jams, and release manifests are properly secured.

### 4. Run in Development

```bash
# Launch Electron Desktop App
pnpm dev:desktop
```

Or run the **Companion Server + Mobile Web** in two terminals:

```bash
# Terminal 1 — API & WebSocket server (default :3456)
pnpm dev:server

# Terminal 2 — Mobile / Web UI
pnpm dev:web
```

---

## Testing & Production Builds

```bash
# Typecheck all 6 workspace packages
pnpm typecheck

# Run core unit tests (Vitest)
pnpm test

# Build server, mobile web, and desktop bundles
pnpm build

# Package Windows Installer (.exe) & Portable executable
pnpm --filter @player/desktop dist:win
```

Generated Windows installers are output to `apps/desktop/release/`.

---

## Contributing

Contributions, bug reports, and feature pull requests are welcome! Please ensure `pnpm typecheck`, `pnpm test`, and `pnpm build` pass before opening a pull request, and never commit `.env` files or personal tokens.

---

## License

<div align="left">

Licensed under the **[MIT License](./LICENSE)** — Copyright © 2026 **Rammon Ferdinandsz**.

</div>
