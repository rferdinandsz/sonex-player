import { useMemo, useState } from 'react';
import type { Track } from '@player/core';
import {
  Award,
  Check,
  Clock,
  Crown,
  Disc3,
  FileUp,
  Flame,
  Headphones,
  Heart,
  Moon,
  Music2,
  Pause,
  Play,
  Share2,
  Shuffle,
  Sparkles,
  Sun,
  Sunset,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

function formatDurationSummary(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours > 0) return `${hours}h ${remMins}m`;
  if (mins > 0) return `${mins} min`;
  return `${Math.max(0, Math.floor(totalSeconds))}s`;
}

function getListeningPersona(input: {
  totalPlays: number;
  uniqueTracks: number;
  topTrackPlays: number;
  artistCount: number;
  peakPeriodId: string;
  offlineCount: number;
}): { title: string; badge: string; desc: string } {
  const repeatRatio = input.uniqueTracks > 0 ? input.topTrackPlays / Math.max(1, input.totalPlays) : 0;

  if (input.peakPeriodId === 'night' && input.totalPlays >= 3) {
    return {
      title: 'Midnight Listener',
      badge: 'LATE-NIGHT VIBE',
      desc: 'Your best sessions happen after dark when the city goes quiet.',
    };
  }
  if (repeatRatio >= 0.3 && input.topTrackPlays >= 3) {
    return {
      title: 'The Obsessive',
      badge: 'HEAVY ROTATION',
      desc: 'When a track hits right, you keep it on endless repeat.',
    };
  }
  if (input.artistCount >= 8) {
    return {
      title: 'Sonic Explorer',
      badge: 'GENRE HOPPER',
      desc: 'Always chasing new voices, scenes, and fresh discoveries.',
    };
  }
  if (input.offlineCount >= 5) {
    return {
      title: 'Archivist',
      badge: 'VAULT COLLECTOR',
      desc: 'You curate an offline collection ready anywhere, anytime.',
    };
  }
  return {
    title: 'Pure Tastemaker',
    badge: 'SONEX CURATOR',
    desc: 'Every queue balances your timeless favorites with new gems.',
  };
}

export interface WrappedViewProps {
  onSearchArtist: (artist: string) => void;
  onOpenArtist?: (artistId: string, artistName?: string) => void;
  onOpenAlbum?: (albumId: string, albumTitle?: string) => void;
  onOpenTools?: (track: Track, mode: 'export' | 'tags') => void;
  onOpenTakeout?: () => void;
  onOpenHome?: () => void;
}

export function WrappedView({
  onSearchArtist,
  onOpenArtist,
  onOpenAlbum,
  onOpenTools,
  onOpenTakeout,
  onOpenHome,
}: WrappedViewProps) {
  const {
    currentTrack,
    isPlaying,
    listeningStats,
    clearListeningStats,
    likedTracks,
    downloads,
    playlists,
    playTrack,
    togglePlayPause,
  } = usePlayer();

  const [copiedRecap, setCopiedRecap] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const allTrackStats = useMemo(
    () => Object.values(listeningStats.tracks),
    [listeningStats.tracks]
  );

  const topTracks = useMemo(() => {
    return [...allTrackStats]
      .sort((a, b) => b.plays - a.plays || b.listenSeconds - a.listenSeconds)
      .slice(0, 15);
  }, [allTrackStats]);

  const topArtists = useMemo(() => {
    const map = new Map<
      string,
      { name: string; artistId?: string; plays: number; listenSeconds: number; art: string }
    >();
    for (const stat of allTrackStats) {
      const primary = stat.track.artist.split(',')[0]?.trim() || stat.track.artist;
      if (!primary || primary === 'Unknown Artist') continue;
      const existing = map.get(primary);
      if (existing) {
        existing.plays += stat.plays;
        existing.listenSeconds += stat.listenSeconds;
        if (!existing.artistId && stat.track.artistId) existing.artistId = stat.track.artistId;
        if (!existing.art && stat.track.thumbnailUrl) existing.art = stat.track.thumbnailUrl;
      } else {
        map.set(primary, {
          name: primary,
          artistId: stat.track.artistId,
          plays: stat.plays,
          listenSeconds: stat.listenSeconds,
          art: stat.track.thumbnailUrl,
        });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.plays - a.plays || b.listenSeconds - a.listenSeconds)
      .slice(0, 8);
  }, [allTrackStats]);

  const timeDistribution = useMemo(() => {
    const buckets = [
      { id: 'morning', label: 'Morning', range: '5 AM – 12 PM', count: 0, icon: 'sun' as const },
      { id: 'afternoon', label: 'Afternoon', range: '12 PM – 5 PM', count: 0, icon: 'sun' as const },
      { id: 'evening', label: 'Evening', range: '5 PM – 10 PM', count: 0, icon: 'sunset' as const },
      { id: 'night', label: 'Late Night', range: '10 PM – 5 AM', count: 0, icon: 'moon' as const },
    ];
    for (const stat of allTrackStats) {
      if (!stat.lastPlayedAt) continue;
      const hr = new Date(stat.lastPlayedAt).getHours();
      const weight = Math.max(1, stat.plays);
      if (hr >= 5 && hr < 12) buckets[0].count += weight;
      else if (hr >= 12 && hr < 17) buckets[1].count += weight;
      else if (hr >= 17 && hr < 22) buckets[2].count += weight;
      else buckets[3].count += weight;
    }
    const maxCount = Math.max(1, ...buckets.map((b) => b.count));
    const peak = [...buckets].sort((a, b) => b.count - a.count)[0];
    return { buckets, maxCount, peak };
  }, [allTrackStats]);

  const persona = useMemo(
    () =>
      getListeningPersona({
        totalPlays: listeningStats.totalPlays,
        uniqueTracks: allTrackStats.length,
        topTrackPlays: topTracks[0]?.plays ?? 0,
        artistCount: topArtists.length,
        peakPeriodId: timeDistribution.peak?.id ?? 'evening',
        offlineCount: downloads.length,
      }),
    [
      allTrackStats.length,
      downloads.length,
      listeningStats.totalPlays,
      timeDistribution.peak?.id,
      topArtists.length,
      topTracks,
    ]
  );

  const milestones = useMemo(
    () => [
      {
        label: 'First Spin',
        sub: 'Played your first song',
        unlocked: listeningStats.totalPlays >= 1,
      },
      {
        label: 'Collector',
        sub: '10+ unique songs played',
        unlocked: allTrackStats.length >= 10,
      },
      {
        label: 'On Repeat',
        sub: '5+ plays on a single track',
        unlocked: (topTracks[0]?.plays ?? 0) >= 5,
      },
      {
        label: 'Hour Club',
        sub: '60+ minutes listened',
        unlocked: listeningStats.totalListenSeconds >= 3600,
      },
      {
        label: 'Crate Builder',
        sub: '3+ playlists & liked tracks',
        unlocked: playlists.length >= 3 || likedTracks.length >= 10,
      },
      {
        label: 'Offline Ready',
        sub: 'Saved tracks offline',
        unlocked: downloads.length >= 1,
      },
    ],
    [
      allTrackStats.length,
      downloads.length,
      likedTracks.length,
      listeningStats.totalListenSeconds,
      listeningStats.totalPlays,
      playlists.length,
      topTracks,
    ]
  );

  const topTrackList = useMemo(() => topTracks.map((t) => t.track), [topTracks]);
  const topTrackStat = topTracks[0] ?? null;
  const topArtist = topArtists[0] ?? null;
  const currentYear = new Date().getFullYear();

  const handleCopyRecap = () => {
    const lines = [
      `My SoneX ${currentYear} Wrapped`,
      `Listening Time: ${formatDurationSummary(listeningStats.totalListenSeconds)} (${listeningStats.totalPlays} plays)`,
      topTrackStat
        ? `#1 Song: ${topTrackStat.track.title} — ${topTrackStat.track.artist} (${topTrackStat.plays} plays)`
        : '',
      topArtist ? `#1 Artist: ${topArtist.name} (${topArtist.plays} plays)` : '',
      `Listening Persona: ${persona.title}`,
    ].filter(Boolean);
    void navigator.clipboard.writeText(lines.join('\n'));
    setCopiedRecap(true);
    window.setTimeout(() => setCopiedRecap(false), 2000);
  };

  const renderPeriodIcon = (kind: 'sun' | 'sunset' | 'moon') => {
    if (kind === 'moon') return <Moon size={14} color="#a78bfa" />;
    if (kind === 'sunset') return <Sunset size={14} color="var(--accent)" />;
    return <Sun size={14} color="#fbbf24" />;
  };

  return (
    <div className="wrapped-root">
      {/* Header Bar */}
      <div className="wrapped-header-bar">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10, margin: 0 }}>
            <Sparkles size={24} color="var(--accent)" />
            Your {currentYear} Wrapped
          </h1>
          <div className="page-subtitle" style={{ marginTop: 4 }}>
            Your personal sound identity, top tracks, favorite artists &amp; listening milestones
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {topTrackList[0] && (
            <>
              <button
                className="primary-btn"
                onClick={() => void playTrack(topTrackList[0], topTrackList)}
              >
                <Play size={14} fill="currentColor" />
                Play Top Mix
              </button>
              <button
                className="secondary-btn"
                onClick={() => {
                  const shuffled = [...topTrackList].sort(() => Math.random() - 0.5);
                  void playTrack(shuffled[0], shuffled);
                }}
              >
                <Shuffle size={14} />
                Shuffle
              </button>
              <button className="secondary-btn" onClick={handleCopyRecap}>
                {copiedRecap ? <Check size={14} color="var(--mint)" /> : <Share2 size={14} />}
                {copiedRecap ? 'Copied Recap' : 'Share Recap'}
              </button>
            </>
          )}

          {onOpenTakeout && (
            <button className="secondary-btn" onClick={onOpenTakeout} title="Import Google Takeout YouTube history">
              <FileUp size={14} />
              Import Takeout
            </button>
          )}

          {listeningStats.totalPlays > 0 && (
            confirmReset ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <button
                  className="settings-danger-btn"
                  style={{ padding: '7px 12px', fontSize: 12 }}
                  onClick={() => {
                    clearListeningStats();
                    setConfirmReset(false);
                  }}
                >
                  Confirm Reset
                </button>
                <button
                  className="secondary-btn"
                  style={{ padding: '7px 10px', fontSize: 12 }}
                  onClick={() => setConfirmReset(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button className="secondary-btn" onClick={() => setConfirmReset(true)}>
                <Trash2 size={13} />
                Reset
              </button>
            )
          )}
        </div>
      </div>

      {/* Empty State */}
      {topTracks.length === 0 ? (
        <section className="wrapped-empty-hero">
          <div className="wrapped-empty-icon">
            <Headphones size={34} color="var(--accent)" />
          </div>
          <h2 style={{ margin: '10px 0 6px', fontSize: 21, fontWeight: 800 }}>
            Your Wrapped Story Starts Here
          </h2>
          <p style={{ margin: 0, maxWidth: 480, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
            Listen to songs in SoneX or import your past YouTube Music history from Google Takeout to unlock your #1 track spotlight, listening persona, and personal charts.
          </p>
          <div style={{ display: 'flex', gap: 10, marginTop: 18, flexWrap: 'wrap', justifyContent: 'center' }}>
            {onOpenHome && (
              <button className="primary-btn" onClick={onOpenHome}>
                <Play size={14} fill="currentColor" />
                Explore Music
              </button>
            )}
            {onOpenTakeout && (
              <button className="secondary-btn" onClick={onOpenTakeout}>
                <FileUp size={14} />
                Import Google Takeout History
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Cinematic Hero Spotlight (#1 Track + Listening Persona) */}
          {topTrackStat && (
            <section className="wrapped-hero-card">
              {topTrackStat.track.thumbnailUrl && (
                <div
                  className="wrapped-hero-bg"
                  style={{ backgroundImage: `url(${topTrackStat.track.thumbnailUrl})` }}
                />
              )}

              <div className="wrapped-hero-grid">
                <div className="wrapped-hero-track">
                  <div
                    className="wrapped-hero-art-wrap"
                    onClick={() =>
                      currentTrack?.id === topTrackStat.track.id
                        ? void togglePlayPause()
                        : void playTrack(topTrackStat.track, topTrackList)
                    }
                  >
                    {topTrackStat.track.thumbnailUrl ? (
                      <img
                        src={topTrackStat.track.thumbnailUrl}
                        alt={topTrackStat.track.title}
                        className="wrapped-hero-art"
                      />
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                        <Music2 size={44} color="var(--text-muted)" />
                      </div>
                    )}
                    <span className="wrapped-hero-play-overlay">
                      {currentTrack?.id === topTrackStat.track.id && isPlaying ? (
                        <Pause size={22} fill="currentColor" />
                      ) : (
                        <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
                      )}
                    </span>
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="wrapped-eyebrow">
                      <Crown size={12} color="#fbbf24" />
                      #1 MOST PLAYED SONG
                    </div>
                    <h2 className="wrapped-hero-title">{topTrackStat.track.title}</h2>
                    <div className="wrapped-hero-artist">
                      {onOpenArtist && topTrackStat.track.artistId ? (
                        <button
                          type="button"
                          className="inline-link"
                          onClick={() =>
                            onOpenArtist(topTrackStat.track.artistId!, topTrackStat.track.artist)
                          }
                        >
                          {topTrackStat.track.artist}
                        </button>
                      ) : (
                        topTrackStat.track.artist
                      )}
                    </div>
                    <div className="wrapped-hero-pills">
                      <span className="wrapped-stat-chip accent">
                        {topTrackStat.plays} {topTrackStat.plays === 1 ? 'play' : 'plays'}
                      </span>
                      <span className="wrapped-stat-chip">
                        {formatDurationSummary(topTrackStat.listenSeconds)} listened
                      </span>
                    </div>
                  </div>
                </div>

                {/* Listening Persona Panel */}
                <div className="wrapped-persona-box">
                  <div className="wrapped-persona-badge">
                    <Sparkles size={11} />
                    {persona.badge}
                  </div>
                  <div className="wrapped-persona-title">{persona.title}</div>
                  <div className="wrapped-persona-desc">{persona.desc}</div>
                  {topArtist && (
                    <div className="wrapped-persona-foot">
                      Top Artist: <strong>{topArtist.name}</strong> ({topArtist.plays} plays)
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 4-Tile KPI Metrics */}
          <div className="wrapped-metrics-grid">
            <div className="wrapped-metric-card">
              <div className="wrapped-metric-icon">
                <Clock size={18} color="var(--accent)" />
              </div>
              <div className="wrapped-metric-val">
                {formatDurationSummary(listeningStats.totalListenSeconds)}
              </div>
              <div className="wrapped-metric-lbl">Listening Time</div>
              <div className="wrapped-metric-sub">
                {Math.floor(listeningStats.totalListenSeconds / 60).toLocaleString()} total minutes
              </div>
            </div>

            <div className="wrapped-metric-card">
              <div className="wrapped-metric-icon">
                <Flame size={18} color="#fb7185" />
              </div>
              <div className="wrapped-metric-val">{listeningStats.totalPlays.toLocaleString()}</div>
              <div className="wrapped-metric-lbl">Tracks Played</div>
              <div className="wrapped-metric-sub">
                {allTrackStats.length} unique songs
              </div>
            </div>

            <div className="wrapped-metric-card">
              <div className="wrapped-metric-icon">
                <Users size={18} color="#38bdf8" />
              </div>
              <div className="wrapped-metric-val">{topArtists.length}</div>
              <div className="wrapped-metric-lbl">Top Artists</div>
              <div className="wrapped-metric-sub">
                {topArtist ? `#1 ${topArtist.name}` : 'Keep exploring'}
              </div>
            </div>

            <div className="wrapped-metric-card">
              <div className="wrapped-metric-icon">
                <Heart size={18} color="#34d399" />
              </div>
              <div className="wrapped-metric-val">
                {likedTracks.length} / {downloads.length}
              </div>
              <div className="wrapped-metric-lbl">Liked / Offline Files</div>
              <div className="wrapped-metric-sub">{playlists.length} custom playlists</div>
            </div>
          </div>

          {/* Visual Insights Row: Listening Rhythm + Milestones */}
          <div className="wrapped-insights-grid">
            <section className="glass-panel" style={{ padding: '18px 20px' }}>
              <div className="section-header" style={{ marginBottom: 14 }}>
                <div>
                  <h2 className="section-title" style={{ fontSize: 16 }}>
                    Listening Rhythm
                  </h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    When your favorite tracks were played
                  </div>
                </div>
                {timeDistribution.peak && timeDistribution.peak.count > 0 && (
                  <span className="wrapped-stat-chip accent">
                    Peak: {timeDistribution.peak.label}
                  </span>
                )}
              </div>

              <div className="wrapped-rhythm-list">
                {timeDistribution.buckets.map((b) => {
                  const pct = b.count > 0 ? Math.max(8, (b.count / timeDistribution.maxCount) * 100) : 0;
                  return (
                    <div key={b.id} className="wrapped-rhythm-row">
                      <div className="wrapped-rhythm-label">
                        {renderPeriodIcon(b.icon)}
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{b.label}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{b.range}</div>
                        </div>
                      </div>
                      <div className="wrapped-rhythm-bar-bg">
                        <div className="wrapped-rhythm-bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="wrapped-rhythm-count">{b.count}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="glass-panel" style={{ padding: '18px 20px' }}>
              <div className="section-header" style={{ marginBottom: 14 }}>
                <div>
                  <h2 className="section-title" style={{ fontSize: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Award size={17} color="var(--accent)" />
                    Sound Milestones
                  </h2>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {milestones.filter((m) => m.unlocked).length} of {milestones.length} badges unlocked
                  </div>
                </div>
              </div>

              <div className="wrapped-milestones-grid">
                {milestones.map((m) => (
                  <div
                    key={m.label}
                    className={`wrapped-milestone-card ${m.unlocked ? 'unlocked' : 'locked'}`}
                  >
                    <div className="wrapped-milestone-title">
                      {m.unlocked ? '✦ ' : ''}
                      {m.label}
                    </div>
                    <div className="wrapped-milestone-sub">{m.sub}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Top Artists Gallery */}
          {topArtists.length > 0 && (
            <section>
              <div className="section-header" style={{ marginBottom: 14 }}>
                <h2 className="section-title">Your Top Artists</h2>
              </div>
              <div className="wrapped-artists-grid">
                {topArtists.map((artist, idx) => (
                  <button
                    type="button"
                    key={artist.name}
                    className={`wrapped-artist-card ${idx === 0 ? 'rank-one' : ''}`}
                    onClick={() => {
                      if (onOpenArtist && artist.artistId) {
                        onOpenArtist(artist.artistId, artist.name);
                      } else {
                        onSearchArtist(artist.name);
                      }
                    }}
                  >
                    <span className={`wrapped-artist-rank ${idx === 0 ? 'gold' : ''}`}>
                      #{idx + 1}
                    </span>
                    <div className="wrapped-artist-avatar-wrap">
                      {artist.art ? (
                        <img
                          className="wrapped-artist-avatar"
                          src={artist.art}
                          alt={artist.name}
                          loading="lazy"
                        />
                      ) : (
                        <div className="wrapped-artist-avatar fallback">
                          <User size={28} color="var(--text-muted)" />
                        </div>
                      )}
                    </div>
                    <div className="card-title" style={{ textAlign: 'center', width: '100%' }}>
                      {artist.name}
                    </div>
                    <div className="card-sub" style={{ textAlign: 'center', width: '100%' }}>
                      {artist.plays} {artist.plays === 1 ? 'play' : 'plays'} •{' '}
                      {formatDurationSummary(artist.listenSeconds)}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Most Played Songs Table */}
          <section className="glass-panel" style={{ padding: '16px 18px' }}>
            <div className="section-header" style={{ marginBottom: 10 }}>
              <div>
                <h2 className="section-title">Most Played Songs ({topTracks.length})</h2>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                  Ranked by total spins and listening duration
                </div>
              </div>
              {topTrackList[0] && (
                <button
                  className="secondary-btn"
                  onClick={() => void playTrack(topTrackList[0], topTrackList)}
                >
                  <Disc3 size={14} />
                  Play Top {topTracks.length}
                </button>
              )}
            </div>

            <div className="track-list">
              {topTracks.map((stat, idx) => {
                const maxPlays = Math.max(1, topTracks[0]?.plays ?? 1);
                const sharePct = Math.max(10, Math.round((stat.plays / maxPlays) * 100));
                return (
                  <TrackRow
                    key={stat.track.id}
                    track={stat.track}
                    queue={topTrackList}
                    index={idx}
                    showAlbumColumn
                    onOpenArtist={onOpenArtist}
                    onOpenAlbum={onOpenAlbum}
                    onOpenTools={onOpenTools}
                    extraAction={
                      <div className="wrapped-track-metric">
                        <div className="wrapped-mini-bar">
                          <div className="wrapped-mini-bar-fill" style={{ width: `${sharePct}%` }} />
                        </div>
                        <span className="wrapped-plays-pill">{stat.plays}×</span>
                      </div>
                    }
                  />
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
