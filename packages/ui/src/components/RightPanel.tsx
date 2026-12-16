import { useEffect, useMemo, useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ListMusic,
  Maximize2,
  Mic2,
  Music2,
  Trash2,
  X,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { AudioVisualizer } from './AudioVisualizer.js';

export function RightPanel({
  tab,
  closing = false,
  onChangeTab,
  onExpandFullscreen,
  onClose,
}: {
  tab: 'queue' | 'lyrics';
  closing?: boolean;
  onChangeTab: (tab: 'queue' | 'lyrics') => void;
  onExpandFullscreen: () => void;
  onClose: () => void;
}) {
  const {
    currentTrack,
    queue,
    currentIndex,
    currentTime,
    lyrics,
    isLoadingLyrics,
    appPrefs,
    playTrack,
    removeFromQueue,
    reorderQueue,
    clearUpcomingQueue,
    seekTo,
  } = usePlayer();

  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  const activeLyricIndex = useMemo(() => {
    if (!lyrics?.synced || lyrics.lines.length === 0) return -1;
    const effectiveTime = currentTime + (appPrefs.lyricsOffsetSeconds || 0);
    let active = -1;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].timeSeconds <= effectiveTime + 0.25) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }, [appPrefs.lyricsOffsetSeconds, currentTime, lyrics]);

  useEffect(() => {
    if (tab === 'lyrics' && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLyricIndex, tab]);

  const upcomingCount = Math.max(0, queue.length - currentIndex - 1);

  return (
    <aside className={`right-drawer ${closing ? 'closing' : ''}`}>
      <div className="right-drawer-header">
        <div className="segmented-control">
          <button
            className={`segmented-btn ${tab === 'queue' ? 'active' : ''}`}
            style={{ padding: '5px 12px', fontSize: 12 }}
            onClick={() => onChangeTab('queue')}
          >
            <ListMusic size={12} style={{ marginRight: 5, verticalAlign: '-1px' }} />
            Queue ({queue.length})
          </button>
          <button
            className={`segmented-btn ${tab === 'lyrics' ? 'active' : ''}`}
            style={{ padding: '5px 12px', fontSize: 12 }}
            onClick={() => onChangeTab('lyrics')}
          >
            <Mic2 size={12} style={{ marginRight: 5, verticalAlign: '-1px' }} />
            Lyrics
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {currentTrack && (
            <button
              className="icon-btn"
              onClick={onExpandFullscreen}
              title="Open Fullscreen Now Playing"
            >
              <Maximize2 size={14} />
            </button>
          )}
          <button className="icon-btn" onClick={onClose} title="Close panel">
            <X size={15} />
          </button>
        </div>
      </div>

      {currentTrack && (
        <div className="right-now-card">
          {currentTrack.thumbnailUrl ? (
            <img
              src={currentTrack.thumbnailUrl}
              alt={currentTrack.title}
              style={{
                width: 56,
                height: 56,
                borderRadius: 10,
                objectFit: 'cover',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 10,
                background: 'rgba(255,255,255,0.06)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Music2 size={22} color="var(--text-muted)" />
            </div>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.07em',
                color: 'var(--accent)',
              }}
            >
              Now Playing
            </div>
            <div className="track-title" style={{ marginTop: 2 }}>
              {currentTrack.title}
            </div>
            <div className="track-artist">{currentTrack.artist}</div>
          </div>
          <div style={{ width: '100%' }}>
            <AudioVisualizer height={26} />
          </div>
        </div>
      )}

      <div className="right-drawer-body">
        <div key={tab} className="panel-tab-pane">
          {tab === 'queue' ? (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 10,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                Up Next ({upcomingCount})
              </span>
              {upcomingCount > 0 && (
                <button
                  style={{ fontSize: 11.5, color: 'var(--accent-bright)', fontWeight: 600 }}
                  onClick={clearUpcomingQueue}
                >
                  Clear Upcoming
                </button>
              )}
            </div>

            {queue.length === 0 ? (
              <div className="empty-state" style={{ padding: '26px 14px', fontSize: 13 }}>
                Your queue is empty. Play or queue any track to see it here.
              </div>
            ) : (
              <div className="track-list">
                {queue.map((item, idx) => (
                  <div
                    key={`${item.id}-${idx}`}
                    className={`right-queue-row ${idx === currentIndex ? 'active' : ''}`}
                  >
                    <button
                      className="track-thumb-btn"
                      style={{ width: 38, height: 38 }}
                      onClick={() => void playTrack(item, queue)}
                    >
                      {item.thumbnailUrl ? (
                        <img src={item.thumbnailUrl} alt={item.title} />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                          <Music2 size={14} color="var(--text-muted)" />
                        </div>
                      )}
                    </button>
                    <div
                      className="track-meta"
                      onClick={() => void playTrack(item, queue)}
                    >
                      <div className="track-title" style={{ fontSize: 13 }}>
                        {item.title}
                      </div>
                      <div className="track-artist" style={{ fontSize: 11.5 }}>
                        {item.artist}
                      </div>
                    </div>
                    <div className="right-queue-actions">
                      {idx > 0 && (
                        <button
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          onClick={() => reorderQueue(idx, idx - 1)}
                          title="Move up"
                        >
                          <ArrowUp size={12} />
                        </button>
                      )}
                      {idx < queue.length - 1 && (
                        <button
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          onClick={() => reorderQueue(idx, idx + 1)}
                          title="Move down"
                        >
                          <ArrowDown size={12} />
                        </button>
                      )}
                      <button
                        className="icon-btn"
                        style={{ width: 24, height: 24 }}
                        onClick={() => removeFromQueue(item.id)}
                        title="Remove"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : !currentTrack ? (
          <div className="empty-state" style={{ padding: '28px 14px', fontSize: 13 }}>
            Play a song to view synced lyrics.
          </div>
        ) : isLoadingLyrics ? (
          <div className="empty-state" style={{ padding: '28px 14px', fontSize: 13 }}>
            Loading synced lyrics...
          </div>
        ) : !lyrics ? (
          <div className="empty-state" style={{ padding: '28px 14px', fontSize: 13 }}>
            No lyrics available for this song.
          </div>
        ) : lyrics.synced ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {lyrics.lines.map((line, i) => {
              const isActive = i === activeLyricIndex;
              const isPast = activeLyricIndex >= 0 && i < activeLyricIndex;
              return (
                <button
                  key={`${line.timeSeconds}-${i}`}
                  ref={isActive ? activeLyricRef : undefined}
                  className={`lyric-line ${isActive ? 'active' : isPast ? 'past' : ''}`}
                  style={{ fontSize: isActive ? 17 : 14.5, padding: '6px 8px' }}
                  onClick={() => seekTo(line.timeSeconds)}
                >
                  {line.text}
                </button>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              whiteSpace: 'pre-wrap',
              lineHeight: 1.65,
              fontSize: 13.5,
              color: 'var(--text-secondary)',
            }}
          >
            {lyrics.plainText}
          </div>
        )}
        </div>
      </div>
    </aside>
  );
}
