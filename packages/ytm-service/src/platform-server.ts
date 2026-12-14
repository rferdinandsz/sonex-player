import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  sanitizeFilename,
  type DownloadFormat,
  type DownloadQuality,
  type SearchSource,
  type Track,
  type UserLibrarySnapshot,
} from '@player/core';
import { AuthStore } from './auth-store.js';
import { JamHub } from './jam-hub.js';
import { downloadTrackWithFormat, FORMAT_MIME_MAP } from './mp3-export.js';
import type { YtmService } from './service.js';
import { handleAudioStreamProxy } from './stream-proxy.js';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
};

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    ...CORS_HEADERS,
  });
  res.end(JSON.stringify(body));
}

async function readJsonBody<T>(req: http.IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 2 * 1024 * 1024) {
      throw new Error('Request payload too large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return (raw ? JSON.parse(raw) : {}) as T;
}

function getBearerToken(req: http.IncomingMessage): string | undefined {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim() || undefined;
}

export function createPlatformHttpServer(options: {
  dataDir: string;
  ytm: YtmService;
}): http.Server {
  const { dataDir, ytm } = options;
  const authStore = new AuthStore(path.join(dataDir, 'platform.sqlite'));
  const jamHub = new JamHub();

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    try {
      if (pathname === '/health') {
        sendJson(res, 200, { ok: true, service: 'sonex-platform' });
        return;
      }

      if (pathname === '/api/auth/check-username' && req.method === 'GET') {
        const raw = reqUrl.searchParams.get('username') ?? '';
        const user = authStore.getUserByToken(getBearerToken(req));
        sendJson(res, 200, authStore.checkUsernameAvailability(raw, user?.id));
        return;
      }

      if (pathname === '/api/auth/register' && req.method === 'POST') {
        const body = await readJsonBody<{
          username: string;
          displayName?: string;
          email: string;
          password: string;
        }>(req);
        try {
          sendJson(res, 201, authStore.register(body));
        } catch (err) {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Registration failed',
          });
        }
        return;
      }

      if (pathname === '/api/auth/login' && req.method === 'POST') {
        const body = await readJsonBody<{
          identifier: string;
          password: string;
        }>(req);
        try {
          sendJson(res, 200, authStore.login(body));
        } catch (err) {
          sendJson(res, 401, {
            error: err instanceof Error ? err.message : 'Login failed',
          });
        }
        return;
      }

      if (pathname === '/api/auth/me' && req.method === 'GET') {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Not authenticated' });
          return;
        }
        sendJson(res, 200, { user });
        return;
      }

      if (pathname === '/api/auth/logout' && req.method === 'POST') {
        authStore.logout(getBearerToken(req));
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === '/api/auth/profile' && req.method === 'PATCH') {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Not authenticated' });
          return;
        }
        const body = await readJsonBody<{
          username?: string;
          displayName?: string;
          bio?: string;
          avatarUrl?: string | null;
        }>(req);
        try {
          sendJson(res, 200, { user: authStore.updateProfile(user.id, body) });
        } catch (err) {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Profile update failed',
          });
        }
        return;
      }

      if (pathname === '/api/auth/change-password' && req.method === 'POST') {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Not authenticated' });
          return;
        }
        const body = await readJsonBody<{
          currentPassword: string;
          newPassword: string;
        }>(req);
        try {
          authStore.changePassword(user.id, body.currentPassword, body.newPassword);
          sendJson(res, 200, { ok: true });
        } catch (err) {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Password change failed',
          });
        }
        return;
      }

      if (pathname === '/api/auth/delete-account' && req.method === 'POST') {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Not authenticated' });
          return;
        }
        const body = await readJsonBody<{ password: string }>(req);
        try {
          authStore.deleteAccount(user.id, body.password);
          sendJson(res, 200, { ok: true });
        } catch (err) {
          sendJson(res, 400, {
            error: err instanceof Error ? err.message : 'Could not delete account',
          });
        }
        return;
      }

      if (pathname === '/api/library/sync') {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Sign in to sync your library.' });
          return;
        }
        if (req.method === 'GET') {
          sendJson(res, 200, authStore.getLibrary(user.id));
          return;
        }
        if (req.method === 'PUT') {
          const body = await readJsonBody<UserLibrarySnapshot>(req);
          sendJson(res, 200, authStore.saveLibrary(user.id, body));
          return;
        }
      }

      if (pathname === '/api/library/playback' && (req.method === 'PUT' || req.method === 'PATCH')) {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Sign in to sync your playback state.' });
          return;
        }
        const body = await readJsonBody<{ playbackState?: UserLibrarySnapshot['playbackState'] }>(req);
        authStore.savePlaybackState(user.id, body.playbackState ?? null);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname.startsWith('/api/jams/')) {
        const code = decodeURIComponent(pathname.slice('/api/jams/'.length));
        const room = jamHub.getRoomSnapshot(code);
        if (!room) {
          sendJson(res, 404, { error: 'Jam room not found' });
          return;
        }
        sendJson(res, 200, room);
        return;
      }

      if (pathname === '/api/home') {
        sendJson(res, 200, await ytm.getHomeFeed());
        return;
      }

      if (pathname === '/api/search') {
        const q = reqUrl.searchParams.get('q') ?? '';
        const source = (reqUrl.searchParams.get('source') ?? 'music') as SearchSource;
        sendJson(res, 200, await ytm.search(q, source));
        return;
      }

      if (pathname === '/api/spotify/status') {
        sendJson(res, 200, {
          catalogSearchReady: ytm.spotify.hasCatalogSearchConfigured(),
        });
        return;
      }

      if (pathname === '/api/spotify/search') {
        const q = reqUrl.searchParams.get('q') ?? '';
        sendJson(res, 200, await ytm.spotify.search(q));
        return;
      }

      if (pathname === '/api/trending-searches') {
        sendJson(res, 200, await ytm.getTrendingSearches());
        return;
      }

      if (pathname === '/api/search-suggestions') {
        const q = reqUrl.searchParams.get('q') ?? '';
        sendJson(res, 200, await ytm.getSearchSuggestions(q));
        return;
      }

      if (pathname.startsWith('/api/playlist/')) {
        const id = decodeURIComponent(pathname.slice('/api/playlist/'.length));
        sendJson(res, 200, await ytm.getPlaylist(id));
        return;
      }

      if (pathname.startsWith('/api/artist/')) {
        const id = decodeURIComponent(pathname.slice('/api/artist/'.length));
        sendJson(res, 200, await ytm.getArtist(id));
        return;
      }

      if (pathname.startsWith('/api/album/')) {
        const id = decodeURIComponent(pathname.slice('/api/album/'.length));
        sendJson(res, 200, await ytm.getAlbum(id));
        return;
      }

      if (pathname === '/api/import/resolve' && req.method === 'POST') {
        const body = await readJsonBody<{ url: string }>(req);
        sendJson(res, 200, await ytm.resolvePlaylistUrl(body.url ?? ''));
        return;
      }

      if (pathname === '/api/lyrics/translate' && req.method === 'POST') {
        const body = await readJsonBody<{
          lines: string[];
          targetLang: string;
          romanize?: boolean;
        }>(req);
        sendJson(
          res,
          200,
          await ytm.translateLyrics(body.lines ?? [], body.targetLang ?? 'en', Boolean(body.romanize))
        );
        return;
      }

      if (pathname === '/api/social/leaderboard') {
        sendJson(res, 200, { entries: authStore.getLeaderboard(30) });
        return;
      }

      if (pathname === '/api/social/search') {
        const user = authStore.getUserByToken(getBearerToken(req));
        const q = reqUrl.searchParams.get('q') ?? '';
        sendJson(res, 200, { users: authStore.searchUsers(q, user?.id) });
        return;
      }

      if (pathname === '/api/social/friends') {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Unauthorized' });
          return;
        }
        if (req.method === 'GET') {
          sendJson(res, 200, { friends: authStore.getFriends(user.id) });
          return;
        }
        if (req.method === 'POST') {
          const body = await readJsonBody<{ friendId: string }>(req);
          authStore.addFriend(user.id, body.friendId);
          sendJson(res, 200, { friends: authStore.getFriends(user.id) });
          return;
        }
        if (req.method === 'DELETE') {
          const friendId = reqUrl.searchParams.get('friendId') ?? '';
          authStore.removeFriend(user.id, friendId);
          sendJson(res, 200, { friends: authStore.getFriends(user.id) });
          return;
        }
      }

      if (pathname === '/api/social/sync-status' && req.method === 'POST') {
        const user = authStore.getUserByToken(getBearerToken(req));
        if (!user) {
          sendJson(res, 401, { error: 'Unauthorized' });
          return;
        }
        const body = await readJsonBody<{
          totalPlays: number;
          totalListenSeconds: number;
          nowPlaying?: { trackId?: string; title: string; artist: string; thumbnailUrl?: string } | null;
        }>(req);
        authStore.syncSocialStatus(user.id, body);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname.startsWith('/api/upnext/')) {
        const id = decodeURIComponent(pathname.slice('/api/upnext/'.length));
        sendJson(res, 200, await ytm.getUpNext(id));
        return;
      }

      if (pathname.startsWith('/api/lyrics/')) {
        const id = decodeURIComponent(pathname.slice('/api/lyrics/'.length));
        const title = reqUrl.searchParams.get('title') ?? undefined;
        const artist = reqUrl.searchParams.get('artist') ?? undefined;
        sendJson(res, 200, await ytm.getLyrics(id, title, artist));
        return;
      }

      if (pathname.startsWith('/api/download-mp3/') || pathname.startsWith('/api/download-audio/')) {
        const prefix = pathname.startsWith('/api/download-audio/')
          ? '/api/download-audio/'
          : '/api/download-mp3/';
        const id = decodeURIComponent(pathname.slice(prefix.length));
        const title = reqUrl.searchParams.get('title') ?? id;
        const artist = reqUrl.searchParams.get('artist') ?? 'Unknown Artist';
        const thumb = reqUrl.searchParams.get('thumb') ?? '';
        const format = (reqUrl.searchParams.get('format') || 'mp3') as DownloadFormat;
        const quality = (reqUrl.searchParams.get('quality') || '192') as DownloadQuality;
        const safeFormat: DownloadFormat = format in FORMAT_MIME_MAP ? format : 'mp3';
        const track: Track = {
          id,
          title,
          artist,
          thumbnailUrl: thumb,
          source: id.startsWith('sc_')
            ? 'soundcloud'
            : id.startsWith('sp_')
              ? 'spotify'
              : 'ytmusic',
        };
        const tmpFile = path.join(os.tmpdir(), `sonex-${id}-${Date.now()}.${safeFormat}`);
        const fileName = `${sanitizeFilename(`${title} - ${artist}`, id)}.${safeFormat}`;
        try {
          const { fileSizeBytes, mimeType } = await downloadTrackWithFormat(ytm, track, tmpFile, {
            format: safeFormat,
            quality,
          });
          res.writeHead(200, {
            'Content-Type': mimeType,
            'Content-Length': String(fileSizeBytes),
            'Content-Disposition': `attachment; filename="${fileName}"`,
            'Access-Control-Allow-Origin': '*',
          });
          const stream = fs.createReadStream(tmpFile);
          stream.on('close', () => void fsp.unlink(tmpFile).catch(() => undefined));
          stream.on('error', () => {
            void fsp.unlink(tmpFile).catch(() => undefined);
            if (!res.headersSent) res.writeHead(500);
            res.end();
          });
          stream.pipe(res);
        } catch (err) {
          await fsp.unlink(tmpFile).catch(() => undefined);
          throw err;
        }
        return;
      }

      if (pathname.startsWith('/stream/')) {
        const id = decodeURIComponent(pathname.slice('/stream/'.length));
        await handleAudioStreamProxy(ytm, id, req, res);
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Internal server error',
      });
    }
  });

  jamHub.attach(server);
  return server;
}
