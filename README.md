# Hidara Next

A cross-platform music player inspired by Hidara — built with **Electron + React + TypeScript** for Desktop (Windows/macOS/Linux) and **Capacitor** for Android, sharing a unified UI and YouTube Music streaming engine (`youtubei.js`).

## Workspace Structure

- `packages/core` — Shared domain types, queue/repeat/shuffle logic, LRC parser, and branding config (`APP_CONFIG`)
- `packages/ytm-service` — YouTube Music search, home feed, playlists, Up Next radio, synced lyrics (LRCLIB + YTM), and range-supporting audio stream proxy
- `packages/ui` — Shared dark glassmorphic React UI, Web Audio API effects (`Slowed + Reverb`, `8D Audio`, `Bass Boost`), and local library/playlist persistence
- `apps/desktop` — Electron desktop app with built-in local stream proxy (no external server or `yt-dlp` binary required)
- `apps/server` — Companion HTTP API & stream proxy for Android / Mobile Web
- `apps/mobile` — Mobile/PWA & Capacitor Android wrapper sharing `@player/ui`

## Quick Start

```bash
pnpm install
```

### Run Desktop App (Electron)
```bash
pnpm dev:desktop
```

### Run Mobile Web + Companion Server
In two terminals:
```bash
pnpm dev:server
pnpm dev:web
```

### Build Android APK (requires JDK & Android Studio / SDK)
```bash
cd apps/mobile
pnpm build
npx cap add android
npx cap sync android
npx cap open android
```
On Android, tap **Server Settings** in the app to point it to your deployed `@player/server` URL (or `http://<your-PC-LAN-IP>:3456` on local Wi-Fi; `http://10.0.2.2:3456` works automatically in the Android Emulator).
