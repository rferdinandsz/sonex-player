import fs from 'node:fs';
import path from 'node:path';
import { createPlatformHttpServer, YtmService } from '@player/ytm-service';

function loadServerEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'apps/server/.env'),
  ];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
    break;
  }
}

loadServerEnv();

const PORT = Number(process.env.PORT ?? 3456);
const HOST = process.env.HOST ?? '0.0.0.0';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), '.data');

const ytm = new YtmService({
  cacheDir: path.join(dataDir, 'ytm-cache'),
  spotify: {
    clientId: process.env.SPOTIFY_CLIENT_ID,
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET,
  },
});

const server = createPlatformHttpServer({ dataDir, ytm });

server.listen(PORT, HOST, () => {
  const spotifyReady = Boolean(
    process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET
  );
  console.log(
    `[SoneX Platform] listening on http://${HOST}:${PORT} (Spotify server search: ${
      spotifyReady ? 'enabled' : 'not configured'
    })`
  );
});
