import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatTime,
  type AudioEffectPreset,
  type NowPlayingStyleId,
  type Track,
} from '@player/core';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Globe,
  Heart,
  ListMusic,
  Loader2,
  Mic2,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  RotateCcw,
  Scissors,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { AudioVisualizer } from './AudioVisualizer.js';
import { EqualizerPanel } from './EqualizerPanel.js';
import { WindowControls } from './WindowControls.js';

const EFFECT_OPTIONS: Array<{ id: AudioEffectPreset; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'slowed_reverb', label: 'Slowed + Reverb' },
  { id: 'eight_d', label: '8D Audio' },
  { id: 'bass_boost', label: 'Bass Boost' },
];

const NOW_STYLES: Array<{
  id: NowPlayingStyleId;
  label: string;
  subtitle: string;
  swatch: string;
  preview: string;
}> = [
  {
    id: 'midnight',
    label: 'Midnight',
    subtitle: 'Warm Ember',
    swatch: '#e89a67',
    preview:
      'radial-gradient(circle at 24% 25%, rgba(232, 154, 103, 0.55), transparent 62%), linear-gradient(145deg, #0b1020 0%, #070a12 100%)',
  },
  {
    id: 'afterhours',
    label: 'Afterhours',
    subtitle: 'Neon Dusk',
    swatch: '#ec4899',
    preview:
      'radial-gradient(circle at 22% 24%, rgba(236, 72, 153, 0.52), transparent 58%), radial-gradient(circle at 82% 78%, rgba(99, 102, 241, 0.55), transparent 60%), #080612',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    subtitle: 'OLED Deep',
    swatch: '#38bdf8',
    preview:
      'radial-gradient(circle at 50% 25%, rgba(56, 189, 248, 0.25), transparent 62%), linear-gradient(180deg, #000000 0%, #090b10 100%)',
  },
  {
    id: 'velvet',
    label: 'Velvet',
    subtitle: 'Ruby Glow',
    swatch: '#dc2626',
    preview:
      'radial-gradient(circle at 28% 22%, rgba(220, 38, 38, 0.58), transparent 60%), radial-gradient(circle at 82% 78%, rgba(217, 119, 6, 0.42), transparent 58%), #110609',
  },
  {
    id: 'cosmos',
    label: 'Cosmos',
    subtitle: 'Aurora Sky',
    swatch: '#a855f7',
    preview:
      'radial-gradient(circle at 24% 20%, rgba(56, 189, 248, 0.52), transparent 58%), radial-gradient(circle at 80% 78%, rgba(168, 85, 247, 0.54), transparent 60%), #040b16',
  },
  {
    id: 'frost',
    label: 'Frost',
    subtitle: 'Arctic Glass',
    swatch: '#cbd5e1',
    preview:
      'radial-gradient(circle at 30% 20%, rgba(226, 232, 240, 0.36), transparent 60%), linear-gradient(145deg, #162238 0%, #24334d 100%)',
  },
];

const TRANSLATE_LANGS = [
  { code: '', label: 'Translate: Off' },
  { code: 'en', label: 'English' },
  { code: 'si', label: 'Sinhala' },
  { code: 'ta', label: 'Tamil' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'es', label: 'Spanish' },
];

function getSourceLabel(source?: Track['source']): string {
  switch (source) {
    case 'spotify':
      return 'Spotify';
    case 'soundcloud':
      return 'SoundCloud';
    case 'local':
      return 'Local Library';
    case 'youtube':
      return 'YouTube';
    case 'ytmusic':
    default:
      return 'YouTube Music';
  }
}

export function NowPlayingView({
  onClose,
  initialTab = 'queue',
  onOpenArtist,
  onOpenTools,
}: {
  onClose: () => void;
  initialTab?: 'queue' | 'lyrics' | 'eq';
  onOpenArtist?: (artistId: string, artistName?: string) => void;
  onOpenTools?: (track: Track, mode: 'export' | 'tags') => void;
}) {
  const {
    backend,
    currentUser,
    requireAuth,
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    isLoadingStream,
    streamError,
    currentTime,
    duration,
    volume,
    setVolume,
    shuffle,
    repeat,
    effect,
    lyrics,
    isLoadingLyrics,
    appPrefs,
    updateAppPrefs,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    toggleShuffle,
    cycleRepeat,
    setEffect,
    playTrack,
    removeFromQueue,
    toggleLike,
    isLiked,
    isDownloaded,
    downloadTrack,
    removeDownload,
    downloadProgress,
    isCurrentTrackOffline,
  } = usePlayer();

  const [panelTab, setPanelTab] = useState<'queue' | 'lyrics' | 'eq'>(initialTab);
  const [romanizeLyrics, setRomanizeLyrics] = useState(false);
  const [translatedLines, setTranslatedLines] = useState<string[] | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [stagePhase, setStagePhase] = useState<'entering' | 'open' | 'closing'>('entering');
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);
  const prevVolumeRef = useRef<number>(0.85);
  const themePickerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setPanelTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setStagePhase('open');
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const requestClose = useCallback(
    (afterClose?: () => void) => {
      if (stagePhase === 'closing') return;
      setThemeMenuOpen(false);
      setStagePhase('closing');
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        onClose();
        afterClose?.();
      }, 320);
    },
    [onClose, stagePhase]
  );

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (themeMenuOpen) {
          setThemeMenuOpen(false);
        } else {
          requestClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [requestClose, themeMenuOpen]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (themePickerRef.current && !themePickerRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [themeMenuOpen]);

  useEffect(() => {
    const targetLang = appPrefs.lyricsTranslateTo;
    if (!lyrics || (!targetLang && !romanizeLyrics) || !backend.translateLyrics) {
      setTranslatedLines(null);
      setIsTranslating(false);
      return;
    }

    const sourceLines = lyrics.synced
      ? lyrics.lines.map((l) => l.text)
      : (lyrics.plainText ?? '').split(/\r?\n/);

    if (sourceLines.length === 0) {
      setTranslatedLines(null);
      return;
    }

    let cancelled = false;
    setIsTranslating(true);
    void backend
      .translateLyrics(sourceLines, targetLang || 'en', romanizeLyrics)
      .then((res) => {
        if (!cancelled) setTranslatedLines(res);
      })
      .catch(() => {
        if (!cancelled) setTranslatedLines(null);
      })
      .finally(() => {
        if (!cancelled) setIsTranslating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [backend, lyrics, appPrefs.lyricsTranslateTo, romanizeLyrics]);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    let active = -1;
    const adjustedTime = currentTime + 0.25 + (appPrefs.lyricsOffsetSeconds || 0);
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].timeSeconds <= adjustedTime) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [currentTime, lyrics, appPrefs.lyricsOffsetSeconds]);

  useEffect(() => {
    if (panelTab === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, panelTab]);

  const unsyncedLines = useMemo(
    () => (lyrics?.plainText ?? '').split(/\r?\n/),
    [lyrics?.plainText]
  );

  if (!currentTrack) return null;

  const liked = isLiked(currentTrack.id);
  const downloaded = isDownloaded(currentTrack.id);
  const dlState = downloadProgress[currentTrack.id];
  const isDownloading = dlState?.status === 'downloading';
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const activeStyle = NOW_STYLES.find((s) => s.id === appPrefs.nowPlayingStyle) ?? NOW_STYLES[0];
  const canDownload = Boolean(backend.downloadTrack || backend.downloadTrackWithFormat);

  const toggleMute = () => {
    if (volume > 0) {
      prevVolumeRef.current = volume;
      setVolume(0);
    } else {
      setVolume(prevVolumeRef.current > 0 ? prevVolumeRef.current : 0.85);
    }
  };

  return (
    <div
      className={`now-overlay now-style-${appPrefs.nowPlayingStyle} phase-${stagePhase}`}
    >
      {currentTrack.thumbnailUrl && (
        <div
          className="ambient-backdrop"
          style={{ backgroundImage: `url(${currentTrack.thumbnailUrl})` }}
        />
      )}

      {/* Cohesive Floating Stage Top Bar */}
      <header className="now-topbar">
        <div className="now-topbar-left">
          <button
            className="now-pill-btn"
            onClick={() => requestClose()}
            aria-label="Minimize Now Playing"
          >
            <ChevronDown size={15} />
            <span>Minimize</span>
          </button>

          <div className="now-source-pill">
            <span className={`now-source-dot ${isPlaying ? 'playing' : ''}`} />
            <span>
              {isCurrentTrackOffline || downloaded
                ? 'Offline MP3'
                : getSourceLabel(currentTrack.source)}
            </span>
          </div>

          {onOpenTools && (
            <button
              className="now-pill-btn"
              onClick={() => onOpenTools(currentTrack, 'export')}
              title="Audio Studio: Trim Clip & Export Slowed/8D MP3"
            >
              <Scissors size={14} />
              <span>Trim &amp; FX</span>
            </button>
          )}
        </div>

        <div className="now-topbar-right">
          {/* Interactive Stage Mood Picker */}
          <div className="now-theme-picker" ref={themePickerRef}>
            <button
              className={`now-pill-btn ${themeMenuOpen ? 'active' : ''}`}
              onClick={() => setThemeMenuOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={themeMenuOpen}
              title="Choose Now Playing Stage Mood"
            >
              <Sparkles size={14} style={{ color: activeStyle.swatch }} />
              <span>{activeStyle.label}</span>
              <ChevronDown
                size={13}
                style={{
                  opacity: 0.72,
                  transform: themeMenuOpen ? 'rotate(180deg)' : 'none',
                  transition: 'transform 0.16s ease',
                }}
              />
            </button>

            {themeMenuOpen && (
              <div className="now-theme-popover" role="listbox" aria-label="Stage Theme">
                <div className="now-theme-popover-header">
                  <span className="now-theme-popover-title">Stage Atmosphere</span>
                  <span className="now-theme-popover-badge">{NOW_STYLES.length} Moods</span>
                </div>
                <div className="now-theme-grid">
                  {NOW_STYLES.map((styleOpt) => {
                    const selected = styleOpt.id === appPrefs.nowPlayingStyle;
                    return (
                      <button
                        key={styleOpt.id}
                        role="option"
                        aria-selected={selected}
                        className={`now-theme-card ${selected ? 'active' : ''}`}
                        onClick={() => {
                          updateAppPrefs({ nowPlayingStyle: styleOpt.id });
                          setThemeMenuOpen(false);
                        }}
                      >
                        <div
                          className="now-theme-preview"
                          style={{ background: styleOpt.preview }}
                        >
                          <span className="now-theme-preview-glow" />
                        </div>
                        <div className="now-theme-card-meta">
                          <div>
                            <div className="now-theme-card-name">{styleOpt.label}</div>
                            <div className="now-theme-card-sub">{styleOpt.subtitle}</div>
                          </div>
                          {selected ? (
                            <span className="now-theme-check">
                              <Check size={11} strokeWidth={3} />
                            </span>
                          ) : (
                            <span
                              className="now-theme-dot"
                              style={{ background: styleOpt.swatch }}
                            />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Real-Time Audio FX Segmented Pill */}
          <div className="segmented-control now-fx-segment" aria-label="Audio Effects">
            {EFFECT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                className={`segmented-btn ${effect === opt.id ? 'active' : ''}`}
                onClick={() => setEffect(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <WindowControls />
        </div>
      </header>

      {/* Main Two-Column Widescreen Stage */}
      <div className="now-grid">
        {/* Left: Hero Album Art, Live Visualizer, Transport & Volume */}
        <section className="now-art-card">
          <div className="now-cover-stage">
            {currentTrack.thumbnailUrl && (
              <div
                className={`now-cover-aura ${isPlaying ? 'playing' : ''}`}
                style={{ backgroundImage: `url(${currentTrack.thumbnailUrl})` }}
              />
            )}
            {currentTrack.thumbnailUrl ? (
              <img
                src={currentTrack.thumbnailUrl}
                alt={currentTrack.title}
                className={`now-cover ${!isPlaying ? 'paused' : ''}`}
              />
            ) : (
              <div className="now-cover now-cover-fallback">
                <Music2 size={64} color="rgba(255,255,255,0.45)" />
              </div>
            )}
          </div>

          {/* Live Web Audio Spectrum Visualizer */}
          <div className="now-visualizer-wrap">
            <AudioVisualizer height={32} />
          </div>

          {/* Track Meta + Quick Like & Download Actions */}
          <div className="now-meta-row">
            <div className="now-meta-text">
              <h1 className="now-track-title" title={currentTrack.title}>
                {currentTrack.title}
              </h1>
              <div className="now-track-subrow">
                {onOpenArtist && currentTrack.artistId ? (
                  <button
                    className="now-artist-link"
                    onClick={() => {
                      requestClose(() =>
                        onOpenArtist(currentTrack.artistId!, currentTrack.artist)
                      );
                    }}
                  >
                    {currentTrack.artist}
                  </button>
                ) : (
                  <span className="now-artist-static">{currentTrack.artist}</span>
                )}
                {currentTrack.album && (
                  <>
                    <span className="now-meta-sep">•</span>
                    <span className="now-album-name">{currentTrack.album}</span>
                  </>
                )}
              </div>
            </div>

            <div className="now-meta-actions">
              {canDownload && (
                <button
                  className={`now-action-icon ${downloaded ? 'downloaded' : ''}`}
                  onClick={() => {
                    if (downloaded) {
                      void removeDownload(currentTrack.id);
                    } else {
                      void downloadTrack(currentTrack);
                    }
                  }}
                  title={
                    isDownloading
                      ? `Downloading ${Math.round(dlState?.progress ?? 0)}%`
                      : downloaded
                        ? 'Downloaded for offline playback (click to remove)'
                        : 'Download MP3 for offline listening'
                  }
                >
                  {isDownloading ? (
                    <Loader2 size={17} className="spin" />
                  ) : downloaded ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <Download size={17} />
                  )}
                </button>
              )}

              <button
                className={`now-action-icon ${liked ? 'liked' : ''}`}
                onClick={() => toggleLike(currentTrack)}
                title={liked ? 'Remove from Liked Songs' : 'Like'}
              >
                <Heart
                  size={18}
                  fill={liked ? 'currentColor' : 'none'}
                />
              </button>
            </div>
          </div>

          {streamError && (
            <div className="error-banner now-error-banner">{streamError}</div>
          )}

          {/* Progress Scrubber */}
          <div className="now-controls-block">
            <div className="progress-row now-progress-row">
              <span className="player-time">{formatTime(currentTime)}</span>
              <input
                type="range"
                className="range-slider"
                min={0}
                max={duration || 100}
                step={0.1}
                value={Math.min(currentTime, duration || 100)}
                style={{ '--slider-pct': `${progressPct}%` } as React.CSSProperties}
                onChange={(e) => seekTo(Number(e.target.value))}
                aria-label="Seek timeline"
              />
              <span className="player-time right">{formatTime(duration)}</span>
            </div>

            {/* Main Transport Buttons */}
            <div className="transport-row now-transport-row">
              <button
                className={`icon-btn ${shuffle ? 'active' : ''}`}
                onClick={toggleShuffle}
                title="Shuffle"
              >
                <Shuffle size={18} />
              </button>
              <button
                className="icon-btn now-skip-btn"
                onClick={playPrevious}
                title="Previous"
              >
                <SkipBack size={22} fill="currentColor" />
              </button>
              <button
                className="play-main-btn now-play-orb"
                onClick={togglePlayPause}
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isLoadingStream ? (
                  <Loader2 size={24} className="spin" />
                ) : isPlaying ? (
                  <Pause size={24} fill="currentColor" />
                ) : (
                  <Play size={24} fill="currentColor" style={{ marginLeft: 2 }} />
                )}
              </button>
              <button
                className="icon-btn now-skip-btn"
                onClick={playNext}
                title="Next"
              >
                <SkipForward size={22} fill="currentColor" />
              </button>
              <button
                className={`icon-btn ${repeat !== 'off' ? 'active' : ''}`}
                onClick={cycleRepeat}
                title={`Repeat: ${repeat}`}
              >
                {repeat === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
              </button>
            </div>

            {/* Inline Stage Volume Control */}
            <div className="now-volume-row">
              <button
                className="now-volume-btn"
                onClick={toggleMute}
                title={volume === 0 ? 'Unmute' : 'Mute'}
                aria-label={volume === 0 ? 'Unmute' : 'Mute'}
              >
                {volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <input
                type="range"
                className="range-slider volume-slider"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                style={{ '--slider-pct': `${Math.round(volume * 100)}%` } as React.CSSProperties}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
              />
              <span className="now-volume-pct">{Math.round(volume * 100)}%</span>
            </div>
          </div>
        </section>

        {/* Right: Translucent Apple Music / SoneX Frosted Glass Panel */}
        <section className="now-panel">
          <div className="panel-tabs">
            <button
              className={`panel-tab ${panelTab === 'queue' ? 'active' : ''}`}
              onClick={() => setPanelTab('queue')}
            >
              <ListMusic size={14} />
              <span>Playing Next ({queue.length})</span>
            </button>
            <button
              className={`panel-tab ${panelTab === 'lyrics' ? 'active' : ''}`}
              onClick={() => setPanelTab('lyrics')}
            >
              <Mic2 size={14} />
              <span>Lyrics</span>
            </button>
            <button
              className={`panel-tab ${panelTab === 'eq' ? 'active' : ''}`}
              onClick={() => {
                if (!requireAuth('Sound Studio & Equalizer')) return;
                setPanelTab('eq');
              }}
            >
              <Sliders size={14} />
              <span>EQ &amp; FX</span>
            </button>
          </div>

          <div className="panel-body">
            <div key={panelTab} className="panel-tab-pane">
              {panelTab === 'eq' && currentUser ? (
              <div className="now-eq-wrap">
                <EqualizerPanel />
              </div>
            ) : panelTab === 'queue' ? (
              queue.length === 0 ? (
                <div className="now-empty-stage">
                  <ListMusic size={28} color="rgba(255,255,255,0.45)" />
                  <p>Your Up Next queue is empty.</p>
                </div>
              ) : (
                <div className="track-list now-queue-list">
                  {queue.map((item, idx) => {
                    const isCurrent = idx === currentIndex;
                    return (
                      <div
                        key={`${item.id}-${idx}`}
                        className={`track-row now-queue-row ${isCurrent ? 'active' : ''}`}
                      >
                        <button
                          className="track-thumb-btn"
                          onClick={() => void playTrack(item, queue)}
                        >
                          {item.thumbnailUrl ? (
                            <img src={item.thumbnailUrl} alt={item.title} className="track-thumb" />
                          ) : (
                            <div className="track-thumb-fallback">
                              <Music2 size={16} />
                            </div>
                          )}
                        </button>
                        <div
                          className="track-meta"
                          onClick={() => void playTrack(item, queue)}
                        >
                          <div className="track-title">{item.title}</div>
                          <div className="track-artist">
                            {item.artist}
                            {isCurrent && (
                              <span className="now-playing-chip">Playing</span>
                            )}
                          </div>
                        </div>
                        <button
                          className="icon-btn"
                          onClick={() => removeFromQueue(item.id)}
                          title="Remove from queue"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )
            ) : isLoadingLyrics ? (
              <div className="now-empty-stage">
                <Loader2 size={26} className="spin" color="var(--accent)" />
                <p>Searching live lyrics...</p>
              </div>
            ) : !lyrics ? (
              <div className="now-empty-stage">
                <Mic2 size={28} color="rgba(255,255,255,0.42)" />
                <p>No lyrics found for this track yet.</p>
              </div>
            ) : (
              <div className="now-lyrics-container">
                {/* Floating Frosted Lyrics Toolbar */}
                <div className="now-lyrics-toolbar">
                  {lyrics.synced ? (
                    <div className="now-sync-controls">
                      <span className="now-sync-badge">
                        <span className="now-sync-dot" />
                        Synced
                      </span>
                      <button
                        className="now-mini-btn"
                        onClick={() =>
                          updateAppPrefs({
                            lyricsOffsetSeconds: Number(
                              ((appPrefs.lyricsOffsetSeconds || 0) - 0.5).toFixed(1)
                            ),
                          })
                        }
                        title="Show lyrics 0.5s earlier"
                      >
                        -0.5s
                      </button>
                      <span className="now-sync-offset">
                        {(appPrefs.lyricsOffsetSeconds || 0) >= 0 ? '+' : ''}
                        {(appPrefs.lyricsOffsetSeconds || 0).toFixed(1)}s
                      </span>
                      <button
                        className="now-mini-btn"
                        onClick={() =>
                          updateAppPrefs({
                            lyricsOffsetSeconds: Number(
                              ((appPrefs.lyricsOffsetSeconds || 0) + 0.5).toFixed(1)
                            ),
                          })
                        }
                        title="Show lyrics 0.5s later"
                      >
                        +0.5s
                      </button>
                      {(appPrefs.lyricsOffsetSeconds || 0) !== 0 && (
                        <button
                          className="now-mini-btn"
                          onClick={() => updateAppPrefs({ lyricsOffsetSeconds: 0 })}
                          title="Reset lyric sync offset"
                        >
                          <RotateCcw size={11} />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="now-unsynced-badge">Unsynced Lyrics</span>
                  )}

                  {backend.translateLyrics && (
                    <div className="now-translate-controls">
                      <div className="now-select-pill">
                        <Globe size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                        <select
                          value={appPrefs.lyricsTranslateTo}
                          onChange={(e) => updateAppPrefs({ lyricsTranslateTo: e.target.value })}
                          aria-label="Translate lyrics"
                        >
                          {TRANSLATE_LANGS.map((lang) => (
                            <option
                              key={lang.code}
                              value={lang.code}
                              style={{ background: '#111524', color: '#fff' }}
                            >
                              {lang.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        className={`now-mini-pill ${romanizeLyrics ? 'active' : ''}`}
                        onClick={() => setRomanizeLyrics((v) => !v)}
                        title="Transliterate lyrics into Latin / Roman script"
                      >
                        Romanize
                      </button>

                      {isTranslating && (
                        <Loader2 size={13} className="spin" color="var(--accent)" />
                      )}
                    </div>
                  )}
                </div>

                {/* Masked Scrolling Lyrics Stage */}
                <div className="now-lyrics-scroll">
                  {lyrics.synced ? (
                    <div className="now-lyrics-stack">
                      {lyrics.lines.map((line, i) => {
                        const isActive = i === activeLyricIndex;
                        const isPast = activeLyricIndex >= 0 && i < activeLyricIndex;
                        const translated = translatedLines?.[i];
                        return (
                          <button
                            key={`${line.timeSeconds}-${i}`}
                            ref={isActive ? activeLyricRef : undefined}
                            className={`lyric-line ${isActive ? 'active' : isPast ? 'past' : ''}`}
                            onClick={() =>
                              seekTo(
                                Math.max(0, line.timeSeconds - (appPrefs.lyricsOffsetSeconds || 0))
                              )
                            }
                          >
                            <div>{line.text}</div>
                            {translated && translated !== line.text && (
                              <div className="lyric-translation">{translated}</div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="now-plain-lyrics-stack">
                      {unsyncedLines.map((lineText, i) => {
                        const trimmed = lineText.trim();
                        if (!trimmed) {
                          return <div key={i} className="now-lyric-spacer" />;
                        }
                        const translated = translatedLines?.[i];
                        return (
                          <div key={i} className="now-plain-lyric-item">
                            <div className="now-plain-lyric-text">{lineText}</div>
                            {translated && translated !== lineText && (
                              <div className="lyric-translation plain">{translated}</div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
