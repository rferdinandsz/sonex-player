import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_CONFIG,
  type AlbumDetail,
  type ArtistDetail,
  type AudioEffectPreset,
  type FirebaseClientConfig,
  type HomeSection,
  type MusicBackend,
  type RemotePlaylistDetail,
  type RemotePlaylistSummary,
  type SearchResults,
  type SearchSource,
  type Track,
} from '@player/core';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderInput,
  HardDrive,
  Heart,
  Home,
  Library,
  Lock,
  LogIn,
  LogOut,
  Radio,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { PlayerProvider, usePlayer } from './player-context.js';
import {
  loadGuestDismissed,
  loadWelcomeCompleted,
  saveGuestDismissed,
  saveWelcomeCompleted,
} from './storage.js';
import { AuthModal } from './components/AuthModal.js';
import { EqualizerPanel } from './components/EqualizerPanel.js';
import { HomeView } from './components/HomeView.js';
import { SearchView } from './components/SearchView.js';
import { LibraryView, type LibrarySectionFilter } from './components/LibraryView.js';
import { JamsView } from './components/JamsView.js';
import { PlayerBar } from './components/PlayerBar.js';
import { NowPlayingView } from './components/NowPlayingView.js';
import { MiniPlayerView } from './components/MiniPlayerView.js';
import { RightPanel } from './components/RightPanel.js';
import { SettingsView, type SettingsSectionId } from './components/SettingsView.js';
import { WrappedView } from './components/WrappedView.js';
import { ArtistView } from './components/ArtistView.js';
import { AlbumView } from './components/AlbumView.js';
import { ImporterView } from './components/ImporterView.js';
import { LaunchSplash } from './components/LaunchSplash.js';
import { TrackToolsModal } from './components/TrackToolsModal.js';
import { UpdateModal } from './components/UpdateModal.js';
import { WelcomeGuide } from './components/WelcomeGuide.js';
import { WindowControls } from './components/WindowControls.js';
import sonexIconUrl from './assets/sonex-icon.png';
import './styles.css';

type NavTab =
  | 'home'
  | 'search'
  | 'library'
  | 'jams'
  | 'wrapped'
  | 'settings'
  | 'artist'
  | 'album'
  | 'importer';

interface NavSnapshot {
  tab: NavTab;
  libraryFilter: LibrarySectionFilter;
  playlistId: string | null;
  artistId?: string;
  albumId?: string;
  jamsTab?: 'jams' | 'friends' | 'leaderboard';
  settingsSection?: SettingsSectionId;
}

interface AppShellProps {
  backend: MusicBackend;
  platformApiUrl: string;
  firebaseConfig?: FirebaseClientConfig | null;
}

const FX_PRESETS: Array<{ id: AudioEffectPreset; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'slowed_reverb', label: 'Slowed + Reverb' },
  { id: 'eight_d', label: '8D' },
  { id: 'bass_boost', label: 'Bass' },
];

function SonexMonogram({ size = 30 }: { size?: number }) {
  return (
    <img
      src={sonexIconUrl}
      alt={APP_CONFIG.name}
      width={size}
      height={size}
      className="brand-logo-img"
      draggable={false}
    />
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'U';
}

function ShellInner({
  authRequestCount,
  platformApiUrl,
}: {
  authRequestCount: number;
  platformApiUrl: string;
}) {
  const {
    backend,
    currentUser,
    requireAuth,
    logoutAccount,
    currentTrack,
    currentTime,
    duration,
    volume,
    effect,
    setEffect,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    toggleLike,
    jamConnected,
    jamRoom,
    appPrefs,
    toasts,
    ytmStatus,
    spotifyStatus,
    updateModalOpen,
    releaseUpdate,
    dismissOptionalUpdate,
  } = usePlayer();

  const [history, setHistory] = useState<NavSnapshot[]>([
    { tab: 'home', libraryFilter: 'all', playlistId: null },
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const currentNav = history[historyIdx] ?? {
    tab: 'home',
    libraryFilter: 'all',
    playlistId: null,
  };
  const activeTab = currentNav.tab;
  const libraryFilter = currentNav.libraryFilter;
  const selectedPlaylistId = currentNav.playlistId;

  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [nowPlayingTab, setNowPlayingTab] = useState<'lyrics' | 'queue' | 'eq'>('queue');
  const [sidePanelTab, setSidePanelTab] = useState<'queue' | 'lyrics' | null>(null);
  const [sidePanelClosing, setSidePanelClosing] = useState(false);
  const [soundDrawerOpen, setSoundDrawerOpen] = useState(false);
  const [soundDrawerClosing, setSoundDrawerClosing] = useState(false);
  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  const [showWelcomeGuide, setShowWelcomeGuide] = useState(() => !loadWelcomeCompleted());
  const [showAuthModal, setShowAuthModal] = useState(
    () => loadWelcomeCompleted() && !currentUser && !loadGuestDismissed()
  );
  const sidePanelTimerRef = useRef<number | null>(null);
  const soundDrawerTimerRef = useRef<number | null>(null);

  const [homeSections, setHomeSections] = useState<HomeSection[]>([]);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchSource, setSearchSource] = useState<SearchSource | 'files'>('music');
  const [searchResults, setSearchResults] = useState<SearchResults | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [remotePlaylist, setRemotePlaylist] = useState<RemotePlaylistDetail | null>(null);
  const [remotePlaylistLoading, setRemotePlaylistLoading] = useState(false);

  const [activeArtist, setActiveArtist] = useState<ArtistDetail | null>(null);
  const [artistLoading, setArtistLoading] = useState(false);
  const [artistError, setArtistError] = useState<string | null>(null);

  const [activeAlbum, setActiveAlbum] = useState<AlbumDetail | null>(null);
  const [albumLoading, setAlbumLoading] = useState(false);
  const [albumError, setAlbumError] = useState<string | null>(null);

  const [toolsModal, setToolsModal] = useState<{
    track: Track;
    mode: 'export' | 'tags';
  } | null>(null);

  const searchTimeoutRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const soundDrawerRef = useRef<HTMLDivElement | null>(null);
  const lastVolumeRef = useRef(0.9);
  const prevUserIdRef = useRef<string | null>(currentUser?.id ?? null);

  useEffect(() => {
    if (authRequestCount > 0 && !currentUser) {
      setShowAuthModal(true);
    }
  }, [authRequestCount, currentUser]);

  // Reset UI back to safe Guest Featured Home whenever a user signs out
  useEffect(() => {
    const nextUid = currentUser?.id ?? null;
    if (prevUserIdRef.current && !nextUid) {
      setSoundDrawerOpen(false);
      setSidePanelTab(null);
      setNowPlayingOpen(false);
      setToolsModal(null);
      setRemotePlaylist(null);
      setActiveArtist(null);
      setActiveAlbum(null);
      setSearchQuery('');
      setSearchResults(null);
      setHistory([{ tab: 'home', libraryFilter: 'all', playlistId: null }]);
      setHistoryIdx(0);
    }
    prevUserIdRef.current = nextUid;
  }, [currentUser?.id]);

  useEffect(() => {
    return () => {
      if (sidePanelTimerRef.current) window.clearTimeout(sidePanelTimerRef.current);
      if (soundDrawerTimerRef.current) window.clearTimeout(soundDrawerTimerRef.current);
    };
  }, []);

  const openSoundDrawer = useCallback(() => {
    if (soundDrawerTimerRef.current) {
      window.clearTimeout(soundDrawerTimerRef.current);
      soundDrawerTimerRef.current = null;
    }
    setSoundDrawerClosing(false);
    setSoundDrawerOpen(true);
  }, []);

  const closeSoundDrawer = useCallback(() => {
    if (!soundDrawerOpen || soundDrawerClosing) return;
    setSoundDrawerClosing(true);
    soundDrawerTimerRef.current = window.setTimeout(() => {
      soundDrawerTimerRef.current = null;
      setSoundDrawerOpen(false);
      setSoundDrawerClosing(false);
    }, 190);
  }, [soundDrawerClosing, soundDrawerOpen]);

  const toggleSoundDrawer = useCallback(() => {
    if (soundDrawerOpen && !soundDrawerClosing) {
      closeSoundDrawer();
    } else {
      openSoundDrawer();
    }
  }, [closeSoundDrawer, openSoundDrawer, soundDrawerClosing, soundDrawerOpen]);

  const closeSidePanel = useCallback(() => {
    if (!sidePanelTab || sidePanelClosing) return;
    setSidePanelClosing(true);
    sidePanelTimerRef.current = window.setTimeout(() => {
      sidePanelTimerRef.current = null;
      setSidePanelTab(null);
      setSidePanelClosing(false);
    }, 220);
  }, [sidePanelClosing, sidePanelTab]);

  const toggleSidePanelAnimated = useCallback(
    (target: 'queue' | 'lyrics') => {
      if (sidePanelTimerRef.current) {
        window.clearTimeout(sidePanelTimerRef.current);
        sidePanelTimerRef.current = null;
      }
      if (sidePanelTab === target && !sidePanelClosing) {
        closeSidePanel();
      } else {
        setSidePanelClosing(false);
        setSidePanelTab(target);
      }
    },
    [closeSidePanel, sidePanelClosing, sidePanelTab]
  );

  const navigateTo = useCallback(
    (next: NavSnapshot) => {
      setRemotePlaylist(null);
      setHistory((prev) => {
        const cur = prev[historyIdx];
        if (
          cur &&
          cur.tab === next.tab &&
          cur.libraryFilter === next.libraryFilter &&
          cur.playlistId === next.playlistId &&
          cur.artistId === next.artistId &&
          cur.albumId === next.albumId &&
          cur.jamsTab === next.jamsTab &&
          cur.settingsSection === next.settingsSection
        ) {
          return prev;
        }
        const sliced = prev.slice(0, historyIdx + 1);
        const updated = [...sliced, next].slice(-24);
        setHistoryIdx(updated.length - 1);
        return updated;
      });
    },
    [historyIdx]
  );

  const goBack = () => {
    if (historyIdx > 0) {
      setRemotePlaylist(null);
      setHistoryIdx((idx) => Math.max(0, idx - 1));
    }
  };

  const goForward = () => {
    if (historyIdx < history.length - 1) {
      setRemotePlaylist(null);
      setHistoryIdx((idx) => Math.min(history.length - 1, idx + 1));
    }
  };

  // Global keyboard shortcuts (industry standard desktop player controls)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (showWelcomeGuide) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!requireAuth('Catalog Search')) return;
        navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null });
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === 'Escape') {
        if (nowPlayingOpen) return;
        else if (soundDrawerOpen) closeSoundDrawer();
        else if (showAuthModal) setShowAuthModal(false);
        return;
      }

      if (isMiniPlayer || isTyping || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        if (!requireAuth('Catalog Search')) return;
        navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null });
        searchInputRef.current?.focus();
      } else if (e.code === 'Space') {
        e.preventDefault();
        void togglePlayPause();
      } else if (e.key === 'ArrowRight' && e.shiftKey) {
        e.preventDefault();
        void playNext();
      } else if (e.key === 'ArrowLeft' && e.shiftKey) {
        e.preventDefault();
        void playPrevious();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(Math.min(duration || currentTime + 5, currentTime + 5));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(Math.max(0, currentTime - 5));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(Math.min(1, Number((volume + 0.05).toFixed(2))));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(Math.max(0, Number((volume - 0.05).toFixed(2))));
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        if (volume > 0) {
          lastVolumeRef.current = volume;
          setVolume(0);
        } else {
          setVolume(lastVolumeRef.current || 0.9);
        }
      } else if (e.key.toLowerCase() === 'l' && currentTrack) {
        e.preventDefault();
        toggleLike(currentTrack);
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        toggleShuffle();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        cycleRepeat();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentTime,
    currentTrack,
    cycleRepeat,
    duration,
    isMiniPlayer,
    navigateTo,
    nowPlayingOpen,
    playNext,
    playPrevious,
    seekTo,
    setVolume,
    showAuthModal,
    showWelcomeGuide,
    soundDrawerOpen,
    closeSoundDrawer,
    toggleLike,
    togglePlayPause,
    toggleShuffle,
    volume,
  ]);

  useEffect(() => {
    if (!soundDrawerOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (
        soundDrawerRef.current &&
        !soundDrawerRef.current.contains(e.target as Node) &&
        !(e.target as HTMLElement).closest('[data-sound-trigger="true"]')
      ) {
        closeSoundDrawer();
      }
    };
    window.addEventListener('mousedown', handleClick);
    return () => window.removeEventListener('mousedown', handleClick);
  }, [closeSoundDrawer, soundDrawerOpen]);

  const loadHome = useCallback(async () => {
    setHomeLoading(true);
    setHomeError(null);
    try {
      const sections = await backend.getHomeFeed();
      setHomeSections(sections);
    } catch (err) {
      setHomeError(
        err instanceof Error ? err.message : 'Unable to load music feed.'
      );
    } finally {
      setHomeLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    void loadHome();
  }, [loadHome]);

  const executeSearch = useCallback(
    async (query: string, sourceOverride?: SearchSource | 'files') => {
      const trimmed = query.trim();
      const targetSource = sourceOverride ?? searchSource;
      if (!trimmed) {
        setSearchResults(null);
        setSearchError(null);
        return;
      }
      if (targetSource === 'files') return;
      setSearchLoading(true);
      setSearchError(null);
      try {
        let res = await backend.search(trimmed, targetSource);
        if (res.requiresAuth && targetSource === 'spotify' && platformApiUrl) {
          try {
            const apiBase = platformApiUrl.replace(/\/+$/, '');
            const remoteRes = await fetch(
              `${apiBase}/api/spotify/search?q=${encodeURIComponent(trimmed)}`,
              { signal: AbortSignal.timeout(8000) }
            );
            if (remoteRes.ok) {
              const remoteData = (await remoteRes.json()) as SearchResults;
              if (!remoteData.requiresAuth) {
                res = remoteData;
              }
            }
          } catch {
            // Keep original requiresAuth state when remote server is unavailable
          }
        }
        setSearchResults(res);
      } catch (err) {
        const raw = err instanceof Error ? err.message : 'Search failed.';
        const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '');
        setSearchError(cleaned || 'Search failed.');
      } finally {
        setSearchLoading(false);
      }
    },
    [backend, platformApiUrl, searchSource]
  );

  const handleQueryChange = (value: string) => {
    setSearchQuery(value);
    if (activeTab !== 'search') {
      navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null });
    }
    if (searchTimeoutRef.current) {
      window.clearTimeout(searchTimeoutRef.current);
    }
    searchTimeoutRef.current = window.setTimeout(
      () => {
        void executeSearch(value);
      },
      searchSource === 'spotify' ? 900 : 360
    );
  };

  const handleQuickSearch = (query: string) => {
    setSearchQuery(query);
    navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null });
    void executeSearch(query);
  };

  const handleOpenRemotePlaylist = async (summary: RemotePlaylistSummary) => {
    navigateTo({ tab: 'library', libraryFilter: 'all', playlistId: null });
    setRemotePlaylistLoading(true);
    try {
      const detail = await backend.getPlaylist(summary.id);
      setRemotePlaylist(detail);
    } catch (err) {
      setHomeError(err instanceof Error ? err.message : 'Failed to open playlist.');
      navigateTo({ tab: 'home', libraryFilter: 'all', playlistId: null });
    } finally {
      setRemotePlaylistLoading(false);
    }
  };

  const handleToggleMini = async () => {
    if (!backend.toggleMiniPlayer) return;
    const next = await backend.toggleMiniPlayer(!isMiniPlayer);
    setIsMiniPlayer(next);
    if (next) setNowPlayingOpen(false);
  };

  useEffect(() => {
    if (!backend.onMiniPlayerChange) return;
    return backend.onMiniPlayerChange((mini) => {
      setIsMiniPlayer(mini);
      if (mini) setNowPlayingOpen(false);
    });
  }, [backend]);

  const handleImportClick = () => {
    navigateTo({ tab: 'importer', libraryFilter: 'all', playlistId: null });
  };

  const handleOpenArtist = useCallback(
    async (artistId: string, artistName?: string) => {
      if (!artistId || !backend.getArtist) {
        if (artistName) {
          setSearchQuery(artistName);
          navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null });
          void executeSearch(artistName);
        }
        return;
      }
      navigateTo({ tab: 'artist', libraryFilter: 'all', playlistId: null, artistId });
      setArtistLoading(true);
      setArtistError(null);
      try {
        const detail = await backend.getArtist(artistId);
        setActiveArtist(detail);
      } catch (err) {
        setArtistError(err instanceof Error ? err.message : 'Failed to load artist.');
      } finally {
        setArtistLoading(false);
      }
    },
    [backend, executeSearch, navigateTo]
  );

  const handleOpenAlbum = useCallback(
    async (albumId: string, albumTitle?: string) => {
      if (!albumId || !backend.getAlbum) {
        if (albumTitle) {
          setSearchQuery(albumTitle);
          navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null });
          void executeSearch(albumTitle);
        }
        return;
      }
      navigateTo({ tab: 'album', libraryFilter: 'all', playlistId: null, albumId });
      setAlbumLoading(true);
      setAlbumError(null);
      try {
        const detail = await backend.getAlbum(albumId);
        setActiveAlbum(detail);
      } catch (err) {
        setAlbumError(err instanceof Error ? err.message : 'Failed to load album.');
      } finally {
        setAlbumLoading(false);
      }
    },
    [backend, executeSearch, navigateTo]
  );

  // Keep Artist/Album data synchronized when stepping through Back/Forward history
  useEffect(() => {
    if (
      activeTab === 'artist' &&
      currentNav.artistId &&
      backend.getArtist &&
      activeArtist?.id !== currentNav.artistId &&
      !artistLoading
    ) {
      void backend
        .getArtist(currentNav.artistId)
        .then(setActiveArtist)
        .catch(() => {});
    }
    if (
      activeTab === 'album' &&
      currentNav.albumId &&
      backend.getAlbum &&
      activeAlbum?.id !== currentNav.albumId &&
      !albumLoading
    ) {
      void backend
        .getAlbum(currentNav.albumId)
        .then(setActiveAlbum)
        .catch(() => {});
    }
  }, [
    activeTab,
    activeAlbum?.id,
    activeArtist?.id,
    albumLoading,
    artistLoading,
    backend,
    currentNav.albumId,
    currentNav.artistId,
  ]);

  const handleDismissAuth = () => {
    saveGuestDismissed(true);
    setShowAuthModal(false);
  };

  const handleFinishWelcomeGuest = useCallback(() => {
    saveWelcomeCompleted(true);
    saveGuestDismissed(true);
    setShowWelcomeGuide(false);
  }, []);

  const handleFinishWelcomeAuth = useCallback(() => {
    saveWelcomeCompleted(true);
    setShowWelcomeGuide(false);
    setShowAuthModal(true);
  }, []);

  const openNowPlayingWithTab = (tab: 'lyrics' | 'queue' | 'eq') => {
    if (!currentTrack) return;
    if (tab === 'eq' && !requireAuth('Sound Studio & Equalizer')) return;
    setNowPlayingTab(tab);
    setNowPlayingOpen(true);
  };

  const openToolsModalGuarded = (track: Track, mode: 'export' | 'tags') => {
    if (!requireAuth('Audio Studio Tools')) return;
    setToolsModal({ track, mode });
  };

  if (isMiniPlayer) {
    return <MiniPlayerView onExpand={() => void handleToggleMini()} />;
  }

  return (
    <div className="app-shell">
      {appPrefs.ambientGlow && currentTrack?.thumbnailUrl && (
        <div
          className="ambient-backdrop"
          style={{ backgroundImage: `url(${currentTrack.thumbnailUrl})` }}
        />
      )}

      {/* Slim Left Icon Rail */}
      <aside className="sidebar-rail">
        <div className="rail-top-group">
          <button
            className="rail-brand"
            title={APP_CONFIG.name}
            onClick={() => navigateTo({ tab: 'home', libraryFilter: 'all', playlistId: null })}
          >
            <SonexMonogram />
            <span className="rail-brand-name">{APP_CONFIG.name}</span>
          </button>

          <nav className="rail-nav">
            <button
              className={`rail-btn ${activeTab === 'home' ? 'active' : ''}`}
              onClick={() => navigateTo({ tab: 'home', libraryFilter: 'all', playlistId: null })}
            >
              <span className="rail-icon-wrap">
                <Home size={19} />
              </span>
              Home
            </button>

            <button
              className={`rail-btn ${activeTab === 'search' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() => navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null })}
              title={!currentUser ? 'Sign in to Search' : 'Search'}
            >
              <span className="rail-icon-wrap">
                <Search size={19} />
                {!currentUser && <Lock size={9} className="rail-lock-badge" />}
              </span>
              Search
            </button>

            <button
              className={`rail-btn ${activeTab === 'library' && libraryFilter === 'all' && !remotePlaylist ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() => navigateTo({ tab: 'library', libraryFilter: 'all', playlistId: null })}
              title={!currentUser ? 'Sign in for Playlists & Library' : 'Library'}
            >
              <span className="rail-icon-wrap">
                <Library size={19} />
                {!currentUser && <Lock size={9} className="rail-lock-badge" />}
              </span>
              Library
            </button>

            <button
              className={`rail-btn ${activeTab === 'library' && libraryFilter === 'liked' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() => navigateTo({ tab: 'library', libraryFilter: 'liked', playlistId: null })}
              title={!currentUser ? 'Sign in for Liked Songs' : 'Liked Songs'}
            >
              <span className="rail-icon-wrap">
                <Heart size={19} />
                {!currentUser && <Lock size={9} className="rail-lock-badge" />}
              </span>
              Liked
            </button>

            <button
              className={`rail-btn ${activeTab === 'library' && libraryFilter === 'downloads' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() => navigateTo({ tab: 'library', libraryFilter: 'downloads', playlistId: null })}
              title={!currentUser ? 'Sign in for Offline Downloads' : 'Downloads'}
            >
              <span className="rail-icon-wrap">
                <Download size={19} />
                {!currentUser && <Lock size={9} className="rail-lock-badge" />}
              </span>
              Downloads
            </button>

            <button
              className={`rail-btn ${activeTab === 'wrapped' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() => navigateTo({ tab: 'wrapped', libraryFilter: 'all', playlistId: null })}
              title={!currentUser ? 'Sign in for Wrapped' : 'Wrapped'}
            >
              <span className="rail-icon-wrap">
                <Sparkles size={19} />
                {!currentUser && <Lock size={9} className="rail-lock-badge" />}
              </span>
              Wrapped
            </button>

            <button
              className={`rail-btn ${activeTab === 'jams' && (currentNav.jamsTab ?? 'friends') !== 'leaderboard' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() =>
                navigateTo({ tab: 'jams', libraryFilter: 'all', playlistId: null, jamsTab: 'friends' })
              }
              title={!currentUser ? 'Sign in for Friends & Jams' : 'Friends & Jams'}
            >
              <span className="rail-icon-wrap">
                <Users size={19} />
                {!currentUser ? (
                  <Lock size={9} className="rail-lock-badge" />
                ) : (
                  jamRoom && (
                    <span
                      className="rail-live-dot"
                      style={{ background: jamConnected ? 'var(--mint)' : '#f59e0b' }}
                    />
                  )
                )}
              </span>
              Friends
            </button>

            <button
              className={`rail-btn ${activeTab === 'jams' && currentNav.jamsTab === 'leaderboard' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() =>
                navigateTo({
                  tab: 'jams',
                  libraryFilter: 'all',
                  playlistId: null,
                  jamsTab: 'leaderboard',
                })
              }
              title={!currentUser ? 'Sign in for Leaderboard' : 'Leaderboard'}
            >
              <span className="rail-icon-wrap">
                <Trophy size={19} />
                {!currentUser && <Lock size={9} className="rail-lock-badge" />}
              </span>
              Leaderboard
            </button>

            <button
              className={`rail-btn ${activeTab === 'library' && libraryFilter === 'local' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
              onClick={() => navigateTo({ tab: 'library', libraryFilter: 'local', playlistId: null })}
              title={!currentUser ? 'Sign in for Local Audio Files' : 'Local Files'}
            >
              <span className="rail-icon-wrap">
                <HardDrive size={19} />
                {!currentUser && <Lock size={9} className="rail-lock-badge" />}
              </span>
              Files
            </button>
          </nav>
        </div>

        <div className="rail-bottom-group">
          <button
            className={`rail-btn ${activeTab === 'importer' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
            onClick={handleImportClick}
            title={!currentUser ? 'Sign in to Import Playlists & Files' : 'Import playlist links, CSVs, and local folders'}
          >
            <span className="rail-icon-wrap">
              <FolderInput size={18} />
              {!currentUser && <Lock size={9} className="rail-lock-badge" />}
            </span>
            Import
          </button>
          <button
            className={`rail-btn ${activeTab === 'settings' ? 'active' : ''} ${!currentUser ? 'locked' : ''}`}
            onClick={() =>
              navigateTo({
                tab: 'settings',
                libraryFilter: 'all',
                playlistId: null,
                settingsSection: 'all',
              })
            }
            title={!currentUser ? 'Sign in for Settings & Preferences' : 'Settings'}
          >
            <span className="rail-icon-wrap">
              <Settings size={18} />
              {!currentUser && <Lock size={9} className="rail-lock-badge" />}
            </span>
            Settings
          </button>
        </div>
      </aside>

      {/* Top Header Bar */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="history-arrows">
            <button
              className="history-btn"
              disabled={historyIdx <= 0}
              onClick={goBack}
              title="Back"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              className="history-btn"
              disabled={historyIdx >= history.length - 1}
              onClick={goForward}
              title="Forward"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <form
            className={`search-box ${searchQuery.trim() ? 'has-query' : ''} ${!currentUser ? 'is-locked' : ''}`}
            onSubmit={(e) => {
              e.preventDefault();
              if (!requireAuth('Catalog Search')) return;
              void executeSearch(searchQuery);
            }}
          >
            {!currentUser ? (
              <Lock size={14} color="var(--text-muted)" />
            ) : (
              <Search size={15} color="var(--text-muted)" />
            )}
            <input
              ref={searchInputRef}
              className="search-input"
              readOnly={!currentUser}
              placeholder={
                currentUser
                  ? 'Search YouTube Music, SoundCloud, Spotify or paste a link (Ctrl+K)'
                  : 'Sign in to search Music, SoundCloud & Spotify...'
              }
              value={currentUser ? searchQuery : ''}
              onFocus={() => {
                if (!requireAuth('Catalog Search')) {
                  searchInputRef.current?.blur();
                  return;
                }
                if (activeTab !== 'search') {
                  navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null });
                }
              }}
              onChange={(e) => {
                if (!currentUser) return;
                handleQueryChange(e.target.value);
              }}
            />
            {currentUser && searchQuery && (
              <button
                type="button"
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults(null);
                }}
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </form>
        </div>

        <div className="topbar-right">
          <button
            data-sound-trigger="true"
            className={`topbar-action-btn ${soundDrawerOpen || effect !== 'normal' ? 'active' : ''}`}
            onClick={() => {
              if (!requireAuth('Sound & 10-Band EQ')) return;
              toggleSoundDrawer();
            }}
            title={!currentUser ? 'Sign in for Sound & 10-Band EQ' : 'Sound & 10-Band EQ'}
          >
            {!currentUser ? <Lock size={13} /> : <SlidersHorizontal size={15} />}
            <span className="topbar-action-label">Sound</span>
          </button>

          <button
            className={`topbar-action-btn ${
              ytmStatus.connected ||
              spotifyStatus.connected ||
              (activeTab === 'settings' &&
                (currentNav.settingsSection === 'ytmusic' || currentNav.settingsSection === 'spotify'))
                ? 'active'
                : ''
            }`}
            onClick={() => {
              if (!requireAuth('Account Connections')) return;
              navigateTo({
                tab: 'settings',
                libraryFilter: 'all',
                playlistId: null,
                settingsSection: 'ytmusic',
              });
            }}
            title={
              !currentUser
                ? 'Sign in to connect YouTube Music or Spotify'
                : ytmStatus.connected || spotifyStatus.connected
                  ? `Connected (${[
                      ytmStatus.connected ? 'YouTube Music' : '',
                      spotifyStatus.connected ? 'Spotify' : '',
                    ]
                      .filter(Boolean)
                      .join(' & ')})`
                  : 'Connect YouTube Music or Spotify'
            }
          >
            {!currentUser ? <Lock size={13} /> : <Radio size={15} />}
            <span className="topbar-action-label">
              {ytmStatus.connected || spotifyStatus.connected ? 'Connected' : 'Connect'}
            </span>
          </button>

          {currentUser ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                onClick={() =>
                  navigateTo({ tab: 'settings', libraryFilter: 'all', playlistId: null })
                }
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '3px 10px 3px 4px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.06)',
                  border: '1px solid var(--border-subtle)',
                }}
                title="Account & Settings"
              >
                <span
                  style={{
                    width: 25,
                    height: 25,
                    borderRadius: 999,
                    background: 'var(--accent)',
                    color: '#070a12',
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 10.5,
                    fontWeight: 800,
                    overflow: 'hidden',
                  }}
                >
                  {currentUser.avatarUrl ? (
                    <img
                      src={currentUser.avatarUrl}
                      alt={currentUser.displayName}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    getInitials(currentUser.displayName)
                  )}
                </span>
                <span className="topbar-action-label" style={{ fontSize: 12.5, fontWeight: 600 }}>
                  {currentUser.displayName}
                </span>
              </button>
              <button
                className="icon-btn"
                onClick={() => void logoutAccount()}
                title="Sign Out"
              >
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <button
              className="primary-btn"
              style={{ padding: '7px 14px', fontSize: 12.5 }}
              onClick={() => setShowAuthModal(true)}
            >
              <LogIn size={13} />
              Sign In
            </button>
          )}

          <WindowControls />
        </div>
      </header>

      {/* Main Content Workspace: Framed Viewport + Optional Docked Right Queue/Lyrics Drawer */}
      <div className="content-workspace">
        <main className="main-viewport">
          <div className="content-scroll">
            {!currentUser && activeTab !== 'home' ? (
              <section className="auth-gate-card">
                <div className="auth-gate-icon">
                  <Lock size={24} />
                </div>
                <h2 className="page-title" style={{ margin: '0 0 8px', fontSize: 22 }}>
                  Sign in to SoneX
                </h2>
                <div
                  style={{
                    fontSize: 13.5,
                    color: 'var(--text-secondary)',
                    lineHeight: 1.6,
                    marginBottom: 22,
                  }}
                >
                  In Guest Mode you can preview Featured Music on Home. Sign in or create a free SoneX account to access Search, Playlists, Liked Songs, Preferences, 10-Band EQ, Offline Downloads, Imports, and Social features.
                </div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button className="primary-btn" onClick={() => setShowAuthModal(true)}>
                    <LogIn size={14} />
                    Sign In / Create Account
                  </button>
                  <button
                    className="secondary-btn"
                    onClick={() =>
                      navigateTo({ tab: 'home', libraryFilter: 'all', playlistId: null })
                    }
                  >
                    <Home size={14} />
                    Back to Featured Music
                  </button>
                </div>
              </section>
            ) : (
              <div
                key={`${activeTab}:${libraryFilter}:${selectedPlaylistId ?? ''}:${activeArtist?.id ?? ''}:${activeAlbum?.id ?? ''}:${activeTab === 'jams' ? (currentNav.jamsTab ?? 'friends') : ''}`}
                className="page-transition-stage"
              >
                {activeTab === 'home' && (
                  <HomeView
                    sections={homeSections}
                    isLoading={homeLoading}
                    error={homeError}
                    onRefresh={() => void loadHome()}
                    onQuickSearch={handleQuickSearch}
                    onOpenRemotePlaylist={(pl) => {
                      if (!requireAuth('Playlists')) return;
                      void handleOpenRemotePlaylist(pl);
                    }}
                    onOpenArtist={(id, name) => {
                      if (!requireAuth('Artist Pages')) return;
                      void handleOpenArtist(id, name);
                    }}
                    onOpenAlbum={(id, title) => {
                      if (!requireAuth('Album Pages')) return;
                      void handleOpenAlbum(id, title);
                    }}
                    onOpenTools={openToolsModalGuarded}
                    onOpenLiked={() =>
                      navigateTo({ tab: 'library', libraryFilter: 'liked', playlistId: null })
                    }
                    onOpenDownloads={() =>
                      navigateTo({ tab: 'library', libraryFilter: 'downloads', playlistId: null })
                    }
                    onOpenConnect={() =>
                      navigateTo({
                        tab: 'settings',
                        libraryFilter: 'all',
                        playlistId: null,
                        settingsSection: 'ytmusic',
                      })
                    }
                    onOpenFriends={() =>
                      navigateTo({
                        tab: 'jams',
                        libraryFilter: 'all',
                        playlistId: null,
                        jamsTab: 'friends',
                      })
                    }
                    onOpenAuth={() => setShowAuthModal(true)}
                  />
                )}

                {activeTab === 'search' && (
                  <SearchView
                    query={searchQuery}
                    results={searchResults}
                    isLoading={searchLoading}
                    error={searchError}
                    sourceScope={searchSource}
                    onChangeSourceScope={(next) => {
                      setSearchSource(next);
                      if (next !== 'files' && searchQuery.trim()) {
                        void executeSearch(searchQuery, next);
                      }
                    }}
                    onSearchQuery={handleQuickSearch}
                    onOpenArtist={(artist) => void handleOpenArtist(artist.id, artist.name)}
                    onOpenAlbum={(album) => void handleOpenAlbum(album.id, album.title)}
                    onOpenPlaylist={(playlist) => void handleOpenRemotePlaylist(playlist)}
                    onOpenTools={openToolsModalGuarded}
                    onOpenSpotifySettings={() =>
                      navigateTo({
                        tab: 'settings',
                        libraryFilter: 'all',
                        playlistId: null,
                        settingsSection: 'spotify',
                      })
                    }
                  />
                )}

                {activeTab === 'library' && (
                  <LibraryView
                    selectedRemotePlaylist={remotePlaylist}
                    isLoadingRemotePlaylist={remotePlaylistLoading}
                    onClearRemotePlaylist={() => {
                      setRemotePlaylist(null);
                      navigateTo({ tab: 'home', libraryFilter: 'all', playlistId: null });
                    }}
                    sectionFilter={libraryFilter}
                    onChangeSectionFilter={(f) =>
                      navigateTo({ tab: 'library', libraryFilter: f, playlistId: null })
                    }
                    selectedPlaylistId={selectedPlaylistId}
                    onSelectPlaylistId={(pid) =>
                      navigateTo({ tab: 'library', libraryFilter: 'all', playlistId: pid })
                    }
                    onOpenArtist={(id, name) => void handleOpenArtist(id, name)}
                    onOpenAlbum={(id, title) => void handleOpenAlbum(id, title)}
                    onOpenTools={openToolsModalGuarded}
                  />
                )}

                {activeTab === 'artist' && (
                  <ArtistView
                    artist={activeArtist}
                    isLoading={artistLoading}
                    error={artistError}
                    onBack={goBack}
                    onOpenAlbum={(album) => void handleOpenAlbum(album.id, album.title)}
                    onOpenArtist={(a) => void handleOpenArtist(a.id, a.name)}
                  />
                )}

                {activeTab === 'album' && (
                  <AlbumView
                    album={activeAlbum}
                    isLoading={albumLoading}
                    error={albumError}
                    onBack={goBack}
                    onOpenArtist={(id, name) => void handleOpenArtist(id, name)}
                  />
                )}

                {activeTab === 'importer' && (
                  <ImporterView
                    onPlaylistImported={(playlistId) =>
                      navigateTo({ tab: 'library', libraryFilter: 'all', playlistId })
                    }
                  />
                )}

                {activeTab === 'wrapped' && (
                  <WrappedView
                    onSearchArtist={handleQuickSearch}
                    onOpenArtist={(id, name) => void handleOpenArtist(id, name)}
                    onOpenAlbum={(id, title) => void handleOpenAlbum(id, title)}
                    onOpenTools={openToolsModalGuarded}
                    onOpenTakeout={() =>
                      navigateTo({
                        tab: 'settings',
                        libraryFilter: 'all',
                        playlistId: null,
                        settingsSection: 'ytmusic',
                      })
                    }
                    onOpenHome={() =>
                      navigateTo({ tab: 'home', libraryFilter: 'all', playlistId: null })
                    }
                  />
                )}

                {activeTab === 'jams' && (
                  <JamsView
                    initialTab={currentNav.jamsTab ?? 'friends'}
                    onOpenAuth={() => setShowAuthModal(true)}
                  />
                )}

                {activeTab === 'settings' && (
                  <SettingsView
                    initialSection={currentNav.settingsSection ?? 'all'}
                    onSectionChange={(sec) =>
                      navigateTo({
                        tab: 'settings',
                        libraryFilter: 'all',
                        playlistId: null,
                        settingsSection: sec,
                      })
                    }
                    onOpenAuth={() => setShowAuthModal(true)}
                    onOpenSound={openSoundDrawer}
                    onOpenWelcomeGuide={() => setShowWelcomeGuide(true)}
                    onOpenLocalFiles={() =>
                      navigateTo({ tab: 'library', libraryFilter: 'local', playlistId: null })
                    }
                  />
                )}
              </div>
            )}
          </div>
        </main>

        {sidePanelTab && (
          <RightPanel
            tab={sidePanelTab}
            closing={sidePanelClosing}
            onChangeTab={(next) => {
              if (sidePanelTimerRef.current) {
                window.clearTimeout(sidePanelTimerRef.current);
                sidePanelTimerRef.current = null;
              }
              setSidePanelClosing(false);
              setSidePanelTab(next);
            }}
            onExpandFullscreen={() => openNowPlayingWithTab(sidePanelTab)}
            onClose={closeSidePanel}
          />
        )}
      </div>

      {/* Floating Rounded Player Bar */}
      <PlayerBar
        onExpand={() => openNowPlayingWithTab('queue')}
        onToggleLyricsPanel={() => toggleSidePanelAnimated('lyrics')}
        onToggleQueuePanel={() => toggleSidePanelAnimated('queue')}
        activeSidePanel={sidePanelClosing ? null : sidePanelTab}
        onToggleMini={() => void handleToggleMini()}
      />

      {/* Mobile Bottom Nav */}
      <nav className="mobile-nav">
        <button
          className={`mobile-nav-btn ${activeTab === 'home' ? 'active' : ''}`}
          onClick={() => navigateTo({ tab: 'home', libraryFilter: 'all', playlistId: null })}
        >
          <Home size={19} />
          Home
        </button>
        <button
          className={`mobile-nav-btn ${activeTab === 'search' ? 'active' : ''}`}
          onClick={() => navigateTo({ tab: 'search', libraryFilter: 'all', playlistId: null })}
        >
          {currentUser ? <Search size={19} /> : <Lock size={17} />}
          Search
        </button>
        <button
          className={`mobile-nav-btn ${activeTab === 'library' ? 'active' : ''}`}
          onClick={() => navigateTo({ tab: 'library', libraryFilter: 'all', playlistId: null })}
        >
          {currentUser ? <Library size={19} /> : <Lock size={17} />}
          Library
        </button>
        <button
          className={`mobile-nav-btn ${activeTab === 'wrapped' ? 'active' : ''}`}
          onClick={() => navigateTo({ tab: 'wrapped', libraryFilter: 'all', playlistId: null })}
        >
          {currentUser ? <Sparkles size={19} /> : <Lock size={17} />}
          Wrapped
        </button>
        <button
          className={`mobile-nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => navigateTo({ tab: 'settings', libraryFilter: 'all', playlistId: null })}
        >
          {currentUser ? <Settings size={19} /> : <Lock size={17} />}
          Settings
        </button>
      </nav>

      {/* Floating Sound & Equalizer Drawer */}
      {soundDrawerOpen && currentUser && (
        <div
          ref={soundDrawerRef}
          className={`sound-popover ${soundDrawerClosing ? 'closing' : ''}`}
        >
          <div className="section-header" style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Sound &amp; Effects</div>
            <button
              className="icon-btn"
              onClick={closeSoundDrawer}
              title="Close Sound panel"
            >
              <X size={15} />
            </button>
          </div>

          <div className="segmented-control" style={{ width: '100%', marginBottom: 16 }}>
            {FX_PRESETS.map((opt) => (
              <button
                key={opt.id}
                className={`segmented-btn ${effect === opt.id ? 'active' : ''}`}
                style={{ flex: 1, padding: '6px 8px', fontSize: 12 }}
                onClick={() => setEffect(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <EqualizerPanel />
        </div>
      )}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast-item ${t.tone ?? 'info'}`}>
              {t.text}
            </div>
          ))}
        </div>
      )}

      {nowPlayingOpen && (
        <NowPlayingView
          initialTab={nowPlayingTab}
          onClose={() => setNowPlayingOpen(false)}
          onOpenArtist={(id, name) => {
            if (!requireAuth('Artist Pages')) return;
            void handleOpenArtist(id, name);
          }}
          onOpenTools={openToolsModalGuarded}
        />
      )}
      {toolsModal && currentUser && (
        <TrackToolsModal
          track={toolsModal.track}
          initialMode={toolsModal.mode}
          onClose={() => setToolsModal(null)}
        />
      )}
      {showAuthModal && !currentUser && (
        <AuthModal onClose={handleDismissAuth} />
      )}
      {showWelcomeGuide && (
        <WelcomeGuide
          isAuthenticated={Boolean(currentUser)}
          onFinishAsGuest={handleFinishWelcomeGuest}
          onFinishWithAuth={handleFinishWelcomeAuth}
        />
      )}
      {updateModalOpen && (
        <UpdateModal
          forced={Boolean(releaseUpdate?.forceUpdate)}
          onDismiss={dismissOptionalUpdate}
        />
      )}
    </div>
  );
}

export function AppShell({ backend, platformApiUrl, firebaseConfig }: AppShellProps) {
  const [authRequestCount, setAuthRequestCount] = useState(0);
  const [showLaunchSplash, setShowLaunchSplash] = useState(true);
  return (
    <PlayerProvider
      backend={backend}
      platformApiUrl={platformApiUrl}
      firebaseConfig={firebaseConfig}
      onRequireAuth={() => setAuthRequestCount((c) => c + 1)}
    >
      <ShellInner authRequestCount={authRequestCount} platformApiUrl={platformApiUrl} />
      {showLaunchSplash && (
        <LaunchSplash onComplete={() => setShowLaunchSplash(false)} />
      )}
    </PlayerProvider>
  );
}
