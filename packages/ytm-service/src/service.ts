import vm from 'node:vm';
import { Innertube, Log, Platform, UniversalCache } from 'youtubei.js';
import {
  APP_CONFIG,
  parseLrcLyrics,
  type AlbumDetail,
  type AlbumSummary,
  type ArtistDetail,
  type ArtistSummary,
  type HomeSection,
  type ImportPlaylistResult,
  type LyricsResult,
  type RemotePlaylistDetail,
  type RemotePlaylistSummary,
  type SearchResults,
  type SearchSource,
  type StreamData,
  type Track,
} from '@player/core';
import {
  mapPlaylistPanelItemToTrack,
  mapResponsiveItemToAlbum,
  mapResponsiveItemToArtist,
  mapResponsiveItemToTrack,
  mapTwoRowItemToAlbum,
  mapTwoRowItemToArtist,
  mapTwoRowItemToPlaylist,
  mapTwoRowItemToTrack,
  pickBestThumbnail,
} from './mappers.js';
import {
  isSoundCloudTrackId,
  isSoundCloudUrl,
  SoundCloudService,
} from './soundcloud.js';
import {
  isSpotifyTrackId,
  isSpotifyUrl,
  SpotifyService,
  type SpotifyServiceOptions,
} from './spotify.js';

Log.setLevel(Log.Level.ERROR);
Platform.shim.eval = (data, env) =>
  vm.runInNewContext(`(function(){${data.output}})()`, { ...env });

export interface YtmServiceOptions {
  cacheDir?: string;
  location?: string;
  spotify?: SpotifyServiceOptions;
}

const STREAM_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours

export function normalizeCookieOrder(cookieHeader: string): string {
  const parts = cookieHeader
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p.includes('='));
  if (parts.length === 0) return '';
  // Work around youtubei.js getCookie regex `(^|s?)SAPISID=` expecting index 0
  const sapisidIdx = parts.findIndex((p) => p.startsWith('SAPISID='));
  if (sapisidIdx > 0) {
    const [sap] = parts.splice(sapisidIdx, 1);
    parts.unshift(sap);
  }
  return parts.join('; ');
}

export function parseCookiesInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Support Cookie-Editor JSON export arrays
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as Array<{ domain?: string; name?: string; value?: string }>;
      if (Array.isArray(arr)) {
        // Put .google.com first so .youtube.com overwrites shared cookie names cleanly
        const sorted = [...arr].sort((a, b) => {
          const ay = (a?.domain || '').toLowerCase().includes('youtube.com') ? 1 : 0;
          const by = (b?.domain || '').toLowerCase().includes('youtube.com') ? 1 : 0;
          return ay - by;
        });
        const pairs = new Map<string, string>();
        for (const item of sorted) {
          if (!item?.name || item.value === undefined) continue;
          const domain = (item.domain || '').toLowerCase();
          if (domain && !domain.includes('youtube.com') && !domain.includes('google.com')) continue;
          pairs.set(item.name, String(item.value));
        }
        return normalizeCookieOrder(
          Array.from(pairs.entries())
            .map(([k, v]) => `${k}=${v}`)
            .join('; ')
        );
      }
    } catch {
      // Fall through to line parsing
    }
  }

  // Netscape cookies.txt or raw "KEY=VAL; ..." cookie header
  const lines = trimmed.split(/\r?\n/);
  const googlePairs = new Map<string, string>();
  const youtubePairs = new Map<string, string>();
  let netscapeCount = 0;

  for (const line of lines) {
    const clean = line.trim();
    if (!clean) continue;
    const normalized = clean.startsWith('#HttpOnly_') ? clean.slice('#HttpOnly_'.length) : clean;
    if (normalized.startsWith('#')) continue;
    const cols = normalized.split('\t');
    if (cols.length >= 7) {
      netscapeCount += 1;
      const domain = (cols[0] || '').toLowerCase();
      if (!domain.includes('youtube.com') && !domain.includes('google.com')) continue;
      const name = cols[5]?.trim();
      const val = cols.slice(6).join('\t').trim();
      if (name) {
        if (domain.includes('youtube.com')) youtubePairs.set(name, val);
        else googlePairs.set(name, val);
      }
    }
  }

  if (netscapeCount > 0) {
    const merged = new Map<string, string>([...googlePairs.entries(), ...youtubePairs.entries()]);
    return normalizeCookieOrder(
      Array.from(merged.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ')
    );
  }

  // Fallback: single-line HTTP Cookie header
  return normalizeCookieOrder(trimmed);
}

export class YtmService {
  private ytPromise: Promise<Innertube> | null = null;
  private streamCache = new Map<string, StreamData>();
  private spotifyToVideoId = new Map<string, string>();
  private trendingCache: { items: string[]; expiresAt: number } | null = null;
  private readonly options: YtmServiceOptions;
  private cookieHeader = '';
  readonly soundcloud: SoundCloudService;
  readonly spotify: SpotifyService;

  constructor(options: YtmServiceOptions = {}) {
    this.options = options;
    this.soundcloud = new SoundCloudService(options.cacheDir);
    this.spotify = new SpotifyService(options.spotify);
  }

  setCookie(cookie: string): void {
    const next = normalizeCookieOrder(cookie);
    if (next === this.cookieHeader) return;
    this.cookieHeader = next;
    this.ytPromise = null;
  }

  hasCookie(): boolean {
    return Boolean(this.cookieHeader);
  }

  private async getClient(): Promise<Innertube> {
    if (!this.ytPromise) {
      this.ytPromise = Innertube.create({
        lang: 'en',
        location: this.options.location ?? APP_CONFIG.defaultRegion,
        cache: new UniversalCache(false),
        cookie: this.cookieHeader || undefined,
      }).catch((err) => {
        this.ytPromise = null;
        throw err;
      });
    }
    return this.ytPromise;
  }

  async getHomeFeed(): Promise<HomeSection[]> {
    const yt = await this.getClient();
    const sections: HomeSection[] = [];
    const seenSectionTitles = new Set<string>();

    const collectFromShelves = (shelves: any[] | undefined, prefix: string) => {
      if (!shelves) return;
      shelves.forEach((shelf, idx) => {
        const title =
          shelf?.header?.title?.toString?.().trim() ||
          shelf?.title?.toString?.().trim() ||
          'Recommended';
        if (seenSectionTitles.has(title)) return;

        const rawItems: any[] = shelf?.contents ?? [];
        const tracks: Track[] = [];
        const playlists: RemotePlaylistSummary[] = [];
        const seenTrackIds = new Set<string>();
        const seenPlaylistIds = new Set<string>();

        for (const item of rawItems) {
          const mappedTrack =
            mapTwoRowItemToTrack(item) ?? mapResponsiveItemToTrack(item);
          if (mappedTrack && !seenTrackIds.has(mappedTrack.id)) {
            seenTrackIds.add(mappedTrack.id);
            tracks.push(mappedTrack);
            continue;
          }

          const mappedPlaylist = mapTwoRowItemToPlaylist(item);
          if (mappedPlaylist && !seenPlaylistIds.has(mappedPlaylist.id)) {
            seenPlaylistIds.add(mappedPlaylist.id);
            playlists.push(mappedPlaylist);
          }
        }

        if (tracks.length > 0 || playlists.length > 0) {
          seenSectionTitles.add(title);
          sections.push({
            id: `${prefix}-${idx}`,
            title,
            items: tracks,
            playlists: playlists.length > 0 ? playlists : undefined,
          });
        }
      });
    };

    const [feedRes, exploreRes, scTrendingRes] = await Promise.allSettled([
      yt.music.getHomeFeed(),
      yt.music.getExplore(),
      this.soundcloud.getTrendingTracks(12),
    ]);

    if (feedRes.status === 'fulfilled') {
      collectFromShelves(feedRes.value.sections as any[], 'home');
    }
    if (exploreRes.status === 'fulfilled') {
      collectFromShelves(exploreRes.value.sections as any[], 'explore');
    }

    if (scTrendingRes.status === 'fulfilled' && scTrendingRes.value.length > 0) {
      sections.push({
        id: 'soundcloud-trending',
        title: 'Trending on SoundCloud',
        items: scTrendingRes.value,
      });
    }

    const hasPlayableTracks = sections.some((s) => s.items.length > 0);
    if (!hasPlayableTracks) {
      try {
        const trending = await this.search('Sri Lanka Top Sinhala Tamil Hits');
        if (trending.songs.length > 0) {
          sections.unshift({
            id: 'quick-picks-lk',
            title: 'Quick Picks • Sri Lanka',
            items: trending.songs.slice(0, 12),
          });
        }
      } catch {
        // Ignore fallback failure
      }
    }

    return sections;
  }

  async getPlaylist(playlistId: string): Promise<RemotePlaylistDetail> {
    if (playlistId.startsWith('sc_pl_') || playlistId.startsWith('sc_album_')) {
      return this.soundcloud.getPlaylist(playlistId);
    }
    if (playlistId.startsWith('sp_pl_')) {
      return this.spotify.getPlaylist(playlistId);
    }

    const yt = await this.getClient();
    const cleanId = playlistId.startsWith('VL') ? playlistId.slice(2) : playlistId;
    const playlist = await yt.music.getPlaylist(cleanId);

    const tracks: Track[] = [];
    const seen = new Set<string>();
    for (const item of (playlist.items as any[]) ?? []) {
      const mapped = mapResponsiveItemToTrack(item);
      if (mapped && !seen.has(mapped.id)) {
        seen.add(mapped.id);
        tracks.push(mapped);
      }
    }

    const header: any = playlist.header;
    const title = header?.title?.toString?.().trim() || 'Playlist';
    const subtitle = header?.subtitle?.toString?.().trim() || undefined;
    const thumbnailUrl =
      pickBestThumbnail(header?.thumbnail?.contents ?? playlist.background?.contents) ||
      tracks[0]?.thumbnailUrl ||
      '';

    return {
      id: playlistId,
      title,
      subtitle,
      thumbnailUrl,
      tracks,
    };
  }

  async search(query: string, source: SearchSource = 'music'): Promise<SearchResults> {
    const trimmed = query.trim();
    if (!trimmed) {
      return { query: trimmed, source, songs: [], videos: [], albums: [], artists: [], playlists: [] };
    }

    // Auto-detect pasted Spotify or SoundCloud links regardless of active search tab
    if (isSpotifyUrl(trimmed)) {
      return this.spotify.search(trimmed);
    }
    if (isSoundCloudUrl(trimmed)) {
      return this.soundcloud.search(trimmed);
    }
    if (source === 'soundcloud') {
      return this.soundcloud.search(trimmed);
    }
    if (source === 'spotify') {
      return this.spotify.search(trimmed);
    }

    const yt = await this.getClient();
    const [songSearch, videoSearch, albumSearch, artistSearch] = await Promise.all([
      source === 'videos' ? Promise.resolve(null) : yt.music.search(trimmed, { type: 'song' }).catch(() => null),
      yt.music.search(trimmed, { type: 'video' }).catch(() => null),
      source === 'videos' ? Promise.resolve(null) : yt.music.search(trimmed, { type: 'album' }).catch(() => null),
      source === 'videos' ? Promise.resolve(null) : yt.music.search(trimmed, { type: 'artist' }).catch(() => null),
    ]);

    const collectCandidates = (searchRes: any): any[] => {
      if (!searchRes) return [];
      const candidates: any[] = [];
      for (const key of ['songs', 'videos', 'albums', 'artists', 'playlists']) {
        if (searchRes[key]?.contents) candidates.push(...searchRes[key].contents);
      }
      if (Array.isArray(searchRes.contents)) {
        for (const shelf of searchRes.contents) {
          if (Array.isArray(shelf?.contents)) {
            candidates.push(...shelf.contents);
          }
        }
      }
      return candidates;
    };

    const extractShelfTracks = (searchRes: any): Track[] => {
      const seen = new Set<string>();
      const tracks: Track[] = [];
      for (const item of collectCandidates(searchRes)) {
        const mapped = mapResponsiveItemToTrack(item);
        if (mapped && !seen.has(mapped.id)) {
          seen.add(mapped.id);
          tracks.push(mapped);
        }
      }
      return tracks;
    };

    const extractAlbums = (searchRes: any): AlbumSummary[] => {
      const seen = new Set<string>();
      const out: AlbumSummary[] = [];
      for (const item of collectCandidates(searchRes)) {
        const mapped = mapResponsiveItemToAlbum(item);
        if (mapped && !seen.has(mapped.id)) {
          seen.add(mapped.id);
          out.push(mapped);
        }
      }
      return out;
    };

    const extractArtists = (searchRes: any): ArtistSummary[] => {
      const seen = new Set<string>();
      const out: ArtistSummary[] = [];
      for (const item of collectCandidates(searchRes)) {
        const mapped = mapResponsiveItemToArtist(item);
        if (mapped && !seen.has(mapped.id)) {
          seen.add(mapped.id);
          out.push(mapped);
        }
      }
      return out;
    };

    let songs = extractShelfTracks(songSearch);
    let videos = extractShelfTracks(videoSearch);
    const albums = extractAlbums(albumSearch);
    const artists = extractArtists(artistSearch);

    // Fallback to unfiltered music search if filtered shelves are empty
    if (songs.length === 0 && videos.length === 0) {
      const general = await yt.music.search(trimmed);
      const fallbackTracks = extractShelfTracks(general);
      songs = fallbackTracks.filter((t) => t.source === 'ytmusic');
      videos = fallbackTracks.filter((t) => t.source === 'youtube');
    }

    if (source === 'all') {
      const scRes = await this.soundcloud.search(trimmed).catch(() => null);
      if (scRes?.songs?.length) {
        songs = [...songs, ...scRes.songs.slice(0, 8)];
      }
      if (scRes?.artists?.length) {
        artists.push(...scRes.artists.slice(0, 4));
      }
    }

    return {
      query: trimmed,
      source,
      topResult: source === 'videos' ? videos[0] ?? songs[0] : songs[0] ?? videos[0],
      songs,
      videos,
      albums,
      artists,
      playlists: [],
    };
  }

  async getTrendingSearches(): Promise<string[]> {
    if (this.trendingCache && Date.now() < this.trendingCache.expiresAt) {
      return this.trendingCache.items;
    }

    const yt = await this.getClient();
    const collected: string[] = [];
    const seenLower = new Set<string>();

    const pushCandidate = (raw?: string | null) => {
      if (!raw) return;
      const cleaned = raw
        .replace(/[\(\[]\s*(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|hd|4k)[^\)\]]*[\)\]]/gi, '')
        .replace(/\|\|.*$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned || cleaned.length < 2 || cleaned.length > 44) return;
      const lower = cleaned.toLowerCase();
      if (
        lower === 'unknown artist' ||
        lower === 'various artists' ||
        lower.includes('chart') ||
        seenLower.has(lower)
      ) {
        return;
      }
      seenLower.add(lower);
      collected.push(cleaned);
    };

    try {
      const explore: any = await yt.music.getExplore();

      // 1. Live regional new music videos / trending releases from Explore
      for (const section of (explore?.sections ?? []) as any[]) {
        for (const item of (section?.contents ?? []).slice(0, 8)) {
          const title = item?.title?.toString?.().trim();
          const subtitle = item?.subtitle?.toString?.().trim();
          const authorFromSub = subtitle?.split('•')[0]?.trim();
          const artist =
            item?.artists?.[0]?.name || item?.authors?.[0]?.name || authorFromSub;
          if (title && title.length <= 36) pushCandidate(title);
          if (artist) pushCandidate(artist);
        }
      }

      // 2. Live YouTube Music Charts (Top Songs / Video Charts + Top Artists)
      const chartsBtn = (explore?.top_buttons as any[] | undefined)?.find((b) =>
        b?.endpoint?.payload?.browseId?.includes('charts')
      );
      if (chartsBtn?.endpoint) {
        const chartsPage: any = await chartsBtn.endpoint
          .call(yt.actions, { client: 'YTMUSIC', parse: true })
          .catch(() => null);
        const shelves: any[] = chartsPage?.contents_memo?.get?.('MusicCarouselShelf') ?? [];

        const firstChart = shelves[0]?.contents?.[0];
        const chartPlaylistId: string | undefined =
          firstChart?.id ?? firstChart?.endpoint?.payload?.browseId;
        if (chartPlaylistId) {
          const chartDetail = await this.getPlaylist(chartPlaylistId).catch(() => null);
          for (const tr of chartDetail?.tracks.slice(0, 6) ?? []) {
            pushCandidate(tr.title);
            pushCandidate(tr.artist.split(',')[0]?.trim());
          }
        }

        const artistsShelf = shelves.find((s) =>
          s?.header?.title?.toString?.().toLowerCase().includes('artist')
        );
        for (const item of (artistsShelf?.contents ?? []).slice(0, 8)) {
          const name =
            item?.title?.toString?.().trim() ||
            item?.flex_columns?.[0]?.title?.toString?.().trim();
          pushCandidate(name);
        }
      }
    } catch {
      // Fallback to Home feed items below
    }

    // 3. Regional Home feed trending picks if needed
    if (collected.length < 8) {
      const home = await this.getHomeFeed().catch(() => []);
      for (const sec of home.slice(0, 3)) {
        for (const tr of sec.items.slice(0, 5)) {
          pushCandidate(tr.title);
          pushCandidate(tr.artist.split(',')[0]?.trim());
        }
      }
    }

    const finalItems = collected.slice(0, 10);
    if (finalItems.length > 0) {
      this.trendingCache = {
        items: finalItems,
        expiresAt: Date.now() + 15 * 60 * 1000,
      };
    }
    return finalItems;
  }

  async getSearchSuggestions(query: string): Promise<string[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const yt = await this.getClient();
    const sections: any[] = await yt.music.getSearchSuggestions(trimmed).catch(() => []);
    const out: string[] = [];
    const seen = new Set<string>([trimmed.toLowerCase()]);

    for (const sec of sections) {
      for (const item of (sec?.contents ?? []) as any[]) {
        const text: string | undefined =
          item?.suggestion?.toString?.().trim() ||
          item?.title?.toString?.().trim();
        if (!text) continue;
        const lower = text.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        out.push(text);
        if (out.length >= 8) return out;
      }
    }
    return out;
  }

  async getArtist(artistId: string): Promise<ArtistDetail> {
    if (artistId.startsWith('sc_user_')) {
      return this.soundcloud.getArtist(artistId);
    }
    if (artistId.startsWith('sp_artist_')) {
      return this.spotify.getArtist(artistId);
    }
    const yt = await this.getClient();
    const artist = await yt.music.getArtist(artistId);
    const header: any = artist.header;
    const name = header?.title?.toString?.().trim() || 'Artist';
    const description = header?.description?.toString?.().trim() || undefined;
    const thumbnailUrl = pickBestThumbnail(
      header?.thumbnail?.contents ?? header?.foreground_thumbnail?.contents
    );
    const subscribers = header?.subscription_button?.subscribe_count_text?.toString?.().trim() || undefined;

    const topSongs: Track[] = [];
    const albums: AlbumSummary[] = [];
    const singles: AlbumSummary[] = [];
    const related: ArtistSummary[] = [];
    const seenTracks = new Set<string>();
    const seenAlbums = new Set<string>();
    const seenArtists = new Set<string>();

    for (const section of (artist.sections as any[]) ?? []) {
      const heading = section?.header?.title?.toString?.().toLowerCase() || '';
      const contents: any[] = section?.contents ?? [];

      for (const item of contents) {
        const tr = mapResponsiveItemToTrack(item) ?? mapTwoRowItemToTrack(item);
        if (tr && !seenTracks.has(tr.id)) {
          seenTracks.add(tr.id);
          topSongs.push(tr);
          continue;
        }

        const alb = mapTwoRowItemToAlbum(item) ?? mapResponsiveItemToAlbum(item);
        if (alb && !seenAlbums.has(alb.id)) {
          seenAlbums.add(alb.id);
          if (heading.includes('single') || alb.type === 'Single' || alb.type === 'EP') {
            singles.push(alb);
          } else {
            albums.push(alb);
          }
          continue;
        }

        const rel = mapTwoRowItemToArtist(item) ?? mapResponsiveItemToArtist(item);
        if (rel && rel.id !== artistId && !seenArtists.has(rel.id)) {
          seenArtists.add(rel.id);
          related.push(rel);
        }
      }
    }

    return {
      id: artistId,
      name,
      description,
      thumbnailUrl: thumbnailUrl || topSongs[0]?.thumbnailUrl || albums[0]?.thumbnailUrl || '',
      subscribers,
      topSongs,
      albums,
      singles,
      related,
    };
  }

  async getAlbum(albumId: string): Promise<AlbumDetail> {
    if (albumId.startsWith('sc_pl_') || albumId.startsWith('sc_album_')) {
      return this.soundcloud.getAlbum(albumId);
    }
    if (albumId.startsWith('sp_album_')) {
      return this.spotify.getAlbum(albumId);
    }
    const yt = await this.getClient();
    const album = await yt.music.getAlbum(albumId);
    const header: any = album.header;
    const title = header?.title?.toString?.().trim() || 'Album';
    const subtitle = header?.subtitle?.toString?.().trim() || '';
    const artist =
      header?.strapline_text_one?.toString?.().trim() ||
      subtitle.split('•').slice(1).join(' ').trim() ||
      'Unknown Artist';
    const artistId =
      header?.strapline_text_one?.runs?.[0]?.endpoint?.payload?.browseId || undefined;
    const year = subtitle.match(/\b(19|20)\d{2}\b/)?.[0];
    const thumbnailUrl = pickBestThumbnail(
      header?.thumbnail?.contents ?? album.background?.contents
    );
    const description = header?.description?.toString?.().trim() || undefined;

    const tracks: Track[] = [];
    const seen = new Set<string>();
    for (const item of (album.contents as any[]) ?? []) {
      const mapped = mapResponsiveItemToTrack(item);
      if (mapped && !seen.has(mapped.id)) {
        seen.add(mapped.id);
        tracks.push({
          ...mapped,
          artist: mapped.artist === 'Unknown Artist' ? artist : mapped.artist,
          artistId: mapped.artistId ?? artistId,
          album: mapped.album ?? title,
          albumId,
          thumbnailUrl: mapped.thumbnailUrl || thumbnailUrl,
        });
      }
    }

    return {
      id: albumId,
      title,
      artist,
      artistId,
      year,
      thumbnailUrl: thumbnailUrl || tracks[0]?.thumbnailUrl || '',
      description,
      tracks,
    };
  }

  async resolvePlaylistUrl(rawUrl: string): Promise<ImportPlaylistResult> {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      throw new Error('Please enter a YouTube Music, Spotify, or SoundCloud URL.');
    }

    if (isSpotifyUrl(trimmed)) {
      return this.spotify.resolveUrl(trimmed);
    }

    if (isSoundCloudUrl(trimmed)) {
      return this.soundcloud.resolveUrl(trimmed);
    }

    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new Error('Invalid URL. Paste a valid YouTube Music, Spotify, or SoundCloud link.');
    }

    const listId = parsed.searchParams.get('list');
    if (listId) {
      const detail = await this.getPlaylist(listId);
      return {
        title: detail.title,
        tracks: detail.tracks,
      };
    }

    let videoId = parsed.searchParams.get('v');
    if (!videoId && parsed.hostname.includes('youtu.be')) {
      videoId = parsed.pathname.replace(/^\//, '').split('/')[0] || null;
    }

    if (videoId) {
      const upNext = await this.getUpNext(videoId);
      if (upNext.length > 0) {
        return {
          title: `${upNext[0].title} Radio`,
          tracks: upNext,
        };
      }
      const yt = await this.getClient();
      const info = await yt.getBasicInfo(videoId, { client: 'VISIONOS' });
      const title = info.basic_info?.title || videoId;
      const author = info.basic_info?.author || 'YouTube';
      return {
        title,
        tracks: [
          {
            id: videoId,
            title,
            artist: author,
            durationSeconds: info.basic_info?.duration,
            thumbnailUrl: pickBestThumbnail(info.basic_info?.thumbnail, videoId),
            source: 'youtube',
          },
        ],
      };
    }

    throw new Error('Could not find a playlist (?list=) or video ID in that URL.');
  }

  async translateLyrics(
    lines: string[],
    targetLang: string,
    romanize = false
  ): Promise<string[]> {
    if (!lines.length) return [];
    const cleanLines = lines.slice(0, 120).map((l) => l.trim());
    const joined = cleanLines.join('\n');
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    url.searchParams.set('client', 'gtx');
    url.searchParams.set('sl', 'auto');
    url.searchParams.set('tl', targetLang || 'en');
    url.searchParams.set('dt', romanize ? 'rm' : 't');
    url.searchParams.set('q', joined);

    const res = await fetch(url.toString(), {
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) {
      throw new Error(`Translation failed (${res.status})`);
    }
    const data = (await res.json()) as unknown[];
    const segments = Array.isArray(data?.[0]) ? (data[0] as unknown[][]) : [];
    if (romanize) {
      const roma = segments
        .map((seg) => (typeof seg?.[3] === 'string' ? seg[3] : typeof seg?.[2] === 'string' ? seg[2] : ''))
        .join('')
        .trim();
      if (roma) {
        return roma.split('\n');
      }
    }
    const translated = segments
      .map((seg) => (typeof seg?.[0] === 'string' ? seg[0] : ''))
      .join('');
    if (!translated.trim()) return cleanLines;
    return translated.split('\n');
  }

  async reportPlayback(videoId: string): Promise<void> {
    if (
      !this.cookieHeader ||
      !videoId ||
      videoId.startsWith('local_') ||
      isSoundCloudTrackId(videoId) ||
      isSpotifyTrackId(videoId)
    ) {
      return;
    }
    try {
      const yt = await this.getClient();
      const info: any = await yt.getBasicInfo(videoId);
      if (typeof info?.addToWatchHistory === 'function') {
        await info.addToWatchHistory();
      }
    } catch {
      // Non-blocking telemetry ping
    }
  }

  async getAccountLibrarySync(): Promise<{
    accountName?: string;
    accountHandle?: string;
    avatarUrl?: string;
    likedTracks: Track[];
    playlists: RemotePlaylistDetail[];
  }> {
    if (!this.cookieHeader) {
      throw new Error('YouTube Music is not connected yet.');
    }

    const yt = await this.getClient();
    const errors: string[] = [];

    const accountInfo: any = await yt.account.getInfo().catch((err) => {
      errors.push(`account: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    });
    const activeAccount =
      accountInfo?.contents?.contents?.find((c: any) => c?.account_name) ??
      accountInfo?.contents?.contents?.[0];
    const accountName =
      activeAccount?.account_name?.toString?.().trim() || undefined;
    const accountHandle =
      activeAccount?.channel_handle?.toString?.().trim() ||
      activeAccount?.account_byline?.toString?.().trim() ||
      undefined;
    const avatarUrl =
      pickBestThumbnail(activeAccount?.account_photo) || undefined;

    const likedPlaylist = await this.getPlaylist('LM').catch((err) => {
      errors.push(`liked: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    });
    const likedTracks = likedPlaylist?.tracks ?? [];

    const playlists: RemotePlaylistDetail[] = [];
    const seenIds = new Set<string>(['LM', 'VLLM']);
    const playlistSummaries: RemotePlaylistSummary[] = [];

    const collectLibraryItems = (libraryPage: any) => {
      const blocks: any[] = libraryPage?.contents ?? [];
      for (const block of blocks) {
        const items: any[] = block?.items ?? block?.contents ?? [];
        for (const item of items) {
          const twoRow = mapTwoRowItemToPlaylist(item);
          if (twoRow && !seenIds.has(twoRow.id)) {
            seenIds.add(twoRow.id);
            playlistSummaries.push(twoRow);
            continue;
          }
          const browseId: string | undefined =
            item?.endpoint?.payload?.browseId ?? item?.id;
          if (
            browseId &&
            typeof browseId === 'string' &&
            (browseId.startsWith('VL') || browseId.startsWith('PL')) &&
            !seenIds.has(browseId)
          ) {
            seenIds.add(browseId);
            playlistSummaries.push({
              id: browseId,
              title:
                item?.title?.toString?.().trim() ||
                item?.flex_columns?.[0]?.title?.toString?.().trim() ||
                'Playlist',
              thumbnailUrl: pickBestThumbnail(
                item?.thumbnails ?? item?.thumbnail?.contents
              ),
            });
          }
        }
      }
    };

    const lib: any = await yt.music.getLibrary().catch((err) => {
      errors.push(`library: ${err instanceof Error ? err.message : String(err)}`);
      return null;
    });
    if (lib) {
      collectLibraryItems(lib);
      const hasPlaylistsFilter =
        Array.isArray(lib.filters) && lib.filters.includes('Playlists');
      if (hasPlaylistsFilter && typeof lib.applyFilter === 'function') {
        const filteredLib = await lib.applyFilter('Playlists').catch(() => null);
        if (filteredLib) collectLibraryItems(filteredLib);
      }
    }

    for (const summary of playlistSummaries.slice(0, 15)) {
      const detail = await this.getPlaylist(summary.id).catch(() => null);
      if (detail) {
        playlists.push({
          ...detail,
          title: detail.title === 'Playlist' ? summary.title : detail.title,
          thumbnailUrl: detail.thumbnailUrl || summary.thumbnailUrl,
        });
      }
    }

    if (!accountName && likedTracks.length === 0 && playlists.length === 0) {
      const detail = errors.length > 0 ? ` (${errors.join('; ')})` : '';
      throw new Error(
        `Connected cookies could not access YouTube Music library${detail}. Please Disconnect and sign in again.`
      );
    }

    return {
      accountName,
      accountHandle,
      avatarUrl,
      likedTracks,
      playlists,
    };
  }

  private async resolveSpotifyToPlayableId(spotifyTrackId: string): Promise<string> {
    const cached = this.spotifyToVideoId.get(spotifyTrackId);
    if (cached) return cached;

    const meta = await this.spotify.getTrackMeta(spotifyTrackId);
    const query = `${meta.title} ${meta.artist}`.trim();
    const res = await this.search(query, 'music').catch(() => null);
    const candidates = [...(res?.songs ?? []), ...(res?.videos ?? [])];

    let best: Track | undefined = candidates[0];
    if (candidates.length > 1 && meta.durationSeconds) {
      let bestDiff = Infinity;
      for (const c of candidates.slice(0, 6)) {
        if (!c.durationSeconds) continue;
        const diff = Math.abs(c.durationSeconds - meta.durationSeconds);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = c;
        }
      }
      if (bestDiff > 25 && candidates[0]) {
        best = candidates[0];
      }
    }

    if (!best) {
      const scFallback = await this.soundcloud.search(query).catch(() => null);
      best = scFallback?.songs?.[0];
    }

    if (!best?.id) {
      throw new Error(`No playable audio source found for "${meta.title}" by ${meta.artist}.`);
    }

    this.spotifyToVideoId.set(spotifyTrackId, best.id);
    return best.id;
  }

  async getUpNext(videoId: string): Promise<Track[]> {
    if (isSoundCloudTrackId(videoId)) {
      return this.soundcloud.getUpNext(videoId);
    }
    const targetId = isSpotifyTrackId(videoId)
      ? await this.resolveSpotifyToPlayableId(videoId)
      : videoId;
    if (isSoundCloudTrackId(targetId)) {
      return this.soundcloud.getUpNext(targetId);
    }

    const yt = await this.getClient();
    const panel = await yt.music.getUpNext(targetId, true);
    const tracks: Track[] = [];
    const seen = new Set<string>();

    for (const item of (panel.contents as any[]) ?? []) {
      const mapped = mapPlaylistPanelItemToTrack(item);
      if (mapped && !seen.has(mapped.id)) {
        seen.add(mapped.id);
        tracks.push(mapped);
      }
    }
    return tracks;
  }

  async getLyrics(
    videoId: string,
    title?: string,
    artist?: string
  ): Promise<LyricsResult | null> {
    // 1. Try synced LRC lyrics via LRCLIB when metadata is available
    if (title && artist) {
      try {
        const params = new URLSearchParams({
          track_name: title,
          artist_name: artist,
        });
        const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
          headers: { 'User-Agent': 'SoneX/0.1.0' },
          signal: AbortSignal.timeout(4000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            syncedLyrics?: string;
            plainLyrics?: string;
          };
          if (data.syncedLyrics) {
            const lines = parseLrcLyrics(data.syncedLyrics);
            if (lines.length > 0) {
              return {
                synced: true,
                lines,
                plainText: data.plainLyrics,
                source: 'LRCLIB',
              };
            }
          }
          if (data.plainLyrics) {
            return {
              synced: false,
              lines: [],
              plainText: data.plainLyrics,
              source: 'LRCLIB',
            };
          }
        }
      } catch {
        // Fallback to YouTube Music lyrics below
      }
    }

    if (videoId.startsWith('local_') || isSoundCloudTrackId(videoId) || isSpotifyTrackId(videoId)) {
      return null;
    }

    // 2. Fallback to YouTube Music lyrics
    try {
      const yt = await this.getClient();
      const shelf = await yt.music.getLyrics(videoId);
      const plainText = shelf?.description?.toString?.().trim();
      if (plainText) {
        return {
          synced: false,
          lines: [],
          plainText,
          source: shelf?.footer?.toString?.().trim() || 'YouTube Music',
        };
      }
    } catch {
      // No lyrics available
    }

    return null;
  }

  invalidateStream(videoId: string): void {
    this.streamCache.delete(videoId);
    this.soundcloud.invalidateStream(videoId);
    const mapped = this.spotifyToVideoId.get(videoId);
    if (mapped) {
      this.streamCache.delete(mapped);
      this.soundcloud.invalidateStream(mapped);
    }
  }

  async resolveStream(videoId: string, forceRefresh = false): Promise<StreamData> {
    if (isSoundCloudTrackId(videoId)) {
      return this.soundcloud.resolveTrackStream(videoId, forceRefresh);
    }
    if (isSpotifyTrackId(videoId)) {
      const targetId = await this.resolveSpotifyToPlayableId(videoId);
      return this.resolveStream(targetId, forceRefresh);
    }

    if (!forceRefresh) {
      const cached = this.streamCache.get(videoId);
      if (cached && cached.expiresAt > Date.now()) {
        return cached;
      }
    }

    const yt = await this.getClient();
    const clients = ['VISIONOS', 'ANDROID_VR', 'IOS', 'YTMUSIC', 'TV_SIMPLY'] as const;
    let lastError: unknown;
    let fallbackStream: StreamData | null = null;

    for (const client of clients) {
      try {
        const info = await yt.getBasicInfo(videoId, { client });
        const format = info.chooseFormat({
          type: 'audio',
          quality: 'best',
        });

        const url = format.url || (await format.decipher(yt.session.player));
        if (!url) continue;

        const candidate: StreamData = {
          url,
          mimeType: format.mime_type?.split(';')[0] || 'audio/mp4',
          bitrate: format.average_bitrate ?? format.bitrate,
          contentLength: format.content_length,
          expiresAt: Date.now() + STREAM_TTL_MS,
        };

        // Verify mid/late-file byte range access so playback & seeking don't hit mid-track 403s
        const probeOffset =
          candidate.contentLength && candidate.contentLength > 4096
            ? Math.floor(candidate.contentLength * 0.75)
            : 0;
        const probeRes = await fetch(url, {
          headers: { Range: `bytes=${probeOffset}-${probeOffset + 511}` },
          signal: AbortSignal.timeout(5000),
        });
        await probeRes.body?.cancel();

        if (probeRes.ok || probeRes.status === 206) {
          this.streamCache.set(videoId, candidate);
          return candidate;
        }

        if (!fallbackStream) {
          fallbackStream = candidate;
        }
      } catch (err) {
        lastError = err;
      }
    }

    if (fallbackStream) {
      this.streamCache.set(videoId, fallbackStream);
      return fallbackStream;
    }

    // Final attempt via getStreamingData
    try {
      const format = await yt.getStreamingData(videoId, {
        type: 'audio',
        quality: 'best',
      });
      const url = format.url || (await format.decipher(yt.session.player));
      if (url) {
        const streamData: StreamData = {
          url,
          mimeType: format.mime_type?.split(';')[0] || 'audio/mp4',
          bitrate: format.average_bitrate ?? format.bitrate,
          contentLength: format.content_length,
          expiresAt: Date.now() + STREAM_TTL_MS,
        };
        this.streamCache.set(videoId, streamData);
        return streamData;
      }
    } catch (err) {
      lastError = err;
    }

    throw lastError instanceof Error
      ? lastError
      : new Error(`Failed to resolve audio stream for ${videoId}`);
  }
}
