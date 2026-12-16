import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  formatTime,
  type AlbumDetail,
  type AlbumSummary,
  type ArtistDetail,
  type ArtistSummary,
  type ImportPlaylistResult,
  type RemotePlaylistDetail,
  type RemotePlaylistSummary,
  type SearchResults,
  type StreamData,
  type Track,
} from '@player/core';

const SC_API = 'https://api-v2.soundcloud.com';
const SC_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CLIENT_ID_TTL_MS = 6 * 60 * 60 * 1000;
const STREAM_TTL_MS = 2 * 60 * 60 * 1000;

interface ScTranscoding {
  url: string;
  preset?: string;
  duration?: number;
  snipped?: boolean;
  format?: {
    protocol?: string;
    mime_type?: string;
  };
}

interface ScRawTrack {
  id: number;
  title?: string;
  duration?: number;
  full_duration?: number;
  artwork_url?: string | null;
  permalink_url?: string;
  policy?: string;
  track_authorization?: string;
  publisher_metadata?: {
    artist?: string;
    album_title?: string;
  } | null;
  user?: {
    id?: number;
    username?: string;
    avatar_url?: string | null;
  } | null;
  media?: {
    transcodings?: ScTranscoding[];
  } | null;
}

interface ScRawPlaylist {
  id: number;
  title?: string;
  is_album?: boolean;
  artwork_url?: string | null;
  track_count?: number;
  release_date?: string | null;
  description?: string | null;
  user?: {
    id?: number;
    username?: string;
    avatar_url?: string | null;
  } | null;
  tracks?: ScRawTrack[];
}

interface ScRawUser {
  id: number;
  username?: string;
  full_name?: string;
  description?: string | null;
  avatar_url?: string | null;
  followers_count?: number;
}

function upgradeArtwork(url?: string | null): string {
  if (!url) return '';
  return url.replace(/-large(\.[a-z0-9]+)$/i, '-t500x500$1');
}

export function isSoundCloudTrackId(id: string): boolean {
  return /^sc_\d+$/.test(id);
}

export function extractSoundCloudNumericId(id: string): string {
  return id.replace(/^sc_(?:pl_|album_|user_)?/, '');
}

export function isSoundCloudUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    return host === 'soundcloud.com' || host.endsWith('.soundcloud.com') || host === 'on.soundcloud.com';
  } catch {
    return false;
  }
}

export class SoundCloudService {
  private clientId = '';
  private clientIdExpiresAt = 0;
  private clientIdPromise: Promise<string> | null = null;
  private streamCache = new Map<string, StreamData>();
  private readonly hlsCacheDir: string;

  constructor(cacheDir?: string) {
    this.hlsCacheDir = path.join(cacheDir || os.tmpdir(), 'sonex-sc-hls');
  }

  private async getClientId(forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.clientId && Date.now() < this.clientIdExpiresAt) {
      return this.clientId;
    }
    if (!forceRefresh && this.clientIdPromise) {
      return this.clientIdPromise;
    }

    this.clientIdPromise = (async () => {
      const htmlRes = await fetch('https://soundcloud.com', {
        headers: { 'User-Agent': SC_USER_AGENT },
        signal: AbortSignal.timeout(10000),
      });
      if (!htmlRes.ok) {
        throw new Error(`Could not reach SoundCloud (${htmlRes.status})`);
      }
      const html = await htmlRes.text();
      const scriptUrls = [
        ...html.matchAll(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^"']+\.js/g),
      ].map((m) => m[0]);

      for (const scriptUrl of scriptUrls.reverse()) {
        try {
          const jsRes = await fetch(scriptUrl, {
            headers: { 'User-Agent': SC_USER_AGENT },
            signal: AbortSignal.timeout(8000),
          });
          if (!jsRes.ok) continue;
          const js = await jsRes.text();
          const match = js.match(/client_id\s*:\s*"([a-zA-Z0-9]{20,40})"/);
          if (match?.[1]) {
            this.clientId = match[1];
            this.clientIdExpiresAt = Date.now() + CLIENT_ID_TTL_MS;
            return this.clientId;
          }
        } catch {
          // Try next bundle
        }
      }
      throw new Error('Could not obtain a SoundCloud client ID.');
    })().finally(() => {
      this.clientIdPromise = null;
    });

    return this.clientIdPromise;
  }

  private async apiGet<T>(endpoint: string, params: Record<string, string | number> = {}): Promise<T> {
    const attempt = async (forceRefresh: boolean): Promise<Response> => {
      const cid = await this.getClientId(forceRefresh);
      const url = new URL(`${SC_API}${endpoint}`);
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, String(v));
      }
      url.searchParams.set('client_id', cid);
      return fetch(url.toString(), {
        headers: { 'User-Agent': SC_USER_AGENT },
        signal: AbortSignal.timeout(10000),
      });
    };

    let res = await attempt(false);
    if (res.status === 401 || res.status === 403) {
      await res.body?.cancel();
      res = await attempt(true);
    }
    if (!res.ok) {
      throw new Error(`SoundCloud API failed (${res.status})`);
    }
    return (await res.json()) as T;
  }

  private mapTrack(raw: ScRawTrack): Track | null {
    if (!raw?.id || !raw.title) return null;
    const durSec = Math.max(0, Math.round((raw.duration || 0) / 1000));
    const artist =
      raw.publisher_metadata?.artist?.trim() ||
      raw.user?.username?.trim() ||
      'SoundCloud Artist';
    const thumb =
      upgradeArtwork(raw.artwork_url) || upgradeArtwork(raw.user?.avatar_url);
    return {
      id: `sc_${raw.id}`,
      title: raw.title.trim(),
      artist,
      artistId: raw.user?.id ? `sc_user_${raw.user.id}` : undefined,
      album: raw.publisher_metadata?.album_title?.trim() || 'SoundCloud',
      durationSeconds: durSec || undefined,
      durationLabel: durSec > 0 ? formatTime(durSec) : undefined,
      thumbnailUrl: thumb,
      source: 'soundcloud',
    };
  }

  private mapPlaylistToAlbum(raw: ScRawPlaylist): AlbumSummary | null {
    if (!raw?.id || !raw.title) return null;
    return {
      id: `${raw.is_album ? 'sc_album_' : 'sc_pl_'}${raw.id}`,
      title: raw.title.trim(),
      artist: raw.user?.username?.trim() || 'SoundCloud',
      artistId: raw.user?.id ? `sc_user_${raw.user.id}` : undefined,
      year: raw.release_date?.slice(0, 4) || undefined,
      thumbnailUrl:
        upgradeArtwork(raw.artwork_url) ||
        upgradeArtwork(raw.tracks?.[0]?.artwork_url) ||
        upgradeArtwork(raw.user?.avatar_url),
      type: raw.is_album ? 'Album' : 'Playlist',
    };
  }

  private mapPlaylistSummary(raw: ScRawPlaylist): RemotePlaylistSummary | null {
    if (!raw?.id || !raw.title) return null;
    return {
      id: `sc_pl_${raw.id}`,
      title: raw.title.trim(),
      subtitle: `${raw.user?.username || 'SoundCloud'}${raw.track_count ? ` • ${raw.track_count} tracks` : ''}`,
      thumbnailUrl:
        upgradeArtwork(raw.artwork_url) ||
        upgradeArtwork(raw.tracks?.[0]?.artwork_url) ||
        upgradeArtwork(raw.user?.avatar_url),
    };
  }

  private mapUserToArtist(raw: ScRawUser): ArtistSummary | null {
    if (!raw?.id || !raw.username) return null;
    return {
      id: `sc_user_${raw.id}`,
      name: (raw.full_name || raw.username).trim(),
      thumbnailUrl: upgradeArtwork(raw.avatar_url),
      subscribers:
        typeof raw.followers_count === 'number'
          ? `${raw.followers_count.toLocaleString()} followers`
          : undefined,
    };
  }

  private async hydrateStubTracks(stubs: ScRawTrack[]): Promise<ScRawTrack[]> {
    const missingIds = stubs
      .filter((t) => t?.id && !t.title)
      .map((t) => t.id)
      .slice(0, 45);
    const byId = new Map<number, ScRawTrack>();
    for (const t of stubs) {
      if (t?.id && t.title) byId.set(t.id, t);
    }

    if (missingIds.length > 0) {
      try {
        const fetched = await this.apiGet<ScRawTrack[]>('/tracks', {
          ids: missingIds.join(','),
        });
        for (const item of fetched ?? []) {
          if (item?.id) byId.set(item.id, item);
        }
      } catch {
        // Keep whatever hydrated tracks were included
      }
    }

    return stubs
      .map((t) => byId.get(t.id))
      .filter((t): t is ScRawTrack => Boolean(t?.title));
  }

  async search(query: string): Promise<SearchResults> {
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        query: trimmed,
        source: 'soundcloud',
        songs: [],
        videos: [],
        albums: [],
        artists: [],
        playlists: [],
      };
    }

    if (isSoundCloudUrl(trimmed)) {
      const resolved = await this.resolveUrl(trimmed);
      return {
        query: trimmed,
        source: 'soundcloud',
        topResult: resolved.tracks[0],
        songs: resolved.tracks,
        videos: [],
        albums: [],
        artists: [],
        playlists: [],
      };
    }

    const [trackRes, playlistRes, userRes] = await Promise.all([
      this.apiGet<{ collection?: ScRawTrack[] }>('/search/tracks', { q: trimmed, limit: 25 }).catch(
        () => ({ collection: [] })
      ),
      this.apiGet<{ collection?: ScRawPlaylist[] }>('/search/playlists', {
        q: trimmed,
        limit: 12,
      }).catch(() => ({ collection: [] })),
      this.apiGet<{ collection?: ScRawUser[] }>('/search/users', { q: trimmed, limit: 10 }).catch(
        () => ({ collection: [] })
      ),
    ]);

    // Prefer full playable tracks over 30s Go+ SNIP previews
    const sortedRawTracks = [...(trackRes.collection ?? [])].sort((a, b) => {
      const aSnip = a.policy === 'SNIP' ? 1 : 0;
      const bSnip = b.policy === 'SNIP' ? 1 : 0;
      return aSnip - bSnip;
    });

    const songs: Track[] = [];
    const seenIds = new Set<string>();
    for (const raw of sortedRawTracks) {
      const mapped = this.mapTrack(raw);
      if (mapped && !seenIds.has(mapped.id)) {
        seenIds.add(mapped.id);
        songs.push(mapped);
      }
    }

    const albums: AlbumSummary[] = [];
    const playlists: RemotePlaylistSummary[] = [];
    for (const rawPl of playlistRes.collection ?? []) {
      const alb = this.mapPlaylistToAlbum(rawPl);
      if (alb) albums.push(alb);
      const pl = this.mapPlaylistSummary(rawPl);
      if (pl) playlists.push(pl);
    }

    const artists = (userRes.collection ?? [])
      .map((u) => this.mapUserToArtist(u))
      .filter((a): a is ArtistSummary => Boolean(a));

    return {
      query: trimmed,
      source: 'soundcloud',
      topResult: songs[0],
      songs,
      videos: [],
      albums,
      artists,
      playlists,
    };
  }

  async getTrendingTracks(limit = 12): Promise<Track[]> {
    try {
      const data = await this.apiGet<{ collection?: Array<{ track?: ScRawTrack }> }>('/charts', {
        kind: 'top',
        genre: 'soundcloud:genres:all-music',
        limit,
      });
      return (data.collection ?? [])
        .filter((item) => item?.track && item.track.policy !== 'SNIP')
        .map((item) => this.mapTrack(item.track!))
        .filter((t): t is Track => Boolean(t));
    } catch {
      return [];
    }
  }

  async getPlaylist(id: string): Promise<RemotePlaylistDetail> {
    const numericId = extractSoundCloudNumericId(id);
    const raw = await this.apiGet<ScRawPlaylist>(`/playlists/${numericId}`);
    const hydrated = await this.hydrateStubTracks(raw.tracks ?? []);
    const tracks = hydrated
      .map((t) => this.mapTrack(t))
      .filter((t): t is Track => Boolean(t));

    return {
      id,
      title: raw.title?.trim() || 'SoundCloud Playlist',
      subtitle: raw.user?.username
        ? `SoundCloud • ${raw.user.username}`
        : 'SoundCloud',
      thumbnailUrl:
        upgradeArtwork(raw.artwork_url) ||
        tracks[0]?.thumbnailUrl ||
        upgradeArtwork(raw.user?.avatar_url),
      tracks,
    };
  }

  async getAlbum(id: string): Promise<AlbumDetail> {
    const detail = await this.getPlaylist(id);
    return {
      id,
      title: detail.title,
      artist: detail.subtitle?.replace(/^SoundCloud •\s*/, '') || 'SoundCloud',
      thumbnailUrl: detail.thumbnailUrl,
      tracks: detail.tracks,
    };
  }

  async getArtist(id: string): Promise<ArtistDetail> {
    const numericId = extractSoundCloudNumericId(id);
    const [user, tracksData, setsData] = await Promise.all([
      this.apiGet<ScRawUser>(`/users/${numericId}`),
      this.apiGet<{ collection?: ScRawTrack[] }>(`/users/${numericId}/tracks`, { limit: 25 }).catch(
        () => ({ collection: [] })
      ),
      this.apiGet<{ collection?: ScRawPlaylist[] }>(`/users/${numericId}/playlists`, {
        limit: 15,
      }).catch(() => ({ collection: [] })),
    ]);

    const topSongs = (tracksData.collection ?? [])
      .map((t) => this.mapTrack(t))
      .filter((t): t is Track => Boolean(t));
    const albums: AlbumSummary[] = [];
    const singles: AlbumSummary[] = [];
    for (const pl of setsData.collection ?? []) {
      const mapped = this.mapPlaylistToAlbum(pl);
      if (!mapped) continue;
      if (pl.is_album) albums.push(mapped);
      else singles.push(mapped);
    }

    return {
      id,
      name: (user.full_name || user.username || 'SoundCloud Artist').trim(),
      description: user.description?.trim() || undefined,
      thumbnailUrl: upgradeArtwork(user.avatar_url) || topSongs[0]?.thumbnailUrl || '',
      subscribers:
        typeof user.followers_count === 'number'
          ? `${user.followers_count.toLocaleString()} followers`
          : undefined,
      topSongs,
      albums,
      singles,
      related: [],
    };
  }

  async getUpNext(trackId: string): Promise<Track[]> {
    const numericId = extractSoundCloudNumericId(trackId);
    const data = await this.apiGet<{ collection?: ScRawTrack[] }>(`/tracks/${numericId}/related`, {
      limit: 15,
    }).catch(() => ({ collection: [] }));
    return (data.collection ?? [])
      .filter((t) => t.policy !== 'SNIP')
      .map((t) => this.mapTrack(t))
      .filter((t): t is Track => Boolean(t));
  }

  async resolveUrl(rawUrl: string): Promise<ImportPlaylistResult> {
    const resolved = await this.apiGet<ScRawTrack & ScRawPlaylist & ScRawUser & { kind?: string }>(
      '/resolve',
      { url: rawUrl.trim() }
    );

    if (resolved.kind === 'track') {
      const mapped = this.mapTrack(resolved);
      if (!mapped) throw new Error('Could not read SoundCloud track.');
      return {
        title: `${mapped.title} — ${mapped.artist}`,
        tracks: [mapped],
      };
    }

    if (resolved.kind === 'playlist' || Array.isArray(resolved.tracks)) {
      const hydrated = await this.hydrateStubTracks(resolved.tracks ?? []);
      const tracks = hydrated
        .map((t) => this.mapTrack(t))
        .filter((t): t is Track => Boolean(t));
      return {
        title: resolved.title?.trim() || 'SoundCloud Playlist',
        tracks,
      };
    }

    if (resolved.kind === 'user' && resolved.id) {
      const artist = await this.getArtist(`sc_user_${resolved.id}`);
      return {
        title: `${artist.name} (SoundCloud)`,
        tracks: artist.topSongs,
      };
    }

    throw new Error('Unsupported SoundCloud link. Paste a track, set/playlist, or artist URL.');
  }

  invalidateStream(trackId: string): void {
    this.streamCache.delete(trackId);
  }

  private async assembleHlsFile(
    numericId: string,
    m3u8Url: string,
    mimeType: string
  ): Promise<{ filePath: string; fileSize: number }> {
    const ext = mimeType.includes('mp4') ? 'm4a' : 'mp3';
    await fsp.mkdir(this.hlsCacheDir, { recursive: true });
    const outPath = path.join(this.hlsCacheDir, `sc_${numericId}.${ext}`);

    if (fs.existsSync(outPath)) {
      const stat = await fsp.stat(outPath);
      if (stat.size > 4096) {
        return { filePath: outPath, fileSize: stat.size };
      }
    }

    const m3u8Res = await fetch(m3u8Url, {
      headers: { 'User-Agent': SC_USER_AGENT },
      signal: AbortSignal.timeout(10000),
    });
    if (!m3u8Res.ok) {
      throw new Error(`SoundCloud HLS playlist failed (${m3u8Res.status})`);
    }
    const playlistText = await m3u8Res.text();

    const partUrls: string[] = [];
    const mapMatch = playlistText.match(/#EXT-X-MAP:URI="([^"]+)"/);
    if (mapMatch?.[1]) {
      partUrls.push(new URL(mapMatch[1], m3u8Url).toString());
    }
    for (const line of playlistText.split(/\r?\n/)) {
      const clean = line.trim();
      if (!clean || clean.startsWith('#')) continue;
      partUrls.push(new URL(clean, m3u8Url).toString());
    }

    if (partUrls.length === 0) {
      throw new Error('SoundCloud HLS playlist contained no audio segments.');
    }

    const buffers: Buffer[] = new Array(partUrls.length);
    const CONCURRENCY = 8;
    for (let i = 0; i < partUrls.length; i += CONCURRENCY) {
      const batch = partUrls.slice(i, i + CONCURRENCY);
      const batchBufs = await Promise.all(
        batch.map(async (segUrl) => {
          const r = await fetch(segUrl, {
            headers: { 'User-Agent': SC_USER_AGENT },
            signal: AbortSignal.timeout(15000),
          });
          if (!r.ok) {
            throw new Error(`Segment fetch failed (${r.status})`);
          }
          return Buffer.from(await r.arrayBuffer());
        })
      );
      batchBufs.forEach((b, offset) => {
        buffers[i + offset] = b;
      });
    }

    const combined = Buffer.concat(buffers);
    const tmpPath = `${outPath}.${Date.now()}.tmp`;
    await fsp.writeFile(tmpPath, combined);
    await fsp.rename(tmpPath, outPath);
    return { filePath: outPath, fileSize: combined.length };
  }

  async resolveTrackStream(trackId: string, forceRefresh = false): Promise<StreamData> {
    if (!forceRefresh) {
      const cached = this.streamCache.get(trackId);
      if (cached && cached.expiresAt > Date.now()) {
        if (!cached.localFilePath || fs.existsSync(cached.localFilePath)) {
          return cached;
        }
      }
    }

    const numericId = extractSoundCloudNumericId(trackId);
    const track = await this.apiGet<ScRawTrack>(`/tracks/${numericId}`);
    const transcodings = track.media?.transcodings ?? [];
    if (transcodings.length === 0) {
      throw new Error('This SoundCloud track has no streamable audio formats.');
    }

    const ranked = [...transcodings].sort((a, b) => {
      const score = (t: ScTranscoding) => {
        let s = 0;
        if (!t.snipped) s += 100;
        if (t.format?.protocol === 'progressive') s += 40;
        if (t.format?.mime_type?.includes('mpeg')) s += 20;
        if (t.format?.mime_type?.includes('mp4')) s += 15;
        return -s;
      };
      return score(a) - score(b);
    });

    const cid = await this.getClientId();
    let lastErr: unknown;

    for (const tc of ranked) {
      try {
        const sep = tc.url.includes('?') ? '&' : '?';
        const trRes = await fetch(
          `${tc.url}${sep}client_id=${encodeURIComponent(cid)}&track_authorization=${encodeURIComponent(
            track.track_authorization || ''
          )}`,
          {
            headers: { 'User-Agent': SC_USER_AGENT },
            signal: AbortSignal.timeout(10000),
          }
        );
        if (!trRes.ok) {
          throw new Error(`Transcoding endpoint returned ${trRes.status}`);
        }
        const trJson = (await trRes.json()) as { url?: string };
        if (!trJson.url) continue;

        const cleanMime = tc.format?.mime_type?.split(';')[0]?.trim() || 'audio/mpeg';

        if (tc.format?.protocol === 'progressive') {
          const streamData: StreamData = {
            url: trJson.url,
            mimeType: cleanMime === 'audio/mpegurl' ? 'audio/mpeg' : cleanMime,
            expiresAt: Date.now() + STREAM_TTL_MS,
          };
          this.streamCache.set(trackId, streamData);
          return streamData;
        }

        // Assemble HLS chunks into seekable cached file
        const finalMime = cleanMime.includes('mp4') ? 'audio/mp4' : 'audio/mpeg';
        const { filePath, fileSize } = await this.assembleHlsFile(numericId, trJson.url, finalMime);
        const streamData: StreamData = {
          url: pathToFileURL(filePath).href,
          localFilePath: filePath,
          mimeType: finalMime,
          contentLength: fileSize,
          expiresAt: Date.now() + STREAM_TTL_MS,
        };
        this.streamCache.set(trackId, streamData);
        return streamData;
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr instanceof Error
      ? lastErr
      : new Error(`Failed to resolve SoundCloud stream for ${trackId}`);
  }
}
