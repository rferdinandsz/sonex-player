import type { ReleaseManifest } from './types.js';

interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: Array<string | number>;
}

function parseSemver(raw: string): ParsedVersion {
  const cleaned = raw.trim().replace(/^v/i, '');
  const [corePart, prePart = ''] = cleaned.split('-', 2);
  const [maj = '0', min = '0', pat = '0'] = corePart.split('.');
  const prerelease = prePart
    ? prePart
        .split('.')
        .filter(Boolean)
        .map((token) => (/^\d+$/.test(token) ? Number(token) : token.toLowerCase()))
    : [];

  return {
    major: Number.parseInt(maj, 10) || 0,
    minor: Number.parseInt(min, 10) || 0,
    patch: Number.parseInt(pat, 10) || 0,
    prerelease,
  };
}

/**
 * Returns -1 if a < b, 0 if equal, 1 if a > b according to SemVer 2.0 prerelease rules.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  if (pa.major !== pb.major) return pa.major < pb.major ? -1 : 1;
  if (pa.minor !== pb.minor) return pa.minor < pb.minor ? -1 : 1;
  if (pa.patch !== pb.patch) return pa.patch < pb.patch ? -1 : 1;

  const aPre = pa.prerelease;
  const bPre = pb.prerelease;

  // Release without prerelease is newer than prerelease (0.9.0 > 0.9.0-beta.2)
  if (aPre.length === 0 && bPre.length === 0) return 0;
  if (aPre.length === 0) return 1;
  if (bPre.length === 0) return -1;

  const len = Math.max(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const ai = aPre[i];
    const bi = bPre[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;

    if (typeof ai === 'number' && typeof bi === 'number') {
      return ai < bi ? -1 : 1;
    }
    if (typeof ai === 'number') return -1;
    if (typeof bi === 'number') return 1;
    return ai < bi ? -1 : 1;
  }

  return 0;
}

export interface EvaluatedReleaseUpdate {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  forceUpdate: boolean;
  manifest: ReleaseManifest;
}

export function evaluateReleaseUpdate(
  currentVersion: string,
  manifest: ReleaseManifest | null | undefined
): EvaluatedReleaseUpdate | null {
  if (!manifest?.latestVersion) return null;

  const latestVersion = manifest.latestVersion.trim();
  const updateAvailable = compareSemver(currentVersion, latestVersion) < 0;
  if (!updateAvailable) {
    return {
      currentVersion,
      latestVersion,
      updateAvailable: false,
      forceUpdate: false,
      manifest,
    };
  }

  const belowMinimum = Boolean(
    manifest.minSupportedVersion &&
      compareSemver(currentVersion, manifest.minSupportedVersion) < 0
  );

  return {
    currentVersion,
    latestVersion,
    updateAvailable: true,
    forceUpdate: Boolean(manifest.forceUpdate) || belowMinimum,
    manifest,
  };
}
