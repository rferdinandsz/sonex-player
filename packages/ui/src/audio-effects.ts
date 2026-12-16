import {
  EQ_BAND_FREQUENCIES,
  EQ_PRESETS,
  type AudioEffectPreset,
  type CustomAudioSettings,
} from '@player/core';

function createImpulseResponse(ctx: AudioContext, seconds = 2.4, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const channel = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      channel[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

function makeWarmthCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0, amount) * 90;
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] =
      k <= 0.1
        ? x
        : ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export function presetToAudioSettings(
  preset: AudioEffectPreset,
  current: CustomAudioSettings
): CustomAudioSettings {
  if (preset === 'normal') {
    return {
      ...current,
      eqGains: [...EQ_PRESETS.flat],
      eqPreset: 'flat',
      playbackRate: 1,
      reverbMix: 0,
      eightDEnabled: false,
      preservesPitch: true,
      pitchSemitones: 0,
      warmthDistortion: 0,
    };
  }
  if (preset === 'slowed_reverb') {
    return {
      ...current,
      eqGains: [...EQ_PRESETS.slowed],
      eqPreset: 'slowed',
      playbackRate: 0.86,
      reverbMix: 0.45,
      eightDEnabled: false,
      preservesPitch: false,
      pitchSemitones: 0,
      warmthDistortion: 0,
    };
  }
  if (preset === 'eight_d') {
    return {
      ...current,
      eqGains: [...EQ_PRESETS['8d']],
      eqPreset: '8d',
      playbackRate: 1,
      reverbMix: 0.16,
      eightDEnabled: true,
      preservesPitch: true,
      pitchSemitones: 0,
      warmthDistortion: 0,
      orbitRpm: current.orbitRpm ?? 6,
      orbitPath: current.orbitPath ?? 'circle',
    };
  }
  if (preset === 'bass_boost') {
    return {
      ...current,
      eqGains: [...EQ_PRESETS.bass],
      eqPreset: 'bass',
      playbackRate: 1,
      reverbMix: 0,
      eightDEnabled: false,
      preservesPitch: true,
      pitchSemitones: 0,
      warmthDistortion: 0,
    };
  }
  return current;
}

export interface OutputProcessingOptions {
  normalizeVolume: boolean;
  monoAudio: boolean;
}

export class AudioEffectsPipeline {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private shaper: WaveShaperNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private panner: StereoPannerNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private outputStage: GainNode | null = null;
  private lfo: OscillatorNode | null = null;
  private lfoGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private initialized = false;
  private lastWarmth = -1;

  attach(audioEl: HTMLAudioElement): void {
    if (this.initialized) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);

      // 10-band graphic EQ chain
      const filters: BiquadFilterNode[] = EQ_BAND_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        if (idx === 0) filter.type = 'lowshelf';
        else if (idx === EQ_BAND_FREQUENCIES.length - 1) filter.type = 'highshelf';
        else {
          filter.type = 'peaking';
          filter.Q.value = 1.4;
        }
        filter.frequency.value = freq;
        filter.gain.value = 0;
        return filter;
      });

      const shaper = ctx.createWaveShaper();
      shaper.curve = makeWarmthCurve(0);
      shaper.oversample = '2x';

      const panner = ctx.createStereoPanner();
      panner.pan.value = 0;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 1;

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0;

      const convolver = ctx.createConvolver();
      convolver.buffer = createImpulseResponse(ctx);

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 24;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.22;

      const outputStage = ctx.createGain();
      outputStage.gain.value = 1;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.8;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.1;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0;
      lfo.connect(lfoGain);
      lfoGain.connect(panner.pan);
      lfo.start();

      // source -> EQ[0..9] -> shaper -> panner -> (dry + wet/convolver) -> compressor -> outputStage -> analyser -> destination
      let prev: AudioNode = source;
      for (const filter of filters) {
        prev.connect(filter);
        prev = filter;
      }
      prev.connect(shaper);
      shaper.connect(panner);
      panner.connect(dryGain);
      panner.connect(convolver);
      convolver.connect(wetGain);

      dryGain.connect(compressor);
      wetGain.connect(compressor);
      compressor.connect(outputStage);
      outputStage.connect(analyser);
      analyser.connect(ctx.destination);

      this.ctx = ctx;
      this.source = source;
      this.eqFilters = filters;
      this.shaper = shaper;
      this.panner = panner;
      this.dryGain = dryGain;
      this.wetGain = wetGain;
      this.convolver = convolver;
      this.compressor = compressor;
      this.outputStage = outputStage;
      this.lfo = lfo;
      this.lfoGain = lfoGain;
      this.analyser = analyser;
      this.initialized = true;
    } catch {
      this.initialized = false;
    }
  }

  async resumeIfNeeded(): Promise<void> {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume rejection
      }
    }
  }

  applySettings(audioEl: HTMLAudioElement, settings: CustomAudioSettings): void {
    const pitchSemi = Math.min(6, Math.max(-6, settings.pitchSemitones ?? 0));
    const pitchFactor = Math.abs(pitchSemi) > 0.05 ? Math.pow(2, pitchSemi / 12) : 1;
    const baseRate = Math.min(1.4, Math.max(0.6, settings.playbackRate));
    const effectiveRate = Math.min(1.8, Math.max(0.5, baseRate * pitchFactor));
    audioEl.playbackRate = effectiveRate;

    const usePreservesPitch = settings.preservesPitch && Math.abs(pitchSemi) < 0.05;
    const elAny = audioEl as HTMLAudioElement & {
      preservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    if ('preservesPitch' in elAny) elAny.preservesPitch = usePreservesPitch;
    if ('webkitPreservesPitch' in elAny) {
      elAny.webkitPreservesPitch = usePreservesPitch;
    }

    if (!this.initialized || !this.ctx) return;

    const now = this.ctx.currentTime;
    this.eqFilters.forEach((filter, idx) => {
      const gain = Math.min(12, Math.max(-12, settings.eqGains[idx] ?? 0));
      filter.gain.setTargetAtTime(gain, now, 0.05);
    });

    const warmth = Math.min(1, Math.max(0, settings.warmthDistortion ?? 0));
    if (this.shaper && Math.abs(warmth - this.lastWarmth) > 0.01) {
      this.shaper.curve = makeWarmthCurve(warmth);
      this.lastWarmth = warmth;
    }

    const wet = Math.min(1, Math.max(0, settings.reverbMix));
    const dry = 1 - wet * 0.45;
    this.dryGain?.gain.setTargetAtTime(dry, now, 0.06);
    this.wetGain?.gain.setTargetAtTime(wet * 0.8, now, 0.06);

    const rpm = Math.min(15, Math.max(2, settings.orbitRpm ?? 6));
    if (this.lfo) {
      this.lfo.type = settings.orbitPath === 'pendulum' ? 'triangle' : 'sine';
      this.lfo.frequency.setTargetAtTime(rpm / 60, now, 0.12);
    }
    this.lfoGain?.gain.setTargetAtTime(settings.eightDEnabled ? 0.9 : 0, now, 0.12);
    if (!settings.eightDEnabled && this.panner) {
      this.panner.pan.setTargetAtTime(0, now, 0.08);
    }
  }

  applyOutputProcessing(options: OutputProcessingOptions): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.compressor) {
      if (options.normalizeVolume) {
        this.compressor.threshold.setTargetAtTime(-16, now, 0.06);
        this.compressor.ratio.setTargetAtTime(4, now, 0.06);
      } else {
        this.compressor.threshold.setTargetAtTime(0, now, 0.06);
        this.compressor.ratio.setTargetAtTime(1, now, 0.06);
      }
    }
    if (this.outputStage) {
      this.outputStage.channelCountMode = options.monoAudio ? 'explicit' : 'max';
      this.outputStage.channelCount = options.monoAudio ? 1 : 2;
      this.outputStage.channelInterpretation = 'speakers';
    }
  }

  getFrequencyBinCount(): number {
    return this.analyser?.frequencyBinCount ?? 64;
  }

  readFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser || !this.initialized) return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  dispose(): void {
    try {
      this.lfo?.stop();
      this.source?.disconnect();
      this.shaper?.disconnect();
      this.convolver?.disconnect();
      this.compressor?.disconnect();
      this.outputStage?.disconnect();
      this.analyser?.disconnect();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.initialized = false;
  }
}
