import type { CustomAudioSettings, EqPresetId } from './types.js';

export const EQ_BAND_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_BAND_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;

export const EQ_PRESETS: Record<Exclude<EqPresetId, 'custom'>, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [7, 6, 4.5, 2, 0, 0, 0, 1, 1.5, 2],
  pop: [-1, 2, 4, 4.5, 2, -1, -1.5, 1.5, 3, 3.5],
  rock: [5, 3.5, 1.5, -1.5, -2, 0.5, 2.5, 4, 5, 5],
  vocal: [-3, -2, 0, 2.5, 4.5, 5, 4, 2, 0, -1],
  electronic: [6, 5, 2, 0, -2, 1.5, 1, 3.5, 5, 6],
  slowed: [2, 2, 1, 0, 0, 0, -1, -2, -3, -4],
  nightcore: [1, 1, 0, 0, 0, 0, 1, 2, 2, 1],
  lofi: [2, 2, 1, 0, -1, -2, -4, -6, -8, -10],
  hall: [1, 1, 0, 0, 0, 0, 0, 1, 1, 0],
  '8d': [1, 0, 0, 0, 0, 0, 0, 0, 1, 1],
};

export function createDefaultAudioSettings(): CustomAudioSettings {
  return {
    eqGains: [...EQ_PRESETS.flat],
    eqPreset: 'flat',
    playbackRate: 1,
    reverbMix: 0,
    eightDEnabled: false,
    preservesPitch: true,
    pitchSemitones: 0,
    warmthDistortion: 0,
    orbitRpm: 6,
    orbitPath: 'circle',
  };
}

export function normalizeUsername(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 24);
}

export function normalizeJamCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function computeSyncedPosition(
  positionSeconds: number,
  isPlaying: boolean,
  updatedAt: number,
  nowMs = Date.now()
): number {
  if (!isPlaying) return Math.max(0, positionSeconds);
  const elapsed = Math.max(0, (nowMs - updatedAt) / 1000);
  return Math.max(0, positionSeconds + elapsed);
}
