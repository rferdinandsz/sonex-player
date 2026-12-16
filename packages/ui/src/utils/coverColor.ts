export interface AdaptivePalette {
  shellBg: string;
  glowPrimary: string;
  glowSecondary: string;
  viewportTop: string;
  viewportBottom: string;
  dockBg: string;
}

export const DEFAULT_ADAPTIVE_PALETTE: AdaptivePalette = {
  shellBg: '#06080e',
  glowPrimary: 'rgba(232, 154, 103, 0.1)',
  glowSecondary: 'rgba(44, 72, 132, 0.16)',
  viewportTop: 'rgba(14, 21, 38, 0.94)',
  viewportBottom: 'rgba(8, 12, 23, 0.98)',
  dockBg: 'rgba(11, 16, 29, 0.94)',
};

const paletteCache = new Map<string, AdaptivePalette>();

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 1);
  const lit = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * lit - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lit - c / 2;

  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (hue < 60) [rp, gp, bp] = [c, x, 0];
  else if (hue < 120) [rp, gp, bp] = [x, c, 0];
  else if (hue < 180) [rp, gp, bp] = [0, c, x];
  else if (hue < 240) [rp, gp, bp] = [0, x, c];
  else if (hue < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];

  return [
    Math.round((rp + m) * 255),
    Math.round((gp + m) * 255),
    Math.round((bp + m) * 255),
  ];
}

function buildPaletteFromHsl(hue: number, sat: number, secondaryHue?: number): AdaptivePalette {
  const effectiveSat = sat < 0.08 ? 0.16 : clamp(sat, 0.36, 0.78);
  const harmonicHue = secondaryHue ?? (hue + 34) % 360;
  const harmonicSat = clamp(effectiveSat * 0.85, 0.3, 0.7);

  const [sr, sg, sb] = hslToRgb(hue, clamp(effectiveSat * 0.65, 0.25, 0.56), 0.075);
  const [gr, gg, gb] = hslToRgb(hue, effectiveSat, 0.48);
  const [g2r, g2g, g2b] = hslToRgb(harmonicHue, harmonicSat, 0.44);
  const [tr, tg, tb] = hslToRgb(hue, clamp(effectiveSat * 0.52, 0.18, 0.45), 0.115);
  const [br, bg, bb] = hslToRgb(harmonicHue, clamp(harmonicSat * 0.48, 0.16, 0.4), 0.065);
  const [dr, dg, db] = hslToRgb(hue, clamp(effectiveSat * 0.5, 0.18, 0.42), 0.095);

  return {
    shellBg: `rgb(${sr}, ${sg}, ${sb})`,
    glowPrimary: `rgba(${gr}, ${gg}, ${gb}, 0.3)`,
    glowSecondary: `rgba(${g2r}, ${g2g}, ${g2b}, 0.24)`,
    viewportTop: `rgba(${tr}, ${tg}, ${tb}, 0.92)`,
    viewportBottom: `rgba(${br}, ${bg}, ${bb}, 0.97)`,
    dockBg: `rgba(${dr}, ${dg}, ${db}, 0.92)`,
  };
}

function fallbackPaletteFromSeed(seed: string): AdaptivePalette {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = Math.abs(hash) % 360;
  return buildPaletteFromHsl(hue, 0.55);
}

/**
 * Sample dominant and harmonic colors from track artwork into a dark-UI-safe palette.
 * Falls back to a deterministic hue palette if remote artwork blocks CORS canvas reads.
 */
export async function extractCoverPalette(
  thumbnailUrl?: string,
  fallbackSeed = ''
): Promise<AdaptivePalette> {
  if (!thumbnailUrl) {
    return fallbackSeed ? fallbackPaletteFromSeed(fallbackSeed) : DEFAULT_ADAPTIVE_PALETTE;
  }

  const cacheKey = `${thumbnailUrl}|${fallbackSeed}`;
  const cached = paletteCache.get(cacheKey);
  if (cached) return cached;

  const palette = await new Promise<AdaptivePalette>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    let settled = false;
    const finish = (result: AdaptivePalette) => {
      if (settled) return;
      settled = true;
      if (paletteCache.size > 120) {
        const firstKey = paletteCache.keys().next().value;
        if (firstKey) paletteCache.delete(firstKey);
      }
      paletteCache.set(cacheKey, result);
      resolve(result);
    };

    const timeout = window.setTimeout(() => {
      finish(fallbackPaletteFromSeed(fallbackSeed || thumbnailUrl));
    }, 3500);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const size = 28;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(fallbackPaletteFromSeed(fallbackSeed || thumbnailUrl));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize hue into 18 buckets weighted by saturation & mid-range luminance
        const bins = new Float64Array(18);
        const hueSums = new Float64Array(18);
        const satSums = new Float64Array(18);
        let fallbackR = 0;
        let fallbackG = 0;
        let fallbackB = 0;
        let fallbackCount = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 140) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          fallbackR += r;
          fallbackG += g;
          fallbackB += b;
          fallbackCount++;

          const [h, s, l] = rgbToHsl(r, g, b);
          if (l < 0.08 || l > 0.92 || s < 0.14) continue;

          const bin = Math.min(17, Math.floor(h / 20));
          const luminanceWeight = 1 - Math.abs(l - 0.5) * 0.9;
          const weight = (0.35 + s * 1.8) * Math.max(0.25, luminanceWeight);
          bins[bin] += weight;
          hueSums[bin] += h * weight;
          satSums[bin] += s * weight;
        }

        let bestBin = -1;
        let bestWeight = 0;
        let secondBin = -1;
        let secondWeight = 0;

        for (let i = 0; i < bins.length; i++) {
          if (bins[i] > bestWeight) {
            secondWeight = bestWeight;
            secondBin = bestBin;
            bestWeight = bins[i];
            bestBin = i;
          } else if (bins[i] > secondWeight) {
            secondWeight = bins[i];
            secondBin = i;
          }
        }

        if (bestBin >= 0 && bestWeight > 0) {
          const primaryHue = hueSums[bestBin] / bestWeight;
          const primarySat = satSums[bestBin] / bestWeight;
          const secHue =
            secondBin >= 0 && secondWeight > bestWeight * 0.25
              ? hueSums[secondBin] / secondWeight
              : undefined;
          finish(buildPaletteFromHsl(primaryHue, primarySat, secHue));
          return;
        }

        if (fallbackCount > 0) {
          const [fh, fs] = rgbToHsl(
            fallbackR / fallbackCount,
            fallbackG / fallbackCount,
            fallbackB / fallbackCount
          );
          finish(buildPaletteFromHsl(fh, fs));
          return;
        }

        finish(fallbackPaletteFromSeed(fallbackSeed || thumbnailUrl));
      } catch {
        finish(fallbackPaletteFromSeed(fallbackSeed || thumbnailUrl));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      finish(fallbackPaletteFromSeed(fallbackSeed || thumbnailUrl));
    };

    img.src = thumbnailUrl;
  });

  return palette;
}
