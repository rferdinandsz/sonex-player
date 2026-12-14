import { describe, expect, it } from 'vitest';
import { compareSemver, evaluateReleaseUpdate } from './version.js';

describe('compareSemver & evaluateReleaseUpdate', () => {
  it('orders beta prereleases and stable releases properly', () => {
    expect(compareSemver('0.9.0-beta.1', '0.9.0-beta.2')).toBe(-1);
    expect(compareSemver('0.9.0-beta.2', '0.9.0-beta.10')).toBe(-1);
    expect(compareSemver('0.9.0-beta.2', '0.9.0')).toBe(-1);
    expect(compareSemver('0.9.0', '0.9.0-beta.5')).toBe(1);
    expect(compareSemver('v0.9.0-beta.1', '0.9.0-beta.1')).toBe(0);
  });

  it('flags forced updates via forceUpdate or minSupportedVersion', () => {
    const optional = evaluateReleaseUpdate('0.9.0-beta.1', {
      latestVersion: '0.9.0-beta.2',
      downloadUrl: 'https://example.com/SoneX-Setup-0.9.0-beta.2.exe',
      forceUpdate: false,
    });
    expect(optional?.updateAvailable).toBe(true);
    expect(optional?.forceUpdate).toBe(false);

    const forcedByMin = evaluateReleaseUpdate('0.9.0-beta.1', {
      latestVersion: '0.9.0-beta.3',
      minSupportedVersion: '0.9.0-beta.2',
      downloadUrl: 'https://example.com/SoneX-Setup-0.9.0-beta.3.exe',
      forceUpdate: false,
    });
    expect(forcedByMin?.updateAvailable).toBe(true);
    expect(forcedByMin?.forceUpdate).toBe(true);
  });
});
