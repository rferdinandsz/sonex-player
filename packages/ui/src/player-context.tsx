import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  APP_CONFIG,
  computeSyncedPosition,
  createDefaultAudioSettings,
  createInitialQueueState,
  cycleRepeatMode,
  enqueueTrack,
  EQ_PRESETS,
  evaluateReleaseUpdate,
  getCurrentTrack,
  getNextIndex,
  getPreviousIndex,
  normalizeJamCode,
  playTrackWithQueue,
  type AppPreferences,
  type AudioEffectPreset,
  type AuthSession,
  type CustomAudioSettings,
  type DownloadFormat,
  type DownloadProgress,
  type DownloadQuality,
  type DownloadedTrack,
  type EqPresetId,
  type EvaluatedReleaseUpdate,
  type ExportAudioRequest,
  type FirebaseClientConfig,
  type JamPlaybackState,
  type JamRoomSnapshot,
  type LastPlaybackSnapshot,
  type ListeningStatsSnapshot,
  type LocalFolder,
  type LocalTagEditInput,
  type LyricsResult,
  type MusicBackend,
  type Playlist,
  type ReleaseManifest,
  type RepeatMode,
  type SleepTimerState,
  type SocialUserEntry,
  type SpotifyConnectionStatus,
  type SpotifySyncResult,
  type ToastMessage,
  type Track,
  type UpdateDownloadProgress,
  type UserLibrarySnapshot,
  type UserProfile,
  type YouTubeMusicConnectionStatus,
  type YouTubeMusicSyncResult,
} from '@player/core';
import { AudioEffectsPipeline, presetToAudioSettings } from './audio-effects.js';
import { FirebasePlatformClient } from './firebase-platform.js';
import {
  clearLegacyUnscopedUserData,
  DEFAULT_APP_PREFERENCES,
  EMPTY_LISTENING_STATS,
  loadAppPreferences,
  loadAudioSettings,
  loadAuthSession,
  loadLastPlayback,
  loadLikedTracks,
  loadListeningStats,
  loadPlaylists,
  loadRecentSearches,
  loadRecentTracks,
  loadVolume,
  normalizeAppPreferences,
  normalizeAudioSettings,
  normalizeLastPlayback,
  normalizeRecentSearches,
  saveAppPreferences,
  saveAudioSettings,
  saveAuthSession,
  saveLastPlayback,
  saveLikedTracks,
  saveListeningStats,
  savePlaylists,
  saveRecentSearches,
  saveRecentTracks,
  saveVolume,
} from './storage.js';

function detectDeviceLabel(): string {
  if (typeof window !== 'undefined' && (window as { electronMusicApi?: unknown }).electronMusicApi) {
    return 'Desktop';
  }
  return 'Mobile / Web';
}

function capPlaybackQueue(
  tracks: Track[],
  currentIndex: number,
  maxItems = 40
): { queue: Track[]; currentIndex: number } {
  if (tracks.length <= maxItems) {
    return { queue: tracks, currentIndex };
  }
  const half = Math.floor(maxItems / 2);
  let start = Math.max(0, currentIndex - half);
  if (start + maxItems > tracks.length) {
    start = Math.max(0, tracks.length - maxItems);
  }
  return {
    queue: tracks.slice(start, start + maxItems),
    currentIndex: Math.max(0, currentIndex - start),
  };
}
import {
  DEFAULT_ADAPTIVE_PALETTE,
  extractCoverPalette,
} from './utils/coverColor.js';

interface PlayerContextValue {
  backend: MusicBackend;
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  isPlaying: boolean;
  isLoadingStream: boolean;
  streamError: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
  effect: AudioEffectPreset;
  audioSettings: CustomAudioSettings;
  lyrics: LyricsResult | null;
  isLoadingLyrics: boolean;
  likedTracks: Track[];
  recentTracks: Track[];
  recentSearches: string[];
  playlists: Playlist[];
  downloads: DownloadedTrack[];
  downloadProgress: Record<string, DownloadProgress>;
  localFolders: LocalFolder[];
  localTracks: Track[];
  isScanningLocal: boolean;
  isCurrentTrackOffline: boolean;
  jamRoom: JamRoomSnapshot | null;
  jamClientId: string | null;
  jamConnected: boolean;
  jamError: string | null;
  currentUser: UserProfile | null;
  authLoading: boolean;
  authError: string | null;
  requireAuth: (featureName?: string) => boolean;
  playTrack: (track: Track, queue?: Track[]) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  playNext: () => Promise<void>;
  playPrevious: () => Promise<void>;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setEffect: (preset: AudioEffectPreset) => void;
  updateAudioSettings: (patch: Partial<CustomAudioSettings>) => void;
  applyEqPreset: (preset: Exclude<EqPresetId, 'custom'>) => void;
  readVisualizerBins: (target: Uint8Array<ArrayBuffer>) => boolean;
  addToQueue: (track: Track, playNext?: boolean) => void;
  removeFromQueue: (trackId: string) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  clearUpcomingQueue: () => void;
  toggleLike: (track: Track) => void;
  isLiked: (trackId: string) => boolean;
  isDownloaded: (trackId: string) => boolean;
  downloadTrack: (
    track: Track,
    formatOverride?: DownloadFormat,
    qualityOverride?: DownloadQuality
  ) => Promise<void>;
  downloadMany: (tracks: Track[]) => Promise<void>;
  removeDownload: (trackId: string) => Promise<void>;
  openDownloadsFolder: () => Promise<void>;
  exportTrackWithEffects: (req: ExportAudioRequest) => Promise<string | null>;
  addLocalFolder: () => Promise<void>;
  rescanLocalFolders: () => Promise<void>;
  removeLocalFolder: (folderPath: string) => Promise<void>;
  importLocalFiles: (files: File[]) => Promise<void>;
  removeLocalTrack: (trackId: string) => Promise<void>;
  editLocalTrackTags: (input: LocalTagEditInput) => Promise<void>;
  leaderboard: SocialUserEntry[];
  friends: SocialUserEntry[];
  socialLoading: boolean;
  refreshSocial: () => Promise<void>;
  searchSocialUsers: (query: string) => Promise<SocialUserEntry[]>;
  addFriend: (friendId: string) => Promise<void>;
  removeFriend: (friendId: string) => Promise<void>;
  createPlaylist: (name: string, initialTrack?: Track) => Playlist;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  deletePlaylist: (playlistId: string) => void;
  createJamRoom: () => void;
  joinJamRoom: (code: string) => void;
  leaveJamRoom: () => void;
  sendJamChat: (text: string) => void;
  registerAccount: (input: {
    username: string;
    displayName?: string;
    email: string;
    password: string;
  }) => Promise<void>;
  loginAccount: (input: { identifier: string; password: string }) => Promise<void>;
  loginWithProvider: (provider: 'google' | 'apple') => Promise<void>;
  logoutAccount: () => Promise<void>;
  firebaseEnabled: boolean;
  appPrefs: AppPreferences;
  updateAppPrefs: (patch: Partial<AppPreferences>) => void;
  resetAppPrefs: () => void;
  listeningStats: ListeningStatsSnapshot;
  clearListeningStats: () => void;
  sleepTimer: SleepTimerState;
  setSleepTimerMinutes: (minutes: number) => void;
  setSleepTimerEndOfTrack: () => void;
  clearSleepTimer: () => void;
  toasts: ToastMessage[];
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  ytmStatus: YouTubeMusicConnectionStatus;
  ytmConnecting: boolean;
  connectYouTubeMusicWindow: () => Promise<void>;
  importYouTubeMusicCookies: () => Promise<void>;
  syncYouTubeMusic: () => Promise<void>;
  disconnectYouTubeMusic: () => Promise<void>;
  importGoogleTakeout: () => Promise<void>;
  spotifyStatus: SpotifyConnectionStatus;
  spotifyConnecting: boolean;
  connectSpotifyWindow: () => Promise<void>;
  connectSpotifyCredentials: (clientId: string, clientSecret: string) => Promise<void>;
  syncSpotify: () => Promise<void>;
  disconnectSpotify: () => Promise<void>;
  lastSyncedAt: number | null;
  isSyncingCloud: boolean;
  hasPasswordAuth: boolean;
  syncAccountNow: () => Promise<void>;
  recordSearchQuery: (term: string) => void;
  removeSearchHistoryItem: (term: string) => void;
  clearSearchHistory: () => void;
  lastPlaybackInfo: { deviceLabel?: string; updatedAt: number } | null;
  updateAccountProfile: (patch: {
    username?: string;
    displayName?: string;
    bio?: string;
    avatarUrl?: string | null;
  }) => Promise<void>;
  changeAccountPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  deleteAccount: (passwordOrConfirm: string) => Promise<void>;
  exportAccountData: () => void;
  checkUsernameAvailability: (
    username: string
  ) => Promise<{ available: boolean; normalized: string; reason?: string }>;
  appVersion: string;
  releaseUpdate: EvaluatedReleaseUpdate | null;
  updateModalOpen: boolean;
  isCheckingUpdate: boolean;
  updateProgress: UpdateDownloadProgress | null;
  isInstallingUpdate: boolean;
  updateError: string | null;
  checkForUpdates: (notifyIfLatest?: boolean) => Promise<void>;
  installAvailableUpdate: () => Promise<void>;
  openReleaseDownloadUrl: () => Promise<void>;
  dismissOptionalUpdate: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

function toWebSocketUrl(httpUrl: string): string {
  const cleaned = httpUrl.trim().replace(/\/$/, '') || window.location.origin;
  if (cleaned.startsWith('https://')) return `wss://${cleaned.slice(8)}/ws/jam`;
  if (cleaned.startsWith('http://')) return `ws://${cleaned.slice(7)}/ws/jam`;
  if (cleaned.startsWith('ws://') || cleaned.startsWith('wss://')) {
    return cleaned.endsWith('/ws/jam') ? cleaned : `${cleaned}/ws/jam`;
  }
  return `ws://${cleaned}/ws/jam`;
}

export function PlayerProvider({
  backend,
  platformApiUrl,
  firebaseConfig,
  onRequireAuth,
  children,
}: {
  backend: MusicBackend;
  platformApiUrl: string;
  firebaseConfig?: FirebaseClientConfig | null;
  onRequireAuth?: () => void;
  children: React.ReactNode;
}) {
  const [authSession, setAuthSession] = useState<AuthSession | null>(() => loadAuthSession());
  const initialUid = authSession?.user?.id ?? null;

  const [queueState, setQueueState] = useState(createInitialQueueState);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingStream, setIsLoadingStream] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(() => loadVolume());
  const [effect, setEffectState] = useState<AudioEffectPreset>('normal');
  const [audioSettings, setAudioSettings] = useState<CustomAudioSettings>(() =>
    loadAudioSettings(initialUid)
  );
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false);
  const [likedTracks, setLikedTracks] = useState<Track[]>(() => loadLikedTracks(initialUid));
  const [recentTracks, setRecentTracks] = useState<Track[]>(() => loadRecentTracks(initialUid));
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadRecentSearches(initialUid)
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() => loadPlaylists(initialUid));
  const [downloads, setDownloads] = useState<DownloadedTrack[]>([]);
  const [downloadProgress, setDownloadProgress] = useState<
    Record<string, DownloadProgress>
  >({});
  const [localFolders, setLocalFolders] = useState<LocalFolder[]>([]);
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [isScanningLocal, setIsScanningLocal] = useState(false);

  const [jamRoom, setJamRoom] = useState<JamRoomSnapshot | null>(null);
  const [jamClientId, setJamClientId] = useState<string | null>(null);
  const [jamConnected, setJamConnected] = useState(false);
  const [jamError, setJamError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [appPrefs, setAppPrefs] = useState<AppPreferences>(() => loadAppPreferences(initialUid));
  const [listeningStats, setListeningStats] = useState<ListeningStatsSnapshot>(() =>
    loadListeningStats(initialUid)
  );
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState>({
    mode: 'off',
    remainingSeconds: 0,
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<SocialUserEntry[]>([]);
  const [friends, setFriends] = useState<SocialUserEntry[]>([]);
  const [socialLoading, setSocialLoading] = useState(false);
  const [ytmStatus, setYtmStatus] = useState<YouTubeMusicConnectionStatus>({
    connected: false,
  });
  const [ytmConnecting, setYtmConnecting] = useState(false);
  const [spotifyStatus, setSpotifyStatus] = useState<SpotifyConnectionStatus>({
    connected: false,
  });
  const [spotifyConnecting, setSpotifyConnecting] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [lastPlaybackInfo, setLastPlaybackInfo] = useState<{
    deviceLabel?: string;
    updatedAt: number;
  } | null>(null);
  const [appVersion, setAppVersion] = useState<string>(APP_CONFIG.version);
  const [releaseManifest, setReleaseManifest] = useState<ReleaseManifest | null>(null);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<string | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<UpdateDownloadProgress | null>(null);
  const [isInstallingUpdate, setIsInstallingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fxRef = useRef<AudioEffectsPipeline | null>(null);
  const queueStateRef = useRef(queueState);
  const audioSettingsRef = useRef(audioSettings);
  const appPrefsRef = useRef(appPrefs);
  const sleepTimerRef = useRef(sleepTimer);
  const volumeRef = useRef(volume);
  const authSessionRef = useRef(authSession);
  const onRequireAuthRef = useRef(onRequireAuth);
  const fadeRafRef = useRef<number | null>(null);
  const loadRequestIdRef = useRef(0);
  const retryCountRef = useRef(0);
  const jamWsRef = useRef<WebSocket | null>(null);
  const jamUnsubRef = useRef<(() => void) | null>(null);
  const jamRoomCodeRef = useRef<string | null>(null);
  const suppressJamEchoRef = useRef(false);
  const suppressCloudPushRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const playbackSyncTimerRef = useRef<number | null>(null);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const effectRef = useRef<AudioEffectPreset>(effect);
  const recentSearchesRef = useRef<string[]>(recentSearches);
  const lastPlaybackPushAtRef = useRef(0);
  const lastPlaybackUpdatedAtRef = useRef(0);
  const isPlayingRef = useRef(false);

  const firebaseClient = useMemo(
    () => (firebaseConfig ? new FirebasePlatformClient(firebaseConfig) : null),
    [firebaseConfig]
  );
  const cleanPlatformBase = useMemo(() => platformApiUrl.replace(/\/$/, ''), [platformApiUrl]);

  queueStateRef.current = queueState;
  audioSettingsRef.current = audioSettings;
  appPrefsRef.current = appPrefs;
  sleepTimerRef.current = sleepTimer;
  volumeRef.current = volume;
  authSessionRef.current = authSession;
  onRequireAuthRef.current = onRequireAuth;
  jamRoomCodeRef.current = jamRoom?.code ?? null;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  effectRef.current = effect;
  recentSearchesRef.current = recentSearches;
  isPlayingRef.current = isPlaying;

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 2800);
  }, []);

  const requireAuth = useCallback(
    (featureName?: string): boolean => {
      if (authSessionRef.current?.user) {
        return true;
      }
      showToast(
        featureName
          ? `Sign in to your SoneX account to use ${featureName}.`
          : 'Sign in to your SoneX account to unlock this feature.',
        'info'
      );
      onRequireAuthRef.current?.();
      return false;
    },
    [showToast]
  );

  const hydrateUserCache = useCallback((userId: string) => {
    clearLegacyUnscopedUserData();
    const prefs = loadAppPreferences(userId);
    const fxSettings = loadAudioSettings(userId);
    setLikedTracks(loadLikedTracks(userId));
    setPlaylists(loadPlaylists(userId));
    setRecentTracks(loadRecentTracks(userId));
    setRecentSearches(loadRecentSearches(userId));
    setAppPrefs(prefs);
    setAudioSettings(fxSettings);
    setListeningStats(loadListeningStats(userId));
    const savedPlayback = loadLastPlayback(userId);
    if (savedPlayback && !audioRef.current?.src) {
      setQueueState((prev) => ({
        ...prev,
        tracks: savedPlayback.queue,
        currentIndex: savedPlayback.currentIndex,
        shuffle: savedPlayback.shuffle,
        repeat: savedPlayback.repeat,
      }));
      if (savedPlayback.effect) {
        setEffectState(savedPlayback.effect);
      }
      setCurrentTime(savedPlayback.positionSeconds);
      currentTimeRef.current = savedPlayback.positionSeconds;
      const dur = savedPlayback.durationSeconds ?? savedPlayback.currentTrack?.durationSeconds ?? 0;
      setDuration(dur);
      durationRef.current = dur;
      lastPlaybackUpdatedAtRef.current = savedPlayback.updatedAt;
      setLastPlaybackInfo({
        deviceLabel: savedPlayback.deviceLabel,
        updatedAt: savedPlayback.updatedAt,
      });
    }
    if (audioRef.current) {
      fxRef.current?.applySettings(audioRef.current, fxSettings);
    }
    fxRef.current?.applyOutputProcessing({
      normalizeVolume: prefs.normalizeVolume,
      monoAudio: prefs.monoAudio,
    });
  }, []);

  const resetToGuestState = useCallback(() => {
    clearLegacyUnscopedUserData();
    if (playbackSyncTimerRef.current) {
      window.clearTimeout(playbackSyncTimerRef.current);
      playbackSyncTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setIsPlaying(false);
    isPlayingRef.current = false;
    setCurrentTime(0);
    currentTimeRef.current = 0;
    setDuration(0);
    durationRef.current = 0;
    setStreamError(null);
    setQueueState(createInitialQueueState());
    setLyrics(null);
    setLikedTracks([]);
    setPlaylists([]);
    setRecentTracks([]);
    setRecentSearches([]);
    setLastPlaybackInfo(null);
    lastPlaybackUpdatedAtRef.current = 0;
    setDownloads([]);
    setDownloadProgress({});
    setLocalFolders([]);
    setLocalTracks([]);
    setLeaderboard([]);
    setFriends([]);
    const defaultPrefs = { ...DEFAULT_APP_PREFERENCES };
    const defaultFx = createDefaultAudioSettings();
    setAppPrefs(defaultPrefs);
    setAudioSettings(defaultFx);
    setEffectState('normal');
    setListeningStats({ ...EMPTY_LISTENING_STATS, tracks: {} });
    setSleepTimer({ mode: 'off', remainingSeconds: 0 });
    setYtmStatus({ connected: false });
    setSpotifyStatus({ connected: false });
    setLastSyncedAt(null);
    if (audioRef.current) {
      fxRef.current?.applySettings(audioRef.current, defaultFx);
    }
    fxRef.current?.applyOutputProcessing({
      normalizeVolume: defaultPrefs.normalizeVolume,
      monoAudio: defaultPrefs.monoAudio,
    });
    jamUnsubRef.current?.();
    jamUnsubRef.current = null;
    jamWsRef.current?.close();
    jamWsRef.current = null;
    setJamRoom(null);
    setJamClientId(null);
    setJamConnected(false);
  }, []);

  const updateAppPrefs = useCallback(
    (patch: Partial<AppPreferences>) => {
      if (!requireAuth('Preferences & Settings')) return;
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setAppPrefs((prev) => {
        const next: AppPreferences = { ...prev, ...patch };
        saveAppPreferences(next, uid);
        fxRef.current?.applyOutputProcessing({
          normalizeVolume: next.normalizeVolume,
          monoAudio: next.monoAudio,
        });
        return next;
      });
    },
    [requireAuth]
  );

  const resetAppPrefs = useCallback(() => {
    if (!requireAuth('Preferences & Settings')) return;
    const uid = authSessionRef.current?.user?.id;
    if (!uid) return;
    const defaults = { ...DEFAULT_APP_PREFERENCES };
    setAppPrefs(defaults);
    saveAppPreferences(defaults, uid);
    fxRef.current?.applyOutputProcessing({
      normalizeVolume: defaults.normalizeVolume,
      monoAudio: defaults.monoAudio,
    });
    showToast('Settings reset to defaults', 'info');
  }, [requireAuth, showToast]);

  const clearListeningStats = useCallback(() => {
    if (!requireAuth('Listening Stats')) return;
    const uid = authSessionRef.current?.user?.id;
    if (!uid) return;
    const empty: ListeningStatsSnapshot = {
      totalPlays: 0,
      totalListenSeconds: 0,
      tracks: {},
    };
    setListeningStats(empty);
    saveListeningStats(empty, uid);
    showToast('Listening history & stats cleared', 'info');
  }, [requireAuth, showToast]);

  const recordSearchQuery = useCallback((term: string) => {
    const clean = term.trim();
    const uid = authSessionRef.current?.user?.id;
    if (!clean || !uid) return;
    setRecentSearches((prev) => {
      const next = normalizeRecentSearches([
        clean,
        ...prev.filter((item) => item.toLowerCase() !== clean.toLowerCase()),
      ]);
      saveRecentSearches(next, uid);
      return next;
    });
  }, []);

  const removeSearchHistoryItem = useCallback((term: string) => {
    const uid = authSessionRef.current?.user?.id;
    if (!uid) return;
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item !== term);
      saveRecentSearches(next, uid);
      return next;
    });
  }, []);

  const clearSearchHistory = useCallback(() => {
    const uid = authSessionRef.current?.user?.id;
    if (!uid) return;
    setRecentSearches([]);
    saveRecentSearches([], uid);
  }, []);

  const buildCurrentPlaybackSnapshot = useCallback(
    (posOverride?: number): LastPlaybackSnapshot | null => {
      const state = queueStateRef.current;
      const cur = getCurrentTrack(state);
      if (!cur) return null;
      const { queue, currentIndex } = capPlaybackQueue(state.tracks, state.currentIndex, 40);
      const rawPos = posOverride ?? audioRef.current?.currentTime ?? currentTimeRef.current;
      const safePos = Number.isFinite(rawPos) ? Math.max(0, Math.round(rawPos)) : 0;
      const audioDur = audioRef.current?.duration;
      const safeDur =
        typeof audioDur === 'number' && Number.isFinite(audioDur) && audioDur > 0
          ? Math.round(audioDur)
          : durationRef.current > 0
            ? Math.round(durationRef.current)
            : cur.durationSeconds;
      return {
        queue,
        currentIndex,
        currentTrack: cur,
        positionSeconds: safePos,
        durationSeconds: safeDur,
        shuffle: state.shuffle,
        repeat: state.repeat,
        effect: effectRef.current,
        updatedAt: Date.now(),
        deviceLabel: detectDeviceLabel(),
      };
    },
    []
  );

  const persistPlaybackSnapshot = useCallback(
    (opts?: { immediateCloud?: boolean; keepalive?: boolean; posOverride?: number }) => {
      const user = authSessionRef.current?.user;
      const token = authSessionRef.current?.token;
      if (!user || !token || suppressCloudPushRef.current) return;
      const snap = buildCurrentPlaybackSnapshot(opts?.posOverride);
      if (!snap) return;

      lastPlaybackUpdatedAtRef.current = snap.updatedAt;
      saveLastPlayback(snap, user.id);

      const sendCloud = () => {
        lastPlaybackPushAtRef.current = Date.now();
        if (firebaseClient) {
          void firebaseClient.pushPlaybackState(user.id, snap).catch(() => undefined);
          return;
        }
        void fetch(`${cleanPlatformBase}/api/library/playback`, {
          method: 'PUT',
          keepalive: Boolean(opts?.keepalive),
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            playbackState: snap,
          }),
        }).catch(() => undefined);
      };

      if (opts?.immediateCloud) {
        if (playbackSyncTimerRef.current) {
          window.clearTimeout(playbackSyncTimerRef.current);
          playbackSyncTimerRef.current = null;
        }
        sendCloud();
        return;
      }

      if (playbackSyncTimerRef.current) window.clearTimeout(playbackSyncTimerRef.current);
      playbackSyncTimerRef.current = window.setTimeout(() => {
        playbackSyncTimerRef.current = null;
        sendCloud();
      }, 900);
    },
    [buildCurrentPlaybackSnapshot, cleanPlatformBase, firebaseClient]
  );

  const setSleepTimerMinutes = useCallback(
    (minutes: number) => {
      if (!requireAuth('Sleep Timer')) return;
      const secs = Math.max(60, Math.round(minutes * 60));
      setSleepTimer({ mode: 'minutes', remainingSeconds: secs });
      showToast(`Sleep timer set for ${minutes} min`, 'success');
    },
    [requireAuth, showToast]
  );

  const setSleepTimerEndOfTrack = useCallback(() => {
    if (!requireAuth('Sleep Timer')) return;
    setSleepTimer({ mode: 'end_of_track', remainingSeconds: 0 });
    showToast('Will pause at the end of this track', 'success');
  }, [requireAuth, showToast]);

  const clearSleepTimer = useCallback(() => {
    setSleepTimer({ mode: 'off', remainingSeconds: 0 });
    if (audioRef.current) {
      audioRef.current.volume = volumeRef.current;
    }
    showToast('Sleep timer turned off', 'info');
  }, [showToast]);
  const currentUser = authSession?.user ?? null;

  const currentTrack = useMemo(() => getCurrentTrack(queueState), [queueState]);
  const isCurrentTrackOffline = useMemo(
    () =>
      currentTrack
        ? currentTrack.source === 'local' || downloads.some((d) => d.id === currentTrack.id)
        : false,
    [currentTrack, downloads]
  );

  const sendJamSync = useCallback(
    (override?: Partial<JamPlaybackState>) => {
      if (suppressJamEchoRef.current) return;

      const state = queueStateRef.current;
      const track = getCurrentTrack(state);
      const playback: JamPlaybackState = {
        currentTrack: track,
        queue: state.tracks,
        currentIndex: state.currentIndex,
        isPlaying: override?.isPlaying ?? !(audioRef.current?.paused ?? true),
        positionSeconds: override?.positionSeconds ?? (audioRef.current?.currentTime || 0),
        updatedAt: Date.now(),
        ...override,
      };

      if (firebaseClient && jamRoomCodeRef.current) {
        void firebaseClient.syncJamPlayback(jamRoomCodeRef.current, playback);
        return;
      }

      const ws = jamWsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'sync_playback', playback }));
    },
    [firebaseClient]
  );

  const refreshDownloads = useCallback(async () => {
    if (!authSessionRef.current?.user || !backend.listDownloads) {
      setDownloads([]);
      return;
    }
    try {
      const list = await backend.listDownloads();
      setDownloads(list);
    } catch {
      // Ignore storage read failure
    }
  }, [backend]);

  const refreshLocalLibrary = useCallback(async () => {
    if (!authSessionRef.current?.user || !backend.getLocalLibrary) {
      setLocalFolders([]);
      setLocalTracks([]);
      return;
    }
    try {
      const state = await backend.getLocalLibrary();
      setLocalFolders(state.folders);
      setLocalTracks(state.tracks);
    } catch {
      // Ignore local library read failure
    }
  }, [backend]);

  useEffect(() => {
    if (!currentUser) {
      setDownloads([]);
      setLocalFolders([]);
      setLocalTracks([]);
      return;
    }
    void refreshDownloads();
    void refreshLocalLibrary();
  }, [currentUser, refreshDownloads, refreshLocalLibrary]);

  const recordRecent = useCallback(
    (track: Track) => {
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setRecentTracks((prev) => {
        const next = [track, ...prev.filter((t) => t.id !== track.id)].slice(0, 40);
        saveRecentTracks(next, uid);
        return next;
      });
      setListeningStats((prev) => {
        const existing = prev.tracks[track.id];
        const next: ListeningStatsSnapshot = {
          totalPlays: prev.totalPlays + 1,
          totalListenSeconds: prev.totalListenSeconds,
          tracks: {
            ...prev.tracks,
            [track.id]: {
              track,
              plays: (existing?.plays ?? 0) + 1,
              listenSeconds: existing?.listenSeconds ?? 0,
              lastPlayedAt: Date.now(),
            },
          },
        };
        saveListeningStats(next, uid);
        return next;
      });
      if (track.source !== 'local') {
        void backend.reportYouTubePlayback?.(track.id);
      }
    },
    [backend]
  );

  const loadAndPlay = useCallback(
    async (track: Track, startAtSeconds = 0, shouldPlay = true) => {
      const audio = audioRef.current;
      if (!audio) return;

      const reqId = ++loadRequestIdRef.current;
      retryCountRef.current = 0;
      setIsLoadingStream(true);
      setStreamError(null);
      setCurrentTime(startAtSeconds);
      currentTimeRef.current = startAtSeconds;
      const nextDur = track.durationSeconds ?? 0;
      setDuration(nextDur);
      durationRef.current = nextDur;
      setLastPlaybackInfo(null);
      recordRecent(track);

      try {
        const streamUrl = await backend.getPlayableStreamUrl(track.id);
        if (loadRequestIdRef.current !== reqId) return;

        fxRef.current?.attach(audio);
        await fxRef.current?.resumeIfNeeded();

        audio.src = streamUrl;
        const targetVol = volumeRef.current;
        const crossfadeMs = Math.min(4000, appPrefsRef.current.crossfadeSeconds * 450);
        audio.volume = crossfadeMs > 0 && shouldPlay ? Math.min(0.15, targetVol) : targetVol;
        if (startAtSeconds > 0) {
          await new Promise<void>((seekResolve) => {
            let done = false;
            const finishSeek = () => {
              if (done) return;
              done = true;
              audio.removeEventListener('loadedmetadata', onMeta);
              try {
                audio.currentTime = startAtSeconds;
              } catch {
                // Ignore seek error on non-seekable streams
              }
              seekResolve();
            };
            const onMeta = () => finishSeek();
            if (audio.readyState >= 1) {
              finishSeek();
              return;
            }
            audio.addEventListener('loadedmetadata', onMeta, { once: true });
            window.setTimeout(finishSeek, 2500);
          });
          if (loadRequestIdRef.current !== reqId) return;
        }
        fxRef.current?.applySettings(audio, audioSettingsRef.current);
        fxRef.current?.applyOutputProcessing({
          normalizeVolume: appPrefsRef.current.normalizeVolume,
          monoAudio: appPrefsRef.current.monoAudio,
        });
        if (shouldPlay) {
          await audio.play();
          if (crossfadeMs > 0) {
            if (fadeRafRef.current) window.cancelAnimationFrame(fadeRafRef.current);
            const startTs = performance.now();
            const startVol = audio.volume;
            const stepFade = (nowTs: number) => {
              const t = Math.min(1, (nowTs - startTs) / crossfadeMs);
              const goal = volumeRef.current;
              audio.volume = Math.min(1, Math.max(0, startVol + (goal - startVol) * t));
              if (t < 1 && !audio.paused) {
                fadeRafRef.current = window.requestAnimationFrame(stepFade);
              }
            };
            fadeRafRef.current = window.requestAnimationFrame(stepFade);
          }
        }
      } catch (err) {
        if (loadRequestIdRef.current !== reqId) return;
        setIsPlaying(false);
        setStreamError(
          err instanceof Error ? err.message : 'Unable to play this track right now.'
        );
      } finally {
        if (loadRequestIdRef.current === reqId) {
          setIsLoadingStream(false);
        }
      }
    },
    [backend, recordRecent]
  );

  const applyRemoteJamPlayback = useCallback(
    async (playback: JamPlaybackState) => {
      const audio = audioRef.current;
      if (!audio) return;

      suppressJamEchoRef.current = true;
      try {
        const current = getCurrentTrack(queueStateRef.current);
        const targetPos = computeSyncedPosition(
          playback.positionSeconds,
          playback.isPlaying,
          playback.updatedAt
        );

        setQueueState((prev) => ({
          ...prev,
          tracks: playback.queue,
          currentIndex: playback.currentIndex,
        }));

        if (playback.currentTrack && playback.currentTrack.id !== current?.id) {
          await loadAndPlay(playback.currentTrack, targetPos, playback.isPlaying);
          return;
        }

        if (playback.currentTrack) {
          if (Math.abs((audio.currentTime || 0) - targetPos) > 1.8) {
            audio.currentTime = targetPos;
            setCurrentTime(targetPos);
          }
          if (playback.isPlaying && audio.paused) {
            fxRef.current?.attach(audio);
            await fxRef.current?.resumeIfNeeded();
            await audio.play().catch(() => undefined);
          } else if (!playback.isPlaying && !audio.paused) {
            audio.pause();
          }
        }
      } finally {
        suppressJamEchoRef.current = false;
      }
    },
    [loadAndPlay]
  );

  const maybePopulateUpNext = useCallback(
    async (seedTrack: Track) => {
      if (!appPrefsRef.current.autoplayRadio || seedTrack.source === 'local') return;
      try {
        const upNext = await backend.getUpNext(seedTrack.id);
        if (upNext.length === 0) return;
        setQueueState((prev) => {
          const existingIds = new Set(prev.tracks.map((t) => t.id));
          const additions = upNext.filter((t) => !existingIds.has(t.id));
          if (additions.length === 0) return prev;
          return {
            ...prev,
            tracks: [...prev.tracks, ...additions],
          };
        });
      } catch {
        // Non-fatal if Up Next cannot be fetched
      }
    },
    [backend]
  );

  const playTrack = useCallback(
    async (track: Track, queue?: Track[]) => {
      const nextState = playTrackWithQueue(queueStateRef.current, track, queue);
      queueStateRef.current = nextState;
      setQueueState(nextState);
      await loadAndPlay(track);
      sendJamSync({
        currentTrack: track,
        queue: nextState.tracks,
        currentIndex: nextState.currentIndex,
        isPlaying: true,
        positionSeconds: 0,
      });
      if (nextState.tracks.length <= 2) {
        void maybePopulateUpNext(track);
      }
    },
    [loadAndPlay, maybePopulateUpNext, sendJamSync]
  );

  const playNext = useCallback(async () => {
    const state = queueStateRef.current;
    const nextIndex = getNextIndex(state);
    if (nextIndex < 0) {
      setIsPlaying(false);
      return;
    }
    if (state.repeat === 'one' && nextIndex === state.currentIndex && audioRef.current) {
      audioRef.current.currentTime = 0;
      await audioRef.current.play().catch(() => undefined);
      sendJamSync({ isPlaying: true, positionSeconds: 0 });
      return;
    }
    const nextTrack = state.tracks[nextIndex];
    if (!nextTrack) return;
    const nextState = { ...state, currentIndex: nextIndex };
    queueStateRef.current = nextState;
    setQueueState(nextState);
    await loadAndPlay(nextTrack);
    sendJamSync({
      currentTrack: nextTrack,
      queue: nextState.tracks,
      currentIndex: nextIndex,
      isPlaying: true,
      positionSeconds: 0,
    });
    if (nextIndex >= state.tracks.length - 1) {
      void maybePopulateUpNext(nextTrack);
    }
  }, [loadAndPlay, maybePopulateUpNext, sendJamSync]);

  const playPrevious = useCallback(async () => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) {
      audio.currentTime = 0;
      sendJamSync({ positionSeconds: 0 });
      return;
    }
    const state = queueStateRef.current;
    const prevIndex = getPreviousIndex(state);
    if (prevIndex < 0) return;
    const prevTrack = state.tracks[prevIndex];
    if (!prevTrack) return;
    const nextState = { ...state, currentIndex: prevIndex };
    queueStateRef.current = nextState;
    setQueueState(nextState);
    await loadAndPlay(prevTrack);
    sendJamSync({
      currentTrack: prevTrack,
      queue: nextState.tracks,
      currentIndex: prevIndex,
      isPlaying: true,
      positionSeconds: 0,
    });
  }, [loadAndPlay, sendJamSync]);

  const togglePlayPause = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.src && currentTrack) {
      const resumeAt = Math.max(0, currentTimeRef.current || 0);
      await loadAndPlay(currentTrack, resumeAt, true);
      sendJamSync({ isPlaying: true, positionSeconds: resumeAt });
      return;
    }
    if (audio.paused) {
      fxRef.current?.attach(audio);
      await fxRef.current?.resumeIfNeeded();
      await audio.play().catch(() => undefined);
      setLastPlaybackInfo(null);
      sendJamSync({ isPlaying: true, positionSeconds: audio.currentTime || 0 });
    } else {
      audio.pause();
      persistPlaybackSnapshot({ immediateCloud: true, posOverride: audio.currentTime || 0 });
      sendJamSync({ isPlaying: false, positionSeconds: audio.currentTime || 0 });
    }
  }, [currentTrack, loadAndPlay, persistPlaybackSnapshot, sendJamSync]);

  const seekTo = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio || !Number.isFinite(seconds)) return;
      const clamped = Math.max(0, seconds);
      setCurrentTime(clamped);
      currentTimeRef.current = clamped;
      if (audio.src) {
        audio.currentTime = clamped;
      }
      persistPlaybackSnapshot({ posOverride: clamped });
      sendJamSync({ positionSeconds: clamped });
    },
    [persistPlaybackSnapshot, sendJamSync]
  );

  const setVolume = useCallback((vol: number) => {
    if (fadeRafRef.current) {
      window.cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
    const clamped = Math.min(1, Math.max(0, vol));
    volumeRef.current = clamped;
    setVolumeState(clamped);
    saveVolume(clamped);
    if (audioRef.current) {
      audioRef.current.volume = clamped;
    }
  }, []);

  const toggleShuffle = useCallback(() => {
    setQueueState((prev) => ({ ...prev, shuffle: !prev.shuffle }));
  }, []);

  const cycleRepeat = useCallback(() => {
    setQueueState((prev) => ({ ...prev, repeat: cycleRepeatMode(prev.repeat) }));
  }, []);

  const updateAudioSettings = useCallback(
    (patch: Partial<CustomAudioSettings>) => {
      if (!requireAuth('Sound Studio & Equalizer')) return;
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setAudioSettings((prev) => {
        const next: CustomAudioSettings = { ...prev, ...patch };
        saveAudioSettings(next, uid);
        if (audioRef.current) {
          fxRef.current?.applySettings(audioRef.current, next);
        }
        return next;
      });
      setEffectState('custom');
    },
    [requireAuth]
  );

  const applyEqPreset = useCallback(
    (preset: Exclude<EqPresetId, 'custom'>) => {
      if (!requireAuth('Sound Studio & Equalizer')) return;
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setAudioSettings((prev) => {
        const next: CustomAudioSettings = {
          ...prev,
          eqPreset: preset,
          eqGains: [...EQ_PRESETS[preset]],
        };
        saveAudioSettings(next, uid);
        if (audioRef.current) {
          fxRef.current?.applySettings(audioRef.current, next);
        }
        return next;
      });
    },
    [requireAuth]
  );

  const setEffect = useCallback(
    (preset: AudioEffectPreset) => {
      if (!requireAuth('Sound Studio & Equalizer')) return;
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setEffectState(preset);
      setAudioSettings((prev) => {
        const next = presetToAudioSettings(preset, prev);
        saveAudioSettings(next, uid);
        if (audioRef.current) {
          fxRef.current?.applySettings(audioRef.current, next);
        }
        return next;
      });
    },
    [requireAuth]
  );

  const readVisualizerBins = useCallback((target: Uint8Array<ArrayBuffer>) => {
    return fxRef.current?.readFrequencyData(target) ?? false;
  }, []);

  const addToQueue = useCallback(
    (track: Track, playNextFlag = false) => {
      if (firebaseClient && jamRoomCodeRef.current && authSession?.user) {
        void firebaseClient.enqueueJamTrack(
          jamRoomCodeRef.current,
          authSession.user,
          track,
          playNextFlag
        );
        return;
      }
      const ws = jamWsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'enqueue', track, playNext: playNextFlag }));
        return;
      }
      setQueueState((prev) => enqueueTrack(prev, track, playNextFlag));
      showToast(playNextFlag ? `Playing next: ${track.title}` : `Added to queue: ${track.title}`, 'info');
    },
    [authSession?.user, firebaseClient, showToast]
  );

  const removeFromQueue = useCallback((trackId: string) => {
    setQueueState((prev) => {
      const idx = prev.tracks.findIndex((t) => t.id === trackId);
      if (idx < 0) return prev;
      const nextTracks = prev.tracks.filter((t) => t.id !== trackId);
      let nextIndex = prev.currentIndex;
      if (idx < prev.currentIndex) nextIndex -= 1;
      else if (idx === prev.currentIndex) {
        nextIndex = Math.min(nextIndex, nextTracks.length - 1);
      }
      return { ...prev, tracks: nextTracks, currentIndex: nextIndex };
    });
  }, []);

  const reorderQueue = useCallback((fromIndex: number, toIndex: number) => {
    setQueueState((prev) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.tracks.length ||
        toIndex >= prev.tracks.length
      ) {
        return prev;
      }
      const nextTracks = [...prev.tracks];
      const [moved] = nextTracks.splice(fromIndex, 1);
      nextTracks.splice(toIndex, 0, moved);
      let nextCurrent = prev.currentIndex;
      if (prev.currentIndex === fromIndex) {
        nextCurrent = toIndex;
      } else if (fromIndex < prev.currentIndex && toIndex >= prev.currentIndex) {
        nextCurrent -= 1;
      } else if (fromIndex > prev.currentIndex && toIndex <= prev.currentIndex) {
        nextCurrent += 1;
      }
      return { ...prev, tracks: nextTracks, currentIndex: nextCurrent };
    });
  }, []);

  const clearUpcomingQueue = useCallback(() => {
    setQueueState((prev) => {
      if (prev.currentIndex < 0 || prev.tracks.length <= 1) return prev;
      const current = prev.tracks[prev.currentIndex];
      if (!current) return prev;
      return { ...prev, tracks: [current], currentIndex: 0 };
    });
    showToast('Cleared upcoming queue', 'info');
  }, [showToast]);

  const toggleLike = useCallback(
    (track: Track) => {
      if (!requireAuth('Liked Songs')) return;
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setLikedTracks((prev) => {
        const exists = prev.some((t) => t.id === track.id);
        const next = exists ? prev.filter((t) => t.id !== track.id) : [track, ...prev];
        saveLikedTracks(next, uid);
        showToast(
          exists ? `Removed from Liked Songs` : `Saved "${track.title}" to Liked Songs`,
          exists ? 'info' : 'success'
        );
        return next;
      });
    },
    [requireAuth, showToast]
  );

  const isLiked = useCallback(
    (trackId: string) => likedTracks.some((t) => t.id === trackId),
    [likedTracks]
  );

  const isDownloaded = useCallback(
    (trackId: string) => downloads.some((d) => d.id === trackId),
    [downloads]
  );

  const downloadTrack = useCallback(
    async (
      track: Track,
      formatOverride?: DownloadFormat,
      qualityOverride?: DownloadQuality
    ) => {
      if (!requireAuth('Offline Downloads')) return;
      if (!backend.downloadTrack && !backend.downloadTrackWithFormat) return;
      const fmt = formatOverride ?? appPrefsRef.current.downloadFormat;
      const qual = qualityOverride ?? appPrefsRef.current.downloadQuality;

      setDownloadProgress((prev) => ({
        ...prev,
        [track.id]: {
          videoId: track.id,
          progress: 0,
          loadedBytes: 0,
          status: 'downloading',
        },
      }));
      try {
        const progressCb = (progress: DownloadProgress) => {
          setDownloadProgress((prev) => ({
            ...prev,
            [track.id]: progress,
          }));
        };
        if (backend.downloadTrackWithFormat) {
          await backend.downloadTrackWithFormat(track, fmt, qual, progressCb);
        } else if (backend.downloadTrack) {
          await backend.downloadTrack(track, progressCb);
        }
        await refreshDownloads();
        showToast(`Saved "${track.title}" as ${fmt.toUpperCase()}`, 'success');
      } catch (err) {
        setDownloadProgress((prev) => ({
          ...prev,
          [track.id]: {
            videoId: track.id,
            progress: 0,
            loadedBytes: 0,
            status: 'error',
            error: err instanceof Error ? err.message : 'Download failed',
          },
        }));
        showToast(
          err instanceof Error ? err.message : 'Download failed',
          'error'
        );
      }
    },
    [backend, refreshDownloads, requireAuth, showToast]
  );

  const exportTrackWithEffects = useCallback(
    async (req: ExportAudioRequest): Promise<string | null> => {
      if (!requireAuth('Audio Export Studio')) return null;
      if (!backend.exportTrackWithEffects) {
        showToast('Audio export is available in SoneX Desktop', 'info');
        return null;
      }
      showToast(`Rendering "${req.track.title}" (${req.format.toUpperCase()})...`, 'info');
      const res = await backend.exportTrackWithEffects(req);
      if (res?.filePath) {
        showToast(`Exported to ${res.filePath}`, 'success');
        return res.filePath;
      }
      return null;
    },
    [backend, requireAuth, showToast]
  );

  const editLocalTrackTags = useCallback(
    async (input: LocalTagEditInput) => {
      if (!requireAuth('Audio Tag Editor')) return;
      if (!backend.editLocalTrackTags) return;
      const state = await backend.editLocalTrackTags(input);
      setLocalFolders(state.folders);
      setLocalTracks(state.tracks);
      showToast('Updated audio file tags', 'success');
    },
    [backend, requireAuth, showToast]
  );

  const downloadMany = useCallback(
    async (tracks: Track[]) => {
      if (!requireAuth('Offline Downloads')) return;
      for (const track of tracks) {
        await downloadTrack(track);
      }
    },
    [downloadTrack, requireAuth]
  );

  const removeDownload = useCallback(
    async (trackId: string) => {
      if (!requireAuth('Offline Downloads')) return;
      if (!backend.removeDownload) return;
      await backend.removeDownload(trackId);
      setDownloadProgress((prev) => {
        const next = { ...prev };
        delete next[trackId];
        return next;
      });
      await refreshDownloads();
    },
    [backend, refreshDownloads, requireAuth]
  );

  const openDownloadsFolder = useCallback(async () => {
    if (!requireAuth('Offline Downloads')) return;
    if (backend.openDownloadsFolder) {
      await backend.openDownloadsFolder();
    }
  }, [backend, requireAuth]);

  const addLocalFolder = useCallback(async () => {
    if (!requireAuth('Local Music Library')) return;
    if (!backend.pickAndScanLocalFolder) return;
    setIsScanningLocal(true);
    try {
      const state = await backend.pickAndScanLocalFolder();
      setLocalFolders(state.folders);
      setLocalTracks(state.tracks);
    } finally {
      setIsScanningLocal(false);
    }
  }, [backend, requireAuth]);

  const rescanLocalFolders = useCallback(async () => {
    if (!requireAuth('Local Music Library')) return;
    if (!backend.rescanLocalFolders) return;
    setIsScanningLocal(true);
    try {
      const state = await backend.rescanLocalFolders();
      setLocalFolders(state.folders);
      setLocalTracks(state.tracks);
    } finally {
      setIsScanningLocal(false);
    }
  }, [backend, requireAuth]);

  const removeLocalFolder = useCallback(
    async (folderPath: string) => {
      if (!requireAuth('Local Music Library')) return;
      if (!backend.removeLocalFolder) return;
      const state = await backend.removeLocalFolder(folderPath);
      setLocalFolders(state.folders);
      setLocalTracks(state.tracks);
    },
    [backend, requireAuth]
  );

  const importLocalFiles = useCallback(
    async (files: File[]) => {
      if (!requireAuth('Local Music Library')) return;
      if (!backend.importLocalFiles || files.length === 0) return;
      setIsScanningLocal(true);
      try {
        const state = await backend.importLocalFiles(files);
        setLocalFolders(state.folders);
        setLocalTracks(state.tracks);
      } finally {
        setIsScanningLocal(false);
      }
    },
    [backend, requireAuth]
  );

  const removeLocalTrack = useCallback(
    async (trackId: string) => {
      if (!requireAuth('Local Music Library')) return;
      if (!backend.removeLocalTrack) return;
      const state = await backend.removeLocalTrack(trackId);
      setLocalFolders(state.folders);
      setLocalTracks(state.tracks);
    },
    [backend, requireAuth]
  );

  const createPlaylist = useCallback(
    (name: string, initialTrack?: Track): Playlist => {
      const uid = authSessionRef.current?.user?.id;
      if (!requireAuth('Playlists') || !uid) {
        return { id: '', name: '', tracks: [], createdAt: 0, updatedAt: 0 };
      }
      const now = Date.now();
      const playlist: Playlist = {
        id: `pl-${now}-${Math.random().toString(36).slice(2, 7)}`,
        name: name.trim() || 'My Playlist',
        tracks: initialTrack ? [initialTrack] : [],
        createdAt: now,
        updatedAt: now,
      };
      setPlaylists((prev) => {
        const next = [playlist, ...prev];
        savePlaylists(next, uid);
        return next;
      });
      return playlist;
    },
    [requireAuth]
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      const uid = authSessionRef.current?.user?.id;
      if (!requireAuth('Playlists') || !uid || !playlistId) return;
      setPlaylists((prev) => {
        const next = prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.tracks.some((t) => t.id === track.id)) return pl;
          return {
            ...pl,
            tracks: [...pl.tracks, track],
            updatedAt: Date.now(),
          };
        });
        savePlaylists(next, uid);
        return next;
      });
    },
    [requireAuth]
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      const uid = authSessionRef.current?.user?.id;
      if (!requireAuth('Playlists') || !uid) return;
      setPlaylists((prev) => {
        const next = prev.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                tracks: pl.tracks.filter((t) => t.id !== trackId),
                updatedAt: Date.now(),
              }
            : pl
        );
        savePlaylists(next, uid);
        return next;
      });
    },
    [requireAuth]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      const uid = authSessionRef.current?.user?.id;
      if (!requireAuth('Playlists') || !uid) return;
      setPlaylists((prev) => {
        const next = prev.filter((pl) => pl.id !== playlistId);
        savePlaylists(next, uid);
        return next;
      });
    },
    [requireAuth]
  );

  const applyCloudLibraryState = useCallback(
    (cloud: UserLibrarySnapshot, mergeLocal: boolean, targetUserId?: string) => {
      const uid = targetUserId ?? authSessionRef.current?.user?.id;
      if (!uid) return;
      suppressCloudPushRef.current = true;
      setLikedTracks((prevLiked) => {
        const base = mergeLocal ? [...cloud.likedTracks, ...prevLiked] : cloud.likedTracks;
        const seen = new Set<string>();
        const merged = base.filter((t) => {
          if (seen.has(t.id)) return false;
          seen.add(t.id);
          return true;
        });
        saveLikedTracks(merged, uid);
        return merged;
      });

      setPlaylists((prevPlaylists) => {
        const base = mergeLocal ? [...cloud.playlists, ...prevPlaylists] : cloud.playlists;
        const seen = new Set<string>();
        const merged = base.filter((p) => {
          if (seen.has(p.id)) return false;
          seen.add(p.id);
          return true;
        });
        savePlaylists(merged, uid);
        return merged;
      });

      if (cloud.appPrefs) {
        const normalized = normalizeAppPreferences(cloud.appPrefs);
        setAppPrefs(normalized);
        saveAppPreferences(normalized, uid);
        fxRef.current?.applyOutputProcessing({
          normalizeVolume: normalized.normalizeVolume,
          monoAudio: normalized.monoAudio,
        });
      }

      if (cloud.audioSettings) {
        const normalizedFx = normalizeAudioSettings(cloud.audioSettings);
        setAudioSettings(normalizedFx);
        saveAudioSettings(normalizedFx, uid);
        if (audioRef.current) {
          fxRef.current?.applySettings(audioRef.current, normalizedFx);
        }
      }

      if (Array.isArray(cloud.recentTracks)) {
        setRecentTracks(cloud.recentTracks);
        saveRecentTracks(cloud.recentTracks, uid);
      }

      if (Array.isArray(cloud.recentSearches)) {
        const mergedSearches = mergeLocal
          ? normalizeRecentSearches([...cloud.recentSearches, ...recentSearchesRef.current])
          : normalizeRecentSearches(cloud.recentSearches);
        setRecentSearches(mergedSearches);
        saveRecentSearches(mergedSearches, uid);
      }

      if (cloud.listeningStats) {
        setListeningStats(cloud.listeningStats);
        saveListeningStats(cloud.listeningStats, uid);
      }

      const restored = normalizeLastPlayback(cloud.playbackState);
      const audio = audioRef.current;
      const canRestorePlayback =
        Boolean(restored) &&
        (!audio?.src || audio.paused) &&
        (!audio?.src || (restored?.updatedAt ?? 0) > lastPlaybackUpdatedAtRef.current + 1500);
      if (restored && canRestorePlayback) {
        setQueueState((prev) => ({
          ...prev,
          tracks: restored.queue,
          currentIndex: restored.currentIndex,
          shuffle: restored.shuffle,
          repeat: restored.repeat,
        }));
        if (restored.effect) {
          setEffectState(restored.effect);
        }
        setCurrentTime(restored.positionSeconds);
        currentTimeRef.current = restored.positionSeconds;
        const dur = restored.durationSeconds ?? restored.currentTrack?.durationSeconds ?? 0;
        setDuration(dur);
        durationRef.current = dur;
        lastPlaybackUpdatedAtRef.current = restored.updatedAt;
        saveLastPlayback(restored, uid);
        setLastPlaybackInfo({
          deviceLabel: restored.deviceLabel,
          updatedAt: restored.updatedAt,
        });
      }

      window.setTimeout(() => {
        suppressCloudPushRef.current = false;
      }, 150);
    },
    []
  );

  const pullCloudLibrary = useCallback(
    async (token: string, mergeLocal = false, targetUserId?: string) => {
      const res = await fetch(`${cleanPlatformBase}/api/library/sync`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const cloud = (await res.json()) as UserLibrarySnapshot;
      applyCloudLibraryState(cloud, mergeLocal, targetUserId);
    },
    [applyCloudLibraryState, cleanPlatformBase]
  );

  // Subscribe to Firebase Auth + Firestore library, OR verify local fallback session
  useEffect(() => {
    if (firebaseClient) {
      let unsubLibrary: (() => void) | null = null;
      const unsubAuth = firebaseClient.subscribeAuth(async (user) => {
        unsubLibrary?.();
        unsubLibrary = null;
        if (!user) {
          saveAuthSession(null);
          setAuthSession(null);
          resetToGuestState();
          return;
        }
        const session: AuthSession = { token: 'firebase', user };
        saveAuthSession(session);
        setAuthSession(session);
        hydrateUserCache(user.id);
        try {
          const cloud = await firebaseClient.pullLibrary(user.id);
          applyCloudLibraryState(cloud, false, user.id);
        } catch {
          // Ignore initial pull failure offline
        }
        unsubLibrary = firebaseClient.subscribeLibrary(user.id, (cloud, hasPendingWrites) => {
          if (hasPendingWrites) return;
          applyCloudLibraryState(cloud, false, user.id);
        });
      });
      return () => {
        unsubLibrary?.();
        unsubAuth();
      };
    }

    const token = authSession?.token;
    if (!token || token === 'firebase') return;
    fetch(`${cleanPlatformBase}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          saveAuthSession(null);
          setAuthSession(null);
          resetToGuestState();
          return;
        }
        const data = (await res.json()) as { user: UserProfile };
        const updated: AuthSession = { token, user: data.user };
        saveAuthSession(updated);
        setAuthSession(updated);
        hydrateUserCache(data.user.id);
        await pullCloudLibrary(token, false, data.user.id);
      })
      .catch(() => {
        // Keep cached session offline
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanPlatformBase, firebaseClient]);

  // Auto-sync user library, playlists, preferences, EQ, recents, search history, and stats when signed in
  useEffect(() => {
    const user = authSession?.user;
    const token = authSession?.token;
    if (!user || !token || suppressCloudPushRef.current) return;
    const snapshot: UserLibrarySnapshot = {
      likedTracks,
      playlists,
      appPrefs,
      audioSettings,
      recentTracks,
      recentSearches,
      listeningStats,
    };
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      if (firebaseClient) {
        void firebaseClient
          .pushLibrary(user.id, snapshot)
          .then(() => setLastSyncedAt(Date.now()))
          .catch(() => undefined);
        return;
      }
      void fetch(`${cleanPlatformBase}/api/library/sync`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(snapshot),
      })
        .then((res) => {
          if (res.ok) setLastSyncedAt(Date.now());
        })
        .catch(() => undefined);
    }, 500);

    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [
    appPrefs,
    audioSettings,
    authSession?.token,
    authSession?.user,
    cleanPlatformBase,
    firebaseClient,
    likedTracks,
    listeningStats,
    playlists,
    recentSearches,
    recentTracks,
  ]);

  // Persist current queue, track & stopped position locally & to cloud seamlessly
  useEffect(() => {
    const user = authSession?.user;
    if (!user || suppressCloudPushRef.current) return;
    if (!getCurrentTrack(queueState)) return;
    if (!audioRef.current?.src && lastPlaybackUpdatedAtRef.current > 0) {
      // Newly restored cloud/cached track has not started playing on this device yet
      return;
    }
    persistPlaybackSnapshot();
  }, [authSession?.user, effect, persistPlaybackSnapshot, queueState]);

  useEffect(() => {
    const user = authSession?.user;
    if (!user) return;

    const handleBeforeUnload = () => {
      if (!audioRef.current?.src && lastPlaybackUpdatedAtRef.current > 0) return;
      persistPlaybackSnapshot({ immediateCloud: true, keepalive: true });
    };
    window.addEventListener('pagehide', handleBeforeUnload);
    window.addEventListener('beforeunload', handleBeforeUnload);

    let tickTimer: number | null = null;
    if (isPlaying) {
      tickTimer = window.setInterval(() => {
        const uid = authSessionRef.current?.user?.id;
        if (!uid) return;
        const snap = buildCurrentPlaybackSnapshot();
        if (!snap) return;
        lastPlaybackUpdatedAtRef.current = snap.updatedAt;
        saveLastPlayback(snap, uid);
        if (Date.now() - lastPlaybackPushAtRef.current >= 15000) {
          persistPlaybackSnapshot({ immediateCloud: true, posOverride: snap.positionSeconds });
        }
      }, 5000);
    }

    return () => {
      window.removeEventListener('pagehide', handleBeforeUnload);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (tickTimer !== null) window.clearInterval(tickTimer);
    };
  }, [authSession?.user, buildCurrentPlaybackSnapshot, isPlaying, persistPlaybackSnapshot]);

  const registerAccount = useCallback(
    async (input: {
      username: string;
      displayName?: string;
      email: string;
      password: string;
    }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        if (firebaseClient) {
          const user = await firebaseClient.register(input);
          const session: AuthSession = { token: 'firebase', user };
          saveAuthSession(session);
          setAuthSession(session);
          hydrateUserCache(user.id);
          await firebaseClient
            .pushLibrary(user.id, {
              likedTracks: [],
              playlists: [],
              appPrefs: { ...DEFAULT_APP_PREFERENCES },
              audioSettings: createDefaultAudioSettings(),
              recentTracks: [],
              listeningStats: { ...EMPTY_LISTENING_STATS, tracks: {} },
            })
            .catch(() => undefined);
          return;
        }

        const res = await fetch(`${cleanPlatformBase}/api/auth/register`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => ({}))) as AuthSession & { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? 'Could not create account.');
        }
        saveAuthSession(data);
        setAuthSession(data);
        hydrateUserCache(data.user.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Registration failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    },
    [cleanPlatformBase, firebaseClient, hydrateUserCache]
  );

  const loginAccount = useCallback(
    async (input: { identifier: string; password: string }) => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        if (firebaseClient) {
          const user = await firebaseClient.login(input);
          const session: AuthSession = { token: 'firebase', user };
          saveAuthSession(session);
          setAuthSession(session);
          hydrateUserCache(user.id);
          const cloud = await firebaseClient.pullLibrary(user.id);
          applyCloudLibraryState(cloud, false, user.id);
          return;
        }

        const res = await fetch(`${cleanPlatformBase}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => ({}))) as AuthSession & { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? 'Sign in failed.');
        }
        saveAuthSession(data);
        setAuthSession(data);
        hydrateUserCache(data.user.id);
        await pullCloudLibrary(data.token, false, data.user.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign in failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    },
    [applyCloudLibraryState, cleanPlatformBase, firebaseClient, hydrateUserCache, pullCloudLibrary]
  );

  const loginWithProvider = useCallback(
    async (provider: 'google' | 'apple') => {
      if (!firebaseClient) {
        const msg =
          'Add your Firebase config in .env and enable Google/Apple Sign-In in Firebase Console.';
        setAuthError(msg);
        throw new Error(msg);
      }
      setAuthLoading(true);
      setAuthError(null);
      try {
        const user = await firebaseClient.loginWithProvider(provider);
        const session: AuthSession = { token: 'firebase', user };
        saveAuthSession(session);
        setAuthSession(session);
        hydrateUserCache(user.id);
        const cloud = await firebaseClient.pullLibrary(user.id);
        applyCloudLibraryState(cloud, false, user.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Social sign in failed.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    },
    [applyCloudLibraryState, firebaseClient, hydrateUserCache]
  );

  const logoutAccount = useCallback(async () => {
    const token = authSession?.token;
    saveAuthSession(null);
    setAuthSession(null);
    resetToGuestState();
    if (firebaseClient) {
      await firebaseClient.logout().catch(() => undefined);
      return;
    }
    if (token) {
      await fetch(`${cleanPlatformBase}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => undefined);
    }
  }, [authSession?.token, cleanPlatformBase, firebaseClient, resetToGuestState]);

  const syncAccountNow = useCallback(async () => {
    const user = authSession?.user;
    const token = authSession?.token;
    if (!user || !token) return;
    const snapshot: UserLibrarySnapshot = {
      likedTracks,
      playlists,
      appPrefs,
      audioSettings,
      recentTracks,
      recentSearches,
      listeningStats,
      ...(buildCurrentPlaybackSnapshot()
        ? { playbackState: buildCurrentPlaybackSnapshot() }
        : {}),
    };
    setIsSyncingCloud(true);
    try {
      if (firebaseClient) {
        await firebaseClient.pushLibrary(user.id, snapshot);
        const cloud = await firebaseClient.pullLibrary(user.id);
        applyCloudLibraryState(cloud, false, user.id);
        setLastSyncedAt(Date.now());
        showToast('Account synced to cloud', 'success');
        return;
      }
      const putRes = await fetch(`${cleanPlatformBase}/api/library/sync`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(snapshot),
      });
      if (!putRes.ok) throw new Error('Sync failed.');
      await pullCloudLibrary(token, false, user.id);
      setLastSyncedAt(Date.now());
      showToast('Account synced', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync failed.', 'error');
    } finally {
      setIsSyncingCloud(false);
    }
  }, [
    appPrefs,
    applyCloudLibraryState,
    audioSettings,
    authSession?.token,
    authSession?.user,
    buildCurrentPlaybackSnapshot,
    cleanPlatformBase,
    firebaseClient,
    likedTracks,
    listeningStats,
    playlists,
    pullCloudLibrary,
    recentSearches,
    recentTracks,
    showToast,
  ]);

  const updateAccountProfile = useCallback(
    async (patch: {
      username?: string;
      displayName?: string;
      bio?: string;
      avatarUrl?: string | null;
    }) => {
      const user = authSession?.user;
      const token = authSession?.token;
      if (!user || !token) throw new Error('Sign in first to update your profile.');
      let updatedUser: UserProfile;
      if (firebaseClient) {
        updatedUser = await firebaseClient.updateAccountProfile(user.id, patch);
      } else {
        const res = await fetch(`${cleanPlatformBase}/api/auth/profile`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(patch),
        });
        const data = (await res.json().catch(() => ({}))) as { user?: UserProfile; error?: string };
        if (!res.ok || !data.user) {
          throw new Error(data.error ?? 'Could not save profile changes.');
        }
        updatedUser = data.user;
      }
      const nextSession: AuthSession = { token, user: updatedUser };
      saveAuthSession(nextSession);
      setAuthSession(nextSession);
      if (firebaseClient) {
        const lb = await firebaseClient.getLeaderboard(30).catch(() => null);
        if (lb) setLeaderboard(lb);
        const fr = await firebaseClient.getFriends(updatedUser.id).catch(() => null);
        if (fr) setFriends(fr);
      } else {
        void fetch(`${cleanPlatformBase}/api/social/leaderboard`)
          .then((r) => (r.ok ? r.json() : null))
          .then((d: { entries?: SocialUserEntry[] } | null) => {
            if (d?.entries) setLeaderboard(d.entries);
          })
          .catch(() => undefined);
      }
      showToast('Profile saved & synced across SoneX', 'success');
    },
    [authSession?.token, authSession?.user, cleanPlatformBase, firebaseClient, showToast]
  );

  const changeAccountPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const token = authSession?.token;
      if (!authSession?.user || !token) throw new Error('Sign in first.');
      if (firebaseClient) {
        await firebaseClient.changePassword(currentPassword, newPassword);
        showToast('Password updated', 'success');
        return;
      }
      const res = await fetch(`${cleanPlatformBase}/api/auth/change-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'Could not change password.');
      }
      showToast('Password updated', 'success');
    },
    [authSession?.token, authSession?.user, cleanPlatformBase, firebaseClient, showToast]
  );

  const deleteAccount = useCallback(
    async (passwordOrConfirm: string) => {
      const user = authSession?.user;
      const token = authSession?.token;
      if (!user || !token) throw new Error('Sign in first.');
      if (firebaseClient) {
        await firebaseClient.deleteAccount(passwordOrConfirm, user);
      } else {
        const res = await fetch(`${cleanPlatformBase}/api/auth/delete-account`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ password: passwordOrConfirm }),
        });
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          throw new Error(data.error ?? 'Could not delete account.');
        }
      }
      saveAuthSession(null);
      setAuthSession(null);
      setLastSyncedAt(null);
      showToast('Account deleted. Local music remains on your device.', 'info');
    },
    [authSession?.token, authSession?.user, cleanPlatformBase, firebaseClient, showToast]
  );

  const exportAccountData = useCallback(() => {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'SoneX',
      profile: authSession?.user ?? null,
      likedTracks,
      playlists,
      recentTracks,
      recentSearches,
      listeningStats,
      playbackState: buildCurrentPlaybackSnapshot(),
      downloads: downloads.map((d) => ({
        id: d.id,
        title: d.title,
        artist: d.artist,
        album: d.album,
        fileSizeBytes: d.fileSizeBytes,
        downloadedAt: d.downloadedAt,
      })),
      preferences: appPrefs,
      audioSettings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sonex-account-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Exported your SoneX data file', 'success');
  }, [
    appPrefs,
    audioSettings,
    authSession?.user,
    downloads,
    likedTracks,
    listeningStats,
    playlists,
    recentTracks,
    showToast,
  ]);

  const checkUsernameAvailability = useCallback(
    async (rawUsername: string) => {
      const cleaned = rawUsername.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24);
      if (cleaned.length < 3) {
        return {
          available: false,
          normalized: cleaned,
          reason: 'Use 3–24 lowercase letters, numbers, or underscores.',
        };
      }
      if (firebaseClient) {
        return firebaseClient.checkUsernameAvailability(cleaned, authSession?.user?.id);
      }
      const headers: Record<string, string> = {};
      if (authSession?.token) {
        headers.Authorization = `Bearer ${authSession.token}`;
      }
      const res = await fetch(
        `${cleanPlatformBase}/api/auth/check-username?username=${encodeURIComponent(cleaned)}`,
        { headers }
      );
      if (!res.ok) {
        throw new Error('Could not verify username availability.');
      }
      return (await res.json()) as {
        available: boolean;
        normalized: string;
        reason?: string;
      };
    },
    [authSession?.token, authSession?.user?.id, cleanPlatformBase, firebaseClient]
  );

  const connectJamSocket = useCallback(
    (onOpenPayload: () => Record<string, unknown>) => {
      jamWsRef.current?.close();
      setJamError(null);

      const wsUrl = toWebSocketUrl(cleanPlatformBase);
      const ws = new WebSocket(wsUrl);
      jamWsRef.current = ws;

      ws.onopen = () => {
        setJamConnected(true);
        ws.send(JSON.stringify(onOpenPayload()));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string;
            clientId?: string;
            room?: JamRoomSnapshot;
            error?: string;
          };

          if (msg.type === 'error') {
            setJamError(msg.error ?? 'Jam error');
            return;
          }

          if (msg.type === 'joined' && msg.room) {
            setJamClientId(msg.clientId ?? null);
            setJamRoom(msg.room);
            setJamError(null);
            if (msg.room.playback.currentTrack) {
              void applyRemoteJamPlayback(msg.room.playback);
            }
            return;
          }

          if (msg.type === 'room_update' && msg.room) {
            setJamRoom(msg.room);
            if (msg.room.playback.currentTrack) {
              void applyRemoteJamPlayback(msg.room.playback);
            }
            return;
          }

          if (msg.type === 'left') {
            setJamRoom(null);
            setJamClientId(null);
          }
        } catch {
          // Ignore invalid socket frame
        }
      };

      ws.onerror = () => {
        setJamError('Unable to reach Jam service right now. Please try again.');
      };

      ws.onclose = () => {
        setJamConnected(false);
        if (jamWsRef.current === ws) {
          jamWsRef.current = null;
        }
      };
    },
    [applyRemoteJamPlayback, cleanPlatformBase]
  );

  const handleFirebaseRoomSnapshot = useCallback(
    (room: JamRoomSnapshot | null) => {
      if (!room) {
        setJamRoom(null);
        setJamConnected(false);
        return;
      }
      setJamRoom(room);
      setJamConnected(true);
      if (room.playback?.currentTrack) {
        void applyRemoteJamPlayback(room.playback);
      }
    },
    [applyRemoteJamPlayback]
  );

  const createJamRoom = useCallback(() => {
    if (!requireAuth('Jams')) return;
    const state = queueStateRef.current;
    const track = getCurrentTrack(state);
    const playback: JamPlaybackState = {
      currentTrack: track,
      queue: state.tracks,
      currentIndex: state.currentIndex,
      isPlaying: !(audioRef.current?.paused ?? true),
      positionSeconds: audioRef.current?.currentTime || 0,
      updatedAt: Date.now(),
    };

    if (firebaseClient && currentUser) {
      jamUnsubRef.current?.();
      setJamError(null);
      setJamClientId(currentUser.id);
      void firebaseClient
        .createJamRoom(currentUser, playback, handleFirebaseRoomSnapshot)
        .then(({ unsubscribe }) => {
          jamUnsubRef.current = unsubscribe;
        })
        .catch((err) => {
          setJamError(err instanceof Error ? err.message : 'Unable to create Jam room.');
        });
      return;
    }

    const name = currentUser?.displayName || currentUser?.username || 'Host';
    connectJamSocket(() => ({
      type: 'create',
      name,
      playback,
    }));
  }, [connectJamSocket, currentUser, firebaseClient, handleFirebaseRoomSnapshot, requireAuth]);

  const joinJamRoom = useCallback(
    (code: string) => {
      if (!requireAuth('Jams')) return;
      const cleanCode = normalizeJamCode(code);
      if (!cleanCode) {
        setJamError('Enter a valid room code.');
        return;
      }

      if (firebaseClient && currentUser) {
        jamUnsubRef.current?.();
        setJamError(null);
        setJamClientId(currentUser.id);
        void firebaseClient
          .joinJamRoom(cleanCode, currentUser, handleFirebaseRoomSnapshot)
          .then(({ unsubscribe }) => {
            jamUnsubRef.current = unsubscribe;
          })
          .catch((err) => {
            setJamError(err instanceof Error ? err.message : 'Unable to join Jam room.');
          });
        return;
      }

      const name = currentUser?.displayName || currentUser?.username || 'Listener';
      connectJamSocket(() => ({
        type: 'join',
        code: cleanCode,
        name,
      }));
    },
    [connectJamSocket, currentUser, firebaseClient, handleFirebaseRoomSnapshot, requireAuth]
  );

  const leaveJamRoom = useCallback(() => {
    if (firebaseClient && jamRoomCodeRef.current && currentUser) {
      const code = jamRoomCodeRef.current;
      jamUnsubRef.current?.();
      jamUnsubRef.current = null;
      void firebaseClient.leaveJamRoom(code, currentUser).catch(() => undefined);
      setJamRoom(null);
      setJamClientId(null);
      setJamConnected(false);
      return;
    }

    const ws = jamWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'leave' }));
    }
    ws?.close();
    jamWsRef.current = null;
    setJamRoom(null);
    setJamClientId(null);
    setJamConnected(false);
  }, [currentUser, firebaseClient]);

  const sendJamChat = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      if (firebaseClient && jamRoomCodeRef.current && currentUser) {
        void firebaseClient.sendJamChat(jamRoomCodeRef.current, currentUser, text);
        return;
      }
      const ws = jamWsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'chat', text: text.trim() }));
    },
    [currentUser, firebaseClient]
  );

  useEffect(() => {
    return () => {
      jamWsRef.current?.close();
      jamUnsubRef.current?.();
    };
  }, []);

  // Load lyrics whenever current track changes
  useEffect(() => {
    if (!currentTrack) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setIsLoadingLyrics(true);
    setLyrics(null);
    backend
      .getLyrics(currentTrack.id, currentTrack.title, currentTrack.artist)
      .then((res) => {
        if (!cancelled) setLyrics(res);
      })
      .catch(() => {
        if (!cancelled) setLyrics(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingLyrics(false);
      });

    return () => {
      cancelled = true;
    };
  }, [backend, currentTrack]);

  const playNextRef = useRef(playNext);
  const showToastRef = useRef(showToast);
  playNextRef.current = playNext;
  showToastRef.current = showToast;

  // Wire up HTML5 <audio> element
  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    audio.volume = volumeRef.current;
    audioRef.current = audio;

    const fx = new AudioEffectsPipeline();
    fxRef.current = fx;

    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onDurationChange = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onEnded = () => {
      if (sleepTimerRef.current.mode === 'end_of_track') {
        setSleepTimer({ mode: 'off', remainingSeconds: 0 });
        setIsPlaying(false);
        showToastRef.current('Sleep timer paused playback', 'info');
        return;
      }
      void playNextRef.current();
    };
    const onError = () => {
      const track = getCurrentTrack(queueStateRef.current);
      if (track && retryCountRef.current < 1) {
        retryCountRef.current += 1;
        void backend
          .getPlayableStreamUrl(track.id)
          .then((freshUrl) => {
            audio.src = `${freshUrl}${freshUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
            return audio.play();
          })
          .catch(() => {
            setIsPlaying(false);
            setStreamError('Audio stream interrupted. Click play to retry.');
          });
      } else {
        setIsPlaying(false);
        setStreamError('Audio playback error.');
      }
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      if (fadeRafRef.current) {
        window.cancelAnimationFrame(fadeRafRef.current);
        fadeRafRef.current = null;
      }
      audio.pause();
      audio.src = '';
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
      fx.dispose();
    };
  }, [backend]);

  // Apply accent theme & compact density globally on root
  useEffect(() => {
    const root = document.documentElement;
    const themes: Record<
      AppPreferences['accentTheme'],
      { accent: string; bright: string; soft: string; border: string; glow: string }
    > = {
      amber: {
        accent: '#e89a67',
        bright: '#f3b185',
        soft: 'rgba(232, 154, 103, 0.14)',
        border: 'rgba(232, 154, 103, 0.42)',
        glow: 'rgba(232, 154, 103, 0.28)',
      },
      crimson: {
        accent: '#fa243c',
        bright: '#ff4d63',
        soft: 'rgba(250, 36, 60, 0.16)',
        border: 'rgba(250, 36, 60, 0.45)',
        glow: 'rgba(250, 36, 60, 0.3)',
      },
      emerald: {
        accent: '#10b981',
        bright: '#34d399',
        soft: 'rgba(16, 185, 129, 0.15)',
        border: 'rgba(16, 185, 129, 0.42)',
        glow: 'rgba(16, 185, 129, 0.28)',
      },
      cobalt: {
        accent: '#3b82f6',
        bright: '#60a5fa',
        soft: 'rgba(59, 130, 246, 0.16)',
        border: 'rgba(59, 130, 246, 0.45)',
        glow: 'rgba(59, 130, 246, 0.3)',
      },
      violet: {
        accent: '#a78bfa',
        bright: '#c4b5fd',
        soft: 'rgba(167, 139, 250, 0.16)',
        border: 'rgba(167, 139, 250, 0.44)',
        glow: 'rgba(167, 139, 250, 0.3)',
      },
    };
    const t = themes[appPrefs.accentTheme] ?? themes.amber;
    root.style.setProperty('--accent', t.accent);
    root.style.setProperty('--accent-bright', t.bright);
    root.style.setProperty('--accent-soft', t.soft);
    root.style.setProperty('--accent-border', t.border);
    root.style.setProperty('--accent-glow', t.glow);
    root.classList.toggle('compact-ui', appPrefs.compactMode);
  }, [appPrefs.accentTheme, appPrefs.compactMode]);

  // Adaptive background palette synced to the currently playing track artwork
  useEffect(() => {
    const root = document.documentElement;
    const applyPalette = (palette: typeof DEFAULT_ADAPTIVE_PALETTE) => {
      root.style.setProperty('--music-bg', palette.shellBg);
      root.style.setProperty('--music-glow-primary', palette.glowPrimary);
      root.style.setProperty('--music-glow-secondary', palette.glowSecondary);
      root.style.setProperty('--music-viewport-top', palette.viewportTop);
      root.style.setProperty('--music-viewport-bottom', palette.viewportBottom);
      root.style.setProperty('--music-dock', palette.dockBg);
    };

    if (!appPrefs.adaptiveBackground || !currentTrack) {
      applyPalette(DEFAULT_ADAPTIVE_PALETTE);
      return;
    }

    let cancelled = false;
    void extractCoverPalette(
      currentTrack.thumbnailUrl,
      `${currentTrack.id}:${currentTrack.artist}`
    ).then((palette) => {
      if (!cancelled) applyPalette(palette);
    });

    return () => {
      cancelled = true;
    };
  }, [appPrefs.adaptiveBackground, currentTrack?.id, currentTrack?.thumbnailUrl, currentTrack?.artist]);

  // Live App Version & Real-Time Release / Force-Update Subscription
  useEffect(() => {
    if (!backend.getAppVersion) return;
    let mounted = true;
    void backend.getAppVersion().then((ver) => {
      if (mounted && ver) setAppVersion(ver);
    });
    return () => {
      mounted = false;
    };
  }, [backend]);

  const checkForUpdates = useCallback(
    async (notifyIfLatest = false) => {
      setIsCheckingUpdate(true);
      setUpdateError(null);
      try {
        let fetched: ReleaseManifest | null = null;
        if (firebaseClient) {
          fetched = await firebaseClient.getDesktopReleaseManifest();
        }
        const manifestUrl = (
          import.meta as unknown as { env?: Record<string, string | undefined> }
        ).env?.VITE_UPDATE_MANIFEST_URL?.trim();
        if (!fetched && manifestUrl && backend.checkReleaseManifestUrl) {
          fetched = await backend.checkReleaseManifestUrl(manifestUrl);
        }
        if (fetched) {
          setReleaseManifest(fetched);
          setDismissedUpdateVersion(null);
          const evaluated = evaluateReleaseUpdate(appVersion, fetched);
          if (notifyIfLatest && (!evaluated || !evaluated.updateAvailable)) {
            showToast(`SoneX v${appVersion} is up to date.`, 'success');
          }
        } else if (notifyIfLatest) {
          showToast(`SoneX v${appVersion} is up to date.`, 'info');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to check for updates.';
        setUpdateError(msg);
        if (notifyIfLatest) showToast(msg, 'error');
      } finally {
        setIsCheckingUpdate(false);
      }
    },
    [appVersion, backend, firebaseClient, showToast]
  );

  useEffect(() => {
    if (!firebaseClient) {
      void checkForUpdates(false);
      return;
    }
    const unsubscribe = firebaseClient.subscribeDesktopReleaseManifest((manifest) => {
      if (manifest) {
        setReleaseManifest(manifest);
      }
    });
    return () => unsubscribe();
  }, [checkForUpdates, firebaseClient]);

  const releaseUpdate = useMemo(
    () => evaluateReleaseUpdate(appVersion, releaseManifest),
    [appVersion, releaseManifest]
  );

  const updateModalOpen = Boolean(
    releaseUpdate &&
      releaseUpdate.updateAvailable &&
      (releaseUpdate.forceUpdate || dismissedUpdateVersion !== releaseUpdate.latestVersion)
  );

  useEffect(() => {
    if (releaseUpdate?.forceUpdate && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setIsPlaying(false);
    }
  }, [releaseUpdate?.forceUpdate]);

  const dismissOptionalUpdate = useCallback(() => {
    if (!releaseUpdate || releaseUpdate.forceUpdate) return;
    setDismissedUpdateVersion(releaseUpdate.latestVersion);
  }, [releaseUpdate]);

  const openReleaseDownloadUrl = useCallback(async () => {
    const url = releaseUpdate?.manifest.downloadUrl;
    if (!url) return;
    if (backend.openExternalUrl) {
      await backend.openExternalUrl(url);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }, [backend, releaseUpdate?.manifest.downloadUrl]);

  const installAvailableUpdate = useCallback(async () => {
    const url = releaseUpdate?.manifest.downloadUrl;
    if (!url) return;
    if (!backend.downloadAndInstallUpdate) {
      await openReleaseDownloadUrl();
      return;
    }
    setIsInstallingUpdate(true);
    setUpdateError(null);
    setUpdateProgress({
      percent: 0,
      transferredBytes: 0,
      totalBytes: 0,
      status: 'downloading',
    });
    try {
      await backend.downloadAndInstallUpdate(url, (progress) => {
        setUpdateProgress(progress);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update download failed.';
      setUpdateError(msg);
      setIsInstallingUpdate(false);
    }
  }, [backend, openReleaseDownloadUrl, releaseUpdate?.manifest.downloadUrl]);

  // Track listening duration every 5 seconds while signed in & playing
  useEffect(() => {
    const uid = authSession?.user?.id;
    if (!isPlaying || !currentTrack || !uid) return;
    const trackSnapshot = currentTrack;
    const interval = window.setInterval(() => {
      setListeningStats((prev) => {
        const existing = prev.tracks[trackSnapshot.id];
        const next: ListeningStatsSnapshot = {
          totalPlays: prev.totalPlays,
          totalListenSeconds: prev.totalListenSeconds + 5,
          tracks: {
            ...prev.tracks,
            [trackSnapshot.id]: {
              track: existing?.track ?? trackSnapshot,
              plays: existing?.plays ?? 1,
              listenSeconds: (existing?.listenSeconds ?? 0) + 5,
              lastPlayedAt: Date.now(),
            },
          },
        };
        saveListeningStats(next, uid);
        return next;
      });
    }, 5000);
    return () => window.clearInterval(interval);
  }, [authSession?.user?.id, currentTrack, isPlaying]);

  // Live Sleep Timer countdown with smooth volume fade-out
  useEffect(() => {
    if (sleepTimer.mode !== 'minutes') return;
    const timer = window.setInterval(() => {
      setSleepTimer((prev) => {
        if (prev.mode !== 'minutes') return prev;
        const nextRemaining = prev.remainingSeconds - 1;
        const audio = audioRef.current;
        if (nextRemaining <= 3 && nextRemaining > 0 && audio) {
          audio.volume = Math.max(0.05, volumeRef.current * (nextRemaining / 4));
        }
        if (nextRemaining <= 0) {
          if (audio) {
            audio.pause();
            audio.volume = volumeRef.current;
          }
          showToast('Sleep timer finished — playback paused', 'info');
          return { mode: 'off', remainingSeconds: 0 };
        }
        return { mode: 'minutes', remainingSeconds: nextRemaining };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleepTimer.mode, showToast]);

  // Listen to Electron System Tray commands
  useEffect(() => {
    if (!backend.onTrayCommand) return;
    return backend.onTrayCommand((cmd) => {
      if (cmd === 'toggle') void togglePlayPause();
      else if (cmd === 'next') void playNext();
      else if (cmd === 'previous') void playPrevious();
    });
  }, [backend, playNext, playPrevious, togglePlayPause]);

  // Listen to Phone Remote LAN commands
  useEffect(() => {
    if (!backend.onRemoteCommand) return;
    return backend.onRemoteCommand((cmd) => {
      if (cmd.type === 'toggle') void togglePlayPause();
      else if (cmd.type === 'next') void playNext();
      else if (cmd.type === 'previous') void playPrevious();
      else if (cmd.type === 'like' && currentTrack) toggleLike(currentTrack);
      else if (cmd.type === 'seek' && typeof cmd.seconds === 'number') seekTo(cmd.seconds);
      else if (cmd.type === 'volume' && typeof cmd.value === 'number') setVolume(cmd.value);
    });
  }, [backend, currentTrack, playNext, playPrevious, seekTo, setVolume, toggleLike, togglePlayPause]);

  // Sync live player state to connected Phone Remote clients
  useEffect(() => {
    if (!backend.syncPhoneRemoteState) return;
    backend.syncPhoneRemoteState({
      title: currentTrack?.title ?? 'Nothing Playing',
      artist: currentTrack?.artist ?? 'SoneX',
      thumbnailUrl: currentTrack?.thumbnailUrl ?? '',
      isPlaying,
      currentTime,
      duration,
      volume,
    });
  }, [backend, currentTime, currentTrack, duration, isPlaying, volume]);

  // Switch audio output device when user selects one in Settings
  useEffect(() => {
    const audio = audioRef.current as (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!audio || typeof audio.setSinkId !== 'function') return;
    audio.setSinkId(appPrefs.outputDeviceId || '').catch(() => undefined);
  }, [appPrefs.outputDeviceId]);

  // Social: Leaderboard, Friends & Live Listening Activity Sync
  const refreshSocial = useCallback(async () => {
    if (!currentUser) {
      setLeaderboard([]);
      setFriends([]);
      return;
    }
    setSocialLoading(true);
    try {
      if (firebaseClient) {
        const [lb, fr] = await Promise.all([
          firebaseClient.getLeaderboard(30),
          firebaseClient.getFriends(currentUser.id),
        ]);
        setLeaderboard(lb);
        setFriends(fr);
        return;
      }
      const lbRes = await fetch(`${cleanPlatformBase}/api/social/leaderboard`).catch(() => null);
      if (lbRes?.ok) {
        const data = (await lbRes.json()) as { entries: SocialUserEntry[] };
        setLeaderboard(data.entries ?? []);
      }
      if (authSession?.token) {
        const fRes = await fetch(`${cleanPlatformBase}/api/social/friends`, {
          headers: { Authorization: `Bearer ${authSession.token}` },
        }).catch(() => null);
        if (fRes?.ok) {
          const data = (await fRes.json()) as { friends: SocialUserEntry[] };
          setFriends(data.friends ?? []);
        }
      }
    } catch {
      // Non-fatal if social endpoint is offline
    } finally {
      setSocialLoading(false);
    }
  }, [authSession?.token, cleanPlatformBase, currentUser, firebaseClient]);

  const searchSocialUsers = useCallback(
    async (query: string): Promise<SocialUserEntry[]> => {
      if (!currentUser || !query.trim()) return [];
      if (firebaseClient) {
        return firebaseClient.searchUsers(query, currentUser.id);
      }
      if (!authSession?.token) return [];
      const res = await fetch(
        `${cleanPlatformBase}/api/social/search?q=${encodeURIComponent(query)}`,
        { headers: { Authorization: `Bearer ${authSession.token}` } }
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { users: SocialUserEntry[] };
      return data.users ?? [];
    },
    [authSession?.token, cleanPlatformBase, currentUser, firebaseClient]
  );

  const addFriend = useCallback(
    async (friendId: string) => {
      if (!requireAuth('Friends') || !currentUser) return;
      if (firebaseClient) {
        await firebaseClient.addFriend(currentUser.id, friendId);
      } else if (authSession?.token) {
        await fetch(`${cleanPlatformBase}/api/social/friends`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({ friendId }),
        });
      }
      showToast('Added friend', 'success');
      await refreshSocial();
    },
    [authSession?.token, cleanPlatformBase, currentUser, firebaseClient, refreshSocial, requireAuth, showToast]
  );

  const removeFriend = useCallback(
    async (friendId: string) => {
      if (!requireAuth('Friends') || !currentUser) return;
      if (firebaseClient) {
        await firebaseClient.removeFriend(currentUser.id, friendId);
      } else if (authSession?.token) {
        await fetch(
          `${cleanPlatformBase}/api/social/friends?friendId=${encodeURIComponent(friendId)}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${authSession.token}` },
          }
        );
      }
      showToast('Removed friend', 'info');
      await refreshSocial();
    },
    [authSession?.token, cleanPlatformBase, currentUser, firebaseClient, refreshSocial, showToast]
  );

  // Sync listening stats & live track to Friends / Leaderboard
  useEffect(() => {
    if (!currentUser) return;
    const nowPlaying =
      appPrefs.shareListeningActivity && currentTrack && isPlaying
        ? {
            trackId: currentTrack.id,
            title: currentTrack.title,
            artist: currentTrack.artist,
            thumbnailUrl: currentTrack.thumbnailUrl,
          }
        : null;

    const timer = window.setTimeout(() => {
      const payload = {
        totalPlays: listeningStats.totalPlays,
        totalListenSeconds: listeningStats.totalListenSeconds,
        nowPlaying,
      };
      if (firebaseClient) {
        void firebaseClient.syncSocialStatus(currentUser, payload).catch(() => undefined);
      } else if (authSession?.token) {
        void fetch(`${cleanPlatformBase}/api/social/sync-status`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify(payload),
        }).catch(() => undefined);
      }
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [
    appPrefs.shareListeningActivity,
    authSession?.token,
    cleanPlatformBase,
    currentTrack,
    currentUser,
    firebaseClient,
    isPlaying,
    listeningStats.totalListenSeconds,
    listeningStats.totalPlays,
  ]);

  useEffect(() => {
    if (!currentUser || !backend.getYouTubeMusicStatus) {
      setYtmStatus({ connected: false });
      return;
    }
    void backend
      .getYouTubeMusicStatus()
      .then((status) => setYtmStatus(status))
      .catch(() => undefined);
  }, [backend, currentUser]);

  useEffect(() => {
    if (!currentUser || !backend.getSpotifyStatus) {
      setSpotifyStatus({ connected: false });
      return;
    }
    void backend
      .getSpotifyStatus()
      .then((status) => setSpotifyStatus(status))
      .catch(() => undefined);
  }, [backend, currentUser]);

  const applyYouTubeSyncResult = useCallback(
    (result: YouTubeMusicSyncResult) => {
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setYtmStatus(result.status);
      if (result.likedTracks.length > 0) {
        setLikedTracks((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          const merged = [...prev];
          for (const t of result.likedTracks) {
            if (!seen.has(t.id)) {
              seen.add(t.id);
              merged.push(t);
            }
          }
          saveLikedTracks(merged, uid);
          return merged;
        });
      }
      if (result.playlists.length > 0) {
        setPlaylists((prev) => {
          const now = Date.now();
          const byId = new Map(prev.map((p) => [p.id, p]));
          for (const pl of result.playlists) {
            const localId = `ytm-${pl.id}`;
            const existing = byId.get(localId);
            byId.set(localId, {
              id: localId,
              name: pl.title || 'YouTube Music Playlist',
              tracks: pl.tracks,
              createdAt: existing?.createdAt ?? now,
              updatedAt: now,
            });
          }
          const next = Array.from(byId.values());
          savePlaylists(next, uid);
          return next;
        });
      }
      showToast(
        `YouTube Music synced: ${result.likedTracks.length} liked songs, ${result.playlists.length} playlists`,
        'success'
      );
    },
    [showToast]
  );

  const connectYouTubeMusicWindow = useCallback(async () => {
    if (!requireAuth('YouTube Music Connect') || !backend.connectYouTubeMusicWindow) return;
    setYtmConnecting(true);
    try {
      const res = await backend.connectYouTubeMusicWindow();
      applyYouTubeSyncResult(res);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not connect YouTube Music.',
        'error'
      );
    } finally {
      setYtmConnecting(false);
    }
  }, [applyYouTubeSyncResult, backend, requireAuth, showToast]);

  const importYouTubeMusicCookies = useCallback(async () => {
    if (!requireAuth('YouTube Music Connect') || !backend.importYouTubeMusicCookies) return;
    setYtmConnecting(true);
    try {
      const res = await backend.importYouTubeMusicCookies();
      if (res) {
        applyYouTubeSyncResult(res);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Invalid cookies.txt file.',
        'error'
      );
    } finally {
      setYtmConnecting(false);
    }
  }, [applyYouTubeSyncResult, backend, requireAuth, showToast]);

  const syncYouTubeMusic = useCallback(async () => {
    if (!requireAuth('YouTube Music Connect') || !backend.syncYouTubeMusic) return;
    setYtmConnecting(true);
    try {
      const res = await backend.syncYouTubeMusic();
      applyYouTubeSyncResult(res);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'YouTube Music sync failed.',
        'error'
      );
    } finally {
      setYtmConnecting(false);
    }
  }, [applyYouTubeSyncResult, backend, requireAuth, showToast]);

  const disconnectYouTubeMusic = useCallback(async () => {
    if (!requireAuth('YouTube Music Connect') || !backend.disconnectYouTubeMusic) return;
    try {
      const status = await backend.disconnectYouTubeMusic();
      setYtmStatus(status);
      showToast('Disconnected YouTube Music.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to disconnect.',
        'error'
      );
    }
  }, [backend, requireAuth, showToast]);

  const applySpotifySyncResult = useCallback(
    (result: SpotifySyncResult) => {
      const uid = authSessionRef.current?.user?.id;
      if (!uid) return;
      setSpotifyStatus(result.status);
      if (result.likedTracks.length > 0) {
        setLikedTracks((prev) => {
          const seen = new Set(prev.map((t) => t.id));
          const merged = [...prev];
          for (const t of result.likedTracks) {
            if (!seen.has(t.id)) {
              seen.add(t.id);
              merged.push(t);
            }
          }
          saveLikedTracks(merged, uid);
          return merged;
        });
      }
      if (result.playlists.length > 0) {
        setPlaylists((prev) => {
          const now = Date.now();
          const byId = new Map(prev.map((p) => [p.id, p]));
          for (const pl of result.playlists) {
            const localId = `sp-${pl.id}`;
            const existing = byId.get(localId);
            byId.set(localId, {
              id: localId,
              name: pl.title || 'Spotify Playlist',
              tracks: pl.tracks,
              createdAt: existing?.createdAt ?? now,
              updatedAt: now,
            });
          }
          const next = Array.from(byId.values());
          savePlaylists(next, uid);
          return next;
        });
      }
      showToast(
        `Spotify synced: ${result.likedTracks.length} liked songs, ${result.playlists.length} playlists`,
        'success'
      );
    },
    [showToast]
  );

  const connectSpotifyWindow = useCallback(async () => {
    if (!requireAuth('Spotify Connect') || !backend.connectSpotifyWindow) return;
    setSpotifyConnecting(true);
    try {
      const res = await backend.connectSpotifyWindow();
      applySpotifySyncResult(res);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not connect Spotify.',
        'error'
      );
    } finally {
      setSpotifyConnecting(false);
    }
  }, [applySpotifySyncResult, backend, requireAuth, showToast]);

  const connectSpotifyCredentials = useCallback(
    async (clientId: string, clientSecret: string) => {
      if (!requireAuth('Spotify Connect') || !backend.connectSpotifyCredentials) return;
      setSpotifyConnecting(true);
      try {
        const status = await backend.connectSpotifyCredentials(clientId, clientSecret);
        setSpotifyStatus(status);
        showToast('Spotify API search credentials connected', 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Invalid Spotify credentials.',
          'error'
        );
        throw err;
      } finally {
        setSpotifyConnecting(false);
      }
    },
    [backend, requireAuth, showToast]
  );

  const syncSpotify = useCallback(async () => {
    if (!requireAuth('Spotify Connect') || !backend.syncSpotify) return;
    setSpotifyConnecting(true);
    try {
      const res = await backend.syncSpotify();
      applySpotifySyncResult(res);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Spotify sync failed.',
        'error'
      );
    } finally {
      setSpotifyConnecting(false);
    }
  }, [applySpotifySyncResult, backend, requireAuth, showToast]);

  const disconnectSpotify = useCallback(async () => {
    if (!requireAuth('Spotify Connect') || !backend.disconnectSpotify) return;
    try {
      const status = await backend.disconnectSpotify();
      setSpotifyStatus(status);
      showToast('Disconnected Spotify.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to disconnect Spotify.',
        'error'
      );
    }
  }, [backend, requireAuth, showToast]);

  const importGoogleTakeout = useCallback(async () => {
    const uid = authSessionRef.current?.user?.id;
    if (!requireAuth('Google Takeout Import') || !uid || !backend.importGoogleTakeout) return;
    setYtmConnecting(true);
    try {
      const res = await backend.importGoogleTakeout();
      if (!res) return;
      if (res.entries.length === 0) {
        showToast('No YouTube watch history entries found in that JSON file.', 'info');
        return;
      }
      setListeningStats((prev) => {
        const nextTracks = { ...prev.tracks };
        let addedPlays = 0;
        let addedSeconds = 0;
        for (const item of res.entries) {
          const existing = nextTracks[item.track.id];
          const estSeconds = item.track.durationSeconds || 195;
          addedPlays += 1;
          addedSeconds += estSeconds;
          nextTracks[item.track.id] = {
            track: existing?.track ?? item.track,
            plays: (existing?.plays ?? 0) + 1,
            listenSeconds: (existing?.listenSeconds ?? 0) + estSeconds,
            lastPlayedAt: Math.max(existing?.lastPlayedAt ?? 0, item.playedAt),
          };
        }
        const next: ListeningStatsSnapshot = {
          totalPlays: prev.totalPlays + addedPlays,
          totalListenSeconds: prev.totalListenSeconds + addedSeconds,
          tracks: nextTracks,
        };
        saveListeningStats(next, uid);
        return next;
      });
      setRecentTracks((prev) => {
        const seen = new Set(prev.map((t) => t.id));
        const merged = [...prev];
        for (const item of res.entries.slice(0, 40)) {
          if (!seen.has(item.track.id)) {
            seen.add(item.track.id);
            merged.push(item.track);
          }
        }
        const trimmed = merged.slice(0, 40);
        saveRecentTracks(trimmed, uid);
        return trimmed;
      });
      showToast(`Imported ${res.importedCount} plays from Google Takeout into Wrapped`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to import Google Takeout JSON.',
        'error'
      );
    } finally {
      setYtmConnecting(false);
    }
  }, [backend, requireAuth, showToast]);

  // Update system media overlay metadata & hardware media keys
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (currentTrack) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'SoneX',
        artwork: currentTrack.thumbnailUrl
          ? [{ src: currentTrack.thumbnailUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
    }
    navigator.mediaSession.setActionHandler('play', () => void togglePlayPause());
    navigator.mediaSession.setActionHandler('pause', () => void togglePlayPause());
    navigator.mediaSession.setActionHandler('nexttrack', () => void playNext());
    navigator.mediaSession.setActionHandler('previoustrack', () => void playPrevious());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.seekTime !== undefined) seekTo(details.seekTime);
    });
  }, [currentTrack, playNext, playPrevious, seekTo, togglePlayPause]);

  const value: PlayerContextValue = {
    backend,
    currentTrack,
    queue: queueState.tracks,
    currentIndex: queueState.currentIndex,
    isPlaying,
    isLoadingStream,
    streamError,
    currentTime,
    duration,
    volume,
    shuffle: queueState.shuffle,
    repeat: queueState.repeat,
    effect,
    audioSettings,
    lyrics,
    isLoadingLyrics,
    likedTracks,
    recentTracks,
    recentSearches,
    playlists,
    downloads,
    downloadProgress,
    localFolders,
    localTracks,
    isScanningLocal,
    isCurrentTrackOffline,
    jamRoom,
    jamClientId,
    jamConnected,
    jamError,
    currentUser,
    authLoading,
    authError,
    playTrack,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    setEffect,
    updateAudioSettings,
    applyEqPreset,
    readVisualizerBins,
    addToQueue,
    removeFromQueue,
    reorderQueue,
    clearUpcomingQueue,
    toggleLike,
    isLiked,
    isDownloaded,
    downloadTrack,
    downloadMany,
    removeDownload,
    openDownloadsFolder,
    exportTrackWithEffects,
    addLocalFolder,
    rescanLocalFolders,
    removeLocalFolder,
    importLocalFiles,
    removeLocalTrack,
    editLocalTrackTags,
    leaderboard,
    friends,
    socialLoading,
    refreshSocial,
    searchSocialUsers,
    addFriend,
    removeFriend,
    createPlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    deletePlaylist,
    createJamRoom,
    joinJamRoom,
    leaveJamRoom,
    sendJamChat,
    registerAccount,
    loginAccount,
    loginWithProvider,
    logoutAccount,
    requireAuth,
    firebaseEnabled: Boolean(firebaseClient),
    appPrefs,
    updateAppPrefs,
    resetAppPrefs,
    listeningStats,
    clearListeningStats,
    sleepTimer,
    setSleepTimerMinutes,
    setSleepTimerEndOfTrack,
    clearSleepTimer,
    toasts,
    showToast,
    ytmStatus,
    ytmConnecting,
    connectYouTubeMusicWindow,
    importYouTubeMusicCookies,
    syncYouTubeMusic,
    disconnectYouTubeMusic,
    importGoogleTakeout,
    spotifyStatus,
    spotifyConnecting,
    connectSpotifyWindow,
    connectSpotifyCredentials,
    syncSpotify,
    disconnectSpotify,
    lastSyncedAt,
    isSyncingCloud,
    hasPasswordAuth: firebaseClient ? firebaseClient.hasPasswordProvider() : true,
    syncAccountNow,
    recordSearchQuery,
    removeSearchHistoryItem,
    clearSearchHistory,
    lastPlaybackInfo,
    updateAccountProfile,
    changeAccountPassword,
    deleteAccount,
    exportAccountData,
    checkUsernameAvailability,
    appVersion,
    releaseUpdate,
    updateModalOpen,
    isCheckingUpdate,
    updateProgress,
    isInstallingUpdate,
    updateError,
    checkForUpdates,
    installAvailableUpdate,
    openReleaseDownloadUrl,
    dismissOptionalUpdate,
  };

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used inside PlayerProvider');
  return ctx;
}
