import { useEffect, useRef, useState } from 'react';
import { formatBytes, type Playlist, type RemotePlaylistDetail, type Track } from '@player/core';
import {
  ArrowLeft,
  Download,
  FolderOpen,
  FolderPlus,
  HardDrive,
  HardDriveDownload,
  Heart,
  ListMusic,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

export type LibrarySectionFilter = 'all' | 'playlists' | 'local' | 'downloads' | 'liked';

interface LibraryViewProps {
  selectedRemotePlaylist: RemotePlaylistDetail | null;
  isLoadingRemotePlaylist: boolean;
  onClearRemotePlaylist: () => void;
  sectionFilter?: LibrarySectionFilter;
  onChangeSectionFilter?: (filter: LibrarySectionFilter) => void;
  selectedPlaylistId?: string | null;
  onSelectPlaylistId?: (playlistId: string | null) => void;
  onOpenArtist?: (artistId: string, artistName?: string) => void;
  onOpenAlbum?: (albumId: string, albumTitle?: string) => void;
  onOpenTools?: (track: Track, mode: 'export' | 'tags') => void;
}

export function LibraryView({
  selectedRemotePlaylist,
  isLoadingRemotePlaylist,
  onClearRemotePlaylist,
  sectionFilter = 'all',
  onChangeSectionFilter,
  selectedPlaylistId = null,
  onSelectPlaylistId,
  onOpenArtist,
  onOpenAlbum,
  onOpenTools,
}: LibraryViewProps) {
  const {
    backend,
    likedTracks,
    recentTracks,
    playlists,
    downloads,
    localFolders,
    localTracks,
    isScanningLocal,
    playTrack,
    downloadMany,
    openDownloadsFolder,
    addLocalFolder,
    rescanLocalFolders,
    removeLocalFolder,
    importLocalFiles,
    removeLocalTrack,
    createPlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
  } = usePlayer();

  const [internalPlaylistId, setInternalPlaylistId] = useState<string | null>(selectedPlaylistId);
  const [internalFilter, setInternalFilter] = useState<LibrarySectionFilter>(sectionFilter);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [localFilter, setLocalFilter] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setInternalFilter(sectionFilter);
  }, [sectionFilter]);

  useEffect(() => {
    setInternalPlaylistId(selectedPlaylistId);
  }, [selectedPlaylistId]);

  const setFilter = (next: LibrarySectionFilter) => {
    setInternalFilter(next);
    onChangeSectionFilter?.(next);
  };

  const setPlaylistId = (id: string | null) => {
    setInternalPlaylistId(id);
    onSelectPlaylistId?.(id);
  };

  if (isLoadingRemotePlaylist) {
    return <div className="empty-state">Loading playlist tracks...</div>;
  }

  if (selectedRemotePlaylist) {
    return (
      <div>
        <button className="secondary-btn" onClick={onClearRemotePlaylist} style={{ marginBottom: 18 }}>
          <ArrowLeft size={14} />
          Back
        </button>

        <div
          className="glass-panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 22,
            marginBottom: 24,
            flexWrap: 'wrap',
          }}
        >
          {selectedRemotePlaylist.thumbnailUrl && (
            <img
              src={selectedRemotePlaylist.thumbnailUrl}
              alt={selectedRemotePlaylist.title}
              style={{
                width: 132,
                height: 132,
                borderRadius: 14,
                objectFit: 'cover',
                boxShadow: '0 14px 36px rgba(0,0,0,0.5)',
              }}
            />
          )}
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--accent)' }}>
              Playlist
            </div>
            <h1 className="page-title" style={{ marginTop: 4 }}>
              {selectedRemotePlaylist.title}
            </h1>
            {selectedRemotePlaylist.subtitle && (
              <div className="page-subtitle">{selectedRemotePlaylist.subtitle}</div>
            )}
            <div style={{ marginTop: 14, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                className="primary-btn"
                disabled={selectedRemotePlaylist.tracks.length === 0}
                onClick={() => {
                  const first = selectedRemotePlaylist.tracks[0];
                  if (first) void playTrack(first, selectedRemotePlaylist.tracks);
                }}
              >
                <Play size={15} fill="currentColor" />
                Play ({selectedRemotePlaylist.tracks.length})
              </button>
              {backend.downloadTrack && selectedRemotePlaylist.tracks.length > 0 && (
                <button
                  className="secondary-btn"
                  onClick={() => void downloadMany(selectedRemotePlaylist.tracks)}
                >
                  <Download size={14} />
                  Download All MP3s
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="track-list">
          {selectedRemotePlaylist.tracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              queue={selectedRemotePlaylist.tracks}
              index={idx}
              showAlbumColumn
              onOpenArtist={onOpenArtist}
              onOpenAlbum={onOpenAlbum}
              onOpenTools={onOpenTools}
            />
          ))}
        </div>
      </div>
    );
  }

  const activePlaylist: Playlist | undefined = playlists.find(
    (p) => p.id === internalPlaylistId
  );

  if (activePlaylist) {
    return (
      <div>
        <button
          className="secondary-btn"
          onClick={() => setPlaylistId(null)}
          style={{ marginBottom: 18 }}
        >
          <ArrowLeft size={14} />
          Library
        </button>

        <div className="section-header" style={{ marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 className="page-title">{activePlaylist.name}</h1>
            <div className="page-subtitle">{activePlaylist.tracks.length} songs</div>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {activePlaylist.tracks[0] && (
              <button
                className="primary-btn"
                onClick={() => void playTrack(activePlaylist.tracks[0], activePlaylist.tracks)}
              >
                <Play size={15} fill="currentColor" />
                Play
              </button>
            )}
            {backend.downloadTrack && activePlaylist.tracks.length > 0 && (
              <button
                className="secondary-btn"
                onClick={() => void downloadMany(activePlaylist.tracks)}
              >
                <Download size={14} />
                Download All MP3s
              </button>
            )}
            <button
              className="secondary-btn"
              onClick={() => {
                deletePlaylist(activePlaylist.id);
                setPlaylistId(null);
              }}
            >
              <Trash2 size={14} />
              Delete
            </button>
          </div>
        </div>

        {activePlaylist.tracks.length === 0 ? (
          <div className="empty-state">
            This playlist is empty. Click the + button on any song to add it here.
          </div>
        ) : (
          <div className="track-list">
            {activePlaylist.tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                queue={activePlaylist.tracks}
                index={idx}
                showAlbumColumn
                onOpenArtist={onOpenArtist}
                onOpenAlbum={onOpenAlbum}
                onOpenTools={onOpenTools}
                extraAction={
                  <button
                    className="icon-btn"
                    title="Remove from playlist"
                    onClick={() => removeTrackFromPlaylist(activePlaylist.id, track.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                }
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const totalOfflineBytes = downloads.reduce((sum, item) => sum + item.fileSizeBytes, 0);
  const offlinePlayableQueue = downloads.map((d) => ({
    ...d,
    thumbnailUrl: d.localThumbnailUrl || d.thumbnailUrl,
  }));

  const filteredLocalTracks = localFilter.trim()
    ? localTracks.filter((t) => {
        const q = localFilter.trim().toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          (t.album?.toLowerCase().includes(q) ?? false)
        );
      })
    : localTracks;

  const showSection = (sec: Exclude<LibrarySectionFilter, 'all'>) =>
    internalFilter === 'all' || internalFilter === sec;

  const titleByFilter: Record<LibrarySectionFilter, string> = {
    all: 'Library',
    playlists: 'Playlists',
    local: 'Your Files',
    downloads: 'Downloads',
    liked: 'Liked Songs',
  };

  return (
    <div>
      <div className="source-bar" style={{ marginBottom: 20 }}>
        <div>
          <h1 className="page-title">{titleByFilter[internalFilter]}</h1>
          <div className="page-subtitle">
            Playlists, local files, offline MP3s &amp; liked tracks
          </div>
        </div>

        <div className="source-pill-group" style={{ flexWrap: 'wrap' }}>
          <button
            className={`source-pill ${internalFilter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All
          </button>
          <button
            className={`source-pill ${internalFilter === 'playlists' ? 'active' : ''}`}
            onClick={() => setFilter('playlists')}
          >
            Playlists ({playlists.length})
          </button>
          {(backend.pickAndScanLocalFolder || backend.importLocalFiles) && (
            <button
              className={`source-pill ${internalFilter === 'local' ? 'active' : ''}`}
              onClick={() => setFilter('local')}
            >
              Files ({localTracks.length})
            </button>
          )}
          {backend.downloadTrack && (
            <button
              className={`source-pill ${internalFilter === 'downloads' ? 'active' : ''}`}
              onClick={() => setFilter('downloads')}
            >
              Downloads ({downloads.length})
            </button>
          )}
          <button
            className={`source-pill ${internalFilter === 'liked' ? 'active' : ''}`}
            onClick={() => setFilter('liked')}
          >
            Liked ({likedTracks.length})
          </button>
        </div>
      </div>

      {showSection('playlists') && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newPlaylistName.trim()) return;
            createPlaylist(newPlaylistName);
            setNewPlaylistName('');
          }}
          style={{ display: 'flex', gap: 10, marginBottom: 22, maxWidth: 420 }}
        >
          <input
            className="apple-input"
            placeholder="Create a new playlist..."
            value={newPlaylistName}
            onChange={(e) => setNewPlaylistName(e.target.value)}
            style={{ borderRadius: 999, height: 38 }}
          />
          <button className="primary-btn" type="submit" style={{ flexShrink: 0 }}>
            <Plus size={15} />
            Create
          </button>
        </form>
      )}

      {showSection('local') && (backend.pickAndScanLocalFolder || backend.importLocalFiles) && (
        <section className="glass-panel" style={{ marginBottom: 24 }}>
          <div className="section-header" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2
                className="section-title"
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <HardDrive size={17} color="var(--accent)" />
                Local Music ({localTracks.length})
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                MP3, FLAC, M4A, WAV &amp; OGG files from your device
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {backend.pickAndScanLocalFolder && (
                <button
                  className="secondary-btn"
                  disabled={isScanningLocal}
                  onClick={() => void addLocalFolder()}
                >
                  <FolderPlus size={14} />
                  {isScanningLocal ? 'Scanning...' : 'Add Folder'}
                </button>
              )}

              {backend.importLocalFiles && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*"
                    multiple
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? []);
                      if (files.length > 0) void importLocalFiles(files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    className="secondary-btn"
                    disabled={isScanningLocal}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FolderPlus size={14} />
                    {isScanningLocal ? 'Importing...' : 'Add Audio Files'}
                  </button>
                </>
              )}

              {backend.rescanLocalFolders && localFolders.length > 0 && (
                <button
                  className="secondary-btn"
                  disabled={isScanningLocal}
                  onClick={() => void rescanLocalFolders()}
                >
                  <RefreshCw size={13} />
                  Rescan
                </button>
              )}

              {filteredLocalTracks[0] && (
                <button
                  className="primary-btn"
                  onClick={() =>
                    void playTrack(filteredLocalTracks[0], filteredLocalTracks)
                  }
                >
                  <Play size={14} fill="currentColor" />
                  Play All
                </button>
              )}
            </div>
          </div>

          {localFolders.length > 0 && (
            <div className="chip-row" style={{ marginBottom: 14 }}>
              {localFolders.map((folder) => (
                <span
                  key={folder.path}
                  className="chip"
                  title={folder.path}
                >
                  <span>
                    {folder.name} ({folder.trackCount})
                  </span>
                  {backend.removeLocalFolder && (
                    <button
                      onClick={() => void removeLocalFolder(folder.path)}
                      title="Remove folder"
                      style={{ display: 'grid', placeItems: 'center', padding: 0 }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}

          {localTracks.length > 5 && (
            <input
              className="apple-input"
              placeholder="Filter local songs..."
              value={localFilter}
              onChange={(e) => setLocalFilter(e.target.value)}
              style={{
                maxWidth: 340,
                borderRadius: 999,
                height: 36,
                marginBottom: 12,
              }}
            />
          )}

          {localTracks.length === 0 ? (
            <div className="empty-state" style={{ padding: '22px 16px' }}>
              No local songs added yet. Click{' '}
              {backend.pickAndScanLocalFolder ? 'Add Folder' : 'Add Audio Files'} to scan
              music from your device.
            </div>
          ) : filteredLocalTracks.length === 0 ? (
            <div className="empty-state" style={{ padding: '18px 16px' }}>
              No local songs match &ldquo;{localFilter}&rdquo;.
            </div>
          ) : (
            <div className="track-list" style={{ maxHeight: 420, overflowY: 'auto' }}>
              {filteredLocalTracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  queue={filteredLocalTracks}
                  index={idx}
                  showAlbumColumn
                  onOpenArtist={onOpenArtist}
                  onOpenAlbum={onOpenAlbum}
                  onOpenTools={onOpenTools}
                  extraAction={
                    backend.removeLocalTrack ? (
                      <button
                        className="icon-btn"
                        title="Remove from local library"
                        onClick={() => void removeLocalTrack(track.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : undefined
                  }
                />
              ))}
            </div>
          )}
        </section>
      )}

      {showSection('downloads') && backend.downloadTrack && (
        <section className="glass-panel" style={{ marginBottom: 24 }}>
          <div className="section-header" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2
                className="section-title"
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <HardDriveDownload size={17} color="var(--mint)" />
                Downloaded MP3s ({downloads.length})
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                {downloads.length} MP3 files • {formatBytes(totalOfflineBytes)} stored offline
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {backend.openDownloadsFolder && (
                <button
                  className="secondary-btn"
                  onClick={() => void openDownloadsFolder()}
                >
                  <FolderOpen size={14} />
                  Open MP3 Folder
                </button>
              )}

              {offlinePlayableQueue[0] && (
                <button
                  className="primary-btn"
                  onClick={() => void playTrack(offlinePlayableQueue[0], offlinePlayableQueue)}
                >
                  <Play size={14} fill="currentColor" />
                  Play Offline
                </button>
              )}
            </div>
          </div>

          {downloads.length === 0 ? (
            <div className="empty-state" style={{ padding: '22px 16px' }}>
              No downloaded MP3s yet. Click the download icon on any track to save it as an MP3.
            </div>
          ) : (
            <div className="track-list">
              {offlinePlayableQueue.map((track, idx) => {
                const raw = downloads[idx];
                return (
                  <TrackRow
                    key={track.id}
                    track={track}
                    queue={offlinePlayableQueue}
                    index={idx}
                    showAlbumColumn
                    onOpenArtist={onOpenArtist}
                    onOpenAlbum={onOpenAlbum}
                    onOpenTools={onOpenTools}
                    extraAction={
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          padding: '3px 8px',
                          borderRadius: 999,
                          background: 'rgba(52, 211, 153, 0.14)',
                          color: '#6ee7b7',
                        }}
                      >
                        MP3 • {formatBytes(raw.fileSizeBytes)}
                      </span>
                    }
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {showSection('playlists') && (
        <section style={{ marginBottom: 26 }}>
          <h2 className="section-title" style={{ marginBottom: 14 }}>
            Playlists ({playlists.length})
          </h2>
          {playlists.length === 0 ? (
            <div className="empty-state">No custom playlists yet.</div>
          ) : (
            <div className="card-grid">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  className="media-card"
                  onClick={() => setPlaylistId(pl.id)}
                >
                  <div className="card-art-wrap">
                    {pl.tracks[0]?.thumbnailUrl ? (
                      <img
                        className="card-art"
                        src={pl.tracks[0].thumbnailUrl}
                        alt={pl.name}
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
                        <ListMusic size={34} color="var(--text-muted)" />
                      </div>
                    )}
                    <span className="card-play-badge">
                      <Play size={15} fill="currentColor" style={{ marginLeft: 1 }} />
                    </span>
                  </div>
                  <div className="card-title">{pl.name}</div>
                  <div className="card-sub">{pl.tracks.length} songs</div>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {showSection('liked') && (
        <section style={{ marginBottom: 26 }}>
          <div className="section-header" style={{ flexWrap: 'wrap', gap: 10 }}>
            <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Heart size={17} color="var(--accent)" fill="var(--accent)" />
              Liked Songs ({likedTracks.length})
            </h2>
            <div style={{ display: 'flex', gap: 8 }}>
              {backend.downloadTrack && likedTracks.length > 0 && (
                <button
                  className="secondary-btn"
                  onClick={() => void downloadMany(likedTracks)}
                >
                  <Download size={14} />
                  Download All MP3s
                </button>
              )}
              {likedTracks[0] && (
                <button
                  className="primary-btn"
                  onClick={() => void playTrack(likedTracks[0], likedTracks)}
                >
                  <Play size={14} fill="currentColor" />
                  Play All
                </button>
              )}
            </div>
          </div>
          {likedTracks.length === 0 ? (
            <div className="empty-state">Tap the heart icon on any track to save it here.</div>
          ) : (
            <div className="track-list">
              {likedTracks.map((track, idx) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  queue={likedTracks}
                  index={idx}
                  showAlbumColumn
                  onOpenArtist={onOpenArtist}
                  onOpenAlbum={onOpenAlbum}
                  onOpenTools={onOpenTools}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {internalFilter === 'all' && recentTracks.length > 0 && (
        <section>
          <h2 className="section-title" style={{ marginBottom: 12 }}>
            Recently Played
          </h2>
          <div className="track-list">
            {recentTracks.slice(0, 12).map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                queue={recentTracks}
                index={idx}
                showAlbumColumn
                onOpenArtist={onOpenArtist}
                onOpenAlbum={onOpenAlbum}
                onOpenTools={onOpenTools}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
