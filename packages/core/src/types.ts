export const APP_CONFIG = {
  name: 'SoneX',
  shortName: 'SoneX',
  tagline: 'Stream freely. Feel every beat.',
  defaultRegion: 'LK',
  version: '0.9.0-beta.1',
  channel: 'beta',
} as const;

export type TrackSource = 'ytmusic' | 'youtube' | 'soundcloud' | 'spotify' | 'local';
export type SearchSource = 'all' | 'music' | 'videos' | 'soundcloud' | 'spotify';

export interface Track {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  durationSeconds?: number;
  durationLabel?: string;
  thumbnailUrl: string;
  source: TrackSource;
}

export interface ArtistSummary {
  id: string;
  name: string;
  thumbnailUrl: string;
  subscribers?: string;
}

export interface AlbumSummary {
  id: string;
  title: string;
  artist: string;
  artistId?: string;
  year?: string;
  thumbnailUrl: string;
  type?: string;
}

export interface RemotePlaylistSummary {
  id: string;
  title: string;
  subtitle?: string;
  thumbnailUrl: string;
}

export interface RemotePlaylistDetail extends RemotePlaylistSummary {
  tracks: Track[];
}

export interface ArtistDetail extends ArtistSummary {
  description?: string;
  topSongs: Track[];
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  related: ArtistSummary[];
}

export interface AlbumDetail extends AlbumSummary {
  description?: string;
  tracks: Track[];
}

export interface HomeSection {
  id: string;
  title: string;
  items: Track[];
  playlists?: RemotePlaylistSummary[];
}

export interface SearchResults {
  query: string;
  source?: SearchSource;
  requiresAuth?: boolean;
  authMessage?: string;
  topResult?: Track;
  songs: Track[];
  videos: Track[];
  albums?: AlbumSummary[];
  artists?: ArtistSummary[];
  playlists?: RemotePlaylistSummary[];
}

export interface LyricsLine {
  timeSeconds: number;
  text: string;
}

export interface LyricsResult {
  synced: boolean;
  lines: LyricsLine[];
  plainText?: string;
  source?: string;
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = 'off' | 'all' | 'one';

export type AudioEffectPreset = 'normal' | 'slowed_reverb' | 'eight_d' | 'bass_boost' | 'custom';

export type EqPresetId =
  | 'flat'
  | 'bass'
  | 'pop'
  | 'rock'
  | 'vocal'
  | 'electronic'
  | 'slowed'
  | 'nightcore'
  | 'lofi'
  | 'hall'
  | '8d'
  | 'custom';

export interface CustomAudioSettings {
  eqGains: number[]; // 10 bands (-12 to +12 dB)
  eqPreset: EqPresetId;
  playbackRate: number; // 0.65 to 1.35
  reverbMix: number; // 0 to 1
  eightDEnabled: boolean;
  preservesPitch: boolean;
  pitchSemitones?: number; // -6 to +6
  warmthDistortion?: number; // 0 to 1 (Lo-Fi warmth)
  orbitRpm?: number; // 2 to 15
  orbitPath?: 'circle' | 'pendulum';
}

export interface JamMember {
  id: string;
  name: string;
  username?: string;
  avatarUrl?: string;
  isHost: boolean;
}

export interface JamChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
}

export interface JamPlaybackState {
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  isPlaying: boolean;
  positionSeconds: number;
  updatedAt: number;
}

export interface JamRoomSnapshot {
  code: string;
  hostId: string;
  members: JamMember[];
  playback: JamPlaybackState;
  messages: JamChatMessage[];
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  email: string;
  bio?: string;
  avatarUrl?: string;
  nameUpdatedAt?: number;
  usernameUpdatedAt?: number;
  createdAt: number;
}

export interface AuthSession {
  token: string;
  user: UserProfile;
}

export interface LastPlaybackSnapshot {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  positionSeconds: number;
  durationSeconds?: number;
  shuffle: boolean;
  repeat: RepeatMode;
  effect?: AudioEffectPreset;
  updatedAt: number;
  deviceLabel?: string;
}

export interface UserLibrarySnapshot {
  likedTracks: Track[];
  playlists: Playlist[];
  appPrefs?: AppPreferences;
  audioSettings?: CustomAudioSettings;
  recentTracks?: Track[];
  recentSearches?: string[];
  listeningStats?: ListeningStatsSnapshot;
  playbackState?: LastPlaybackSnapshot | null;
}

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
}

export interface StreamData {
  url: string;
  localFilePath?: string;
  mimeType: string;
  bitrate?: number;
  contentLength?: number;
  expiresAt: number;
}

export type DownloadFormat = 'mp3' | 'm4a' | 'opus' | 'flac' | 'wav' | 'mp4';
export type DownloadQuality = 'best' | '320' | '256' | '192' | '128';

export interface DownloadedTrack extends Track {
  downloadedAt: number;
  fileSizeBytes: number;
  mimeType: string;
  format?: DownloadFormat;
  filePath?: string;
  localThumbnailUrl?: string;
}

export interface ExportAudioRequest {
  track: Track;
  format: Exclude<DownloadFormat, 'mp4'>;
  quality: DownloadQuality;
  startSeconds?: number;
  endSeconds?: number;
  audioSettings: CustomAudioSettings;
}

export interface LocalTagEditInput {
  trackId: string;
  title: string;
  artist: string;
  album?: string;
  coverFilePath?: string;
}

export interface ImportPlaylistResult {
  title: string;
  tracks: Track[];
}

export interface PhoneRemoteStatus {
  enabled: boolean;
  url: string | null;
  port: number;
}

export interface DownloadProgress {
  videoId: string;
  progress: number; // 0..1
  loadedBytes: number;
  totalBytes?: number;
  status: 'downloading' | 'converting' | 'completed' | 'error';
  error?: string;
}

export interface LocalFolder {
  path: string;
  name: string;
  trackCount: number;
  addedAt: number;
}

export interface LocalLibraryState {
  folders: LocalFolder[];
  tracks: Track[];
}

export interface MusicBackend {
  search(query: string, source?: SearchSource): Promise<SearchResults>;
  getTrendingSearches?: () => Promise<string[]>;
  getSearchSuggestions?: (query: string) => Promise<string[]>;
  getHomeFeed(): Promise<HomeSection[]>;
  getPlaylist(playlistId: string): Promise<RemotePlaylistDetail>;
  getUpNext(videoId: string): Promise<Track[]>;
  getLyrics(videoId: string, title?: string, artist?: string): Promise<LyricsResult | null>;
  getPlayableStreamUrl(videoId: string): Promise<string>;
  listDownloads?: () => Promise<DownloadedTrack[]>;
  downloadTrack?: (
    track: Track,
    onProgress?: (progress: DownloadProgress) => void
  ) => Promise<DownloadedTrack>;
  removeDownload?: (videoId: string) => Promise<void>;
  openDownloadsFolder?: () => Promise<void>;
  getLocalLibrary?: () => Promise<LocalLibraryState>;
  pickAndScanLocalFolder?: () => Promise<LocalLibraryState>;
  rescanLocalFolders?: () => Promise<LocalLibraryState>;
  removeLocalFolder?: (folderPath: string) => Promise<LocalLibraryState>;
  importLocalFiles?: (files: File[]) => Promise<LocalLibraryState>;
  removeLocalTrack?: (trackId: string) => Promise<LocalLibraryState>;
  toggleMiniPlayer?: (mini?: boolean) => Promise<boolean>;
  setMiniPlayerExpanded?: (expanded: boolean) => Promise<void>;
  setMiniPlayerAlwaysOnTop?: (onTop: boolean) => Promise<boolean>;
  onMiniPlayerChange?: (listener: (mini: boolean) => void) => () => void;
  minimizeWindow?: () => Promise<void>;
  toggleMaximizeWindow?: () => Promise<boolean>;
  closeWindow?: () => Promise<void>;
  isWindowMaximized?: () => Promise<boolean>;
  onWindowMaximizedChange?: (listener: (maximized: boolean) => void) => () => void;
  onTrayCommand?: (listener: (cmd: 'toggle' | 'next' | 'previous') => void) => () => void;
  onRemoteCommand?: (
    listener: (cmd: { type: string; seconds?: number; value?: number }) => void
  ) => () => void;
  getArtist?: (artistId: string) => Promise<ArtistDetail>;
  getAlbum?: (albumId: string) => Promise<AlbumDetail>;
  translateLyrics?: (lines: string[], targetLang: string, romanize?: boolean) => Promise<string[]>;
  resolvePlaylistUrl?: (url: string) => Promise<ImportPlaylistResult>;
  downloadTrackWithFormat?: (
    track: Track,
    format: DownloadFormat,
    quality: DownloadQuality,
    onProgress?: (progress: DownloadProgress) => void
  ) => Promise<DownloadedTrack>;
  exportTrackWithEffects?: (req: ExportAudioRequest) => Promise<{ filePath: string } | null>;
  editLocalTrackTags?: (input: LocalTagEditInput) => Promise<LocalLibraryState>;
  pickImageFile?: () => Promise<string | null>;
  getPhoneRemoteStatus?: () => Promise<PhoneRemoteStatus>;
  setPhoneRemoteEnabled?: (enabled: boolean) => Promise<PhoneRemoteStatus>;
  syncPhoneRemoteState?: (payload: {
    title: string;
    artist: string;
    thumbnailUrl: string;
    isPlaying: boolean;
    currentTime: number;
    duration: number;
    volume: number;
  }) => void;
  getYouTubeMusicStatus?: () => Promise<YouTubeMusicConnectionStatus>;
  connectYouTubeMusicWindow?: () => Promise<YouTubeMusicSyncResult>;
  importYouTubeMusicCookies?: () => Promise<YouTubeMusicSyncResult | null>;
  syncYouTubeMusic?: () => Promise<YouTubeMusicSyncResult>;
  disconnectYouTubeMusic?: () => Promise<YouTubeMusicConnectionStatus>;
  importGoogleTakeout?: () => Promise<TakeoutImportResult | null>;
  reportYouTubePlayback?: (videoId: string) => Promise<void>;
  getSpotifyStatus?: () => Promise<SpotifyConnectionStatus>;
  connectSpotifyWindow?: () => Promise<SpotifySyncResult>;
  connectSpotifyCredentials?: (clientId: string, clientSecret: string) => Promise<SpotifyConnectionStatus>;
  syncSpotify?: () => Promise<SpotifySyncResult>;
  disconnectSpotify?: () => Promise<SpotifyConnectionStatus>;
  getAppVersion?: () => Promise<string>;
  checkReleaseManifestUrl?: (manifestUrl: string) => Promise<ReleaseManifest | null>;
  downloadAndInstallUpdate?: (
    downloadUrl: string,
    onProgress?: (progress: UpdateDownloadProgress) => void
  ) => Promise<void>;
  openExternalUrl?: (url: string) => Promise<void>;
}

export interface SpotifyConnectionStatus {
  connected: boolean;
  hasSearchCredentials?: boolean;
  accountName?: string;
  accountHandle?: string;
  avatarUrl?: string;
  likedCount?: number;
  playlistCount?: number;
  lastSyncedAt?: number;
  method?: 'browser' | 'credentials';
}

export interface SpotifySyncResult {
  status: SpotifyConnectionStatus;
  likedTracks: Track[];
  playlists: RemotePlaylistDetail[];
}

export interface YouTubeMusicConnectionStatus {
  connected: boolean;
  accountName?: string;
  accountHandle?: string;
  avatarUrl?: string;
  likedCount?: number;
  playlistCount?: number;
  lastSyncedAt?: number;
  method?: 'browser' | 'cookies_txt';
}

export interface YouTubeMusicSyncResult {
  status: YouTubeMusicConnectionStatus;
  likedTracks: Track[];
  playlists: RemotePlaylistDetail[];
}

export interface TakeoutImportResult {
  importedCount: number;
  skippedCount: number;
  entries: Array<{ track: Track; playedAt: number }>;
}

export type AccentThemeId = 'amber' | 'crimson' | 'emerald' | 'cobalt' | 'violet';
export type AudioQualityPref = 'auto' | 'high' | 'saver';
export type NowPlayingStyleId = 'midnight' | 'afterhours' | 'cinema' | 'velvet' | 'cosmos' | 'frost';

export interface AppPreferences {
  accentTheme: AccentThemeId;
  ambientGlow: boolean;
  adaptiveBackground: boolean;
  compactMode: boolean;
  audioQuality: AudioQualityPref;
  crossfadeSeconds: number; // 0..12
  normalizeVolume: boolean;
  monoAudio: boolean;
  autoplayRadio: boolean;
  showLyricsByDefault: boolean;
  nowPlayingStyle: NowPlayingStyleId;
  downloadFormat: DownloadFormat;
  downloadQuality: DownloadQuality;
  lyricsOffsetSeconds: number;
  lyricsTranslateTo: string;
  outputDeviceId: string;
  shareListeningActivity: boolean;
}

export interface SocialUserEntry {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  totalPlays: number;
  totalListenSeconds: number;
  nowPlaying?: {
    trackId?: string;
    title: string;
    artist: string;
    thumbnailUrl?: string;
  } | null;
  updatedAt: number;
}

export interface TrackListenStat {
  track: Track;
  plays: number;
  listenSeconds: number;
  lastPlayedAt: number;
}

export interface ListeningStatsSnapshot {
  totalPlays: number;
  totalListenSeconds: number;
  tracks: Record<string, TrackListenStat>;
}

export type SleepTimerMode = 'off' | 'minutes' | 'end_of_track';

export interface SleepTimerState {
  mode: SleepTimerMode;
  remainingSeconds: number;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'info' | 'success' | 'error';
}

export interface ReleaseManifest {
  latestVersion: string;
  minSupportedVersion?: string;
  forceUpdate?: boolean;
  channel?: 'beta' | 'stable';
  releaseNotes?: string;
  downloadUrl: string;
  publishedAt?: string;
}

export interface UpdateDownloadProgress {
  percent: number;
  transferredBytes: number;
  totalBytes: number;
  status: 'downloading' | 'installing' | 'error';
  error?: string;
}
