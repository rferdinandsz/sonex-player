import type { AlbumDetail } from '@player/core';
import { ArrowLeft, Disc3, Download, Play } from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

export function AlbumView({
  album,
  isLoading,
  error,
  onBack,
  onOpenArtist,
}: {
  album: AlbumDetail | null;
  isLoading: boolean;
  error: string | null;
  onBack: () => void;
  onOpenArtist: (artistId: string, artistName: string) => void;
}) {
  const { backend, playTrack, downloadMany, appPrefs } = usePlayer();

  if (isLoading) {
    return <div className="empty-state">Loading album...</div>;
  }

  if (error || !album) {
    return (
      <div>
        <button className="secondary-btn" onClick={onBack} style={{ marginBottom: 16 }}>
          <ArrowLeft size={14} />
          Back
        </button>
        <div className="error-banner">{error || 'Unable to load album.'}</div>
      </div>
    );
  }

  return (
    <div>
      <button className="secondary-btn" onClick={onBack} style={{ marginBottom: 18 }}>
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
        {album.thumbnailUrl ? (
          <img
            src={album.thumbnailUrl}
            alt={album.title}
            style={{
              width: 142,
              height: 142,
              borderRadius: 14,
              objectFit: 'cover',
              boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
            }}
          />
        ) : (
          <div
            style={{
              width: 142,
              height: 142,
              borderRadius: 14,
              background: 'rgba(255,255,255,0.06)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Disc3 size={48} color="var(--text-muted)" />
          </div>
        )}

        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--accent)' }}>
            {album.type || 'Album'} {album.year ? `• ${album.year}` : ''}
          </div>
          <h1 className="page-title" style={{ marginTop: 4 }}>
            {album.title}
          </h1>
          <div className="page-subtitle" style={{ marginTop: 6 }}>
            {album.artistId ? (
              <button
                style={{ color: 'var(--text-primary)', fontWeight: 600, padding: 0 }}
                onClick={() => onOpenArtist(album.artistId!, album.artist)}
              >
                {album.artist}
              </button>
            ) : (
              <span>{album.artist}</span>
            )}
            <span> • {album.tracks.length} tracks</span>
          </div>

          <div style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              className="primary-btn"
              disabled={album.tracks.length === 0}
              onClick={() => {
                const first = album.tracks[0];
                if (first) void playTrack(first, album.tracks);
              }}
            >
              <Play size={15} fill="currentColor" />
              Play Album
            </button>
            {(backend.downloadTrack || backend.downloadTrackWithFormat) &&
              album.tracks.length > 0 && (
                <button
                  className="secondary-btn"
                  onClick={() => void downloadMany(album.tracks)}
                >
                  <Download size={14} />
                  Download All ({appPrefs.downloadFormat.toUpperCase()})
                </button>
              )}
          </div>
        </div>
      </div>

      <div className="track-list">
        {album.tracks.map((track, idx) => (
          <TrackRow
            key={track.id}
            track={track}
            queue={album.tracks}
            index={idx}
            onOpenArtist={(id, name) => onOpenArtist(id, name)}
          />
        ))}
      </div>
    </div>
  );
}
