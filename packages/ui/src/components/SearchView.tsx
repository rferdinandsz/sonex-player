import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AlbumSummary,
  ArtistSummary,
  RemotePlaylistSummary,
  SearchResults,
  SearchSource,
  Track,
} from '@player/core';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  Compass,
  Disc3,
  Flame,
  HardDrive,
  Headphones,
  Heart,
  ListPlus,
  LogIn,
  Mic2,
  Music2,
  Pause,
  Play,
  Radio,
  Scissors,
  Search,
  Settings,
  Shuffle,
  Sparkles,
  TrendingUp,
  User,
  Video,
  X,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

interface SearchViewProps {
  query: string;
  results: SearchResults | null;
  isLoading: boolean;
  error: string | null;
  sourceScope: SearchSource | 'files';
  onChangeSourceScope: (scope: SearchSource | 'files') => void;
  onSearchQuery: (q: string) => void;
  onOpenArtist: (artist: ArtistSummary) => void;
  onOpenAlbum: (album: AlbumSummary) => void;
  onOpenPlaylist?: (playlist: RemotePlaylistSummary) => void;
  onOpenTools: (track: Track, mode: 'export' | 'tags') => void;
  onOpenSpotifySettings?: () => void;
}

type FilterTab = 'all' | 'songs' | 'albums' | 'artists' | 'playlists' | 'videos';

interface BrowseTileItem {
  label: string;
  sub: string;
  query: string;
  gradient: string;
  icon: 'mic' | 'flame' | 'heart' | 'trending' | 'sparkles' | 'compass' | 'headphones' | 'disc' | 'radio';
}

const BROWSE_CATEGORIES: BrowseTileItem[] = [
  {
    label: 'Sinhala Rap & Hip-Hop',
    sub: 'Colombo bars & street anthems',
    query: 'Sinhala rap',
    gradient: 'linear-gradient(135deg, rgba(232, 154, 103, 0.34) 0%, rgba(125, 69, 38, 0.42) 100%)',
    icon: 'mic',
  },
  {
    label: 'Sinhala Hits',
    sub: 'Most played across Sri Lanka',
    query: 'Sinhala top hits',
    gradient: 'linear-gradient(135deg, rgba(59, 130, 246, 0.32) 0%, rgba(30, 64, 175, 0.42) 100%)',
    icon: 'flame',
  },
  {
    label: 'Tamil Melodies',
    sub: 'A.R. Rahman, Anirudh & more',
    query: 'Tamil melody hits',
    gradient: 'linear-gradient(135deg, rgba(168, 85, 247, 0.34) 0%, rgba(107, 33, 168, 0.44) 100%)',
    icon: 'heart',
  },
  {
    label: 'Sri Lanka Trending',
    sub: 'Viral charts & hot drops',
    query: 'Sri Lanka trending songs',
    gradient: 'linear-gradient(135deg, rgba(16, 185, 129, 0.32) 0%, rgba(15, 118, 110, 0.42) 100%)',
    icon: 'trending',
  },
  {
    label: 'Slowed & Reverb',
    sub: 'Atmospheric midnight edits',
    query: 'slowed and reverb songs',
    gradient: 'linear-gradient(135deg, rgba(99, 102, 241, 0.34) 0%, rgba(67, 56, 202, 0.44) 100%)',
    icon: 'sparkles',
  },
  {
    label: 'Lo-Fi & Chill',
    sub: 'Study, code & late-night calm',
    query: 'lofi chill beats',
    gradient: 'linear-gradient(135deg, rgba(14, 165, 233, 0.32) 0%, rgba(3, 105, 161, 0.44) 100%)',
    icon: 'headphones',
  },
  {
    label: 'Global Pop',
    sub: 'International chart hits',
    query: 'Top English pop songs',
    gradient: 'linear-gradient(135deg, rgba(236, 72, 153, 0.32) 0%, rgba(140, 52, 87, 0.44) 100%)',
    icon: 'compass',
  },
  {
    label: 'Acoustic & Live',
    sub: 'Stripped vocals & sessions',
    query: 'Sinhala acoustic unplugged',
    gradient: 'linear-gradient(135deg, rgba(245, 158, 11, 0.3) 0%, rgba(146, 64, 14, 0.42) 100%)',
    icon: 'radio',
  },
  {
    label: 'Party & Baila',
    sub: 'Nonstop weekend energy',
    query: 'Sinhala baila nonstop',
    gradient: 'linear-gradient(135deg, rgba(239, 68, 68, 0.32) 0%, rgba(153, 27, 27, 0.42) 100%)',
    icon: 'disc',
  },
];

function renderTileIcon(icon: BrowseTileItem['icon']) {
  switch (icon) {
    case 'mic':
      return <Mic2 size={18} />;
    case 'flame':
      return <Flame size={18} />;
    case 'heart':
      return <Heart size={18} />;
    case 'trending':
      return <TrendingUp size={18} />;
    case 'sparkles':
      return <Sparkles size={18} />;
    case 'headphones':
      return <Headphones size={18} />;
    case 'compass':
      return <Compass size={18} />;
    case 'radio':
      return <Radio size={18} />;
    default:
      return <Disc3 size={18} />;
  }
}

export function SearchView({
  query,
  results,
  isLoading,
  error,
  sourceScope,
  onChangeSourceScope,
  onSearchQuery,
  onOpenArtist,
  onOpenAlbum,
  onOpenPlaylist,
  onOpenTools,
  onOpenSpotifySettings,
}: SearchViewProps) {
  const {
    backend,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlayPause,
    toggleLike,
    isLiked,
    addToQueue,
    localTracks,
    likedTracks,
    downloads,
    recentSearches,
    recordSearchQuery,
    removeSearchHistoryItem,
    clearSearchHistory,
    connectSpotifyWindow,
    spotifyConnecting,
  } = usePlayer();

  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [trendingTerms, setTrendingTerms] = useState<string[]>([]);
  const [loadingTrending, setLoadingTrending] = useState(Boolean(backend.getTrendingSearches));
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([]);
  const albumShelfRef = useRef<HTMLDivElement | null>(null);

  const trimmedQuery = query.trim();

  // Load real regional & global YouTube Music trending searches
  useEffect(() => {
    if (!backend.getTrendingSearches) {
      setLoadingTrending(false);
      return;
    }
    let cancelled = false;
    setLoadingTrending(true);
    void backend
      .getTrendingSearches()
      .then((items) => {
        if (!cancelled && Array.isArray(items)) {
          setTrendingTerms(items);
        }
      })
      .catch(() => {
        if (!cancelled) setTrendingTerms([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTrending(false);
      });
    return () => {
      cancelled = true;
    };
  }, [backend]);

  // Load real live YouTube Music search suggestions for the typed query
  useEffect(() => {
    if (!trimmedQuery || !backend.getSearchSuggestions) {
      setLiveSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void backend
        .getSearchSuggestions!(trimmedQuery)
        .then((items) => {
          if (!cancelled && Array.isArray(items)) {
            setLiveSuggestions(items);
          }
        })
        .catch(() => {
          if (!cancelled) setLiveSuggestions([]);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [backend, trimmedQuery]);

  // Record finished search queries when results return (synced to SoneX account)
  useEffect(() => {
    if (!trimmedQuery || !results || isLoading) return;
    recordSearchQuery(trimmedQuery);
  }, [trimmedQuery, results, isLoading, recordSearchQuery]);

  const removeRecentSearch = (term: string) => {
    removeSearchHistoryItem(term);
  };

  const clearRecentSearches = () => {
    clearSearchHistory();
  };

  const libraryMatches = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return [];
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const list of [likedTracks, downloads, localTracks]) {
      for (const t of list) {
        if (seen.has(t.id)) continue;
        if (
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          (t.album?.toLowerCase().includes(q) ?? false)
        ) {
          seen.add(t.id);
          combined.push(t);
        }
      }
    }
    return combined;
  }, [likedTracks, downloads, localTracks, trimmedQuery]);

  const localOnlyMatches = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    if (!q) return localTracks;
    return localTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album?.toLowerCase().includes(q) ?? false)
    );
  }, [localTracks, trimmedQuery]);

  const songList = results?.songs ?? [];
  const videoList = results?.videos ?? [];
  const albumList = results?.albums ?? [];
  const artistList = results?.artists ?? [];
  const playlistList = results?.playlists ?? [];
  const primaryTracks =
    sourceScope === 'videos' || filterTab === 'videos' ? videoList : songList;
  const topResult =
    sourceScope === 'videos'
      ? videoList[0] ?? results?.topResult ?? null
      : results?.topResult ?? songList[0] ?? videoList[0] ?? null;

  const topResultIsPlaying = Boolean(topResult && currentTrack?.id === topResult.id && isPlaying);
  const topResultLiked = Boolean(topResult && isLiked(topResult.id));

  const hasAnyRemoteResults =
    primaryTracks.length > 0 ||
    albumList.length > 0 ||
    artistList.length > 0 ||
    playlistList.length > 0;

  return (
    <div className="search-root">
      {/* Scope & Filter Bar */}
      <div className="source-bar">
        <div className="source-pill-group">
          <button
            className={`source-pill ${sourceScope === 'music' ? 'active' : ''}`}
            onClick={() => {
              onChangeSourceScope('music');
              if (filterTab === 'videos') setFilterTab('all');
            }}
          >
            <Music2 size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Music
          </button>
          <button
            className={`source-pill ${sourceScope === 'videos' ? 'active' : ''}`}
            onClick={() => {
              onChangeSourceScope('videos');
              setFilterTab('videos');
            }}
          >
            <Video size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            YouTube
          </button>
          <button
            className={`source-pill ${sourceScope === 'soundcloud' ? 'active' : ''}`}
            onClick={() => {
              onChangeSourceScope('soundcloud');
              if (filterTab === 'videos') setFilterTab('all');
            }}
          >
            <Cloud size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            SoundCloud
          </button>
          <button
            className={`source-pill ${sourceScope === 'spotify' ? 'active' : ''}`}
            onClick={() => {
              onChangeSourceScope('spotify');
              if (filterTab === 'videos') setFilterTab('all');
            }}
          >
            <Disc3 size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Spotify
          </button>
          <button
            className={`source-pill ${sourceScope === 'files' ? 'active' : ''}`}
            onClick={() => onChangeSourceScope('files')}
          >
            <HardDrive size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Your files ({localTracks.length})
          </button>
        </div>

        {sourceScope !== 'files' && trimmedQuery && (
          <div className="underline-tabs">
            {(
              [
                ['all', 'All'],
                ['songs', songList.length > 0 ? `Songs (${songList.length})` : 'Songs'],
                ...(albumList.length > 0 || sourceScope !== 'videos'
                  ? [['albums', albumList.length > 0 ? `Albums (${albumList.length})` : 'Albums']]
                  : []),
                ...(artistList.length > 0 || sourceScope !== 'videos'
                  ? [['artists', artistList.length > 0 ? `Artists (${artistList.length})` : 'Artists']]
                  : []),
                ...(sourceScope === 'music' || sourceScope === 'videos'
                  ? [['videos', videoList.length > 0 ? `Videos (${videoList.length})` : 'Videos']]
                  : []),
              ] as Array<[FilterTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                className={`underline-tab ${filterTab === id ? 'active' : ''}`}
                onClick={() => {
                  setFilterTab(id);
                  if (id === 'videos') {
                    onChangeSourceScope('videos');
                  } else if (sourceScope === 'videos') {
                    onChangeSourceScope('music');
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Local Files Tab */}
      {sourceScope === 'files' ? (
        <section className="glass-panel">
          <div className="section-header" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 className="section-title">Your Local Files ({localOnlyMatches.length})</h2>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                {trimmedQuery
                  ? `Showing local audio files matching "${trimmedQuery}"`
                  : 'All MP3, FLAC, WAV, M4A & OGG tracks scanned on your device'}
              </div>
            </div>

            {localOnlyMatches.length > 0 && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="primary-btn"
                  onClick={() => void playTrack(localOnlyMatches[0], localOnlyMatches)}
                >
                  <Play size={14} fill="currentColor" />
                  Play All
                </button>
                <button
                  className="secondary-btn"
                  onClick={() => {
                    const shuffled = [...localOnlyMatches].sort(() => Math.random() - 0.5);
                    void playTrack(shuffled[0], shuffled);
                  }}
                >
                  <Shuffle size={14} />
                  Shuffle
                </button>
              </div>
            )}
          </div>

          {localOnlyMatches.length === 0 ? (
            <div className="empty-state">
              {trimmedQuery
                ? `No local audio files match "${trimmedQuery}".`
                : 'No local music imported yet. Click Import on the left rail to add a folder.'}
            </div>
          ) : (
            <div className="track-list">
              {localOnlyMatches.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  queue={localOnlyMatches}
                  index={idx}
                  showAlbumColumn
                  onOpenTools={onOpenTools}
                />
              ))}
            </div>
          )}
        </section>
      ) : !trimmedQuery ? (
        /* Zero-Query Discovery Hub */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <section className="search-discover-hero">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h1 className="page-title" style={{ margin: 0 }}>
                  Explore Catalog
                </h1>
                <div className="page-subtitle" style={{ marginTop: 4 }}>
                  Search across YouTube Music, SoundCloud, Spotify &amp; local files — or paste any link
                </div>
              </div>
              <span className="home-status-pill">
                <Sparkles size={12} color="var(--accent)" />
                Tip: Press Ctrl + K anywhere
              </span>
            </div>

            {recentSearches.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 8,
                  }}
                >
                  <span className="section-label-sm" style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Clock size={12} />
                    Recent Searches
                  </span>
                  <button
                    type="button"
                    className="inline-link"
                    style={{ fontSize: 11.5, color: 'var(--text-muted)' }}
                    onClick={clearRecentSearches}
                  >
                    Clear history
                  </button>
                </div>

                <div className="chip-row" style={{ marginBottom: 0 }}>
                  {recentSearches.map((term) => (
                    <div key={term} className="search-history-chip">
                      <button
                        type="button"
                        className="search-history-label"
                        onClick={() => onSearchQuery(term)}
                      >
                        <Clock size={11} />
                        {term}
                      </button>
                      <button
                        type="button"
                        className="search-history-remove"
                        onClick={() => removeRecentSearch(term)}
                        title="Remove from recent searches"
                      >
                        <X size={11} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(loadingTrending || trendingTerms.length > 0) && (
              <div style={{ marginTop: 16 }}>
                <div className="section-label-sm" style={{ marginBottom: 8, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <TrendingUp size={12} color="var(--accent)" />
                  Trending Searches
                </div>
                <div className="chip-row" style={{ marginBottom: 0 }}>
                  {loadingTrending && trendingTerms.length === 0
                    ? Array.from({ length: 6 }).map((_, i) => (
                        <span key={i} className="search-chip-skeleton" />
                      ))
                    : trendingTerms.map((term) => (
                        <button
                          key={term}
                          className="chip"
                          onClick={() => onSearchQuery(term)}
                        >
                          <Search size={12} />
                          {term}
                        </button>
                      ))}
                </div>
              </div>
            )}
          </section>

          <section>
            <div className="section-header" style={{ marginBottom: 14 }}>
              <div>
                <h2 className="section-title">Browse Moods &amp; Genres</h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Jump straight into curated Sri Lankan &amp; global waves
                </div>
              </div>
            </div>

            <div className="search-vibes-grid">
              {BROWSE_CATEGORIES.map((cat) => (
                <button
                  type="button"
                  key={cat.label}
                  className="search-vibe-tile"
                  style={{ backgroundImage: cat.gradient }}
                  onClick={() => onSearchQuery(cat.query)}
                >
                  <div className="search-vibe-icon">{renderTileIcon(cat.icon)}</div>
                  <div className="search-vibe-text">
                    <div className="search-vibe-title">{cat.label}</div>
                    <div className="search-vibe-sub">{cat.sub}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        /* Active Search Results */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {liveSuggestions.length > 0 && (
            <div className="chip-row" style={{ marginBottom: 0 }}>
              {liveSuggestions.map((term) => (
                <button
                  key={term}
                  className="chip"
                  onClick={() => onSearchQuery(term)}
                >
                  <Search size={12} />
                  {term}
                </button>
              ))}
            </div>
          )}

          {error && <div className="error-banner">{error}</div>}

          {libraryMatches.length > 0 && (
            <section className="glass-panel" style={{ padding: '14px 18px' }}>
              <div className="section-header" style={{ marginBottom: 8 }}>
                <h2 className="section-label-sm" style={{ margin: 0 }}>
                  In Your Library ({libraryMatches.length})
                </h2>
              </div>
              <div className="track-list">
                {libraryMatches.slice(0, 3).map((track, idx) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    queue={libraryMatches}
                    index={idx}
                    showAlbumColumn
                    onOpenArtist={(id, name) =>
                      onOpenArtist({ id, name, thumbnailUrl: '' })
                    }
                    onOpenAlbum={(id, title) =>
                      onOpenAlbum({
                        id,
                        title,
                        artist: track.artist,
                        thumbnailUrl: track.thumbnailUrl,
                      })
                    }
                    onOpenTools={onOpenTools}
                  />
                ))}
              </div>
            </section>
          )}

          {isLoading ? (
            <div className="search-skeleton-split" aria-busy="true">
              <div className="search-skeleton-top" />
              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="search-skeleton-row" />
                ))}
              </div>
            </div>
          ) : !results ? null : results.requiresAuth ? (
            <div className="glass-panel" style={{ padding: '32px 24px', textAlign: 'center' }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  background: 'rgba(29, 185, 84, 0.14)',
                  color: '#1ed760',
                  display: 'grid',
                  placeItems: 'center',
                  margin: '0 auto 14px',
                }}
              >
                <Disc3 size={24} />
              </div>
              <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
                Connect Spotify to Search Spotify Catalog
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  maxWidth: 520,
                  margin: '0 auto 18px',
                  lineHeight: 1.55,
                }}
              >
                {results.authMessage}
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                {backend.connectSpotifyWindow && (
                  <button
                    className="primary-btn"
                    disabled={spotifyConnecting}
                    onClick={() => void connectSpotifyWindow()}
                  >
                    <LogIn size={14} />
                    {spotifyConnecting ? 'Connecting...' : 'Connect Spotify'}
                  </button>
                )}
                {onOpenSpotifySettings && (
                  <button className="secondary-btn" onClick={onOpenSpotifySettings}>
                    <Settings size={14} />
                    Spotify Settings
                  </button>
                )}
                <button
                  className="secondary-btn"
                  onClick={() => onChangeSourceScope('soundcloud')}
                >
                  <Cloud size={14} />
                  Search SoundCloud Instead
                </button>
              </div>
            </div>
          ) : !hasAnyRemoteResults ? (
            <div className="empty-state" style={{ padding: '44px 20px' }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 6 }}>
                No matches found for &ldquo;{trimmedQuery}&rdquo;
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14 }}>
                Try another source tab (YouTube, SoundCloud, or Music) or check spelling.
              </div>
              <div style={{ display: 'flex', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
                <button
                  className="secondary-btn"
                  onClick={() => {
                    onChangeSourceScope('soundcloud');
                  }}
                >
                  <Cloud size={14} />
                  Try SoundCloud
                </button>
                <button
                  className="secondary-btn"
                  onClick={() => {
                    onChangeSourceScope('videos');
                    setFilterTab('videos');
                  }}
                >
                  <Video size={14} />
                  Search YouTube Videos
                </button>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
              {filterTab === 'all' && topResult && (
                <div className="search-split-v2">
                  {/* Upgraded Cinematic Top Result Spotlight */}
                  <div>
                    <h2 className="section-label-sm">Top result</h2>
                    <div
                      className="search-top-hero"
                      onClick={() =>
                        topResultIsPlaying
                          ? void togglePlayPause()
                          : void playTrack(
                              topResult,
                              primaryTracks.length > 0 ? primaryTracks : [topResult]
                            )
                      }
                    >
                      {topResult.thumbnailUrl && (
                        <div
                          className="search-top-hero-bg"
                          style={{ backgroundImage: `url(${topResult.thumbnailUrl})` }}
                        />
                      )}

                      <div className="search-top-hero-inner">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                          <span className="home-mix-badge">
                            {topResult.source === 'youtube'
                              ? 'VIDEO MATCH'
                              : topResult.source === 'soundcloud'
                                ? 'SOUNDCLOUD'
                                : topResult.source === 'spotify'
                                  ? 'SPOTIFY'
                                  : 'TOP MATCH'}
                          </span>
                          <button
                            type="button"
                            className={`icon-btn ${topResultLiked ? 'active' : ''}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleLike(topResult);
                            }}
                            title={topResultLiked ? 'Unlike' : 'Like'}
                          >
                            <Heart size={15} fill={topResultLiked ? 'currentColor' : 'none'} />
                          </button>
                        </div>

                        {topResult.thumbnailUrl ? (
                          <img
                            className="top-result-art"
                            style={{ marginTop: 12, marginBottom: 14 }}
                            src={topResult.thumbnailUrl}
                            alt={topResult.title}
                          />
                        ) : (
                          <div className="top-result-art" style={{ display: 'grid', placeItems: 'center', background: 'rgba(255,255,255,0.06)' }}>
                            <Music2 size={38} color="var(--text-muted)" />
                          </div>
                        )}

                        <div className="top-result-title">{topResult.title}</div>
                        <div className="top-result-sub">
                          {topResult.source === 'youtube' ? 'Video by ' : 'Song by '}
                          {topResult.artistId ? (
                            <button
                              type="button"
                              className="inline-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenArtist({
                                  id: topResult.artistId!,
                                  name: topResult.artist,
                                  thumbnailUrl: '',
                                });
                              }}
                            >
                              {topResult.artist}
                            </button>
                          ) : (
                            topResult.artist
                          )}
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            marginTop: 18,
                            flexWrap: 'wrap',
                          }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            className="primary-btn"
                            onClick={() =>
                              topResultIsPlaying
                                ? void togglePlayPause()
                                : void playTrack(
                                    topResult,
                                    primaryTracks.length > 0 ? primaryTracks : [topResult]
                                  )
                            }
                          >
                            {topResultIsPlaying ? (
                              <>
                                <Pause size={14} fill="currentColor" />
                                Pause
                              </>
                            ) : (
                              <>
                                <Play size={14} fill="currentColor" />
                                Play Now
                              </>
                            )}
                          </button>
                          <button
                            className="icon-btn"
                            onClick={() => addToQueue(topResult, true)}
                            title="Play next"
                            style={{ background: 'rgba(255,255,255,0.08)' }}
                          >
                            <ListPlus size={15} />
                          </button>
                          <button
                            className="icon-btn"
                            onClick={() => onOpenTools(topResult, 'export')}
                            title="Trim & Export with FX"
                            style={{ background: 'rgba(255,255,255,0.08)' }}
                          >
                            <Scissors size={14} />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Songs Panel */}
                  <div className="glass-panel" style={{ padding: '14px 16px' }}>
                    <div className="section-header" style={{ marginBottom: 8 }}>
                      <h2 className="section-label-sm" style={{ margin: 0 }}>
                        Songs
                      </h2>
                      {primaryTracks.length > 0 && (
                        <button
                          type="button"
                          className="chip"
                          style={{ padding: '3px 10px', fontSize: 11.5 }}
                          onClick={() => void playTrack(primaryTracks[0], primaryTracks)}
                        >
                          Play All
                        </button>
                      )}
                    </div>

                    {primaryTracks.length === 0 ? (
                      <div className="empty-state">No songs found.</div>
                    ) : (
                      <div className="track-list">
                        {primaryTracks.slice(0, 5).map((track, idx) => (
                          <TrackRow
                            key={track.id}
                            track={track}
                            queue={primaryTracks}
                            index={idx}
                            showAlbumColumn
                            onOpenArtist={(id, name) =>
                              onOpenArtist({ id, name, thumbnailUrl: '' })
                            }
                            onOpenAlbum={(id, title) =>
                              onOpenAlbum({
                                id,
                                title,
                                artist: track.artist,
                                thumbnailUrl: track.thumbnailUrl,
                              })
                            }
                            onOpenTools={onOpenTools}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(filterTab === 'songs' || filterTab === 'videos') && (
                <section className="glass-panel" style={{ padding: '16px 18px' }}>
                  <div className="section-header" style={{ marginBottom: 10 }}>
                    <h2 className="section-title">
                      {filterTab === 'videos' ? 'YouTube Videos' : 'Songs'} ({primaryTracks.length})
                    </h2>
                    {primaryTracks[0] && (
                      <button
                        className="primary-btn"
                        onClick={() => void playTrack(primaryTracks[0], primaryTracks)}
                      >
                        <Play size={14} fill="currentColor" />
                        Play All
                      </button>
                    )}
                  </div>
                  {primaryTracks.length === 0 ? (
                    <div className="empty-state">No results found in this category.</div>
                  ) : (
                    <div className="track-list">
                      {primaryTracks.map((track, idx) => (
                        <TrackRow
                          key={track.id}
                          track={track}
                          queue={primaryTracks}
                          index={idx}
                          showAlbumColumn
                          onOpenArtist={(id, name) =>
                            onOpenArtist({ id, name, thumbnailUrl: '' })
                          }
                          onOpenAlbum={(id, title) =>
                            onOpenAlbum({
                              id,
                              title,
                              artist: track.artist,
                              thumbnailUrl: track.thumbnailUrl,
                            })
                          }
                          onOpenTools={onOpenTools}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {(filterTab === 'all' || filterTab === 'albums') && albumList.length > 0 && (
                <section>
                  <div className="section-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <h2 className="section-title">Albums</h2>
                      {filterTab === 'all' && albumList.length > 5 && (
                        <button
                          type="button"
                          className="chip"
                          style={{ padding: '3px 10px', fontSize: 11.5 }}
                          onClick={() => setFilterTab('albums')}
                        >
                          See All ({albumList.length})
                        </button>
                      )}
                    </div>
                    {filterTab === 'all' && (
                      <div className="history-arrows">
                        <button
                          className="history-btn"
                          onClick={() =>
                            albumShelfRef.current?.scrollBy({ left: -380, behavior: 'smooth' })
                          }
                          title="Scroll left"
                        >
                          <ChevronLeft size={16} />
                        </button>
                        <button
                          className="history-btn"
                          onClick={() =>
                            albumShelfRef.current?.scrollBy({ left: 380, behavior: 'smooth' })
                          }
                          title="Scroll right"
                        >
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    )}
                  </div>
                  <div
                    ref={filterTab === 'all' ? albumShelfRef : undefined}
                    className={filterTab === 'all' ? 'shelf-scroll' : 'card-grid'}
                  >
                    {albumList.map((alb) => (
                      <button
                        type="button"
                        key={alb.id}
                        className="media-card"
                        onClick={() => onOpenAlbum(alb)}
                      >
                        <div className="card-art-wrap">
                          {alb.thumbnailUrl ? (
                            <img
                              className="card-art"
                              src={alb.thumbnailUrl}
                              alt={alb.title}
                              loading="lazy"
                            />
                          ) : (
                            <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                              <Disc3 size={36} color="var(--text-muted)" />
                            </div>
                          )}
                          <span className="card-play-badge">
                            <Play size={16} fill="currentColor" style={{ marginLeft: 1 }} />
                          </span>
                        </div>
                        <div className="card-title">{alb.title}</div>
                        <div className="card-sub">
                          {alb.artist}
                          {alb.year ? ` • ${alb.year}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {(filterTab === 'all' || filterTab === 'artists') && artistList.length > 0 && (
                <section>
                  <div className="section-header" style={{ marginBottom: 14 }}>
                    <h2 className="section-title">Artists</h2>
                    {filterTab === 'all' && artistList.length > 6 && (
                      <button
                        type="button"
                        className="chip"
                        style={{ padding: '3px 10px', fontSize: 11.5 }}
                        onClick={() => setFilterTab('artists')}
                      >
                        See All ({artistList.length})
                      </button>
                    )}
                  </div>
                  <div className="search-artists-grid">
                    {artistList.slice(0, filterTab === 'artists' ? 24 : 6).map((art) => (
                      <button
                        type="button"
                        key={art.id}
                        className="search-artist-card"
                        onClick={() => onOpenArtist(art)}
                      >
                        <div className="search-artist-avatar-wrap">
                          {art.thumbnailUrl ? (
                            <img
                              className="search-artist-avatar"
                              src={art.thumbnailUrl}
                              alt={art.name}
                              loading="lazy"
                            />
                          ) : (
                            <div className="search-artist-avatar fallback">
                              <User size={32} color="var(--text-muted)" />
                            </div>
                          )}
                        </div>
                        <div className="card-title" style={{ textAlign: 'center', width: '100%' }}>
                          {art.name}
                        </div>
                        <div className="card-sub" style={{ textAlign: 'center', width: '100%' }}>
                          {art.subscribers || 'Artist'}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {(filterTab === 'all' || filterTab === 'playlists') && playlistList.length > 0 && (
                <section>
                  <div className="section-header" style={{ marginBottom: 14 }}>
                    <h2 className="section-title">Playlists</h2>
                  </div>
                  <div className="card-grid">
                    {playlistList.slice(0, 12).map((pl) => (
                      <button
                        type="button"
                        key={pl.id}
                        className="media-card"
                        onClick={() => onOpenPlaylist?.(pl)}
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
                            <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                              <Music2 size={36} color="var(--text-muted)" />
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
                </section>
              )}

              {filterTab === 'artists' && artistList.length === 0 && (
                <div className="empty-state">No artists found for &ldquo;{trimmedQuery}&rdquo;.</div>
              )}
              {filterTab === 'albums' && albumList.length === 0 && (
                <div className="empty-state">No albums found for &ldquo;{trimmedQuery}&rdquo;.</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
