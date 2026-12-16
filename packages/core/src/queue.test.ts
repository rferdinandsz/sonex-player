import { describe, expect, it } from 'vitest';
import {
  cycleRepeatMode,
  enqueueTrack,
  getNextIndex,
  getPreviousIndex,
  parseLrcLyrics,
  playTrackWithQueue,
  createInitialQueueState,
} from './queue.js';
import { formatTime, formatBytes, parseDurationLabel, sanitizeFilename } from './format.js';
import { parseHttpByteRange } from './offline.js';
import { computeSyncedPosition, EQ_PRESETS, normalizeJamCode, normalizeUsername } from './audio-jam.js';
import type { Track } from './types.js';

const sampleTracks: Track[] = [
  { id: 't1', title: 'Track 1', artist: 'Artist A', thumbnailUrl: '', source: 'ytmusic' },
  { id: 't2', title: 'Track 2', artist: 'Artist B', thumbnailUrl: '', source: 'ytmusic' },
  { id: 't3', title: 'Track 3', artist: 'Artist C', thumbnailUrl: '', source: 'ytmusic' },
];

describe('queue helpers', () => {
  it('plays a track within a provided queue', () => {
    const state = playTrackWithQueue(createInitialQueueState(), sampleTracks[1], sampleTracks);
    expect(state.tracks).toHaveLength(3);
    expect(state.currentIndex).toBe(1);
  });

  it('enqueues a track right after current when playNext=true', () => {
    const state = playTrackWithQueue(createInitialQueueState(), sampleTracks[0], [sampleTracks[0], sampleTracks[2]]);
    const updated = enqueueTrack(state, sampleTracks[1], true);
    expect(updated.tracks.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    expect(updated.currentIndex).toBe(0);
  });

  it('respects repeat modes for next and previous', () => {
    const state = {
      tracks: sampleTracks,
      currentIndex: 2,
      shuffle: false,
      repeat: 'off' as const,
    };
    expect(getNextIndex(state)).toBe(-1);
    expect(getNextIndex({ ...state, repeat: 'all' })).toBe(0);
    expect(getNextIndex({ ...state, repeat: 'one' })).toBe(2);
    expect(getPreviousIndex({ ...state, currentIndex: 0, repeat: 'all' })).toBe(2);
    expect(cycleRepeatMode('off')).toBe('all');
    expect(cycleRepeatMode('all')).toBe('one');
    expect(cycleRepeatMode('one')).toBe('off');
  });

  it('parses LRC timestamps into sorted lines', () => {
    const parsed = parseLrcLyrics('[00:12.50]Second line\n[00:05.00]First line\n[ti:Title]');
    expect(parsed).toEqual([
      { timeSeconds: 5, text: 'First line' },
      { timeSeconds: 12.5, text: 'Second line' },
    ]);
  });
});

describe('format helpers', () => {
  it('formats and parses durations', () => {
    expect(formatTime(185)).toBe('3:05');
    expect(formatTime(3661)).toBe('1:01:01');
    expect(parseDurationLabel('3:05')).toBe(185);
    expect(parseDurationLabel('1:01:01')).toBe(3661);
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('offline helpers', () => {
  it('sanitizes filenames for Windows/POSIX MP3 downloads', () => {
    expect(sanitizeFilename('Aeroplane: "Scene" / Remix?')).toBe('Aeroplane Scene Remix');
    expect(sanitizeFilename('   ')).toBe('track');
  });

  it('parses HTTP byte ranges cleanly', () => {
    expect(parseHttpByteRange('bytes=0-99', 500)).toEqual({ start: 0, end: 99 });
    expect(parseHttpByteRange('bytes=100-', 500)).toEqual({ start: 100, end: 499 });
    expect(parseHttpByteRange('bytes=-50', 500)).toEqual({ start: 450, end: 499 });
    expect(parseHttpByteRange('bytes=600-700', 500)).toBeNull();
  });

  it('handles EQ presets, username, and Jam sync helpers', () => {
    expect(EQ_PRESETS.flat).toHaveLength(10);
    expect(normalizeUsername(' Nimal.Perera! ')).toBe('nimalperera');
    expect(normalizeJamCode(' ab-12_cd ')).toBe('AB12CD');
    expect(computeSyncedPosition(30, false, 1000, 6000)).toBe(30);
    expect(computeSyncedPosition(30, true, 1000, 6000)).toBe(35);
  });
});
