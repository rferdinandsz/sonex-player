import React, { useState } from 'react';
import type { DownloadFormat, DownloadQuality, Track } from '@player/core';
import { ImagePlus, Loader2, Scissors, Tag, X } from 'lucide-react';
import { usePlayer } from '../player-context.js';

export function TrackToolsModal({
  track,
  initialMode = 'export',
  onClose,
}: {
  track: Track;
  initialMode?: 'export' | 'tags';
  onClose: () => void;
}) {
  const {
    backend,
    audioSettings,
    appPrefs,
    exportTrackWithEffects,
    editLocalTrackTags,
  } = usePlayer();

  const canEditTags = track.source === 'local' && Boolean(backend.editLocalTrackTags);
  const [mode, setMode] = useState<'export' | 'tags'>(
    initialMode === 'tags' && canEditTags ? 'tags' : 'export'
  );

  // Export FX / Trim state
  const [format, setFormat] = useState<Exclude<DownloadFormat, 'mp4'>>(
    appPrefs.downloadFormat === 'mp4' ? 'mp3' : appPrefs.downloadFormat
  );
  const [quality, setQuality] = useState<DownloadQuality>(appPrefs.downloadQuality);
  const [startSec, setStartSec] = useState('0');
  const [endSec, setEndSec] = useState(
    track.durationSeconds ? String(track.durationSeconds) : ''
  );
  const [includeFx, setIncludeFx] = useState(true);

  // Tag Editor state
  const [title, setTitle] = useState(track.title);
  const [artist, setArtist] = useState(track.artist);
  const [album, setAlbum] = useState(track.album ?? '');
  const [coverPath, setCoverPath] = useState<string | undefined>(undefined);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const start = Math.max(0, Number(startSec) || 0);
      const endVal = Number(endSec);
      await exportTrackWithEffects({
        track,
        format,
        quality,
        startSeconds: start,
        endSeconds: Number.isFinite(endVal) && endVal > start ? endVal : undefined,
        audioSettings: includeFx
          ? audioSettings
          : {
              ...audioSettings,
              playbackRate: 1,
              pitchSemitones: 0,
              reverbMix: 0,
              eqGains: Array(10).fill(0),
            },
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTags = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await editLocalTrackTags({
        trackId: track.id,
        title,
        artist,
        album,
        coverFilePath: coverPath,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save tags.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 65,
        background: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(20px)',
        display: 'grid',
        placeItems: 'center',
        padding: 18,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 460,
          padding: 24,
          borderRadius: 20,
          background: 'rgba(11, 16, 29, 0.98)',
          border: '1px solid rgba(255,255,255,0.12)',
          boxShadow: 'var(--shadow-float)',
          position: 'relative',
        }}
      >
        <button
          className="icon-btn"
          onClick={onClose}
          style={{ position: 'absolute', right: 14, top: 14 }}
          title="Close"
        >
          <X size={17} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
          {track.thumbnailUrl && (
            <img
              src={track.thumbnailUrl}
              alt={track.title}
              style={{ width: 48, height: 48, borderRadius: 9, objectFit: 'cover' }}
            />
          )}
          <div style={{ minWidth: 0, paddingRight: 28 }}>
            <div className="track-title">{track.title}</div>
            <div className="track-artist">{track.artist}</div>
          </div>
        </div>

        {canEditTags && (
          <div className="segmented-control" style={{ width: '100%', marginBottom: 16 }}>
            <button
              type="button"
              className={`segmented-btn ${mode === 'export' ? 'active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setMode('export')}
            >
              <Scissors size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Trim &amp; Export FX
            </button>
            <button
              type="button"
              className={`segmented-btn ${mode === 'tags' ? 'active' : ''}`}
              style={{ flex: 1 }}
              onClick={() => setMode('tags')}
            >
              <Tag size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
              Tag Editor
            </button>
          </div>
        )}

        {error && <div className="error-banner">{error}</div>}

        {mode === 'export' ? (
          <form onSubmit={handleExport} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 5 }}>
                  Start (seconds)
                </div>
                <input
                  className="apple-input"
                  type="number"
                  min={0}
                  step={0.5}
                  value={startSec}
                  onChange={(e) => setStartSec(e.target.value)}
                />
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 5 }}>
                  End (seconds, optional)
                </div>
                <input
                  className="apple-input"
                  type="number"
                  min={0}
                  step={0.5}
                  placeholder="Full track"
                  value={endSec}
                  onChange={(e) => setEndSec(e.target.value)}
                />
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 6 }}>
                Output Format
              </div>
              <div className="chip-row" style={{ marginBottom: 0 }}>
                {(['mp3', 'm4a', 'opus', 'flac', 'wav'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    className={`chip ${format === fmt ? 'active' : ''}`}
                    onClick={() => setFormat(fmt)}
                  >
                    {fmt.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 6 }}>
                Bitrate Quality
              </div>
              <div className="chip-row" style={{ marginBottom: 0 }}>
                {(['best', '320', '256', '192', '128'] as const).map((q) => (
                  <button
                    key={q}
                    type="button"
                    className={`chip ${quality === q ? 'active' : ''}`}
                    onClick={() => setQuality(q)}
                  >
                    {q === 'best' ? 'Best' : `${q}k`}
                  </button>
                ))}
              </div>
            </div>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(255,255,255,0.04)',
                fontSize: 12.5,
                cursor: 'pointer',
              }}
            >
              <span>
                Bake active EQ, Speed ({audioSettings.playbackRate.toFixed(2)}x), Pitch &amp; Reverb ({Math.round(audioSettings.reverbMix * 100)}%)
              </span>
              <input
                type="checkbox"
                checked={includeFx}
                onChange={(e) => setIncludeFx(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }}
              />
            </label>

            <button
              className="primary-btn"
              type="submit"
              disabled={busy || !backend.exportTrackWithEffects}
              style={{ height: 42 }}
            >
              {busy ? <Loader2 size={16} /> : <Scissors size={15} />}
              {busy ? 'Rendering Audio...' : 'Export Audio File'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSaveTags} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
            <input
              className="apple-input"
              placeholder="Track Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <input
              className="apple-input"
              placeholder="Artist"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              required
            />
            <input
              className="apple-input"
              placeholder="Album (optional)"
              value={album}
              onChange={(e) => setAlbum(e.target.value)}
            />

            {backend.pickImageFile && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={async () => {
                    const img = await backend.pickImageFile?.();
                    if (img) setCoverPath(img);
                  }}
                >
                  <ImagePlus size={14} />
                  {coverPath ? 'Cover Selected' : 'Change Cover Art'}
                </button>
                {coverPath && (
                  <span style={{ fontSize: 11.5, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {coverPath.split(/[\\/]/).pop()}
                  </span>
                )}
              </div>
            )}

            <button className="primary-btn" type="submit" disabled={busy} style={{ height: 42, marginTop: 4 }}>
              {busy ? <Loader2 size={16} /> : <Tag size={15} />}
              {busy ? 'Saving Tags...' : 'Save Metadata Tags'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
