import React, { useRef, useState } from 'react';
import type { Track } from '@player/core';
import {
  CheckCircle2,
  FileSpreadsheet,
  FolderPlus,
  Link2,
  ListPlus,
  Loader2,
  Play,
  Upload,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { TrackRow } from './TrackRow.js';

function parseCsvLines(text: string): Array<{ title: string; artist: string }> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitCsvRow = (row: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const firstCols = splitCsvRow(lines[0]).map((c) => c.toLowerCase());
  const titleIdx = firstCols.findIndex((c) => c.includes('track name') || c === 'title' || c === 'name');
  const artistIdx = firstCols.findIndex((c) => c.includes('artist'));

  if (titleIdx >= 0) {
    return lines
      .slice(1)
      .map((line) => {
        const cols = splitCsvRow(line);
        return {
          title: cols[titleIdx] ?? '',
          artist: artistIdx >= 0 ? cols[artistIdx] ?? '' : '',
        };
      })
      .filter((r) => r.title);
  }

  return lines.map((line) => {
    const dash = line.split(/\s+[-–—]\s+/);
    if (dash.length >= 2) {
      return { artist: dash[0].trim(), title: dash.slice(1).join(' - ').trim() };
    }
    return { title: line, artist: '' };
  });
}

export function ImporterView({
  onPlaylistImported,
}: {
  onPlaylistImported: (playlistId: string) => void;
}) {
  const {
    backend,
    createPlaylist,
    addTrackToPlaylist,
    addLocalFolder,
    importLocalFiles,
    isScanningLocal,
    playTrack,
    showToast,
  } = usePlayer();

  const [mode, setMode] = useState<'url' | 'csv' | 'local'>('url');
  const [urlInput, setUrlInput] = useState('');
  const [playlistTitle, setPlaylistTitle] = useState('');
  const [textInput, setTextInput] = useState('');
  const [matchedTracks, setMatchedTracks] = useState<Track[]>([]);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const csvRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLInputElement | null>(null);

  const handleResolveUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || !backend.resolvePlaylistUrl) return;
    setBusy(true);
    setError(null);
    setMatchedTracks([]);
    try {
      const res = await backend.resolvePlaylistUrl(urlInput);
      setPlaylistTitle(res.title || 'Imported Playlist');
      setMatchedTracks(res.tracks);
      showToast(`Found ${res.tracks.length} tracks`, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read playlist URL.');
    } finally {
      setBusy(false);
    }
  };

  const handleMatchRows = async (rawText: string, defaultName = 'Imported Mix') => {
    const parsed = parseCsvLines(rawText);
    if (parsed.length === 0) {
      setError('No tracks detected. Paste lines like "Artist - Song Title" or upload a CSV.');
      return;
    }
    setBusy(true);
    setError(null);
    setMatchedTracks([]);
    if (!playlistTitle) setPlaylistTitle(defaultName);

    const found: Track[] = [];
    const seen = new Set<string>();
    const capped = parsed.slice(0, 60);

    for (let i = 0; i < capped.length; i++) {
      const row = capped[i];
      setProgressText(`Matching ${i + 1} / ${capped.length}: ${row.title}`);
      try {
        const res = await backend.search(`${row.title} ${row.artist}`.trim());
        const hit = res.songs[0] ?? res.topResult ?? res.videos[0];
        if (hit && !seen.has(hit.id)) {
          seen.add(hit.id);
          found.push(hit);
        }
      } catch {
        // Skip unmatched row
      }
    }

    setProgressText('');
    setMatchedTracks(found);
    setBusy(false);
    showToast(`Matched ${found.length} of ${capped.length} songs`, 'success');
  };

  const handleSaveAsPlaylist = () => {
    if (matchedTracks.length === 0) return;
    const pl = createPlaylist(playlistTitle.trim() || 'Imported Playlist', matchedTracks[0]);
    for (const track of matchedTracks.slice(1)) {
      addTrackToPlaylist(pl.id, track);
    }
    showToast(`Saved playlist "${pl.name}" (${matchedTracks.length} songs)`, 'success');
    onPlaylistImported(pl.id);
  };

  return (
    <div style={{ maxWidth: 820 }}>
      <div className="section-header" style={{ marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title">Import Music &amp; Playlists</h1>
          <div className="page-subtitle">
            Bring playlists from YouTube, Spotify, or SoundCloud links — or import Exportify CSVs &amp; local folders
          </div>
        </div>

        <div className="source-pill-group">
          <button
            className={`source-pill ${mode === 'url' ? 'active' : ''}`}
            onClick={() => setMode('url')}
          >
            <Link2 size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Playlist URL
          </button>
          <button
            className={`source-pill ${mode === 'csv' ? 'active' : ''}`}
            onClick={() => setMode('csv')}
          >
            <FileSpreadsheet size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            CSV / Tracklist
          </button>
          <button
            className={`source-pill ${mode === 'local' ? 'active' : ''}`}
            onClick={() => setMode('local')}
          >
            <FolderPlus size={13} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Local Folder
          </button>
        </div>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {mode === 'url' && (
        <section className="glass-panel" style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            Paste a YouTube Music, Spotify, or SoundCloud URL
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 14 }}>
            Supports public playlists, albums, artists, or individual tracks from YouTube, Spotify (<code>open.spotify.com/...</code>), and SoundCloud (<code>soundcloud.com/...</code>).
          </div>
          <form onSubmit={handleResolveUrl} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              className="apple-input"
              style={{ flex: 1, minWidth: 240, borderRadius: 999 }}
              placeholder="https://open.spotify.com/playlist/... or soundcloud.com/... or music.youtube.com/..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
            <button className="primary-btn" type="submit" disabled={busy || !backend.resolvePlaylistUrl}>
              {busy ? <Loader2 size={14} /> : <Link2 size={14} />}
              {busy ? 'Reading...' : 'Fetch Playlist'}
            </button>
          </form>
        </section>
      )}

      {mode === 'csv' && (
        <section className="glass-panel" style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="section-header" style={{ marginBottom: 0, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600 }}>
                Import Spotify CSV (Exportify) or Paste Song List
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                Upload a `.csv` file or paste lines formatted as `Artist - Song Title`
              </div>
            </div>
            <div>
              <input
                ref={csvRef}
                type="file"
                accept=".csv,.txt"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const txt = await file.text();
                  setTextInput(txt);
                  const cleanName = file.name.replace(/\.(csv|txt)$/i, '');
                  setPlaylistTitle(cleanName);
                  void handleMatchRows(txt, cleanName);
                  e.target.value = '';
                }}
              />
              <button
                className="secondary-btn"
                type="button"
                disabled={busy}
                onClick={() => csvRef.current?.click()}
              >
                <Upload size={14} />
                Choose CSV / TXT
              </button>
            </div>
          </div>

          <textarea
            className="apple-input"
            style={{
              height: 130,
              padding: 12,
              resize: 'vertical',
              fontFamily: 'inherit',
            }}
            placeholder={'Kasun Kalhara - Mal Mitak Thiyanna\nAnirudh Ravichander - Why This Kolaveri Di'}
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontSize: 12, color: 'var(--accent-bright)' }}>{progressText}</span>
            <button
              className="primary-btn"
              type="button"
              disabled={busy || !textInput.trim()}
              onClick={() => void handleMatchRows(textInput)}
            >
              {busy ? <Loader2 size={14} /> : <CheckCircle2 size={14} />}
              {busy ? 'Matching...' : 'Match Tracks'}
            </button>
          </div>
        </section>
      )}

      {mode === 'local' && (
        <section className="glass-panel" style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
            Scan Music Folders from Your Device
          </div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
            Import MP3, FLAC, M4A, WAV &amp; OGG songs with embedded album art and ID3 metadata.
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {backend.pickAndScanLocalFolder && (
              <button
                className="primary-btn"
                disabled={isScanningLocal}
                onClick={() => void addLocalFolder()}
              >
                <FolderPlus size={15} />
                {isScanningLocal ? 'Scanning...' : 'Select Music Folder'}
              </button>
            )}
            {backend.importLocalFiles && (
              <>
                <input
                  ref={audioRef}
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
                  onClick={() => audioRef.current?.click()}
                >
                  <Upload size={14} />
                  {isScanningLocal ? 'Importing...' : 'Choose Audio Files'}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {matchedTracks.length > 0 && (
        <section className="glass-panel">
          <div className="section-header" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <input
                className="apple-input"
                value={playlistTitle}
                onChange={(e) => setPlaylistTitle(e.target.value)}
                placeholder="Playlist Name"
                style={{ fontWeight: 700, fontSize: 15 }}
              />
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className="secondary-btn"
                onClick={() => void playTrack(matchedTracks[0], matchedTracks)}
              >
                <Play size={14} fill="currentColor" />
                Preview
              </button>
              <button className="primary-btn" onClick={handleSaveAsPlaylist}>
                <ListPlus size={15} />
                Save Playlist ({matchedTracks.length})
              </button>
            </div>
          </div>

          <div className="track-list" style={{ maxHeight: 380, overflowY: 'auto' }}>
            {matchedTracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                queue={matchedTracks}
                index={idx}
                showAlbumColumn
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
