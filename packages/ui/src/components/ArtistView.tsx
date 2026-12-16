import type { AlbumSummary, ArtistDetail, ArtistSummary } from '@player/core';
import { ArrowLeft, Disc3, Play, User } from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

export function ArtistView({
  artist,
  isLoading,
  error,
  onBack,
  onOpenAlbum,
  onOpenArtist,
}: {
  artist: ArtistDetail | null;
  isLoading: boolean;
  error: string | null;
  onBack: () => void;
  onOpenAlbum: (album: AlbumSummary) => void;
  onOpenArtist: (artist: ArtistSummary) => void;
}) {
  const { playTrack } = usePlayer();

  if (isLoading) {
    return <div className="empty-state">Loading artist profile...</div>;
  }

  if (error || !artist) {
    return (
      <div>
        <button className="secondary-btn" onClick={onBack} style={{ marginBottom: 16 }}>
          <ArrowLeft size={14} />
          Back
        </button>
        <div className="error-banner">{error || 'Unable to load artist.'}</div>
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
          marginBottom: 26,
          flexWrap: 'wrap',
        }}
      >
        {artist.thumbnailUrl ? (
          <img
            src={artist.thumbnailUrl}
            alt={artist.name}
            style={{
              width: 136,
              height: 136,
              borderRadius: '50%',
              objectFit: 'cover',
              boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
            }}
          />
        ) : (
          <div
            style={{
              width: 136,
              height: 136,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.06)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <User size={48} color="var(--text-muted)" />
          </div>
        )}

        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--accent)' }}>
            Artist
          </div>
          <h1 className="page-title" style={{ marginTop: 4 }}>
            {artist.name}
          </h1>
          {artist.subscribers && (
            <div className="page-subtitle">{artist.subscribers}</div>
          )}
          {artist.description && (
            <div
              style={{
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                marginTop: 8,
                maxWidth: 660,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
              }}
            >
              {artist.description}
            </div>
          )}
          {artist.topSongs[0] && (
            <div style={{ marginTop: 14 }}>
              <button
                className="primary-btn"
                onClick={() => void playTrack(artist.topSongs[0], artist.topSongs)}
              >
                <Play size={15} fill="currentColor" />
                Play Top Songs
              </button>
            </div>
          )}
        </div>
      </div>

      {artist.topSongs.length > 0 && (
        <section style={{ marginBottom: 30 }}>
          <h2 className="section-title" style={{ marginBottom: 12 }}>
            Top Songs
          </h2>
          <div className="track-list">
            {artist.topSongs.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                queue={artist.topSongs}
                index={idx}
                showAlbumColumn
                onOpenArtist={(id, name) => onOpenArtist({ id, name, thumbnailUrl: '' })}
                onOpenAlbum={(id, title) =>
                  onOpenAlbum({ id, title, artist: artist.name, thumbnailUrl: track.thumbnailUrl })
                }
              />
            ))}
          </div>
        </section>
      )}

      {artist.albums.length > 0 && (
        <section style={{ marginBottom: 30 }}>
          <h2 className="section-title" style={{ marginBottom: 14 }}>
            Albums
          </h2>
          <div className="card-grid">
            {artist.albums.map((alb) => (
              <button key={alb.id} className="media-card" onClick={() => onOpenAlbum(alb)}>
                <div className="card-art-wrap">
                  {alb.thumbnailUrl ? (
                    <img className="card-art" src={alb.thumbnailUrl} alt={alb.title} loading="lazy" />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                      <Disc3 size={36} color="var(--text-muted)" />
                    </div>
                  )}
                  <span className="card-play-badge">
                    <Play size={15} fill="currentColor" style={{ marginLeft: 1 }} />
                  </span>
                </div>
                <div className="card-title">{alb.title}</div>
                <div className="card-sub">{alb.year || alb.type || 'Album'}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {artist.singles.length > 0 && (
        <section style={{ marginBottom: 30 }}>
          <h2 className="section-title" style={{ marginBottom: 14 }}>
            Singles &amp; EPs
          </h2>
          <div className="card-grid">
            {artist.singles.map((alb) => (
              <button key={alb.id} className="media-card" onClick={() => onOpenAlbum(alb)}>
                <div className="card-art-wrap">
                  {alb.thumbnailUrl ? (
                    <img className="card-art" src={alb.thumbnailUrl} alt={alb.title} loading="lazy" />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                      <Disc3 size={36} color="var(--text-muted)" />
                    </div>
                  )}
                  <span className="card-play-badge">
                    <Play size={15} fill="currentColor" style={{ marginLeft: 1 }} />
                  </span>
                </div>
                <div className="card-title">{alb.title}</div>
                <div className="card-sub">{alb.year || 'Single'}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {artist.related.length > 0 && (
        <section>
          <h2 className="section-title" style={{ marginBottom: 14 }}>
            Fans Also Like
          </h2>
          <div className="card-grid">
            {artist.related.map((rel) => (
              <button key={rel.id} className="media-card" onClick={() => onOpenArtist(rel)}>
                <div className="card-art-wrap" style={{ borderRadius: '50%' }}>
                  {rel.thumbnailUrl ? (
                    <img className="card-art" src={rel.thumbnailUrl} alt={rel.name} loading="lazy" />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>
                      <User size={34} color="var(--text-muted)" />
                    </div>
                  )}
                </div>
                <div className="card-title" style={{ textAlign: 'center' }}>{rel.name}</div>
                {rel.subscribers && (
                  <div className="card-sub" style={{ textAlign: 'center' }}>{rel.subscribers}</div>
                )}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
