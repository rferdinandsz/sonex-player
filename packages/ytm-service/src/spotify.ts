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
  type SpotifyConnectionStatus,
  type SpotifySyncResult,
  type Track,
} from '@player/core';

const SPOTIFY_API = 'https://api.spotify.com/v1';
const SPOTIFY_PATHFINDER_API = 'https://api-partner.spotify.com/pathfinder/v2/query';
const SPOTIFY_WEB_PLAYER_CLIENT_ID = 'd8a5ed958d274c2e8ee717e6a4b0971d';
const SPOTIFY_WEB_PLAYER_DEFAULT_VERSION = '1.2.52.442.g04d79557';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

type PathfinderOp =
  | 'profileAttributes'
  | 'libraryV3'
  | 'fetchLibraryTracks'
  | 'fetchPlaylist'
  | 'searchDesktop';

const DEFAULT_PATHFINDER_HASHES: Record<PathfinderOp, string> = {
  profileAttributes: '08ffb4730af3746e04a8301396f20875dbbce10c75243803091a9274eacc8ac0',
  libraryV3: '83c39c86ce0bd2f045ba068154ef1bf7a75483951fa1c7f1bf28a77b9540f38c',
  fetchLibraryTracks: '087278b20b743578a6262c2b0b4bcd20d879c503cc359a2285baf083ef944240',
  fetchPlaylist: '9d10e82a075b6d371a5a8161fc8b1b802ca55971d52bb79d127a0251a432c57e',
  searchDesktop: 'dd4baf2c2759133c5422531bda654eadd8363589991778e0496abb8b9d9a40bc',
};

export interface SpotifyTrackMeta {
  id: string;
  spotifyId: string;
  title: string;
  artist: string;
  album?: string;
  durationSeconds?: number;
  thumbnailUrl?: string;
}

export interface SpotifyStoredSession {
  accessToken?: string;
  accessTokenExpiresAt?: number;
  clientToken?: string;
  clientTokenExpiresAt?: number;
  appVersion?: string;
  spDcCookie?: string;
  clientId?: string;
  clientSecret?: string;
  accountName?: string;
  accountHandle?: string;
  avatarUrl?: string;
  likedCount?: number;
  playlistCount?: number;
  lastSyncedAt?: number;
  method?: 'browser' | 'credentials';
}

export function isSpotifyTrackId(id: string): boolean {
  return /^sp_[A-Za-z0-9]{10,40}$/.test(id);
}

export function extractSpotifyId(id: string): string {
  return id.replace(/^sp_(?:pl_|album_|artist_)?/, '');
}

export function parseSpotifyResourceUrl(
  rawUrl: string
): { type: 'track' | 'album' | 'playlist' | 'artist'; id: string } | null {
  const trimmed = rawUrl.trim();
  const uriMatch = trimmed.match(/^spotify:(track|album|playlist|artist):([A-Za-z0-9]+)$/i);
  if (uriMatch) {
    return {
      type: uriMatch[1].toLowerCase() as 'track' | 'album' | 'playlist' | 'artist',
      id: uriMatch[2],
    };
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host.includes('spotify.com')) return null;
    const parts = parsed.pathname.split('/').filter(Boolean);
    // Support optional /intl-xx prefix
    const cleanParts = parts[0]?.startsWith('intl-') ? parts.slice(1) : parts;
    const type = cleanParts[0]?.toLowerCase();
    const id = cleanParts[1];
    if ((type === 'track' || type === 'album' || type === 'playlist' || type === 'artist') && id) {
      return { type, id };
    }
    return null;
  } catch {
    return null;
  }
}

export function isSpotifyUrl(rawUrl: string): boolean {
  return parseSpotifyResourceUrl(rawUrl) !== null;
}

interface SpotifyApiTrack {
  id: string;
  name: string;
  duration_ms?: number;
  artists?: Array<{ id?: string; name?: string }>;
  album?: {
    id?: string;
    name?: string;
    images?: Array<{ url?: string }>;
  };
}

interface SpotifyEmbedTrack {
  uri?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
}

export interface SpotifyServiceOptions {
  clientId?: string;
  clientSecret?: string;
  platformApiUrl?: string;
}

export class SpotifyService {
  private session: SpotifyStoredSession = {};
  private ccAccessToken = '';
  private ccExpiresAt = 0;
  private pathfinderHashes: Record<PathfinderOp, string> = { ...DEFAULT_PATHFINDER_HASHES };
  private pathfinderHashesExpiresAt = 0;
  private trackMetaCache = new Map<string, SpotifyTrackMeta>();
  private searchCache = new Map<string, { data: SearchResults; expiresAt: number }>();
  private searchInFlight = new Map<string, Promise<SearchResults>>();
  private playlistCache = new Map<string, { data: RemotePlaylistDetail; expiresAt: number }>();
  private rateLimitedUntil = 0;
  private serverClientId?: string;
  private serverClientSecret?: string;
  private platformApiUrl?: string;

  private assertNotRateLimited(): void {
    const remainingMs = this.rateLimitedUntil - Date.now();
    if (remainingMs > 0) {
      const secs = Math.max(1, Math.ceil(remainingMs / 1000));
      throw new Error(
        `Spotify is temporarily rate-limiting requests (429). Please wait ${secs}s and try again.`
      );
    }
  }

  private recordRateLimit(res: Response): Error {
    const rawRetry = Number(res.headers.get('retry-after') ?? '');
    const waitSec =
      Number.isFinite(rawRetry) && rawRetry > 0 ? Math.min(300, Math.ceil(rawRetry)) : 30;
    this.rateLimitedUntil = Date.now() + waitSec * 1000;
    return new Error(
      `Spotify is temporarily rate-limiting requests (429). Please wait ${waitSec}s and try again.`
    );
  }

  constructor(options: SpotifyServiceOptions = {}) {
    this.serverClientId = options.clientId?.trim() || undefined;
    this.serverClientSecret = options.clientSecret?.trim() || undefined;
    this.platformApiUrl = options.platformApiUrl?.trim().replace(/\/+$/, '') || undefined;
  }

  hasCatalogSearchConfigured(): boolean {
    const hasUser = Boolean(this.session.accessToken || this.session.spDcCookie);
    const hasServerCc = Boolean(this.serverClientId && this.serverClientSecret);
    const hasLocalCc = Boolean(this.session.clientId && this.session.clientSecret);
    return hasUser || hasServerCc || hasLocalCc;
  }

  getStoredSession(): SpotifyStoredSession {
    return { ...this.session };
  }

  restoreSession(saved: SpotifyStoredSession | null | undefined): void {
    if (!saved) {
      this.session = {};
      return;
    }
    this.session = { ...saved };
  }

  setBrowserSession(patch: {
    accessToken?: string;
    accessTokenExpiresAt?: number;
    clientToken?: string;
    clientTokenExpiresAt?: number;
    appVersion?: string;
    spDcCookie?: string;
    accountName?: string;
    accountHandle?: string;
    avatarUrl?: string;
  }): void {
    this.session = {
      ...this.session,
      ...patch,
      method: 'browser',
    };
  }

  async setClientCredentials(clientId: string, clientSecret: string): Promise<SpotifyConnectionStatus> {
    const cleanId = clientId.trim();
    const cleanSecret = clientSecret.trim();
    if (!cleanId || !cleanSecret) {
      throw new Error('Both Spotify Client ID and Client Secret are required.');
    }
    const token = await this.fetchClientCredentialsToken(cleanId, cleanSecret);
    this.session = {
      ...this.session,
      clientId: cleanId,
      clientSecret: cleanSecret,
      method: this.session.accessToken ? this.session.method : 'credentials',
      lastSyncedAt: Date.now(),
    };
    this.ccAccessToken = token;
    return this.getStatus();
  }

  clearSession(): void {
    this.session = {};
    this.ccAccessToken = '';
    this.ccExpiresAt = 0;
  }

  getStatus(): SpotifyConnectionStatus {
    const hasUser = Boolean(this.session.accessToken || this.session.spDcCookie);
    const hasServerCc = Boolean(this.serverClientId && this.serverClientSecret);
    const hasLocalCc = Boolean(this.session.clientId && this.session.clientSecret);
    return {
      connected: hasUser || hasLocalCc,
      hasSearchCredentials: hasUser || hasServerCc || hasLocalCc || Boolean(this.platformApiUrl),
      accountName: this.session.accountName,
      accountHandle: this.session.accountHandle,
      avatarUrl: this.session.avatarUrl,
      likedCount: this.session.likedCount,
      playlistCount: this.session.playlistCount,
      lastSyncedAt: this.session.lastSyncedAt,
      method: this.session.method,
    };
  }

  registerTrackMeta(track: Track): void {
    if (!isSpotifyTrackId(track.id)) return;
    this.trackMetaCache.set(track.id, {
      id: track.id,
      spotifyId: extractSpotifyId(track.id),
      title: track.title,
      artist: track.artist,
      album: track.album,
      durationSeconds: track.durationSeconds,
      thumbnailUrl: track.thumbnailUrl,
    });
  }

  private async fetchClientCredentialsToken(clientId: string, clientSecret: string): Promise<string> {
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error('Invalid Spotify Client ID or Client Secret.');
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) {
      throw new Error('Spotify did not return an access token.');
    }
    this.ccAccessToken = data.access_token;
    this.ccExpiresAt = Date.now() + ((data.expires_in ?? 3600) - 60) * 1000;
    return data.access_token;
  }

  private async getToken(requireUser = false): Promise<string | null> {
    if (
      this.session.accessToken &&
      (!this.session.accessTokenExpiresAt || Date.now() < this.session.accessTokenExpiresAt)
    ) {
      return this.session.accessToken;
    }
    if (requireUser) {
      return null;
    }
    if (this.ccAccessToken && Date.now() < this.ccExpiresAt) {
      return this.ccAccessToken;
    }
    const clientId = this.serverClientId || this.session.clientId;
    const clientSecret = this.serverClientSecret || this.session.clientSecret;
    if (clientId && clientSecret) {
      try {
        return await this.fetchClientCredentialsToken(clientId, clientSecret);
      } catch {
        return null;
      }
    }
    return null;
  }

  private async ensureClientToken(): Promise<string | null> {
    if (
      this.session.clientToken &&
      (!this.session.clientTokenExpiresAt || Date.now() < this.session.clientTokenExpiresAt)
    ) {
      return this.session.clientToken;
    }
    try {
      const res = await fetch('https://clienttoken.spotify.com/v1/clienttoken', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': USER_AGENT,
        },
        body: JSON.stringify({
          client_data: {
            client_version: this.session.appVersion || SPOTIFY_WEB_PLAYER_DEFAULT_VERSION,
            client_id: SPOTIFY_WEB_PLAYER_CLIENT_ID,
            js_sdk_data: {
              device_brand: 'unknown',
              device_model: 'unknown',
              os: 'windows',
              os_version: 'NT 10.0',
              device_id: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
              device_type: 'computer',
            },
          },
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return this.session.clientToken ?? null;
      const data = (await res.json()) as {
        granted_token?: { token?: string; expires_after_seconds?: number };
      };
      const granted = data.granted_token?.token;
      if (granted) {
        const ttl = ((data.granted_token?.expires_after_seconds ?? 1200) - 60) * 1000;
        this.session = {
          ...this.session,
          clientToken: granted,
          clientTokenExpiresAt: Date.now() + Math.max(60_000, ttl),
        };
        return granted;
      }
    } catch {
      // Ignore clienttoken fetch errors and fall back to existing header if any
    }
    return this.session.clientToken ?? null;
  }

  private async refreshPathfinderHashes(force = false): Promise<void> {
    if (!force && Date.now() < this.pathfinderHashesExpiresAt) return;
    try {
      const homeRes = await fetch('https://open.spotify.com/', {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(8000),
      });
      if (!homeRes.ok) return;
      const html = await homeRes.text();
      const scriptMatch = html.match(
        /https:\/\/open\.spotifycdn\.com\/cdn\/build\/web-player\/web-player\.[a-z0-9]+\.js/
      );
      if (!scriptMatch?.[0]) return;
      const jsRes = await fetch(scriptMatch[0], {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(12000),
      });
      if (!jsRes.ok) return;
      const js = await jsRes.text();
      const opRe =
        /"(profileAttributes|libraryV3|fetchLibraryTracks|fetchPlaylist)","query","([a-f0-9]{64})"/g;
      let m: RegExpExecArray | null;
      while ((m = opRe.exec(js)) !== null) {
        this.pathfinderHashes[m[1] as PathfinderOp] = m[2];
      }
      const routeIdx = js.indexOf('"xpui-routes-search"');
      if (routeIdx >= 0) {
        const prefixMatch = js.slice(Math.max(0, routeIdx - 30), routeIdx).match(/(\d+):"$/);
        const routeChunkId = prefixMatch?.[1];
        if (routeChunkId) {
          const chunkRe = new RegExp(`${routeChunkId}:"([a-f0-9]+)"`);
          const chunkHash = js.slice(routeIdx, routeIdx + 50000).match(chunkRe)?.[1];
          if (chunkHash) {
            const searchJsRes = await fetch(
              `https://open.spotifycdn.com/cdn/build/web-player/xpui-routes-search.${chunkHash}.js`,
              {
                headers: { 'User-Agent': USER_AGENT },
                signal: AbortSignal.timeout(10000),
              }
            ).catch(() => null);
            if (searchJsRes?.ok) {
              const sJs = await searchJsRes.text();
              const sdMatch = sJs.match(/"searchDesktop","query","([a-f0-9]{64})"/);
              if (sdMatch?.[1]) {
                this.pathfinderHashes.searchDesktop = sdMatch[1];
              }
            }
          }
        }
      }
      this.pathfinderHashesExpiresAt = Date.now() + 6 * 60 * 60 * 1000;
    } catch {
      // Keep default/known hashes
    }
  }

  private async pathfinderQuery<T>(
    operationName: PathfinderOp,
    variables: Record<string, unknown>,
    token: string,
    retried = false
  ): Promise<T> {
    this.assertNotRateLimited();
    if (this.pathfinderHashesExpiresAt === 0) {
      await this.refreshPathfinderHashes(false);
    }
    const clientToken = await this.ensureClientToken();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json;charset=UTF-8',
      Accept: 'application/json',
      'app-platform': 'WebPlayer',
      'spotify-app-version': this.session.appVersion || SPOTIFY_WEB_PLAYER_DEFAULT_VERSION,
      'User-Agent': USER_AGENT,
      Origin: 'https://open.spotify.com',
      Referer: 'https://open.spotify.com/',
    };
    if (clientToken) {
      headers['client-token'] = clientToken;
    }
    if (this.session.spDcCookie) {
      headers.Cookie = `sp_dc=${this.session.spDcCookie}`;
    }

    const res = await fetch(SPOTIFY_PATHFINDER_API, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        variables,
        operationName,
        extensions: {
          persistedQuery: {
            version: 1,
            sha256Hash: this.pathfinderHashes[operationName],
          },
        },
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (res.status === 429) {
      throw this.recordRateLimit(res);
    }

    const json = (await res.json().catch(() => ({}))) as {
      data?: T;
      errors?: Array<{ message?: string }>;
    };

    const errMsg = json.errors?.map((e) => e.message).filter(Boolean).join('; ') || '';
    if (!retried && errMsg.toLowerCase().includes('persistedquerynotfound')) {
      await this.refreshPathfinderHashes(true);
      return this.pathfinderQuery<T>(operationName, variables, token, true);
    }
    if (!res.ok || (json.errors && !json.data)) {
      throw new Error(`Spotify Pathfinder ${operationName} failed (${res.status}): ${errMsg}`);
    }
    return (json.data ?? {}) as T;
  }

  private mapPathfinderTrackNode(rawTrackData: any, uriHint?: string, fallbackCover = ''): Track | null {
    const uri: string = uriHint || rawTrackData?.uri || '';
    const spotifyId = extractSpotifyId(uri.replace(/^spotify:track:/, ''));
    const title: string = rawTrackData?.name?.trim?.() || '';
    if (!spotifyId || !title) return null;

    const artistItems: any[] =
      rawTrackData?.artists?.items ??
      (Array.isArray(rawTrackData?.artists) ? rawTrackData.artists : []);
    const artist =
      artistItems
        .map((a) => a?.profile?.name || a?.name)
        .filter(Boolean)
        .join(', ') || 'Spotify Artist';
    const firstArtistUri: string | undefined = artistItems[0]?.uri;
    const firstArtistId = firstArtistUri?.startsWith('spotify:artist:')
      ? `sp_artist_${firstArtistUri.slice('spotify:artist:'.length)}`
      : undefined;

    const albumObj = rawTrackData?.albumOfTrack;
    const albumUri: string | undefined = albumObj?.uri;
    const albumId = albumUri?.startsWith('spotify:album:')
      ? `sp_album_${albumUri.slice('spotify:album:'.length)}`
      : undefined;
    const thumb: string =
      albumObj?.coverArt?.sources?.[0]?.url ||
      albumObj?.images?.[0]?.url ||
      fallbackCover;
    const durMs: number =
      rawTrackData?.duration?.totalMilliseconds ??
      rawTrackData?.trackDuration?.totalMilliseconds ??
      0;
    const durSec = Math.max(0, Math.round(durMs / 1000));

    const track: Track = {
      id: `sp_${spotifyId}`,
      title,
      artist,
      artistId: firstArtistId,
      album: albumObj?.name?.trim?.() || undefined,
      albumId,
      durationSeconds: durSec || undefined,
      durationLabel: durSec > 0 ? formatTime(durSec) : undefined,
      thumbnailUrl: thumb,
      source: 'spotify',
    };
    this.registerTrackMeta(track);
    return track;
  }

  private async apiGet<T>(endpoint: string, token: string): Promise<T> {
    this.assertNotRateLimited();
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (this.session.clientToken) {
      headers['client-token'] = this.session.clientToken;
      headers['app-platform'] = 'WebPlayer';
    }
    const res = await fetch(`${SPOTIFY_API}${endpoint}`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 429) {
      throw this.recordRateLimit(res);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Spotify API failed (${res.status}): ${text.slice(0, 120)}`);
    }
    return (await res.json()) as T;
  }

  private mapApiTrack(raw: SpotifyApiTrack, fallbackCover = ''): Track | null {
    if (!raw?.id || !raw.name) return null;
    const durSec = Math.max(0, Math.round((raw.duration_ms || 0) / 1000));
    const artist =
      raw.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'Spotify Artist';
    const thumb = raw.album?.images?.[0]?.url || fallbackCover;
    const track: Track = {
      id: `sp_${raw.id}`,
      title: raw.name.trim(),
      artist,
      artistId: raw.artists?.[0]?.id ? `sp_artist_${raw.artists[0].id}` : undefined,
      album: raw.album?.name?.trim() || undefined,
      albumId: raw.album?.id ? `sp_album_${raw.album.id}` : undefined,
      durationSeconds: durSec || undefined,
      durationLabel: durSec > 0 ? formatTime(durSec) : undefined,
      thumbnailUrl: thumb,
      source: 'spotify',
    };
    this.registerTrackMeta(track);
    return track;
  }

  private async fetchOembedThumb(type: string, id: string): Promise<string> {
    try {
      const res = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${type}/${id}`)}`,
        {
          headers: { 'User-Agent': USER_AGENT },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!res.ok) return '';
      const data = (await res.json()) as { thumbnail_url?: string };
      return data.thumbnail_url || '';
    } catch {
      return '';
    }
  }

  private async fetchEmbedEntity(
    type: 'track' | 'album' | 'playlist' | 'artist',
    id: string
  ): Promise<{
    title: string;
    subtitle?: string;
    thumbnailUrl: string;
    tracks: Track[];
  }> {
    const [embedRes, oembedThumb] = await Promise.all([
      fetch(`https://open.spotify.com/embed/${type}/${id}`, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(10000),
      }),
      this.fetchOembedThumb(type, id),
    ]);

    if (!embedRes.ok) {
      throw new Error(`Could not load Spotify ${type} (${embedRes.status}). Make sure it is public.`);
    }

    const html = await embedRes.text();
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!match?.[1]) {
      throw new Error(`Unable to read Spotify ${type} metadata.`);
    }
    const nextData = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: string;
                title?: string;
                subtitle?: string;
                uri?: string;
                duration?: number;
                coverArt?: { sources?: Array<{ url?: string }> };
                artists?: Array<{ name?: string; uri?: string }>;
                trackList?: SpotifyEmbedTrack[];
              };
            };
          };
        };
      };
    };

    const entity = nextData?.props?.pageProps?.state?.data?.entity;
    if (!entity) {
      throw new Error(`Empty Spotify ${type} response.`);
    }

    const entityTitle = (entity.name || entity.title || 'Spotify').trim();
    const coverArt =
      oembedThumb || entity.coverArt?.sources?.[0]?.url || '';
    const subtitle = entity.subtitle?.trim();

    if (type === 'track') {
      const durSec = Math.max(0, Math.round((entity.duration || 0) / 1000));
      const artistName =
        entity.artists?.map((a) => a.name).filter(Boolean).join(', ') ||
        subtitle ||
        'Spotify Artist';
      const track: Track = {
        id: `sp_${id}`,
        title: entityTitle,
        artist: artistName,
        durationSeconds: durSec || undefined,
        durationLabel: durSec > 0 ? formatTime(durSec) : undefined,
        thumbnailUrl: coverArt,
        source: 'spotify',
      };
      this.registerTrackMeta(track);
      return {
        title: entityTitle,
        subtitle: artistName,
        thumbnailUrl: coverArt,
        tracks: [track],
      };
    }

    const tracks: Track[] = [];
    for (const item of entity.trackList ?? []) {
      const spId = item.uri?.split(':').pop();
      if (!spId || !item.title) continue;
      const durSec = Math.max(0, Math.round((item.duration || 0) / 1000));
      const artistName =
        item.subtitle?.replace(/\u00a0/g, ' ').trim() ||
        (type === 'artist' ? entityTitle : 'Spotify Artist');
      const track: Track = {
        id: `sp_${spId}`,
        title: item.title.trim(),
        artist: artistName,
        album: type === 'album' ? entityTitle : undefined,
        albumId: type === 'album' ? `sp_album_${id}` : undefined,
        durationSeconds: durSec || undefined,
        durationLabel: durSec > 0 ? formatTime(durSec) : undefined,
        thumbnailUrl: coverArt,
        source: 'spotify',
      };
      this.registerTrackMeta(track);
      tracks.push(track);
    }

    return {
      title: entityTitle,
      subtitle: subtitle || 'Spotify',
      thumbnailUrl: coverArt,
      tracks,
    };
  }

  async getTrackMeta(trackId: string): Promise<SpotifyTrackMeta> {
    const cached = this.trackMetaCache.get(trackId);
    if (cached) return cached;

    const spotifyId = extractSpotifyId(trackId);
    const token = await this.getToken(false);
    if (token) {
      try {
        const raw = await this.apiGet<SpotifyApiTrack>(`/tracks/${spotifyId}`, token);
        const mapped = this.mapApiTrack(raw);
        if (mapped) {
          return this.trackMetaCache.get(trackId)!;
        }
      } catch {
        // Fallback to public embed lookup
      }
    }

    const embedded = await this.fetchEmbedEntity('track', spotifyId);
    const tr = embedded.tracks[0];
    if (!tr) {
      throw new Error(`Could not resolve Spotify track ${spotifyId}`);
    }
    return this.trackMetaCache.get(trackId)!;
  }

  async resolveUrl(rawUrl: string): Promise<ImportPlaylistResult> {
    const parsed = parseSpotifyResourceUrl(rawUrl);
    if (!parsed) {
      throw new Error('Invalid Spotify URL. Paste a track, album, playlist, or artist link.');
    }

    if (parsed.type === 'playlist') {
      const detail = await this.getPlaylist(`sp_pl_${parsed.id}`);
      return { title: detail.title, tracks: detail.tracks };
    }
    if (parsed.type === 'album') {
      const detail = await this.getAlbum(`sp_album_${parsed.id}`);
      return { title: detail.title, tracks: detail.tracks };
    }
    if (parsed.type === 'artist') {
      const detail = await this.getArtist(`sp_artist_${parsed.id}`);
      return { title: `${detail.name} — Top Tracks`, tracks: detail.topSongs };
    }

    const meta = await this.fetchEmbedEntity('track', parsed.id);
    return {
      title: meta.title,
      tracks: meta.tracks,
    };
  }

  async getPlaylist(id: string): Promise<RemotePlaylistDetail> {
    const spotifyId = extractSpotifyId(id);
    const cachedPl = this.playlistCache.get(spotifyId);
    if (cachedPl && Date.now() < cachedPl.expiresAt) {
      return cachedPl.data;
    }

    const cacheAndReturn = (detail: RemotePlaylistDetail): RemotePlaylistDetail => {
      this.playlistCache.set(spotifyId, {
        data: detail,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      return detail;
    };

    const token = await this.getToken(false);
    if (token) {
      // Browser tokens hit api-partner Pathfinder directly first so we don't burn strict v1 REST quotas
      if (this.session.method === 'browser') {
        try {
          const pf = await this.pathfinderQuery<{ playlistV2?: any }>(
            'fetchPlaylist',
            {
              uri: `spotify:playlist:${spotifyId}`,
              offset: 0,
              limit: 100,
              enableWatchFeedEntrypoint: false,
              includeEpisodeContentRatingsV2: false,
            },
            token
          );
          const pl = pf.playlistV2;
          if (pl && pl.__typename === 'Playlist') {
            const thumb = pl.images?.items?.[0]?.sources?.[0]?.url || '';
            const tracks: Track[] = [];
            for (const row of (pl.content?.items ?? []) as any[]) {
              const rawTrack = row?.itemV2?.data;
              if (!rawTrack || rawTrack.__typename !== 'Track') continue;
              const tr = this.mapPathfinderTrackNode(rawTrack, rawTrack.uri, thumb);
              if (tr) tracks.push(tr);
            }
            const ownerName = pl.ownerV2?.data?.name;
            return cacheAndReturn({
              id,
              title: pl.name || 'Spotify Playlist',
              subtitle: ownerName ? `Spotify • ${ownerName}` : 'Spotify',
              thumbnailUrl: thumb || tracks[0]?.thumbnailUrl || '',
              tracks,
            });
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('(429)')) {
            throw err;
          }
          // Fall through to REST / embed fallback
        }
      }

      try {
        const pl = await this.apiGet<{
          name?: string;
          description?: string;
          owner?: { display_name?: string };
          images?: Array<{ url?: string }>;
          tracks?: { items?: Array<{ track?: SpotifyApiTrack | null }> };
        }>(`/playlists/${spotifyId}`, token);
        const tracks = (pl.tracks?.items ?? [])
          .map((item) => (item.track ? this.mapApiTrack(item.track, pl.images?.[0]?.url || '') : null))
          .filter((t): t is Track => Boolean(t));
        if (tracks.length > 0 || pl.name) {
          return cacheAndReturn({
            id,
            title: pl.name || 'Spotify Playlist',
            subtitle: pl.owner?.display_name ? `Spotify • ${pl.owner.display_name}` : 'Spotify',
            thumbnailUrl: pl.images?.[0]?.url || tracks[0]?.thumbnailUrl || '',
            tracks,
          });
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('(429)')) {
          throw err;
        }
        // Fallback to public embed resolver
      }
    }

    const embedded = await this.fetchEmbedEntity('playlist', spotifyId);
    return cacheAndReturn({
      id,
      title: embedded.title,
      subtitle: embedded.subtitle || 'Spotify Playlist',
      thumbnailUrl: embedded.thumbnailUrl,
      tracks: embedded.tracks,
    });
  }

  async getAlbum(id: string): Promise<AlbumDetail> {
    const spotifyId = extractSpotifyId(id);
    const token = await this.getToken(false);
    if (token) {
      try {
        const alb = await this.apiGet<{
          id: string;
          name: string;
          release_date?: string;
          artists?: Array<{ id?: string; name?: string }>;
          images?: Array<{ url?: string }>;
          tracks?: { items?: SpotifyApiTrack[] };
        }>(`/albums/${spotifyId}`, token);
        const cover = alb.images?.[0]?.url || '';
        const tracks = (alb.tracks?.items ?? [])
          .map((t) =>
            this.mapApiTrack(
              {
                ...t,
                album: { id: alb.id, name: alb.name, images: alb.images },
              },
              cover
            )
          )
          .filter((t): t is Track => Boolean(t));
        if (tracks.length > 0) {
          return {
            id,
            title: alb.name,
            artist: alb.artists?.map((a) => a.name).filter(Boolean).join(', ') || 'Spotify',
            artistId: alb.artists?.[0]?.id ? `sp_artist_${alb.artists[0].id}` : undefined,
            year: alb.release_date?.slice(0, 4),
            thumbnailUrl: cover,
            tracks,
          };
        }
      } catch {
        // Fallback to public embed resolver
      }
    }

    const embedded = await this.fetchEmbedEntity('album', spotifyId);
    return {
      id,
      title: embedded.title,
      artist: embedded.subtitle || 'Spotify Album',
      thumbnailUrl: embedded.thumbnailUrl,
      tracks: embedded.tracks,
    };
  }

  async getArtist(id: string): Promise<ArtistDetail> {
    const spotifyId = extractSpotifyId(id);
    const token = await this.getToken(false);
    if (token) {
      try {
        const [artist, topTracksData, albumsData] = await Promise.all([
          this.apiGet<{
            name: string;
            followers?: { total?: number };
            images?: Array<{ url?: string }>;
          }>(`/artists/${spotifyId}`, token),
          this.apiGet<{ tracks?: SpotifyApiTrack[] }>(
            `/artists/${spotifyId}/top-tracks?market=US`,
            token
          ).catch(() => ({ tracks: [] })),
          this.apiGet<{
            items?: Array<{
              id: string;
              name: string;
              album_type?: string;
              release_date?: string;
              images?: Array<{ url?: string }>;
            }>;
          }>(`/artists/${spotifyId}/albums?include_groups=album,single&limit=16`, token).catch(
            () => ({ items: [] })
          ),
        ]);
        const topSongs = (topTracksData.tracks ?? [])
          .map((t) => this.mapApiTrack(t))
          .filter((t): t is Track => Boolean(t));
        const albums: AlbumSummary[] = [];
        const singles: AlbumSummary[] = [];
        for (const a of albumsData.items ?? []) {
          const summary: AlbumSummary = {
            id: `sp_album_${a.id}`,
            title: a.name,
            artist: artist.name,
            artistId: id,
            year: a.release_date?.slice(0, 4),
            thumbnailUrl: a.images?.[0]?.url || '',
            type: a.album_type === 'single' ? 'Single' : 'Album',
          };
          if (a.album_type === 'single') singles.push(summary);
          else albums.push(summary);
        }
        return {
          id,
          name: artist.name,
          thumbnailUrl: artist.images?.[0]?.url || topSongs[0]?.thumbnailUrl || '',
          subscribers:
            typeof artist.followers?.total === 'number'
              ? `${artist.followers.total.toLocaleString()} followers`
              : undefined,
          topSongs,
          albums,
          singles,
          related: [],
        };
      } catch {
        // Fallback to public embed resolver
      }
    }

    const embedded = await this.fetchEmbedEntity('artist', spotifyId);
    return {
      id,
      name: embedded.title,
      thumbnailUrl: embedded.thumbnailUrl,
      topSongs: embedded.tracks,
      albums: [],
      singles: [],
      related: [],
    };
  }

  async search(query: string): Promise<SearchResults> {
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        query: trimmed,
        source: 'spotify',
        songs: [],
        videos: [],
        albums: [],
        artists: [],
        playlists: [],
      };
    }

    if (isSpotifyUrl(trimmed)) {
      const resolved = await this.resolveUrl(trimmed);
      return {
        query: trimmed,
        source: 'spotify',
        topResult: resolved.tracks[0],
        songs: resolved.tracks,
        videos: [],
        albums: [],
        artists: [],
        playlists: [],
      };
    }

    const cacheKey = trimmed.toLowerCase();
    const cachedSearch = this.searchCache.get(cacheKey);
    if (cachedSearch && Date.now() < cachedSearch.expiresAt) {
      return cachedSearch.data;
    }

    const inFlight = this.searchInFlight.get(cacheKey);
    if (inFlight) {
      return inFlight;
    }

    const runSearch = async (): Promise<SearchResults> => {
      const token = await this.getToken(false);
      if (!token) {
        if (this.platformApiUrl) {
          try {
            const remoteRes = await fetch(
              `${this.platformApiUrl}/api/spotify/search?q=${encodeURIComponent(trimmed)}`,
              { signal: AbortSignal.timeout(8000) }
            );
            if (remoteRes.ok) {
              const remoteData = (await remoteRes.json()) as SearchResults;
              if (!remoteData.requiresAuth) {
                for (const tr of remoteData.songs ?? []) {
                  this.registerTrackMeta(tr);
                }
                return remoteData;
              }
            }
          } catch {
            // Fall through to auth guidance when platform search is unreachable
          }
        }
        return {
          query: trimmed,
          source: 'spotify',
          requiresAuth: true,
          authMessage:
            'Connect your Spotify account in Settings → Spotify to search Spotify’s catalog — or paste any open.spotify.com track, album, or playlist URL directly in the search bar.',
          songs: [],
          videos: [],
          albums: [],
          artists: [],
          playlists: [],
        };
      }

      // When signed in via browser, query Web Player Pathfinder searchDesktop first (avoids /v1/search REST rate limits)
      if (this.session.method === 'browser') {
        try {
          const pf = await this.pathfinderQuery<{ searchV2?: any }>(
            'searchDesktop',
            {
              query: trimmed,
              limit: 18,
              offset: 0,
              numberOfTopResults: 5,
              includeArtistHasConcertsField: false,
              includeLocalConcertsField: false,
              includeAudiobooks: false,
              includeAuthors: false,
              includePreReleases: true,
              includeAlbumPreReleases: true,
              includeEpisodeContentRatingsV2: false,
            },
            token
          );
          const sv2 = pf.searchV2;
          if (sv2) {
            const songs: Track[] = [];
            for (const row of (sv2.tracksV2?.items ?? []) as any[]) {
              const rawTrack = row?.item?.data;
              if (!rawTrack || rawTrack.__typename !== 'Track') continue;
              const tr = this.mapPathfinderTrackNode(rawTrack, rawTrack.uri);
              if (tr) songs.push(tr);
            }

            const albums: AlbumSummary[] = [];
            for (const row of (sv2.albumsV2?.items ?? []) as any[]) {
              const d = row?.data;
              const uri: string = d?.uri || '';
              const aid = uri.match(/spotify:album:([A-Za-z0-9]+)/)?.[1];
              if (!aid || !d?.name) continue;
              const artistNames = (d.artists?.items ?? [])
                .map((x: any) => x?.profile?.name)
                .filter(Boolean)
                .join(', ');
              const firstArtistUri: string | undefined = d.artists?.items?.[0]?.uri;
              albums.push({
                id: `sp_album_${aid}`,
                title: d.name,
                artist: artistNames || 'Spotify',
                artistId: firstArtistUri?.startsWith('spotify:artist:')
                  ? `sp_artist_${firstArtistUri.slice('spotify:artist:'.length)}`
                  : undefined,
                year: d.date?.year ? String(d.date.year) : undefined,
                thumbnailUrl: d.coverArt?.sources?.[0]?.url || '',
                type: d.type === 'SINGLE' ? 'Single' : 'Album',
              });
            }

            const artists: ArtistSummary[] = [];
            for (const row of (sv2.artists?.items ?? []) as any[]) {
              const d = row?.data;
              const uri: string = d?.uri || '';
              const arid = uri.match(/spotify:artist:([A-Za-z0-9]+)/)?.[1];
              const name = d?.profile?.name;
              if (!arid || !name) continue;
              artists.push({
                id: `sp_artist_${arid}`,
                name,
                thumbnailUrl: d.visuals?.avatarImage?.sources?.[0]?.url || '',
              });
            }

            const playlists: RemotePlaylistSummary[] = [];
            for (const row of (sv2.playlists?.items ?? []) as any[]) {
              const d = row?.data;
              const uri: string = d?.uri || '';
              const pid = uri.match(/spotify:playlist:([A-Za-z0-9]+)/)?.[1];
              if (!pid || !d?.name) continue;
              const ownerName = d.ownerV2?.data?.name;
              playlists.push({
                id: `sp_pl_${pid}`,
                title: d.name,
                subtitle: ownerName ? `Spotify • ${ownerName}` : 'Spotify Playlist',
                thumbnailUrl: d.images?.items?.[0]?.sources?.[0]?.url || '',
              });
            }

            const pfResult: SearchResults = {
              query: trimmed,
              source: 'spotify',
              topResult: songs[0],
              songs,
              videos: [],
              albums,
              artists,
              playlists,
            };
            this.searchCache.set(cacheKey, {
              data: pfResult,
              expiresAt: Date.now() + 2 * 60 * 1000,
            });
            return pfResult;
          }
        } catch (err) {
          if (err instanceof Error && err.message.includes('(429)')) {
            throw err;
          }
          // Fall through to REST /v1/search if Pathfinder searchDesktop fails
        }
      }

      let data: {
        tracks?: { items?: SpotifyApiTrack[] };
        albums?: {
          items?: Array<{
            id: string;
            name: string;
            release_date?: string;
            album_type?: string;
            artists?: Array<{ id?: string; name?: string }>;
            images?: Array<{ url?: string }>;
          }>;
        };
        artists?: {
          items?: Array<{
            id: string;
            name: string;
            followers?: { total?: number };
            images?: Array<{ url?: string }>;
          }>;
        };
        playlists?: {
          items?: Array<{
            id: string;
            name: string;
            owner?: { display_name?: string };
            images?: Array<{ url?: string }>;
            tracks?: { total?: number };
          } | null>;
        };
      };

      try {
        data = await this.apiGet<typeof data>(
          `/search?q=${encodeURIComponent(trimmed)}&type=track,album,artist,playlist&limit=18`,
          token
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('(403)') || msg.includes('(401)')) {
          return {
            query: trimmed,
            source: 'spotify',
            requiresAuth: true,
            authMessage:
              'Connect your Spotify account in Settings → Spotify to search Spotify’s catalog — or paste any open.spotify.com track, album, or playlist URL directly in the search bar.',
            songs: [],
            videos: [],
            albums: [],
            artists: [],
            playlists: [],
          };
        }
        throw err;
      }

      const songs = (data.tracks?.items ?? [])
        .map((t) => this.mapApiTrack(t))
        .filter((t): t is Track => Boolean(t));

      const albums: AlbumSummary[] = (data.albums?.items ?? []).map((a) => ({
        id: `sp_album_${a.id}`,
        title: a.name,
        artist: a.artists?.map((x) => x.name).filter(Boolean).join(', ') || 'Spotify',
        artistId: a.artists?.[0]?.id ? `sp_artist_${a.artists[0].id}` : undefined,
        year: a.release_date?.slice(0, 4),
        thumbnailUrl: a.images?.[0]?.url || '',
        type: a.album_type === 'single' ? 'Single' : 'Album',
      }));

      const artists: ArtistSummary[] = (data.artists?.items ?? []).map((ar) => ({
        id: `sp_artist_${ar.id}`,
        name: ar.name,
        thumbnailUrl: ar.images?.[0]?.url || '',
        subscribers:
          typeof ar.followers?.total === 'number'
            ? `${ar.followers.total.toLocaleString()} followers`
            : undefined,
      }));

      const playlists: RemotePlaylistSummary[] = (data.playlists?.items ?? [])
        .filter((p): p is NonNullable<typeof p> => Boolean(p?.id && p?.name))
        .map((p) => ({
          id: `sp_pl_${p.id}`,
          title: p.name,
          subtitle: p.owner?.display_name
            ? `Spotify • ${p.owner.display_name}${p.tracks?.total ? ` (${p.tracks.total})` : ''}`
            : 'Spotify Playlist',
          thumbnailUrl: p.images?.[0]?.url || '',
        }));

      const result: SearchResults = {
        query: trimmed,
        source: 'spotify',
        topResult: songs[0],
        songs,
        videos: [],
        albums,
        artists,
        playlists,
      };
      this.searchCache.set(cacheKey, {
        data: result,
        expiresAt: Date.now() + 2 * 60 * 1000,
      });
      return result;
    };

    const promise = runSearch().finally(() => {
      this.searchInFlight.delete(cacheKey);
    });
    this.searchInFlight.set(cacheKey, promise);
    return promise;
  }

  async syncLibrary(): Promise<SpotifySyncResult> {
    const token = await this.getToken(true);
    if (!token) {
      throw new Error('Spotify browser session expired or not signed in yet. Click Connect Spotify again.');
    }

    let profileOk = false;
    let likedOk = false;
    let playlistsOk = false;

    let accountName = this.session.accountName;
    let accountHandle = this.session.accountHandle;
    let avatarUrl = this.session.avatarUrl;

    // 1. Fetch Profile (Pathfinder profileAttributes + REST /me fallback)
    try {
      const pfProfile = await this.pathfinderQuery<{
        me?: { profile?: { name?: string; username?: string; avatar?: { sources?: Array<{ url?: string }> } } };
      }>('profileAttributes', {}, token);
      const prof = pfProfile.me?.profile;
      if (prof && (prof.name || prof.username)) {
        profileOk = true;
        accountName = prof.name || prof.username || accountName;
        accountHandle = prof.username || accountHandle;
        avatarUrl = prof.avatar?.sources?.[0]?.url || avatarUrl;
      }
    } catch {
      // Fallback to REST /me below
    }

    if (!profileOk) {
      try {
        const me = await this.apiGet<{
          id?: string;
          display_name?: string;
          images?: Array<{ url?: string }>;
        }>('/me', token);
        if (me && (me.display_name || me.id)) {
          profileOk = true;
          accountName = me.display_name || me.id || accountName;
          accountHandle = me.id || accountHandle;
          avatarUrl = me.images?.[0]?.url || avatarUrl;
        }
      } catch {
        // Handled below if all library calls also fail
      }
    }

    // 2. Fetch Liked Songs (Pathfinder fetchLibraryTracks + REST /me/tracks fallback)
    const likedTracks: Track[] = [];
    const seenLiked = new Set<string>();
    const pushLiked = (t: Track | null) => {
      if (t && !seenLiked.has(t.id)) {
        seenLiked.add(t.id);
        likedTracks.push(t);
      }
    };

    try {
      for (let page = 0; page < 3; page++) {
        const offset = page * 100;
        const pfLib = await this.pathfinderQuery<{
          me?: {
            library?: {
              tracks?: {
                totalCount?: number;
                items?: Array<{
                  track?: { _uri?: string; data?: any };
                }>;
              };
            };
          };
        }>('fetchLibraryTracks', { offset, limit: 100 }, token);
        const tracksPage = pfLib.me?.library?.tracks;
        if (!tracksPage) break;
        likedOk = true;
        for (const item of tracksPage.items ?? []) {
          const data = item?.track?.data;
          if (!data || data.__typename !== 'Track') continue;
          pushLiked(this.mapPathfinderTrackNode(data, item?.track?._uri));
        }
        const totalCount = tracksPage.totalCount ?? 0;
        if ((tracksPage.items?.length ?? 0) === 0 || offset + 100 >= totalCount) break;
      }
    } catch {
      // Fallback to REST /me/tracks below
    }

    if (!likedOk) {
      try {
        const savedTracksRes = await this.apiGet<{
          items?: Array<{ track?: SpotifyApiTrack | null }>;
        }>('/me/tracks?limit=50', token);
        likedOk = true;
        for (const row of savedTracksRes.items ?? []) {
          if (row.track) pushLiked(this.mapApiTrack(row.track));
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('(429)')) {
          throw err;
        }
      }
    }

    // 3. Fetch Playlists (Pathfinder libraryV3 + REST /me/playlists fallback)
    const playlistSummaries: Array<{ id: string; title: string; thumbnailUrl: string }> = [];
    const seenPl = new Set<string>();

    try {
      const pfPl = await this.pathfinderQuery<{
        me?: {
          libraryV3?: {
            items?: Array<{
              item?: {
                __typename?: string;
                _uri?: string;
                data?: {
                  __typename?: string;
                  uri?: string;
                  name?: string;
                  images?: { items?: Array<{ sources?: Array<{ url?: string }> }> };
                };
              };
            }>;
          };
        };
      }>(
        'libraryV3',
        {
          filters: ['Playlists'],
          order: null,
          textFilter: null,
          features: [],
          limit: 50,
          offset: 0,
          flatten: true,
          expandedFolders: [],
          folderUri: null,
          includeFoldersWhenFlattening: true,
        },
        token
      );
      if (pfPl.me?.libraryV3) {
        playlistsOk = true;
        for (const entry of pfPl.me.libraryV3.items ?? []) {
          const d = entry?.item?.data;
          if (!d || d.__typename !== 'Playlist') continue;
          const uri = d.uri || entry?.item?._uri || '';
          const match = uri.match(/spotify:playlist:([A-Za-z0-9]+)/);
          const pid = match?.[1];
          if (!pid || seenPl.has(pid)) continue;
          seenPl.add(pid);
          playlistSummaries.push({
            id: pid,
            title: d.name || 'Spotify Playlist',
            thumbnailUrl: d.images?.items?.[0]?.sources?.[0]?.url || '',
          });
        }
      }
    } catch {
      // Fallback to REST /me/playlists below
    }

    if (!playlistsOk) {
      try {
        const playlistsRes = await this.apiGet<{
          items?: Array<{
            id: string;
            name: string;
            owner?: { display_name?: string };
            images?: Array<{ url?: string }>;
          }>;
        }>('/me/playlists?limit=25', token);
        playlistsOk = true;
        for (const pl of playlistsRes.items ?? []) {
          if (!pl?.id || seenPl.has(pl.id)) continue;
          seenPl.add(pl.id);
          playlistSummaries.push({
            id: pl.id,
            title: pl.name || 'Spotify Playlist',
            thumbnailUrl: pl.images?.[0]?.url || '',
          });
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('(429)')) {
          throw err;
        }
      }
    }

    if (!profileOk && !likedOk && !playlistsOk) {
      this.assertNotRateLimited();
      throw new Error(
        'Could not read your Spotify library — click Disconnect and sign in again via Connect Spotify.'
      );
    }

    const playlists: RemotePlaylistDetail[] = [];
    const targetPlaylists = playlistSummaries.slice(0, 10);
    for (let i = 0; i < targetPlaylists.length; i++) {
      const pl = targetPlaylists[i];
      if (i > 0) {
        await new Promise((r) => setTimeout(r, 220));
      }
      try {
        const detail = await this.getPlaylist(`sp_pl_${pl.id}`);
        playlists.push({
          ...detail,
          title: pl.title || detail.title,
          thumbnailUrl: pl.thumbnailUrl || detail.thumbnailUrl,
        });
      } catch (err) {
        if (err instanceof Error && err.message.includes('(429)')) {
          break;
        }
        // Skip inaccessible playlist
      }
    }

    this.session = {
      ...this.session,
      accountName: accountName || 'Spotify Listener',
      accountHandle,
      avatarUrl,
      likedCount: likedTracks.length,
      playlistCount: playlists.length,
      lastSyncedAt: Date.now(),
    };

    return {
      status: this.getStatus(),
      likedTracks,
      playlists,
    };
  }
}
