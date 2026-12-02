// src/render/__tests__/candles.test.ts
import { describe, it, expect } from 'vitest';
import { candleStates, candleAriaLabel } from '../candleIndicator.js';
import { modeRules } from '../modeRules.js';

describe('candleStates', () => {
  it('maps counts to lit slots', () => {
    expect(candleStates(5)).toEqual([true, true, true, true, true]);
    expect(candleStates(3)).toEqual([true, true, true, false, false]);
    expect(candleStates(0)).toEqual([false, false, false, false, false]);
  });

  it('clamps out-of-range input and always has five slots', () => {
    expect(candleStates(-2)).toEqual([false, false, false, false, false]);
    expect(candleStates(9)).toEqual([true, true, true, true, true]);
    [-2, 0, 3, 5, 9].forEach(n => expect(candleStates(n)).toHaveLength(5));
  });
});

describe('candleAriaLabel', () => {
  it('describes remaining candles', () => {
    expect(candleAriaLabel(3)).toBe('Candles remaining: 3 of 5');
    expect(candleAriaLabel(0)).toBe('Candles remaining: 0 of 5');
  });
});

describe('modeRules', () => {
  it('explains Challenge mode', () => {
    const text = modeRules('challenge').points.join(' ').toLowerCase();
    for (const s of ['5 candles', 'measure', 'wrong diagnosis', '2 diagnosis attempts', 'zero candles', 'no hints', 'retry']) {
      expect(text).toContain(s);
    }
  });

  it('explains Learning mode without candle burning', () => {
    const text = modeRules('learning').points.join(' ').toLowerCase();
    for (const s of ['unlimited', 'steady lighting', 'no candles', 'hint', 'retry', 'show explanation']) {
      expect(text).toContain(s);
    }
    expect(text).not.toContain('candle burns');
  });

  it('has non-empty rule sets', () => {
    for (const mode of ['challenge', 'learning'] as const) {
      const rules = modeRules(mode);
      expect(rules.points.length).toBeGreaterThan(0);
      rules.points.forEach(p => expect(p.length).toBeGreaterThan(0));
    }
  });
});

describe('modeRules Challenge flow', () => {
  it('states that only Try again is available until the round ends', () => {
    const text = modeRules('challenge').points.join(' ').toLowerCase();
    for (const s of ['same case', 'only try again', 'new challenge']) {
      expect(text).toContain(s);
    }
  });
});
