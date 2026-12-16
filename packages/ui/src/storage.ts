import {
  createDefaultAudioSettings,
  type AppPreferences,
  type AuthSession,
  type CustomAudioSettings,
  type LastPlaybackSnapshot,
  type ListeningStatsSnapshot,
  type Playlist,
  type Track,
} from '@player/core';

const GLOBAL_KEYS = {
  volume: 'hidara_next_volume_v1',
  authSession: 'hidara_next_auth_v1',
  guestDismissed: 'hidara_next_guest_v1',
  welcomeCompleted: 'sonex_welcome_completed_v1',
} as const;

const LEGACY_UNSCOPED_USER_KEYS = [
  'hidara_next_liked_v1',
  'hidara_next_playlists_v1',
  'hidara_next_recent_v1',
  'hidara_next_audio_fx_v1',
  'sonex_app_prefs_v1',
  'sonex_listening_stats_v1',
  'sonex_recent_searches',
] as const;

export const EMPTY_LISTENING_STATS: ListeningStatsSnapshot = {
  totalPlays: 0,
  totalListenSeconds: 0,
  tracks: {},
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  accentTheme: 'amber',
  ambientGlow: true,
  adaptiveBackground: true,
  compactMode: false,
  audioQuality: 'high',
  crossfadeSeconds: 0,
  normalizeVolume: true,
  monoAudio: false,
  autoplayRadio: true,
  showLyricsByDefault: false,
  nowPlayingStyle: 'midnight',
  downloadFormat: 'mp3',
  downloadQuality: '320',
  lyricsOffsetSeconds: 0,
  lyricsTranslateTo: 'off',
  outputDeviceId: '',
  shareListeningActivity: true,
};

function scopedKey(userId: string, field: string): string {
  return `sonex_u_${userId}_${field}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLegacyUnscopedUserData(): void {
  try {
    for (const k of LEGACY_UNSCOPED_USER_KEYS) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function loadLikedTracks(userId?: string | null): Track[] {
  if (!userId) return [];
  return readJson<Track[]>(scopedKey(userId, 'liked'), []);
}

export function saveLikedTracks(tracks: Track[], userId?: string | null): void {
  if (!userId) return;
  writeJson(scopedKey(userId, 'liked'), tracks);
}

export function loadPlaylists(userId?: string | null): Playlist[] {
  if (!userId) return [];
  return readJson<Playlist[]>(scopedKey(userId, 'playlists'), []);
}

export function savePlaylists(playlists: Playlist[], userId?: string | null): void {
  if (!userId) return;
  writeJson(scopedKey(userId, 'playlists'), playlists);
}

export function loadRecentTracks(userId?: string | null): Track[] {
  if (!userId) return [];
  return readJson<Track[]>(scopedKey(userId, 'recent'), []);
}

export function saveRecentTracks(tracks: Track[], userId?: string | null): void {
  if (!userId) return;
  writeJson(scopedKey(userId, 'recent'), tracks.slice(0, 40));
}

export function loadVolume(): number {
  const vol = readJson<number>(GLOBAL_KEYS.volume, 0.9);
  return Number.isFinite(vol) ? Math.min(1, Math.max(0, vol)) : 0.9;
}

export function saveVolume(volume: number): void {
  writeJson(GLOBAL_KEYS.volume, volume);
}

export function normalizeAudioSettings(
  saved: Partial<CustomAudioSettings> | null | undefined
): CustomAudioSettings {
  const defaults = createDefaultAudioSettings();
  if (!saved) return defaults;
  return {
    eqGains:
      Array.isArray(saved.eqGains) && saved.eqGains.length === 10
        ? saved.eqGains
        : defaults.eqGains,
    eqPreset: saved.eqPreset ?? defaults.eqPreset,
    playbackRate:
      typeof saved.playbackRate === 'number' ? saved.playbackRate : defaults.playbackRate,
    reverbMix: typeof saved.reverbMix === 'number' ? saved.reverbMix : defaults.reverbMix,
    eightDEnabled: Boolean(saved.eightDEnabled),
    preservesPitch:
      typeof saved.preservesPitch === 'boolean'
        ? saved.preservesPitch
        : defaults.preservesPitch,
    pitchSemitones:
      typeof saved.pitchSemitones === 'number' ? saved.pitchSemitones : defaults.pitchSemitones,
    warmthDistortion:
      typeof saved.warmthDistortion === 'number'
        ? saved.warmthDistortion
        : defaults.warmthDistortion,
    orbitRpm: typeof saved.orbitRpm === 'number' ? saved.orbitRpm : defaults.orbitRpm,
    orbitPath: saved.orbitPath === 'pendulum' ? 'pendulum' : 'circle',
  };
}

export function loadAudioSettings(userId?: string | null): CustomAudioSettings {
  if (!userId) return createDefaultAudioSettings();
  const saved = readJson<Partial<CustomAudioSettings> | null>(scopedKey(userId, 'audio_fx'), null);
  return normalizeAudioSettings(saved);
}

export function saveAudioSettings(settings: CustomAudioSettings, userId?: string | null): void {
  if (!userId) return;
  writeJson(scopedKey(userId, 'audio_fx'), settings);
}

export function normalizeAppPreferences(
  saved: Partial<AppPreferences> | null | undefined
): AppPreferences {
  if (!saved) return { ...DEFAULT_APP_PREFERENCES };
  return {
    accentTheme: saved.accentTheme ?? DEFAULT_APP_PREFERENCES.accentTheme,
    ambientGlow:
      typeof saved.ambientGlow === 'boolean'
        ? saved.ambientGlow
        : DEFAULT_APP_PREFERENCES.ambientGlow,
    adaptiveBackground:
      typeof saved.adaptiveBackground === 'boolean'
        ? saved.adaptiveBackground
        : DEFAULT_APP_PREFERENCES.adaptiveBackground,
    compactMode: Boolean(saved.compactMode),
    audioQuality: saved.audioQuality ?? DEFAULT_APP_PREFERENCES.audioQuality,
    crossfadeSeconds:
      typeof saved.crossfadeSeconds === 'number'
        ? Math.min(12, Math.max(0, Math.round(saved.crossfadeSeconds)))
        : DEFAULT_APP_PREFERENCES.crossfadeSeconds,
    normalizeVolume:
      typeof saved.normalizeVolume === 'boolean'
        ? saved.normalizeVolume
        : DEFAULT_APP_PREFERENCES.normalizeVolume,
    monoAudio: Boolean(saved.monoAudio),
    autoplayRadio:
      typeof saved.autoplayRadio === 'boolean'
        ? saved.autoplayRadio
        : DEFAULT_APP_PREFERENCES.autoplayRadio,
    showLyricsByDefault: Boolean(saved.showLyricsByDefault),
    nowPlayingStyle: saved.nowPlayingStyle ?? DEFAULT_APP_PREFERENCES.nowPlayingStyle,
    downloadFormat: saved.downloadFormat ?? DEFAULT_APP_PREFERENCES.downloadFormat,
    downloadQuality: saved.downloadQuality ?? DEFAULT_APP_PREFERENCES.downloadQuality,
    lyricsOffsetSeconds:
      typeof saved.lyricsOffsetSeconds === 'number'
        ? saved.lyricsOffsetSeconds
        : DEFAULT_APP_PREFERENCES.lyricsOffsetSeconds,
    lyricsTranslateTo: saved.lyricsTranslateTo ?? DEFAULT_APP_PREFERENCES.lyricsTranslateTo,
    outputDeviceId: saved.outputDeviceId ?? DEFAULT_APP_PREFERENCES.outputDeviceId,
    shareListeningActivity:
      typeof saved.shareListeningActivity === 'boolean'
        ? saved.shareListeningActivity
        : DEFAULT_APP_PREFERENCES.shareListeningActivity,
  };
}

export function loadAppPreferences(userId?: string | null): AppPreferences {
  if (!userId) return { ...DEFAULT_APP_PREFERENCES };
  const saved = readJson<Partial<AppPreferences> | null>(scopedKey(userId, 'app_prefs'), null);
  return normalizeAppPreferences(saved);
}

export function saveAppPreferences(prefs: AppPreferences, userId?: string | null): void {
  if (!userId) return;
  writeJson(scopedKey(userId, 'app_prefs'), prefs);
}

export function loadListeningStats(userId?: string | null): ListeningStatsSnapshot {
  if (!userId) return { ...EMPTY_LISTENING_STATS, tracks: {} };
  const saved = readJson<Partial<ListeningStatsSnapshot> | null>(
    scopedKey(userId, 'listening_stats'),
    null
  );
  return {
    totalPlays: typeof saved?.totalPlays === 'number' ? saved.totalPlays : 0,
    totalListenSeconds:
      typeof saved?.totalListenSeconds === 'number' ? saved.totalListenSeconds : 0,
    tracks: saved?.tracks && typeof saved.tracks === 'object' ? saved.tracks : {},
  };
}

export function saveListeningStats(
  stats: ListeningStatsSnapshot,
  userId?: string | null
): void {
  if (!userId) return;
  writeJson(scopedKey(userId, 'listening_stats'), stats);
}

export function normalizeRecentSearches(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(clean);
    if (out.length >= 16) break;
  }
  return out;
}

export function loadRecentSearches(userId?: string | null): string[] {
  if (!userId) return [];
  return normalizeRecentSearches(
    readJson<string[]>(scopedKey(userId, 'recent_searches'), [])
  );
}

export function saveRecentSearches(items: string[], userId?: string | null): void {
  if (!userId) return;
  writeJson(scopedKey(userId, 'recent_searches'), normalizeRecentSearches(items));
}

export function normalizeLastPlayback(
  saved: Partial<LastPlaybackSnapshot> | null | undefined
): LastPlaybackSnapshot | null {
  if (!saved || !saved.currentTrack || !saved.currentTrack.id) return null;
  const rawQueue = Array.isArray(saved.queue)
    ? saved.queue.filter((t): t is Track => Boolean(t && t.id && t.title))
    : [];
  let queue = rawQueue.length > 0 ? rawQueue : [saved.currentTrack];
  let idx =
    typeof saved.currentIndex === 'number' &&
    saved.currentIndex >= 0 &&
    saved.currentIndex < queue.length
      ? saved.currentIndex
      : queue.findIndex((t) => t.id === saved.currentTrack?.id);
  if (idx < 0) {
    queue = [saved.currentTrack, ...queue];
    idx = 0;
  }
  const currentTrack = queue[idx] ?? saved.currentTrack;
  return {
    queue,
    currentIndex: idx,
    currentTrack,
    positionSeconds:
      typeof saved.positionSeconds === 'number' && Number.isFinite(saved.positionSeconds)
        ? Math.max(0, saved.positionSeconds)
        : 0,
    durationSeconds:
      typeof saved.durationSeconds === 'number' && Number.isFinite(saved.durationSeconds)
        ? Math.max(0, saved.durationSeconds)
        : currentTrack.durationSeconds,
    shuffle: Boolean(saved.shuffle),
    repeat: saved.repeat === 'one' || saved.repeat === 'all' ? saved.repeat : 'off',
    effect: saved.effect ?? 'normal',
    updatedAt: typeof saved.updatedAt === 'number' ? saved.updatedAt : Date.now(),
    deviceLabel: typeof saved.deviceLabel === 'string' ? saved.deviceLabel : undefined,
  };
}

export function loadLastPlayback(userId?: string | null): LastPlaybackSnapshot | null {
  if (!userId) return null;
  const saved = readJson<Partial<LastPlaybackSnapshot> | null>(
    scopedKey(userId, 'last_playback'),
    null
  );
  return normalizeLastPlayback(saved);
}

export function saveLastPlayback(
  playback: LastPlaybackSnapshot | null,
  userId?: string | null
): void {
  if (!userId) return;
  if (!playback) {
    localStorage.removeItem(scopedKey(userId, 'last_playback'));
    return;
  }
  writeJson(scopedKey(userId, 'last_playback'), playback);
}

export function loadAuthSession(): AuthSession | null {
  return readJson<AuthSession | null>(GLOBAL_KEYS.authSession, null);
}

export function saveAuthSession(session: AuthSession | null): void {
  if (!session) {
    localStorage.removeItem(GLOBAL_KEYS.authSession);
    return;
  }
  writeJson(GLOBAL_KEYS.authSession, session);
}

export function loadGuestDismissed(): boolean {
  return readJson<boolean>(GLOBAL_KEYS.guestDismissed, false);
}

export function saveGuestDismissed(val: boolean): void {
  writeJson(GLOBAL_KEYS.guestDismissed, val);
}

export function loadWelcomeCompleted(): boolean {
  return readJson<boolean>(GLOBAL_KEYS.welcomeCompleted, false);
}

export function saveWelcomeCompleted(val: boolean): void {
  writeJson(GLOBAL_KEYS.welcomeCompleted, val);
}
