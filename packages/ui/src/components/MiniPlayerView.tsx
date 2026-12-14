import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_CONFIG, formatTime, type Track } from '@player/core';
import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Minus,
  Music2,
  Pause,
  Pin,
  PinOff,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import sonexIconUrl from '../assets/sonex-icon.png';

interface MiniPlayerViewProps {
  onExpand: () => void;
}

type MiniDrawerTab = 'queue' | 'lyrics' | null;

const FX_LABELS: Record<string, string> = {
  slowed_reverb: 'Slowed + Reverb',
  eight_d: '8D Spatial',
  bass_boost: 'Bass Boost',
  custom: 'Custom EQ',
};

export function MiniPlayerView({ onExpand }: MiniPlayerViewProps) {
  const {
    backend,
    currentTrack,
    queue,
    currentIndex,
    isPlaying,
    isLoadingStream,
    currentTime,
    duration,
    volume,
    shuffle,
    repeat,
    effect,
    lyrics,
    isLoadingLyrics,
    togglePlayPause,
    playTrack,
    playNext,
    playPrevious,
    seekTo,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    toggleLike,
    isLiked,
    removeFromQueue,
  } = usePlayer();

  const [drawerTab, setDrawerTab] = useState<MiniDrawerTab>(null);
  const [pinnedOnTop, setPinnedOnTop] = useState(true);
  const [showRemaining, setShowRemaining] = useState(false);
  const [scrubPreview, setScrubPreview] = useState<number | null>(null);
  const lastVolRef = useRef(0.85);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const effectiveDuration = Math.max(duration || currentTrack?.durationSeconds || 0, 1);
  const displayTime = scrubPreview ?? currentTime;
  const progressPct = Math.min(100, Math.max(0, (displayTime / effectiveDuration) * 100));
  const liked = currentTrack ? isLiked(currentTrack.id) : false;

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    let active = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].timeSeconds <= currentTime + 0.25) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [currentTime, lyrics]);

  const activeLyricText =
    activeLyricIndex >= 0 ? lyrics?.lines[activeLyricIndex]?.text ?? '' : '';

  useEffect(() => {
    void backend.setMiniPlayerExpanded?.(drawerTab !== null);
  }, [backend, drawerTab]);

  useEffect(() => {
    return () => {
      void backend.setMiniPlayerExpanded?.(false);
    };
  }, [backend]);

  useEffect(() => {
    if (drawerTab === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, drawerTab]);

  useEffect(() => {
    if (volume > 0.01) lastVolRef.current = volume;
  }, [volume]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        if ((target as HTMLInputElement).type !== 'range') return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        void togglePlayPause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seekTo(Math.min(effectiveDuration, currentTime + 5));
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seekTo(Math.max(0, currentTime - 5));
      } else if (e.key === 'm' || e.key === 'M') {
        setVolume(volume > 0.01 ? 0 : lastVolRef.current || 0.85);
      } else if (e.key === 'Escape' && drawerTab !== null) {
        setDrawerTab(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentTime, drawerTab, effectiveDuration, seekTo, setVolume, togglePlayPause, volume]);

  const handleTogglePin = async () => {
    if (!backend.setMiniPlayerAlwaysOnTop) return;
    const next = await backend.setMiniPlayerAlwaysOnTop(!pinnedOnTop);
    setPinnedOnTop(next);
  };

  const toggleDrawer = (tab: Exclude<MiniDrawerTab, null>) => {
    setDrawerTab((prev) => (prev === tab ? null : tab));
  };

  const VolumeIcon = volume <= 0.01 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  const renderQueueItem = (track: Track, idx: number) => {
    const isCurrent = idx === currentIndex;
    return (
      <div
        key={`${track.id}-${idx}`}
        className={`mini-queue-row ${isCurrent ? 'active' : ''}`}
      >
        <button
          type="button"
          className="mini-queue-main"
          onClick={() => void playTrack(track, queue)}
        >
          {track.thumbnailUrl ? (
            <img src={track.thumbnailUrl} alt={track.title} className="mini-queue-thumb" />
          ) : (
            <div className="mini-queue-thumb mini-queue-thumb-empty">
              <Music2 size={13} color="var(--text-muted)" />
            </div>
          )}
          <div style={{ minWidth: 0, flex: 1, textAlign: 'left' }}>
            <div className="mini-queue-title">{track.title}</div>
            <div className="mini-queue-artist">{track.artist}</div>
          </div>
          {isCurrent && (
            <span className="mini-playing-bars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </button>
        {!isCurrent && (
          <button
            type="button"
            className="mini-icon-btn subtle"
            onClick={() => removeFromQueue(track.id)}
            title="Remove from queue"
          >
            <Trash2 size={12} />
          </button>
        )}
      </div>
    );
  };

  return (
    <div className={`mini-shell ${drawerTab ? 'is-expanded' : ''}`}>
      {currentTrack?.thumbnailUrl && (
        <div
          className="mini-backdrop"
          style={{ backgroundImage: `url(${currentTrack.thumbnailUrl})` }}
        />
      )}
      <div className="mini-backdrop-scrim" />

      {/* Top Floating Window Bar */}
      <header className="mini-topbar">
        <div className="mini-brand-group">
          <img src={sonexIconUrl} alt={APP_CONFIG.name} className="mini-brand-logo" draggable={false} />
          <span className="mini-brand-name">{APP_CONFIG.name}</span>
          {effect !== 'normal' && FX_LABELS[effect] && (
            <span className="mini-fx-pill">{FX_LABELS[effect]}</span>
          )}
        </div>

        <div className="mini-window-actions">
          {backend.setMiniPlayerAlwaysOnTop && (
            <button
              type="button"
              className={`mini-icon-btn ${pinnedOnTop ? 'is-active' : ''}`}
              onClick={() => void handleTogglePin()}
              title={pinnedOnTop ? 'Always on top: On (click to unpin)' : 'Always on top: Off (click to pin)'}
            >
              {pinnedOnTop ? <Pin size={13} /> : <PinOff size={13} />}
            </button>
          )}
          <button
            type="button"
            className={`mini-icon-btn ${drawerTab === 'queue' ? 'is-active' : ''}`}
            onClick={() => toggleDrawer('queue')}
            title="Playing Next Queue"
          >
            <ListMusic size={14} />
          </button>
          <button
            type="button"
            className={`mini-icon-btn ${drawerTab === 'lyrics' ? 'is-active' : ''}`}
            onClick={() => toggleDrawer('lyrics')}
            title="Lyrics"
          >
            <Mic2 size={13} />
          </button>
          <span className="mini-divider" />
          <button
            type="button"
            className="mini-icon-btn"
            onClick={onExpand}
            title="Return to full player"
          >
            <Maximize2 size={13} />
          </button>
          {backend.minimizeWindow && (
            <button
              type="button"
              className="mini-icon-btn"
              onClick={() => void backend.minimizeWindow?.()}
              title="Minimize"
            >
              <Minus size={13} />
            </button>
          )}
          {backend.closeWindow && (
            <button
              type="button"
              className="mini-icon-btn danger"
              onClick={() => void backend.closeWindow?.()}
              title="Close"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </header>

      {/* Main Song & Artwork Stage */}
      <div className="mini-stage">
        <button
          type="button"
          className={`mini-art-btn ${isPlaying ? 'is-playing' : ''}`}
          onClick={onExpand}
          title="Open full SoneX player"
        >
          {currentTrack?.thumbnailUrl ? (
            <img src={currentTrack.thumbnailUrl} alt={currentTrack.title} />
          ) : (
            <div className="mini-art-empty">
              <Music2 size={22} color="var(--text-muted)" />
            </div>
          )}
        </button>

        <div className="mini-meta">
          <div className="mini-title-row">
            <div className="mini-title" title={currentTrack?.title}>
              {currentTrack ? currentTrack.title : 'Nothing Playing'}
            </div>
            {currentTrack && (
              <button
                type="button"
                className={`mini-like-btn ${liked ? 'liked' : ''}`}
                onClick={() => toggleLike(currentTrack)}
                title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
              >
                <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
              </button>
            )}
          </div>
          <div className="mini-artist" title={currentTrack?.artist}>
            {currentTrack ? currentTrack.artist : `Select music in ${APP_CONFIG.name}`}
          </div>
          {activeLyricText ? (
            <button
              type="button"
              className="mini-lyric-preview"
              onClick={() => toggleDrawer('lyrics')}
              title="Open full lyrics"
            >
              {activeLyricText}
            </button>
          ) : currentTrack?.album ? (
            <div className="mini-album-sub">{currentTrack.album}</div>
          ) : null}
        </div>
      </div>

      {/* Scrub Bar */}
      <div className="mini-scrub-wrap">
        <span className="mini-time">{formatTime(displayTime)}</span>
        <input
          type="range"
          className="mini-scrub-range"
          aria-label="Seek track position"
          min={0}
          max={effectiveDuration}
          step={0.5}
          value={Math.min(displayTime, effectiveDuration)}
          disabled={!currentTrack}
          style={{ '--progress-pct': `${progressPct}%` } as React.CSSProperties}
          onChange={(e) => {
            const val = Number(e.target.value);
            setScrubPreview(val);
            seekTo(val);
          }}
          onMouseUp={() => setScrubPreview(null)}
          onTouchEnd={() => setScrubPreview(null)}
          onBlur={() => setScrubPreview(null)}
        />
        <button
          type="button"
          className="mini-time-btn"
          onClick={() => setShowRemaining((v) => !v)}
          title="Toggle remaining / total duration"
        >
          {showRemaining && duration > 0
            ? `-${formatTime(Math.max(0, duration - displayTime))}`
            : formatTime(duration || currentTrack?.durationSeconds || 0)}
        </button>
      </div>

      {/* Compact Transport & Volume */}
      <div className="mini-controls-row">
        <div className="mini-controls-side left">
          <button
            type="button"
            className={`mini-icon-btn ${shuffle ? 'is-active' : ''}`}
            onClick={toggleShuffle}
            title="Shuffle"
          >
            <Shuffle size={13} />
          </button>
          <button
            type="button"
            className={`mini-icon-btn ${repeat !== 'off' ? 'is-active' : ''}`}
            onClick={cycleRepeat}
            title={
              repeat === 'one'
                ? 'Repeat One'
                : repeat === 'all'
                  ? 'Repeat All'
                  : 'Repeat Off'
            }
          >
            {repeat === 'one' ? <Repeat1 size={13} /> : <Repeat size={13} />}
          </button>
        </div>

        <div className="mini-controls-center">
          <button
            type="button"
            className="mini-transport-btn"
            onClick={() => void playPrevious()}
            disabled={!currentTrack}
            title="Previous"
          >
            <SkipBack size={16} fill="currentColor" />
          </button>
          <button
            type="button"
            className="mini-play-btn"
            onClick={() => void togglePlayPause()}
            disabled={!currentTrack && queue.length === 0}
            title={isPlaying ? 'Pause' : 'Play'}
          >
            {isLoadingStream ? (
              <Loader2 size={16} className="spin" />
            ) : isPlaying ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" style={{ marginLeft: 1 }} />
            )}
          </button>
          <button
            type="button"
            className="mini-transport-btn"
            onClick={() => void playNext()}
            disabled={!currentTrack}
            title="Next"
          >
            <SkipForward size={16} fill="currentColor" />
          </button>
        </div>

        <div className="mini-controls-side right">
          <button
            type="button"
            className="mini-icon-btn"
            onClick={() => setVolume(volume > 0.01 ? 0 : lastVolRef.current || 0.85)}
            title={volume <= 0.01 ? 'Unmute' : 'Mute'}
          >
            <VolumeIcon size={14} />
          </button>
          <input
            type="range"
            className="mini-vol-range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            style={{ '--vol-pct': `${Math.round(volume * 100)}%` } as React.CSSProperties}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
        </div>
      </div>

      {/* Expandable Queue / Lyrics Drawer */}
      {drawerTab && (
        <div className="mini-drawer">
          <div className="mini-drawer-head">
            <span>
              {drawerTab === 'queue'
                ? `Playing Next (${queue.length})`
                : lyrics?.synced
                  ? 'Synced Lyrics'
                  : 'Lyrics'}
            </span>
            <button
              type="button"
              className="mini-drawer-close"
              onClick={() => setDrawerTab(null)}
            >
              Hide
            </button>
          </div>

          <div className="mini-drawer-scroll">
            {drawerTab === 'queue' ? (
              queue.length === 0 ? (
                <div className="mini-drawer-empty">Your queue is empty.</div>
              ) : (
                queue.map((track, idx) => renderQueueItem(track, idx))
              )
            ) : isLoadingLyrics ? (
              <div className="mini-drawer-empty">
                <Loader2 size={16} className="spin" /> Loading lyrics...
              </div>
            ) : lyrics?.lines && lyrics.lines.length > 0 ? (
              <div className="mini-lyrics-list">
                {lyrics.lines.map((line, i) => {
                  const isActive = i === activeLyricIndex;
                  const canSeek = lyrics.synced && line.timeSeconds >= 0;
                  return (
                    <button
                      key={`${i}-${line.timeSeconds}`}
                      ref={isActive ? activeLyricRef : undefined}
                      type="button"
                      disabled={!canSeek}
                      className={`mini-lyric-line ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        if (canSeek) seekTo(line.timeSeconds);
                      }}
                    >
                      {line.text}
                    </button>
                  );
                })}
              </div>
            ) : lyrics?.plainText ? (
              <div className="mini-lyrics-plain">{lyrics.plainText}</div>
            ) : (
              <div className="mini-drawer-empty">No lyrics found for this track.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
