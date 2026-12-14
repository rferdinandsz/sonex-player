import React, { useEffect, useRef, useState } from 'react';
import { formatTime, type Track } from '@player/core';
import {
  CheckCircle2,
  Download,
  Heart,
  ListEnd,
  ListPlus,
  Music2,
  Pause,
  Play,
  Plus,
  Scissors,
  Tag,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';

interface TrackRowProps {
  track: Track;
  queue?: Track[];
  index?: number;
  showAlbumColumn?: boolean;
  onPlay?: (track: Track) => void;
  onOpenArtist?: (artistId: string, artistName: string) => void;
  onOpenAlbum?: (albumId: string, albumTitle: string) => void;
  onOpenTools?: (track: Track, mode: 'export' | 'tags') => void;
  extraAction?: React.ReactNode;
}

export function TrackRow({
  track,
  queue,
  index,
  showAlbumColumn = false,
  onPlay,
  onOpenArtist,
  onOpenAlbum,
  onOpenTools,
  extraAction,
}: TrackRowProps) {
  const {
    backend,
    requireAuth,
    currentTrack,
    isPlaying,
    playTrack,
    togglePlayPause,
    toggleLike,
    isLiked,
    isDownloaded,
    downloadProgress,
    downloadTrack,
    removeDownload,
    addToQueue,
    playlists,
    addTrackToPlaylist,
    createPlaylist,
    showToast,
  } = usePlayer();

  const [showPlaylistMenu, setShowPlaylistMenu] = useState(false);
  const [newPlaylistInput, setNewPlaylistInput] = useState('');
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showPlaylistMenu && !contextMenu) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showPlaylistMenu && rowRef.current && !rowRef.current.contains(target)) {
        setShowPlaylistMenu(false);
      }
      if (contextMenu && contextMenuRef.current && !contextMenuRef.current.contains(target)) {
        setContextMenu(null);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPlaylistMenu(false);
        setContextMenu(null);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [showPlaylistMenu, contextMenu]);

  const isCurrent = currentTrack?.id === track.id;
  const liked = isLiked(track.id);
  const downloaded = isDownloaded(track.id);
  const progress = downloadProgress[track.id];
  const isDownloading =
    progress?.status === 'downloading' || progress?.status === 'converting';

  const handlePlay = () => {
    if (onPlay) {
      onPlay(track);
      return;
    }
    if (isCurrent) {
      void togglePlayPause();
    } else {
      void playTrack(track, queue);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const menuWidth = 225;
    const menuHeight = 300;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
    setShowPlaylistMenu(false);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y) });
  };

  const hasIndex = typeof index === 'number';
  const rowClasses = [
    'track-row',
    isCurrent ? 'active' : '',
    hasIndex ? 'with-index' : '',
    showAlbumColumn ? 'with-album' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={rowRef} className={rowClasses} onContextMenu={handleContextMenu}>
      {hasIndex && (
        <div className="track-index-cell">
          {isCurrent ? (
            <span className={`eq-bars ${isPlaying ? 'playing' : 'paused'}`} aria-label="Playing">
              <span />
              <span />
              <span />
            </span>
          ) : (
            <span>{index + 1}</span>
          )}
        </div>
      )}

      <button
        className="track-thumb-btn"
        onClick={handlePlay}
        title={isCurrent && isPlaying ? 'Pause' : 'Play track'}
      >
        {track.thumbnailUrl ? (
          <img src={track.thumbnailUrl} alt={track.title} loading="lazy" />
        ) : (
          <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
            <Music2 size={17} color="var(--text-muted)" />
          </div>
        )}
        <span className="track-thumb-overlay">
          {isCurrent && isPlaying ? (
            <Pause size={15} fill="currentColor" />
          ) : (
            <Play size={15} fill="currentColor" style={{ marginLeft: 1 }} />
          )}
        </span>
      </button>

      <div className="track-meta" onClick={handlePlay}>
        <div className="track-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {track.title}
          </span>
          {track.source === 'soundcloud' && (
            <span className="source-badge sc" title="SoundCloud">SC</span>
          )}
          {track.source === 'spotify' && (
            <span className="source-badge sp" title="Spotify">SP</span>
          )}
        </div>
        <div className="track-artist">
          {onOpenArtist && track.artistId ? (
            <span
              className="inline-link"
              onClick={(e) => {
                e.stopPropagation();
                onOpenArtist(track.artistId!, track.artist);
              }}
            >
              {track.artist}
            </span>
          ) : (
            track.artist
          )}
          {!showAlbumColumn && track.album ? ` • ${track.album}` : ''}
        </div>
      </div>

      {showAlbumColumn && (
        <div
          className="track-album-col"
          onClick={() => {
            if (onOpenAlbum && track.albumId) {
              onOpenAlbum(track.albumId, track.album || track.title);
            } else {
              handlePlay();
            }
          }}
        >
          {onOpenAlbum && track.albumId ? (
            <span className="inline-link">{track.album || track.title}</span>
          ) : (
            track.album || track.title
          )}
        </div>
      )}

      <div className="track-actions">
        <div
          className={`track-actions-hover ${isDownloading || extraAction ? 'always-show' : ''}`}
        >
          {(backend.downloadTrack || backend.downloadTrackWithFormat) && track.source !== 'local' && (
            <button
              className={`icon-btn ${downloaded ? 'active' : ''}`}
              disabled={isDownloading}
              onClick={() => {
                if (downloaded) {
                  void removeDownload(track.id);
                  showToast('Removed offline file', 'info');
                } else {
                  void downloadTrack(track);
                }
              }}
              title={
                progress?.status === 'converting'
                  ? 'Converting...'
                  : isDownloading
                    ? `Downloading ${Math.round((progress?.progress ?? 0) * 100)}%`
                    : downloaded
                      ? 'Downloaded offline (click to remove)'
                      : 'Download offline'
              }
            >
              {progress?.status === 'converting' ? (
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-bright)' }}>
                  FX
                </span>
              ) : isDownloading ? (
                <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--accent-bright)' }}>
                  {Math.round((progress?.progress ?? 0) * 100)}%
                </span>
              ) : downloaded ? (
                <CheckCircle2 size={15} color="var(--mint)" />
              ) : (
                <Download size={15} />
              )}
            </button>
          )}

          <button
            className={`icon-btn ${liked ? 'active' : ''}`}
            onClick={() => toggleLike(track)}
            title={liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          >
            <Heart size={15} fill={liked ? 'currentColor' : 'none'} />
          </button>

          <button
            className="icon-btn"
            onClick={() => addToQueue(track, true)}
            title="Play Next"
          >
            <ListPlus size={15} />
          </button>

          <button
            className="icon-btn"
            onClick={() => {
              if (!requireAuth('Playlists')) return;
              setShowPlaylistMenu((v) => !v);
            }}
            title="Add to Playlist"
          >
            <Plus size={15} />
          </button>

          {extraAction}
        </div>

        <span className="duration-text">
          {track.durationLabel ?? (track.durationSeconds ? formatTime(track.durationSeconds) : '--:--')}
        </span>
      </div>

      {showPlaylistMenu && (
        <div className="popover-menu">
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', padding: '5px 10px' }}>
            Add to Playlist
          </div>
          {playlists.map((pl) => (
            <button
              key={pl.id}
              className="nav-btn"
              style={{ padding: '7px 10px', fontSize: 13 }}
              onClick={() => {
                addTrackToPlaylist(pl.id, track);
                showToast(`Added to "${pl.name}"`, 'success');
                setShowPlaylistMenu(false);
              }}
            >
              {pl.name}
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = newPlaylistInput.trim() || `${track.artist} Mix`;
              createPlaylist(name, track);
              showToast(`Created playlist "${name}"`, 'success');
              setNewPlaylistInput('');
              setShowPlaylistMenu(false);
            }}
            style={{
              display: 'flex',
              gap: 6,
              padding: '6px 6px 4px',
              borderTop: '1px solid var(--border-hairline)',
              marginTop: 4,
            }}
          >
            <input
              className="apple-input"
              placeholder="New playlist..."
              value={newPlaylistInput}
              onChange={(e) => setNewPlaylistInput(e.target.value)}
              style={{ height: 30, fontSize: 12, padding: '0 9px', borderRadius: 7 }}
            />
            <button
              type="submit"
              className="primary-btn"
              style={{ padding: '0 10px', height: 30, fontSize: 12, borderRadius: 7 }}
            >
              Add
            </button>
          </form>
        </div>
      )}

      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="context-menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
        >
          <button
            className="nav-btn"
            onClick={() => {
              handlePlay();
              setContextMenu(null);
            }}
          >
            {isCurrent && isPlaying ? <Pause size={14} /> : <Play size={14} />}
            {isCurrent && isPlaying ? 'Pause' : 'Play Now'}
          </button>
          <button
            className="nav-btn"
            onClick={() => {
              addToQueue(track, true);
              setContextMenu(null);
            }}
          >
            <ListPlus size={14} />
            Play Next
          </button>
          <button
            className="nav-btn"
            onClick={() => {
              addToQueue(track, false);
              setContextMenu(null);
            }}
          >
            <ListEnd size={14} />
            Add to Queue
          </button>
          <button
            className="nav-btn"
            onClick={() => {
              toggleLike(track);
              setContextMenu(null);
            }}
          >
            <Heart size={14} fill={liked ? 'currentColor' : 'none'} />
            {liked ? 'Remove from Liked' : 'Save to Liked Songs'}
          </button>
          {(backend.downloadTrack || backend.downloadTrackWithFormat) && track.source !== 'local' && (
            <button
              className="nav-btn"
              disabled={isDownloading}
              onClick={() => {
                if (downloaded) {
                  void removeDownload(track.id);
                  showToast('Removed offline file', 'info');
                } else {
                  void downloadTrack(track);
                }
                setContextMenu(null);
              }}
            >
              <Download size={14} />
              {downloaded ? 'Remove Offline File' : 'Download Offline'}
            </button>
          )}
          {onOpenTools && (
            <button
              className="nav-btn"
              onClick={() => {
                setContextMenu(null);
                if (!requireAuth('Audio Studio Tools')) return;
                onOpenTools(track, 'export');
              }}
            >
              <Scissors size={14} />
              Trim &amp; Export with FX
            </button>
          )}
          {onOpenTools && track.source === 'local' && backend.editLocalTrackTags && (
            <button
              className="nav-btn"
              onClick={() => {
                setContextMenu(null);
                if (!requireAuth('Audio Tag Editor')) return;
                onOpenTools(track, 'tags');
              }}
            >
              <Tag size={14} />
              Edit Tags &amp; Cover
            </button>
          )}
          <button
            className="nav-btn"
            onClick={() => {
              setContextMenu(null);
              if (!requireAuth('Playlists')) return;
              setShowPlaylistMenu(true);
            }}
          >
            <Plus size={14} />
            Add to Playlist...
          </button>
        </div>
      )}
    </div>
  );
}
