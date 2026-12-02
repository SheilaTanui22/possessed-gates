import { describe, it, expect } from 'vitest';
import { modeSummary } from '../modeRules.js';

describe('modeSummary', () => {
  it('summarises challenge mode', () => {
    const s = modeSummary('challenge');
    expect(s).toContain('5 candles');
    expect(s).toContain('2 diagnosis attempts');
    expect(s).toContain('no hints');
  });

  it('summarises learning mode', () => {
    const s = modeSummary('learning');
    expect(s).toContain('Unlimited');
    expect(s).toContain('hints');
  });

  it('is one short line', () => {
    for (const mode of ['challenge', 'learning'] as const) {
      const s = modeSummary(mode);
      expect(s).not.toContain('\n');
      expect(s.length).toBeLessThan(120);
    }
  });
});
