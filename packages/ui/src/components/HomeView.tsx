import { useMemo, useRef, useState } from 'react';
import {
  formatTime,
  type AudioEffectPreset,
  type HomeSection,
  type RemotePlaylistSummary,
  type Track,
} from '@player/core';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Disc3,
  Flame,
  HardDriveDownload,
  Headphones,
  Heart,
  Link2,
  Lock,
  LogIn,
  Mic2,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Shuffle,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

interface VibeCardItem {
  id: string;
  label: string;
  sub: string;
  query: string;
  gradient: string;
  icon: 'flame' | 'mic' | 'heart' | 'trending' | 'sparkles' | 'headphones' | 'compass' | 'disc';
}

const VIBE_STATIONS: VibeCardItem[] = [
  {
    id: 'sinhala-hits',
    label: 'Sinhala Hits',
    sub: 'Island chart-toppers',
    query: 'Sinhala top hits',
    gradient: 'linear-gradient(135deg, rgba(232, 154, 103, 0.28) 0%, rgba(154, 74, 34, 0.22) 100%)',
    icon: 'flame',
  },
  {
    id: 'sinhala-rap',
    label: 'Sinhala Rap',
    sub: 'Colombo hip-hop & bars',
    query: 'Sinhala rap hits',
    gradient: 'linear-gradient(135deg, rgba(239, 68, 68, 0.26) 0%, rgba(127, 29, 29, 0.22) 100%)',
    icon: 'mic',
  },
  {
    id: 'tamil-melodies',
    label: 'Tamil Melodies',
    sub: 'Soulful Kollywood hits',
    query: 'Tamil melody hits',
    gradient: 'linear-gradient(135deg, rgba(168, 85, 247, 0.26) 0%, rgba(107, 33, 168, 0.22) 100%)',
    icon: 'heart',
  },
  {
    id: 'sl-trending',
    label: 'Sri Lanka Trending',
    sub: 'Viral across SL today',
    query: 'Sri Lanka trending songs',
    gradient: 'linear-gradient(135deg, rgba(16, 185, 129, 0.26) 0%, rgba(15, 118, 110, 0.22) 100%)',
    icon: 'trending',
  },
  {
    id: 'slowed-reverb',
    label: 'Slowed + Reverb',
    sub: 'Dreamy late-night edits',
    query: 'slowed and reverb songs',
    gradient: 'linear-gradient(135deg, rgba(99, 102, 241, 0.28) 0%, rgba(67, 56, 202, 0.22) 100%)',
    icon: 'sparkles',
  },
  {
    id: 'lofi-focus',
    label: 'Lo-Fi Focus',
    sub: 'Warm beats to unwind',
    query: 'lofi chill beats',
    gradient: 'linear-gradient(135deg, rgba(56, 189, 248, 0.25) 0%, rgba(30, 64, 175, 0.22) 100%)',
    icon: 'headphones',
  },
  {
    id: 'global-pop',
    label: 'Global Pop',
    sub: 'Worldwide anthems',
    query: 'global top pop hits',
    gradient: 'linear-gradient(135deg, rgba(236, 72, 153, 0.25) 0%, rgba(157, 23, 77, 0.22) 100%)',
    icon: 'compass',
  },
  {
    id: 'party-baila',
    label: 'Party & Baila',
    sub: 'High-energy island mix',
    query: 'Sinhala baila party nonstop',
    gradient: 'linear-gradient(135deg, rgba(245, 158, 11, 0.28) 0%, rgba(180, 83, 9, 0.22) 100%)',
    icon: 'disc',
  },
];

const QUICK_FX: Array<{ id: AudioEffectPreset; label: string }> = [
  { id: 'normal', label: 'Original' },
  { id: 'slowed_reverb', label: 'Slowed + Reverb' },
  { id: 'eight_d', label: '8D Spatial' },
  { id: 'bass_boost', label: 'Bass Boost' },
];

function renderVibeIcon(kind: VibeCardItem['icon']) {
  switch (kind) {
    case 'flame':
      return <Flame size={17} />;
    case 'mic':
      return <Mic2 size={17} />;
    case 'heart':
      return <Heart size={17} />;
    case 'trending':
      return <TrendingUp size={17} />;
    case 'sparkles':
      return <Sparkles size={17} />;
    case 'headphones':
      return <Headphones size={17} />;
    case 'compass':
      return <Compass size={17} />;
    default:
      return <Disc3 size={17} />;
  }
}

function getTimeGreeting(): { greeting: string; tagline: string } {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return {
      greeting: 'Good morning',
      tagline: 'Start your day with fresh island favorites & personalized mixes',
    };
  }
  if (hour >= 12 && hour < 17) {
    return {
      greeting: 'Good afternoon',
      tagline: 'Your afternoon soundtrack — Sri Lankan hits, chill mixes & discoveries',
    };
  }
  if (hour >= 17 && hour < 22) {
    return {
      greeting: 'Good evening',
      tagline: 'Unwind tonight with curated mixes, synced lyrics & spatial sound',
    };
  }
  return {
    greeting: 'Late night vibes',
    tagline: 'Quiet hours — try Slowed + Reverb or 8D Spatial on your favorites',
  };
}

function dedupeTracks(lists: Track[][], limit = 30): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const list of lists) {
    for (const track of list) {
      if (!track?.id || seen.has(track.id)) continue;
      seen.add(track.id);
      out.push(track);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

function shuffleCopy<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface HomeViewProps {
  sections: HomeSection[];
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
  onQuickSearch: (query: string) => void;
  onOpenRemotePlaylist: (playlist: RemotePlaylistSummary) => void;
  onOpenArtist?: (artistId: string, artistName?: string) => void;
  onOpenAlbum?: (albumId: string, albumTitle?: string) => void;
  onOpenTools?: (track: Track, mode: 'export' | 'tags') => void;
  onOpenLiked?: () => void;
  onOpenDownloads?: () => void;
  onOpenConnect?: () => void;
  onOpenFriends?: () => void;
  onOpenAuth?: () => void;
}

interface AutoMixCard {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  accent: string;
  tracks: Track[];
}

export function HomeView({
  sections,
  isLoading,
  error,
  onRefresh,
  onQuickSearch,
  onOpenRemotePlaylist,
  onOpenArtist,
  onOpenAlbum,
  onOpenTools,
  onOpenLiked,
  onOpenDownloads,
  onOpenConnect,
  onOpenFriends,
  onOpenAuth,
}: HomeViewProps) {
  const {
    currentUser,
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    lastPlaybackInfo,
    recentTracks,
    likedTracks,
    downloads,
    localTracks,
    listeningStats,
    friends,
    ytmStatus,
    effect,
    setEffect,
    playTrack,
    togglePlayPause,
    toggleLike,
    isLiked,
  } = usePlayer();

  const [feedFilter, setFeedFilter] = useState<'all' | 'tracks' | 'playlists'>('all');
  const recentShelfRef = useRef<HTMLDivElement | null>(null);
  const shelfRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const { greeting, tagline } = useMemo(() => getTimeGreeting(), []);
  const firstName = currentUser?.displayName?.trim().split(/\s+/)[0] || '';

  const allFeedTracks = useMemo(
    () => dedupeTracks(sections.map((s) => s.items), 80),
    [sections]
  );

  const offlinePlayable = useMemo<Track[]>(() => {
    const dlTracks: Track[] = downloads.map((d) => ({
      id: d.id,
      title: d.title,
      artist: d.artist,
      album: d.album,
      durationSeconds: d.durationSeconds,
      durationLabel: d.durationLabel,
      thumbnailUrl: d.localThumbnailUrl || d.thumbnailUrl,
      source: d.source,
    }));
    return dedupeTracks([dlTracks, localTracks], 50);
  }, [downloads, localTracks]);

  const topPlayedTracks = useMemo(() => {
    return Object.values(listeningStats.tracks)
      .sort((a, b) => b.plays - a.plays || b.listenSeconds - a.listenSeconds)
      .map((entry) => ({ track: entry.track, plays: entry.plays }))
      .slice(0, 20);
  }, [listeningStats.tracks]);

  // Spotlight pick: #1 heavy-rotation song, or most recent track, or #1 feed song
  const spotlight = useMemo<{
    track: Track;
    eyebrow: string;
    queue: Track[];
  } | null>(() => {
    if (topPlayedTracks[0] && topPlayedTracks[0].plays >= 2) {
      const top = topPlayedTracks[0];
      return {
        track: top.track,
        eyebrow: `ON REPEAT • ${top.plays} PLAYS`,
        queue: dedupeTracks(
          [topPlayedTracks.map((x) => x.track), likedTracks, allFeedTracks],
          30
        ),
      };
    }
    if (recentTracks[0]) {
      return {
        track: recentTracks[0],
        eyebrow: 'JUMP RIGHT BACK IN',
        queue: dedupeTracks([recentTracks, allFeedTracks], 30),
      };
    }
    if (allFeedTracks[0]) {
      return {
        track: allFeedTracks[0],
        eyebrow: 'FEATURED FOR YOU',
        queue: allFeedTracks.slice(0, 30),
      };
    }
    return null;
  }, [allFeedTracks, likedTracks, recentTracks, topPlayedTracks]);

  // Auto-curated "Made For You" mixes with 2x2 cover mosaics
  const personalMixes = useMemo<AutoMixCard[]>(() => {
    const mixes: AutoMixCard[] = [];

    const dailyTracks = dedupeTracks(
      [likedTracks.slice(0, 8), recentTracks.slice(0, 8), allFeedTracks.slice(0, 14)],
      24
    );
    if (dailyTracks.length >= 4) {
      const artists = Array.from(new Set(dailyTracks.map((t) => t.artist))).slice(0, 3);
      mixes.push({
        id: 'daily-mix',
        badge: 'MADE FOR YOU',
        title: 'Daily SoneX Mix',
        subtitle: artists.length ? `Featuring ${artists.join(', ')}` : 'Favorites & fresh picks',
        accent: 'linear-gradient(135deg, rgba(232, 154, 103, 0.24), rgba(236, 72, 153, 0.16))',
        tracks: dailyTracks,
      });
    }

    const repeatSource =
      topPlayedTracks.length >= 4
        ? topPlayedTracks.map((t) => t.track)
        : dedupeTracks([likedTracks, recentTracks], 20);
    if (repeatSource.length >= 4) {
      const artists = Array.from(new Set(repeatSource.map((t) => t.artist))).slice(0, 3);
      mixes.push({
        id: 'on-repeat',
        badge: 'HEAVY ROTATION',
        title: 'On Repeat',
        subtitle: artists.length ? `${artists.join(', ')} & more` : 'Songs you cannot stop playing',
        accent: 'linear-gradient(135deg, rgba(168, 85, 247, 0.24), rgba(59, 130, 246, 0.16))',
        tracks: repeatSource,
      });
    }

    const recentIds = new Set(recentTracks.map((t) => t.id));
    const freshTracks = allFeedTracks.filter((t) => !recentIds.has(t.id)).slice(0, 22);
    if (freshTracks.length >= 4) {
      const artists = Array.from(new Set(freshTracks.map((t) => t.artist))).slice(0, 3);
      mixes.push({
        id: 'fresh-discovery',
        badge: 'DISCOVERY WAVE',
        title: 'Fresh Radar',
        subtitle: artists.length ? `New vibes from ${artists.join(', ')}` : 'Unheard picks curated today',
        accent: 'linear-gradient(135deg, rgba(16, 185, 129, 0.24), rgba(14, 165, 233, 0.16))',
        tracks: freshTracks,
      });
    }

    return mixes;
  }, [allFeedTracks, likedTracks, recentTracks, topPlayedTracks]);

  // Top artists derived from user's listening stats & recent plays
  const favoriteArtists = useMemo(() => {
    const map = new Map<
      string,
      { name: string; artistId?: string; thumbnailUrl: string; plays: number }
    >();

    for (const item of topPlayedTracks) {
      const key = item.track.artist.split(',')[0].trim();
      if (!key || key === 'Unknown Artist') continue;
      const prev = map.get(key);
      map.set(key, {
        name: key,
        artistId: prev?.artistId ?? item.track.artistId,
        thumbnailUrl: prev?.thumbnailUrl || item.track.thumbnailUrl,
        plays: (prev?.plays ?? 0) + item.plays,
      });
    }

    if (map.size < 4) {
      for (const track of [...likedTracks, ...recentTracks]) {
        const key = track.artist.split(',')[0].trim();
        if (!key || key === 'Unknown Artist' || map.has(key)) continue;
        map.set(key, {
          name: key,
          artistId: track.artistId,
          thumbnailUrl: track.thumbnailUrl,
          plays: 1,
        });
        if (map.size >= 8) break;
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 8);
  }, [likedTracks, recentTracks, topPlayedTracks]);

  // Quick-access 6-tile speed dial at top of Home
  const speedDialTracks = useMemo(() => {
    const maxTracks = offlinePlayable.length > 0 ? 4 : 5;
    return dedupeTracks([recentTracks, likedTracks, allFeedTracks], maxTracks);
  }, [allFeedTracks, likedTracks, offlinePlayable.length, recentTracks]);

  const liveFriends = useMemo(
    () => friends.filter((f) => Boolean(f.nowPlaying?.title)),
    [friends]
  );

  const handleSurpriseMe = () => {
    const pool = dedupeTracks([likedTracks, recentTracks, allFeedTracks], 60);
    if (pool.length === 0) return;
    const shuffled = shuffleCopy(pool).slice(0, 25);
    void playTrack(shuffled[0], shuffled);
  };

  const filteredSections = useMemo(() => {
    if (feedFilter === 'tracks') {
      return sections.filter((s) => s.items.length > 0);
    }
    if (feedFilter === 'playlists') {
      return sections.filter((s) => (s.playlists?.length ?? 0) > 0);
    }
    return sections;
  }, [feedFilter, sections]);

  const renderTrackCard = (track: Track, list: Track[]) => {
    const isCurrent = currentTrack?.id === track.id;
    const liked = isLiked(track.id);
    return (
      <div key={track.id} className={`media-card home-media-card ${isCurrent ? 'is-playing' : ''}`}>
        <div
          className="card-art-wrap"
          role="button"
          tabIndex={0}
          onClick={() =>
            isCurrent ? void togglePlayPause() : void playTrack(track, list)
          }
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (isCurrent) void togglePlayPause();
              else void playTrack(track, list);
            }
          }}
        >
          {track.thumbnailUrl ? (
            <img className="card-art" src={track.thumbnailUrl} alt={track.title} loading="lazy" />
          ) : (
            <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
              <Music2 size={32} color="var(--text-muted)" />
            </div>
          )}

          <button
            type="button"
            className={`home-card-like ${liked ? 'liked' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleLike(track);
            }}
            title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          >
            <Heart size={13} fill={liked ? 'currentColor' : 'none'} />
          </button>

          <span className="card-play-badge">
            {isCurrent && isPlaying ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" style={{ marginLeft: 1 }} />
            )}
          </span>
        </div>

        <div
          className="card-title"
          style={{ cursor: 'pointer' }}
          onClick={() => void playTrack(track, list)}
        >
          {track.title}
        </div>
        {onOpenArtist ? (
          <button
            type="button"
            className="inline-link card-sub"
            onClick={() => onOpenArtist(track.artistId ?? '', track.artist)}
          >
            {track.artist}
          </button>
        ) : (
          <div className="card-sub">{track.artist}</div>
        )}
      </div>
    );
  };

  let trackSectionCount = 0;

  return (
    <div className="home-root">
      {/* Greeting & Smart Action Header */}
      <div className="home-greeting-bar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 className="page-title" style={{ margin: 0 }}>
              {currentUser ? (firstName ? `${greeting}, ${firstName}` : greeting) : 'Featured Music'}
            </h1>
            {currentUser && (
              ytmStatus.connected ? (
                <button
                  type="button"
                  className="home-status-pill connected"
                  onClick={onOpenConnect}
                  title="Synced with your YouTube Music account"
                >
                  <CheckCircle2 size={12} />
                  YouTube Music Synced
                </button>
              ) : (
                onOpenConnect && (
                  <button
                    type="button"
                    className="home-status-pill"
                    onClick={onOpenConnect}
                    title="Connect your YouTube Music playlists & likes"
                  >
                    <Link2 size={12} />
                    Sync YouTube Music
                  </button>
                )
              )
            )}
          </div>
          <div className="page-subtitle" style={{ marginTop: 4 }}>
            {currentUser
              ? tagline
              : 'Guest Preview — Stream featured tracks below. Sign in to unlock Playlists, Preferences, 10-Band EQ & Cloud Sync.'}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="primary-btn"
            onClick={handleSurpriseMe}
            disabled={allFeedTracks.length === 0 && likedTracks.length === 0 && recentTracks.length === 0}
            title="Shuffle a smart mix of featured music"
          >
            <Shuffle size={14} />
            Surprise Mix
          </button>
          <button className="secondary-btn" onClick={onRefresh} disabled={isLoading}>
            <RefreshCw size={13} />
            {isLoading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {!currentUser && (
        <section className="guest-preview-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                background: 'var(--accent-soft)',
                color: 'var(--accent-bright)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Lock size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                Guest Mode — Featured Music Only
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Sign in with your SoneX account to access Search, Playlists, Preferences, 10-Band EQ, Downloads, Imports &amp; Friends.
              </div>
            </div>
          </div>
          {onOpenAuth && (
            <button className="primary-btn" onClick={onOpenAuth}>
              <LogIn size={14} />
              Sign In / Create Account
            </button>
          )}
        </section>
      )}

      {error && <div className="error-banner">{error}</div>}

      {currentUser && currentTrack && !isPlaying && (lastPlaybackInfo || currentTime > 0) && (
        <section className="continue-listening-card" aria-label="Continue Listening">
          <div className="continue-listening-left">
            <div className="continue-listening-art">
              {currentTrack.thumbnailUrl ? (
                <img src={currentTrack.thumbnailUrl} alt={currentTrack.title} />
              ) : (
                <Music2 size={22} color="var(--text-muted)" />
              )}
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="continue-listening-eyebrow">
                Continue Listening
                {lastPlaybackInfo?.deviceLabel ? ` • From ${lastPlaybackInfo.deviceLabel}` : ''}
              </div>
              <div className="continue-listening-title">{currentTrack.title}</div>
              <div className="continue-listening-meta">
                <span>{currentTrack.artist}</span>
                <span>•</span>
                <span>
                  Stopped at {formatTime(currentTime)}
                  {(duration || currentTrack.durationSeconds)
                    ? ` / ${formatTime(duration || currentTrack.durationSeconds || 0)}`
                    : ''}
                </span>
              </div>
              <div className="continue-listening-bar">
                <div
                  className="continue-listening-fill"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        4,
                        ((currentTime || 0) /
                          Math.max(1, duration || currentTrack.durationSeconds || 1)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            className="primary-btn"
            onClick={() => void togglePlayPause()}
          >
            <Play size={14} fill="currentColor" />
            Resume
          </button>
        </section>
      )}

      {/* Speed-Dial Bento Grid */}
      {currentUser && (likedTracks.length > 0 || offlinePlayable.length > 0 || speedDialTracks.length > 0) && (
        <section className="home-speed-grid" aria-label="Quick Access">
          <button
            type="button"
            className="home-speed-tile"
            onClick={() => {
              if (likedTracks.length > 0) {
                void playTrack(likedTracks[0], likedTracks);
              } else {
                onOpenLiked?.();
              }
            }}
          >
            <div className="home-speed-icon liked-tile">
              <Heart size={20} fill="currentColor" />
            </div>
            <div className="home-speed-meta">
              <div className="home-speed-title">Liked Songs</div>
              <div className="home-speed-sub">
                {likedTracks.length > 0
                  ? `${likedTracks.length} saved favorites`
                  : 'Tap hearts to build yours'}
              </div>
            </div>
            {likedTracks.length > 0 && (
              <span className="home-speed-play">
                <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
              </span>
            )}
          </button>

          {offlinePlayable.length > 0 && (
            <button
              type="button"
              className="home-speed-tile"
              onClick={() => {
                if (offlinePlayable[0]) {
                  void playTrack(offlinePlayable[0], offlinePlayable);
                } else {
                  onOpenDownloads?.();
                }
              }}
            >
              <div className="home-speed-icon offline-tile">
                <HardDriveDownload size={20} />
              </div>
              <div className="home-speed-meta">
                <div className="home-speed-title">Offline &amp; Local</div>
                <div className="home-speed-sub">{offlinePlayable.length} tracks ready offline</div>
              </div>
              <span className="home-speed-play">
                <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
              </span>
            </button>
          )}

          {speedDialTracks.map((track) => {
            const active = currentTrack?.id === track.id;
            return (
              <button
                type="button"
                key={track.id}
                className={`home-speed-tile ${active ? 'active' : ''}`}
                onClick={() =>
                  active ? void togglePlayPause() : void playTrack(track, speedDialTracks)
                }
              >
                {track.thumbnailUrl ? (
                  <img
                    className="home-speed-art"
                    src={track.thumbnailUrl}
                    alt={track.title}
                    loading="lazy"
                  />
                ) : (
                  <div className="home-speed-icon">
                    <Music2 size={18} />
                  </div>
                )}
                <div className="home-speed-meta">
                  <div className="home-speed-title">{track.title}</div>
                  <div className="home-speed-sub">{track.artist}</div>
                </div>
                <span className="home-speed-play">
                  {active && isPlaying ? (
                    <Pause size={13} fill="currentColor" />
                  ) : (
                    <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
                  )}
                </span>
              </button>
            );
          })}
        </section>
      )}

      {/* Cinematic Spotlight Hero Banner */}
      {spotlight && (
        <section className="home-spotlight-card">
          {spotlight.track.thumbnailUrl && (
            <div
              className="home-spotlight-bg"
              style={{ backgroundImage: `url(${spotlight.track.thumbnailUrl})` }}
            />
          )}

          <div className="home-spotlight-content">
            <div
              className="home-spotlight-art-wrap"
              onClick={() =>
                currentTrack?.id === spotlight.track.id
                  ? void togglePlayPause()
                  : void playTrack(spotlight.track, spotlight.queue)
              }
            >
              {spotlight.track.thumbnailUrl ? (
                <img
                  src={spotlight.track.thumbnailUrl}
                  alt={spotlight.track.title}
                  className="home-spotlight-art"
                />
              ) : (
                <div className="home-spotlight-art-fallback">
                  <Music2 size={44} color="var(--text-muted)" />
                </div>
              )}
            </div>

            <div className="home-spotlight-info">
              <div className="home-spotlight-eyebrow">
                <Sparkles size={12} />
                {spotlight.eyebrow}
              </div>

              <h2 className="home-spotlight-title">{spotlight.track.title}</h2>

              <div className="home-spotlight-artist">
                {onOpenArtist ? (
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() =>
                      onOpenArtist(spotlight.track.artistId ?? '', spotlight.track.artist)
                    }
                  >
                    {spotlight.track.artist}
                  </button>
                ) : (
                  spotlight.track.artist
                )}
                {spotlight.track.album ? ` • ${spotlight.track.album}` : ''}
              </div>

              <div className="home-spotlight-actions">
                <button
                  className="primary-btn"
                  onClick={() =>
                    currentTrack?.id === spotlight.track.id
                      ? void togglePlayPause()
                      : void playTrack(spotlight.track, spotlight.queue)
                  }
                >
                  {currentTrack?.id === spotlight.track.id && isPlaying ? (
                    <>
                      <Pause size={15} fill="currentColor" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play size={15} fill="currentColor" />
                      Play Now
                    </>
                  )}
                </button>

                <button
                  className="secondary-btn"
                  onClick={() => {
                    const radioQueue = [
                      spotlight.track,
                      ...shuffleCopy(
                        spotlight.queue.filter((t) => t.id !== spotlight.track.id)
                      ),
                    ];
                    void playTrack(spotlight.track, radioQueue);
                  }}
                >
                  <Radio size={14} />
                  Start Radio
                </button>

                <button
                  className={`icon-btn home-spotlight-like ${isLiked(spotlight.track.id) ? 'active' : ''}`}
                  onClick={() => toggleLike(spotlight.track)}
                  title={isLiked(spotlight.track.id) ? 'Unlike' : 'Save to Liked Songs'}
                >
                  <Heart
                    size={16}
                    fill={isLiked(spotlight.track.id) ? 'currentColor' : 'none'}
                  />
                </button>
              </div>
            </div>

            {/* Instant Audio Vibe Switcher (Signed-in Users) */}
            {currentUser && (
              <div className="home-spotlight-fx">
                <div className="home-spotlight-fx-label">Instant Sound Mode</div>
                <div className="home-fx-pills">
                  {QUICK_FX.map((fx) => (
                    <button
                      key={fx.id}
                      type="button"
                      className={`home-fx-pill ${effect === fx.id ? 'active' : ''}`}
                      onClick={() => setEffect(fx.id)}
                    >
                      {fx.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Live Friends Listening Now Strip */}
      {currentUser && liveFriends.length > 0 && (
        <section className="home-section-block">
          <div className="section-header">
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Users size={18} color="var(--mint)" />
              Friends Listening Live
            </h2>
            {onOpenFriends && (
              <button className="secondary-btn" onClick={onOpenFriends}>
                View All Friends
              </button>
            )}
          </div>
          <div className="home-friends-strip">
            {liveFriends.map((fr) => (
              <div key={fr.id} className="home-friend-live-card">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--mint)' }}>
                    ● {fr.displayName}
                  </div>
                  <div className="track-title" style={{ marginTop: 2 }}>
                    {fr.nowPlaying?.title}
                  </div>
                  <div className="track-artist">{fr.nowPlaying?.artist}</div>
                </div>
                {fr.nowPlaying?.trackId && (
                  <button
                    className="primary-btn"
                    style={{ padding: '6px 12px', fontSize: 12 }}
                    onClick={() =>
                      void playTrack({
                        id: fr.nowPlaying!.trackId!,
                        title: fr.nowPlaying!.title,
                        artist: fr.nowPlaying!.artist,
                        thumbnailUrl: fr.nowPlaying!.thumbnailUrl || '',
                        source: 'ytmusic',
                      })
                    }
                  >
                    <Play size={12} fill="currentColor" />
                    Listen
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Made For You — 2x2 Mosaic Personal Mixes */}
      {currentUser && personalMixes.length > 0 && (
        <section className="home-section-block">
          <div className="section-header">
            <div>
              <h2 className="section-title">Made For You</h2>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                Auto-curated mixes updated live as you listen
              </div>
            </div>
          </div>

          <div className="home-mixes-grid">
            {personalMixes.map((mix) => {
              const covers = mix.tracks
                .map((t) => t.thumbnailUrl)
                .filter(Boolean)
                .slice(0, 4);

              return (
                <button
                  type="button"
                  key={mix.id}
                  className="home-mix-card"
                  style={{ backgroundImage: mix.accent }}
                  onClick={() => void playTrack(mix.tracks[0], mix.tracks)}
                >
                  <div className="home-mix-mosaic">
                    {covers.length >= 4 ? (
                      covers.map((src, idx) => (
                        <img key={idx} src={src} alt="" loading="lazy" />
                      ))
                    ) : covers[0] ? (
                      <img
                        src={covers[0]}
                        alt=""
                        style={{ gridColumn: '1 / 3', gridRow: '1 / 3' }}
                        loading="lazy"
                      />
                    ) : (
                      <div
                        style={{
                          gridColumn: '1 / 3',
                          gridRow: '1 / 3',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        <Disc3 size={34} color="var(--text-muted)" />
                      </div>
                    )}
                    <span className="home-mix-play">
                      <Play size={16} fill="currentColor" style={{ marginLeft: 1 }} />
                    </span>
                  </div>

                  <div className="home-mix-body">
                    <div className="home-mix-badge-row">
                      <span className="home-mix-badge">{mix.badge}</span>
                      <span className="home-mix-count">{mix.tracks.length} songs</span>
                    </div>
                    <div className="home-mix-title">{mix.title}</div>
                    <div className="home-mix-sub">{mix.subtitle}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Mood & Genre Vibe Stations */}
      {currentUser && (
        <section className="home-section-block">
          <div className="section-header">
            <div>
              <h2 className="section-title">Browse by Mood &amp; Scene</h2>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                One tap to explore Sri Lankan &amp; global stations
              </div>
            </div>
          </div>

          <div className="home-vibes-grid">
            {VIBE_STATIONS.map((vibe) => (
              <button
                type="button"
                key={vibe.id}
                className="home-vibe-card"
                style={{ backgroundImage: vibe.gradient }}
                onClick={() => onQuickSearch(vibe.query)}
              >
                <span className="home-vibe-icon">{renderVibeIcon(vibe.icon)}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="home-vibe-title">{vibe.label}</div>
                  <div className="home-vibe-sub">{vibe.sub}</div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Your Favorite Artists Strip */}
      {currentUser && favoriteArtists.length >= 3 && (
        <section className="home-section-block">
          <div className="section-header">
            <h2 className="section-title">Artists In Your Rotation</h2>
          </div>

          <div className="home-artists-strip">
            {favoriteArtists.map((artist) => (
              <button
                type="button"
                key={artist.name}
                className="home-artist-pill"
                onClick={() => {
                  if (onOpenArtist) {
                    onOpenArtist(artist.artistId ?? '', artist.name);
                  } else {
                    onQuickSearch(artist.name);
                  }
                }}
              >
                {artist.thumbnailUrl ? (
                  <img
                    src={artist.thumbnailUrl}
                    alt={artist.name}
                    className="home-artist-avatar"
                    loading="lazy"
                  />
                ) : (
                  <div className="home-artist-avatar fallback">
                    {artist.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="home-artist-name">{artist.name}</div>
                {artist.plays > 1 && (
                  <div className="home-artist-plays">{artist.plays} plays</div>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Jump Back In Carousel */}
      {currentUser && recentTracks.length > 0 && (
        <section className="home-section-block">
          <div className="section-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <h2 className="section-title">Recently Played</h2>
              <button
                type="button"
                className="chip"
                style={{ padding: '4px 11px', fontSize: 11.5 }}
                onClick={() => void playTrack(recentTracks[0], recentTracks)}
              >
                Play All
              </button>
            </div>
            <div className="history-arrows">
              <button
                className="history-btn"
                onClick={() => recentShelfRef.current?.scrollBy({ left: -420, behavior: 'smooth' })}
                title="Scroll left"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                className="history-btn"
                onClick={() => recentShelfRef.current?.scrollBy({ left: 420, behavior: 'smooth' })}
                title="Scroll right"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          <div ref={recentShelfRef} className="shelf-scroll">
            {recentTracks.slice(0, 12).map((t) => renderTrackCard(t, recentTracks))}
          </div>
        </section>
      )}

      {/* Feed Filter Bar */}
      {sections.length > 0 && (
        <div className="home-feed-filter-bar">
          <div className="chip-row" style={{ marginBottom: 0 }}>
            <button
              className={`chip ${feedFilter === 'all' ? 'active' : ''}`}
              onClick={() => setFeedFilter('all')}
            >
              All Feed
            </button>
            <button
              className={`chip ${feedFilter === 'tracks' ? 'active' : ''}`}
              onClick={() => setFeedFilter('tracks')}
            >
              Songs &amp; Quick Picks
            </button>
            <button
              className={`chip ${feedFilter === 'playlists' ? 'active' : ''}`}
              onClick={() => setFeedFilter('playlists')}
            >
              Featured Playlists
            </button>
          </div>
        </div>
      )}

      {/* Live Feed Sections with Varied Layouts & Shimmer Skeleton */}
      {isLoading && sections.length === 0 ? (
        <div className="home-skeleton-grid" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="home-skeleton-card">
              <div className="home-skeleton-art" />
              <div className="home-skeleton-line wide" />
              <div className="home-skeleton-line short" />
            </div>
          ))}
        </div>
      ) : (
        filteredSections.map((section) => {
          const hasTracks = section.items.length > 0 && feedFilter !== 'playlists';
          const hasPlaylists =
            Boolean(section.playlists && section.playlists.length > 0) &&
            feedFilter !== 'tracks';

          if (!hasTracks && !hasPlaylists) return null;

          const currentTrackLayoutIndex = hasTracks ? trackSectionCount++ : -1;
          const useTwoColQuickPicks = currentTrackLayoutIndex === 0;
          const useArtworkCarousel =
            currentTrackLayoutIndex > 0 && currentTrackLayoutIndex % 2 === 1 && section.items.length >= 5;

          return (
            <section key={section.id} className="home-section-block">
              <div className="section-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <h2 className="section-title">{section.title}</h2>
                  {hasTracks && section.items[0] && (
                    <button
                      type="button"
                      className="chip"
                      style={{ padding: '4px 11px', fontSize: 11.5 }}
                      onClick={() => void playTrack(section.items[0], section.items)}
                    >
                      Play All
                    </button>
                  )}
                </div>

                {hasTracks && useArtworkCarousel && (
                  <div className="history-arrows">
                    <button
                      className="history-btn"
                      onClick={() =>
                        shelfRefs.current[section.id]?.scrollBy({ left: -420, behavior: 'smooth' })
                      }
                      title="Scroll left"
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      className="history-btn"
                      onClick={() =>
                        shelfRefs.current[section.id]?.scrollBy({ left: 420, behavior: 'smooth' })
                      }
                      title="Scroll right"
                    >
                      <ChevronRight size={16} />
                    </button>
                  </div>
                )}
              </div>

              {hasTracks &&
                (useTwoColQuickPicks ? (
                  <div
                    className="home-two-col-tracks"
                    style={{ marginBottom: hasPlaylists ? 22 : 0 }}
                  >
                    {section.items.slice(0, 8).map((track, idx) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        queue={section.items}
                        index={idx}
                        onOpenArtist={onOpenArtist}
                        onOpenAlbum={onOpenAlbum}
                        onOpenTools={onOpenTools}
                      />
                    ))}
                  </div>
                ) : useArtworkCarousel ? (
                  <div
                    ref={(el) => {
                      shelfRefs.current[section.id] = el;
                    }}
                    className="shelf-scroll"
                    style={{ marginBottom: hasPlaylists ? 22 : 0 }}
                  >
                    {section.items.slice(0, 12).map((t) => renderTrackCard(t, section.items))}
                  </div>
                ) : (
                  <div
                    className="track-list"
                    style={{ marginBottom: hasPlaylists ? 22 : 0 }}
                  >
                    {section.items.slice(0, 8).map((track, idx) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        queue={section.items}
                        index={idx}
                        showAlbumColumn
                        onOpenArtist={onOpenArtist}
                        onOpenAlbum={onOpenAlbum}
                        onOpenTools={onOpenTools}
                      />
                    ))}
                  </div>
                ))}

              {hasPlaylists && section.playlists && (
                <div className="card-grid">
                  {section.playlists.map((pl) => (
                    <button
                      type="button"
                      key={pl.id}
                      className="media-card"
                      onClick={() => onOpenRemotePlaylist(pl)}
                    >
                      <div className="card-art-wrap">
                        {pl.thumbnailUrl ? (
                          <img
                            className="card-art"
                            src={pl.thumbnailUrl}
                            alt={pl.title}
                            loading="lazy"
                          />
                        ) : (
                          <div
                            style={{
                              width: '100%',
                              height: '100%',
                              display: 'grid',
                              placeItems: 'center',
                            }}
                          >
                            <Disc3 size={38} color="var(--text-muted)" />
                          </div>
                        )}
                        <span className="card-play-badge">
                          <Play size={16} fill="currentColor" style={{ marginLeft: 1 }} />
                        </span>
                      </div>
                      <div className="card-title">{pl.title}</div>
                      <div className="card-sub">{pl.subtitle || 'Playlist'}</div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
