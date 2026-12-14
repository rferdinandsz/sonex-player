import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { formatTime } from '@player/core';
import {
  CheckCircle2,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Moon,
  Music2,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';

export function PlayerBar({
  onExpand,
  onToggleLyricsPanel,
  onToggleQueuePanel,
  activeSidePanel,
  onToggleMini,
}: {
  onExpand: () => void;
  onToggleLyricsPanel: () => void;
  onToggleQueuePanel: () => void;
  activeSidePanel: 'queue' | 'lyrics' | null;
  onToggleMini?: () => void;
}) {
  const {
    backend,
    currentUser,
    requireAuth,
    currentTrack,
    isPlaying,
    isLoadingStream,
    streamError,
    isCurrentTrackOffline,
    currentTime,
    duration,
    volume,
    shuffle,
    repeat,
    sleepTimer,
    setSleepTimerMinutes,
    setSleepTimerEndOfTrack,
    clearSleepTimer,
    togglePlayPause,
    playNext,
    playPrevious,
    seekTo,
    setVolume,
    toggleShuffle,
    cycleRepeat,
    toggleLike,
    isLiked,
    isDownloaded,
    downloadProgress,
    downloadTrack,
    removeDownload,
    showToast,
  } = usePlayer();

  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const sleepRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sleepMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (sleepRef.current && !sleepRef.current.contains(e.target as Node)) {
        setSleepMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [sleepMenuOpen]);

  if (!currentTrack) {
    return (
      <footer className="player-bar">
        <div className="player-now" style={{ cursor: 'default' }}>
          <div
            className="player-thumb"
            style={{ display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}
          >
            <Music2 size={20} />
          </div>
          <div>
            <div className="track-title">Nothing Playing</div>
            <div className="track-artist">
              {currentUser
                ? 'Pick a song or press Ctrl+K to search'
                : 'Pick a featured track on Home or sign in'}
            </div>
          </div>
        </div>
        <div className="player-center" />
        <div className="player-right">
          <button
            className={`icon-btn ${activeSidePanel === 'queue' ? 'active' : ''}`}
            onClick={onToggleQueuePanel}
            title="Queue Panel"
          >
            <ListMusic size={16} />
          </button>
        </div>
      </footer>
    );
  }

  const liked = isLiked(currentTrack.id);
  const downloaded = isDownloaded(currentTrack.id);
  const dlProgress = downloadProgress[currentTrack.id];
  const isDownloading =
    dlProgress?.status === 'downloading' || dlProgress?.status === 'converting';
  const progressPct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const volumePct = Math.round(volume * 100);

  return (
    <footer className="player-bar">
      <div className="player-now" onClick={onExpand}>
        {currentTrack.thumbnailUrl ? (
          <img className="player-thumb" src={currentTrack.thumbnailUrl} alt={currentTrack.title} />
        ) : (
          <div
            className="player-thumb"
            style={{ display: 'grid', placeItems: 'center', color: 'var(--text-muted)' }}
          >
            <Music2 size={20} />
          </div>
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <span className="track-title">{currentTrack.title}</span>
            {!streamError && currentTrack.source === 'local' && (
              <span className="player-badge">Local</span>
            )}
            {!streamError && currentTrack.source !== 'local' && isCurrentTrackOffline && (
              <span className="player-badge">MP3</span>
            )}
          </div>
          <div className="track-artist" style={streamError ? { color: '#fca5a5' } : undefined}>
            {streamError ?? currentTrack.artist}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            className={`icon-btn ${liked ? 'active' : ''}`}
            onClick={(e) => {
              e.stopPropagation();
              toggleLike(currentTrack);
            }}
            title={liked ? 'Remove from Liked Songs (L)' : 'Like (L)'}
          >
            <Heart size={16} fill={liked ? 'currentColor' : 'none'} />
          </button>

          {backend.downloadTrack && currentTrack.source !== 'local' && (
            <button
              className={`icon-btn ${downloaded ? 'active' : ''}`}
              disabled={isDownloading}
              onClick={(e) => {
                e.stopPropagation();
                if (downloaded) {
                  void removeDownload(currentTrack.id);
                  showToast('Removed offline MP3', 'info');
                } else {
                  showToast(`Downloading "${currentTrack.title}" as MP3...`, 'info');
                  void downloadTrack(currentTrack);
                }
              }}
              title={
                dlProgress?.status === 'converting'
                  ? 'Converting to MP3...'
                  : isDownloading
                    ? `Downloading ${Math.round((dlProgress?.progress ?? 0) * 100)}%`
                    : downloaded
                      ? 'Downloaded MP3 (click to remove)'
                      : 'Download as MP3'
              }
            >
              {dlProgress?.status === 'converting' ? (
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-bright)' }}>
                  MP3
                </span>
              ) : isDownloading ? (
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-bright)' }}>
                  {Math.round((dlProgress?.progress ?? 0) * 100)}%
                </span>
              ) : downloaded ? (
                <CheckCircle2 size={15} color="var(--mint)" />
              ) : (
                <Download size={15} />
              )}
            </button>
          )}
        </div>
      </div>

      <div className="player-center">
        <div className="transport-row">
          <button
            className={`icon-btn ${shuffle ? 'active' : ''}`}
            onClick={toggleShuffle}
            title="Shuffle (S)"
          >
            <Shuffle size={15} />
          </button>
          <button className="icon-btn" onClick={() => void playPrevious()} title="Previous (Shift+←)">
            <SkipBack size={17} fill="currentColor" />
          </button>
          <button
            className="play-main-btn"
            onClick={() => void togglePlayPause()}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
          >
            {isLoadingStream ? (
              <Loader2 size={17} />
            ) : isPlaying ? (
              <Pause size={17} fill="currentColor" />
            ) : (
              <Play size={17} fill="currentColor" style={{ marginLeft: 1 }} />
            )}
          </button>
          <button className="icon-btn" onClick={() => void playNext()} title="Next (Shift+→)">
            <SkipForward size={17} fill="currentColor" />
          </button>
          <button
            className={`icon-btn ${repeat !== 'off' ? 'active' : ''}`}
            onClick={cycleRepeat}
            title={`Repeat: ${repeat} (R)`}
          >
            {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
          </button>
        </div>

        <div className="progress-row">
          <span className="duration-text">{formatTime(currentTime)}</span>
          <input
            type="range"
            className="range-slider"
            min={0}
            max={duration || 100}
            step={0.5}
            value={Math.min(currentTime, duration || 100)}
            onChange={(e) => seekTo(Number(e.target.value))}
            style={{ '--slider-pct': `${progressPct}%` } as React.CSSProperties}
          />
          <span className="duration-text" style={{ textAlign: 'left' }}>
            {formatTime(duration)}
          </span>
        </div>
      </div>

      <div className="player-right">
        <div ref={sleepRef} style={{ position: 'relative' }}>
          <button
            className={`icon-btn ${sleepTimer.mode !== 'off' ? 'active' : ''}`}
            style={
              sleepTimer.mode !== 'off'
                ? { width: 'auto', padding: '0 8px', gap: 5, fontSize: 11, fontWeight: 700 }
                : undefined
            }
            onClick={() => {
              if (!requireAuth('Sleep Timer')) return;
              setSleepMenuOpen((v) => !v);
            }}
            title="Sleep Timer"
          >
            <Moon size={15} />
            {sleepTimer.mode === 'minutes' && (
              <span>{formatTime(sleepTimer.remainingSeconds)}</span>
            )}
            {sleepTimer.mode === 'end_of_track' && <span>End</span>}
          </button>

          {sleepMenuOpen && (
            <div className="sleep-popover">
              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', padding: '5px 10px' }}>
                Sleep Timer
              </div>
              <button
                className="nav-btn"
                onClick={() => {
                  clearSleepTimer();
                  setSleepMenuOpen(false);
                }}
              >
                Off
              </button>
              {[15, 30, 45, 60].map((m) => (
                <button
                  key={m}
                  className="nav-btn"
                  onClick={() => {
                    setSleepTimerMinutes(m);
                    setSleepMenuOpen(false);
                  }}
                >
                  {m} minutes
                </button>
              ))}
              <button
                className="nav-btn"
                onClick={() => {
                  setSleepTimerEndOfTrack();
                  setSleepMenuOpen(false);
                }}
              >
                End of current track
              </button>
            </div>
          )}
        </div>

        <button
          className={`icon-btn ${activeSidePanel === 'lyrics' ? 'active' : ''}`}
          onClick={onToggleLyricsPanel}
          title="Lyrics Panel"
        >
          <Mic2 size={16} />
        </button>
        <button
          className={`icon-btn ${activeSidePanel === 'queue' ? 'active' : ''}`}
          onClick={onToggleQueuePanel}
          title="Queue Panel"
        >
          <ListMusic size={16} />
        </button>
        {backend.toggleMiniPlayer && onToggleMini && (
          <button className="icon-btn" onClick={onToggleMini} title="Mini-Player Mode">
            <PictureInPicture2 size={15} />
          </button>
        )}
        <button className="icon-btn" onClick={onExpand} title="Fullscreen Now Playing">
          <Maximize2 size={15} />
        </button>
        <button
          className="icon-btn"
          onClick={() => setVolume(volume > 0 ? 0 : 0.9)}
          title={volume === 0 ? 'Unmute (M)' : 'Mute (M)'}
        >
          {volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <input
          type="range"
          className="range-slider volume-slider"
          style={{ maxWidth: 86, '--slider-pct': `${volumePct}%` } as React.CSSProperties}
          min={0}
          max={1}
          step={0.02}
          value={volume}
          onChange={(e) => setVolume(Number(e.target.value))}
        />
      </div>
    </footer>
  );
}
