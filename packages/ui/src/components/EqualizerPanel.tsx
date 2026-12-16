import {
  createDefaultAudioSettings,
  EQ_BAND_LABELS,
  EQ_PRESETS,
  type EqPresetId,
} from '@player/core';
import { RotateCcw, Sliders, Sparkles } from 'lucide-react';
import { usePlayer } from '../player-context.js';

const PRESET_LIST: Array<{ id: Exclude<EqPresetId, 'custom'>; label: string }> = [
  { id: 'flat', label: 'Flat' },
  { id: 'bass', label: 'Bass Boost' },
  { id: 'slowed', label: 'Slowed' },
  { id: 'nightcore', label: 'Nightcore' },
  { id: 'vocal', label: 'Vocals' },
  { id: 'pop', label: 'Pop' },
  { id: 'rock', label: 'Rock' },
  { id: 'electronic', label: 'Electronic' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'hall', label: 'Concert Hall' },
  { id: '8d', label: '8D' },
];

export function EqualizerPanel() {
  const { audioSettings, updateAudioSettings, applyEqPreset } = usePlayer();

  const handleBandChange = (idx: number, gainDb: number) => {
    const nextGains = [...audioSettings.eqGains];
    nextGains[idx] = gainDb;
    updateAudioSettings({
      eqGains: nextGains,
      eqPreset: 'custom',
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="section-header" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
          <Sliders size={15} color="var(--accent-bright)" />
          10-Band Equalizer
        </div>
        <button
          className="secondary-btn"
          style={{ padding: '5px 11px', fontSize: 12 }}
          onClick={() => updateAudioSettings(createDefaultAudioSettings())}
        >
          <RotateCcw size={12} />
          Reset
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {PRESET_LIST.map((preset) => (
          <button
            key={preset.id}
            className={`chip ${audioSettings.eqPreset === preset.id ? 'active' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11.5 }}
            onClick={() => {
              applyEqPreset(preset.id);
              if (preset.id === 'slowed') {
                updateAudioSettings({
                  eqPreset: 'slowed',
                  eqGains: [...EQ_PRESETS.slowed],
                  playbackRate: 0.85,
                  reverbMix: 0.45,
                  preservesPitch: false,
                });
              } else if (preset.id === 'nightcore') {
                updateAudioSettings({
                  eqPreset: 'nightcore',
                  eqGains: [...EQ_PRESETS.nightcore],
                  playbackRate: 1.24,
                  reverbMix: 0.05,
                  preservesPitch: false,
                });
              } else if (preset.id === 'lofi') {
                updateAudioSettings({
                  eqPreset: 'lofi',
                  eqGains: [...EQ_PRESETS.lofi],
                  playbackRate: 0.95,
                  warmthDistortion: 0.28,
                  reverbMix: 0.2,
                });
              } else if (preset.id === 'hall') {
                updateAudioSettings({
                  eqPreset: 'hall',
                  eqGains: [...EQ_PRESETS.hall],
                  reverbMix: 0.68,
                });
              } else if (preset.id === '8d') {
                updateAudioSettings({
                  eqPreset: '8d',
                  eqGains: [...EQ_PRESETS['8d']],
                  eightDEnabled: true,
                  reverbMix: 0.16,
                });
              }
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(10, minmax(0, 1fr))',
          gap: 6,
          padding: '14px 10px',
          borderRadius: 14,
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        {EQ_BAND_LABELS.map((label, idx) => {
          const val = audioSettings.eqGains[idx] ?? EQ_PRESETS.flat[idx];
          return (
            <div
              key={label}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <span style={{ fontSize: 10, color: 'var(--accent-bright)', fontVariantNumeric: 'tabular-nums' }}>
                {val > 0 ? `+${val.toFixed(0)}` : val.toFixed(0)}
              </span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={val}
                onChange={(e) => handleBandChange(idx, Number(e.target.value))}
                style={{
                  writingMode: 'vertical-lr',
                  direction: 'rtl',
                  height: 104,
                  width: 18,
                  accentColor: 'var(--accent)',
                  cursor: 'pointer',
                }}
              />
              <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>{label}</span>
            </div>
          );
        })}
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 11,
          padding: 14,
          borderRadius: 14,
          background: 'rgba(255,255,255,0.04)',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13 }}>
          <Sparkles size={14} color="var(--accent-bright)" />
          Pro Sound, Pitch &amp; 8D Orbit
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Playback Speed</span>
            <span style={{ color: 'var(--accent-bright)' }}>
              {audioSettings.playbackRate.toFixed(2)}x
            </span>
          </div>
          <input
            type="range"
            className="range-slider"
            min={0.65}
            max={1.35}
            step={0.01}
            value={audioSettings.playbackRate}
            onChange={(e) => updateAudioSettings({ playbackRate: Number(e.target.value) })}
            style={
              {
                '--slider-pct': `${((audioSettings.playbackRate - 0.65) / 0.7) * 100}%`,
              } as React.CSSProperties
            }
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Pitch Shift</span>
            <span style={{ color: 'var(--accent-bright)' }}>
              {(audioSettings.pitchSemitones ?? 0) > 0
                ? `+${audioSettings.pitchSemitones?.toFixed(1)}`
                : (audioSettings.pitchSemitones ?? 0).toFixed(1)}{' '}
              st
            </span>
          </div>
          <input
            type="range"
            className="range-slider"
            min={-6}
            max={6}
            step={0.5}
            value={audioSettings.pitchSemitones ?? 0}
            onChange={(e) => updateAudioSettings({ pitchSemitones: Number(e.target.value) })}
            style={
              {
                '--slider-pct': `${(((audioSettings.pitchSemitones ?? 0) + 6) / 12) * 100}%`,
              } as React.CSSProperties
            }
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Concert Reverb</span>
            <span style={{ color: 'var(--accent-bright)' }}>
              {Math.round(audioSettings.reverbMix * 100)}%
            </span>
          </div>
          <input
            type="range"
            className="range-slider"
            min={0}
            max={1}
            step={0.02}
            value={audioSettings.reverbMix}
            onChange={(e) => updateAudioSettings({ reverbMix: Number(e.target.value) })}
            style={
              {
                '--slider-pct': `${audioSettings.reverbMix * 100}%`,
              } as React.CSSProperties
            }
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Lo-Fi Tape Warmth</span>
            <span style={{ color: 'var(--accent-bright)' }}>
              {Math.round((audioSettings.warmthDistortion ?? 0) * 100)}%
            </span>
          </div>
          <input
            type="range"
            className="range-slider"
            min={0}
            max={1}
            step={0.02}
            value={audioSettings.warmthDistortion ?? 0}
            onChange={(e) => updateAudioSettings({ warmthDistortion: Number(e.target.value) })}
            style={
              {
                '--slider-pct': `${(audioSettings.warmthDistortion ?? 0) * 100}%`,
              } as React.CSSProperties
            }
          />
        </label>

        {audioSettings.eightDEnabled && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>8D Orbit Speed</span>
              <span style={{ color: 'var(--accent-bright)' }}>
                {audioSettings.orbitRpm ?? 6} RPM
              </span>
            </div>
            <input
              type="range"
              className="range-slider"
              min={2}
              max={15}
              step={0.5}
              value={audioSettings.orbitRpm ?? 6}
              onChange={(e) => updateAudioSettings({ orbitRpm: Number(e.target.value) })}
              style={
                {
                  '--slider-pct': `${(((audioSettings.orbitRpm ?? 6) - 2) / 13) * 100}%`,
                } as React.CSSProperties
              }
            />
          </label>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
          <button
            className={`chip ${audioSettings.eightDEnabled ? 'active' : ''}`}
            style={{ padding: '6px 12px', fontSize: 12 }}
            onClick={() =>
              updateAudioSettings({ eightDEnabled: !audioSettings.eightDEnabled })
            }
          >
            8D Spatial: {audioSettings.eightDEnabled ? 'ON' : 'OFF'}
          </button>
          {audioSettings.eightDEnabled && (
            <button
              className="chip"
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() =>
                updateAudioSettings({
                  orbitPath: audioSettings.orbitPath === 'pendulum' ? 'circle' : 'pendulum',
                })
              }
            >
              Path: {audioSettings.orbitPath === 'pendulum' ? 'Ear to Ear' : '360° Orbit'}
            </button>
          )}
          <button
            className={`chip ${!audioSettings.preservesPitch ? 'active' : ''}`}
            style={{ padding: '6px 12px', fontSize: 12 }}
            onClick={() =>
              updateAudioSettings({ preservesPitch: !audioSettings.preservesPitch })
            }
          >
            Vinyl Pitch Shift: {!audioSettings.preservesPitch ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );
}
