import type { LyricsLine, RepeatMode, Track } from './types.js';

export interface QueueState {
  tracks: Track[];
  currentIndex: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

export function createInitialQueueState(): QueueState {
  return {
    tracks: [],
    currentIndex: -1,
    shuffle: false,
    repeat: 'off',
  };
}

export function getCurrentTrack(state: QueueState): Track | null {
  if (state.currentIndex < 0 || state.currentIndex >= state.tracks.length) {
    return null;
  }
  return state.tracks[state.currentIndex] ?? null;
}

export function playTrackWithQueue(state: QueueState, track: Track, queue?: Track[]): QueueState {
  if (queue && queue.length > 0) {
    const idx = queue.findIndex((item) => item.id === track.id);
    if (idx >= 0) {
      return { ...state, tracks: [...queue], currentIndex: idx };
    }
    return { ...state, tracks: [track, ...queue], currentIndex: 0 };
  }

  const existingIndex = state.tracks.findIndex((item) => item.id === track.id);
  if (existingIndex >= 0) {
    return { ...state, currentIndex: existingIndex };
  }

  const nextTracks = [...state.tracks];
  const insertAt = state.currentIndex >= 0 ? state.currentIndex + 1 : nextTracks.length;
  nextTracks.splice(insertAt, 0, track);
  return { ...state, tracks: nextTracks, currentIndex: insertAt };
}

export function enqueueTrack(state: QueueState, track: Track, playNext = false): QueueState {
  const filtered = state.tracks.filter((item) => item.id !== track.id);
  const current = getCurrentTrack(state);

  if (filtered.length === 0) {
    return { ...state, tracks: [track], currentIndex: 0 };
  }

  const currentIdxAfterFilter = current
    ? filtered.findIndex((item) => item.id === current.id)
    : -1;

  if (playNext && currentIdxAfterFilter >= 0) {
    filtered.splice(currentIdxAfterFilter + 1, 0, track);
    return { ...state, tracks: filtered, currentIndex: currentIdxAfterFilter };
  }

  filtered.push(track);
  return {
    ...state,
    tracks: filtered,
    currentIndex: currentIdxAfterFilter >= 0 ? currentIdxAfterFilter : state.currentIndex,
  };
}

export function getNextIndex(
  state: QueueState,
  randomFn: () => number = Math.random
): number {
  const count = state.tracks.length;
  if (count === 0) return -1;
  if (state.repeat === 'one' && state.currentIndex >= 0) {
    return state.currentIndex;
  }
  if (state.shuffle && count > 1) {
    let next = Math.floor(randomFn() * count);
    if (next === state.currentIndex) {
      next = (next + 1) % count;
    }
    return next;
  }
  if (state.currentIndex + 1 < count) {
    return state.currentIndex + 1;
  }
  return state.repeat === 'all' ? 0 : -1;
}

export function getPreviousIndex(state: QueueState): number {
  const count = state.tracks.length;
  if (count === 0) return -1;
  if (state.currentIndex > 0) {
    return state.currentIndex - 1;
  }
  return state.repeat === 'all' ? count - 1 : 0;
}

export function cycleRepeatMode(mode: RepeatMode): RepeatMode {
  if (mode === 'off') return 'all';
  if (mode === 'all') return 'one';
  return 'off';
}

export function parseLrcLyrics(lrc: string): LyricsLine[] {
  const lines: LyricsLine[] = [];
  const tagRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lrc.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    tagRegex.lastIndex = 0;

    while ((match = tagRegex.exec(rawLine)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const millisRaw = match[3] ?? '0';
      const millis = Number(millisRaw.padEnd(3, '0')) / 1000;
      timestamps.push(minutes * 60 + seconds + millis);
    }

    const text = rawLine.replace(tagRegex, '').trim();
    if (!text || timestamps.length === 0) continue;

    for (const timeSeconds of timestamps) {
      lines.push({ timeSeconds, text });
    }
  }

  return lines.sort((a, b) => a.timeSeconds - b.timeSeconds);
}
