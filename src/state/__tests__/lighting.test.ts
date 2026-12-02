// src/state/__tests__/lighting.test.ts
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { overlayOpacityFor, overlayOpacityForState } from '../lighting.js';
import { initRoundFromScenario } from '../roundInit.js';
import { computeRepair } from '../repair.js';
import { applyEvent } from '../transitions.js';
import type { GameMode, GameState, PlayingState, WrongDiagnosisFeedback } from '../gameState.js';
import { SCENARIOS } from '../../scenarios/library.js';

const scenario = SCENARIOS[0]!;

const feedback: WrongDiagnosisFeedback = {
  chosen: 'F2',
  summary: '',
  detail: '',
  hint: null,
  attemptsLeft: 1,
  candlePenalty: 1,
};
const explanation = { title: '', faultLabel: '', lines: [] as string[] };

function withCandles(mode: GameMode, candleCount: number): PlayingState {
  return { ...initRoundFromScenario(mode, scenario), candleCount };
}

function step(state: PlayingState, event: Parameters<typeof applyEvent>[1]): PlayingState {
  const result = applyEvent(state, event);
  if (result.kind !== 'playing') throw new Error('unexpected diagnosis result');
  return result.state;
}

function measureTP1ToTP6(state: PlayingState): PlayingState {
  let s = step(state, { type: 'TEST_POINT_CLICKED', tp: 'TP1' });
  s = step(s, { type: 'TEST_POINT_CLICKED', tp: 'TP6' });
  return step(s, { type: 'MEASURE' });
}

describe('overlayOpacityFor', () => {
  it('darkens by one fifth per candle lost in Challenge', () => {
    const expected = [0, 0.2, 0.4, 0.6, 0.8, 1];
    [5, 4, 3, 2, 1, 0].forEach((n, i) => {
      expect(overlayOpacityFor('challenge', n)).toBeCloseTo(expected[i]!, 10);
    });
  });

  it('clamps out-of-range candle counts', () => {
    expect(overlayOpacityFor('challenge', -1)).toBe(1);
    expect(overlayOpacityFor('challenge', 9)).toBe(0);
  });

  it('never darkens in Learning', () => {
    fc.assert(fc.property(fc.integer({ min: -3, max: 9 }), n => overlayOpacityFor('learning', n) === 0));
  });

  it('is monotonic: fewer candles never gives less darkness', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 5 }), (a, b) => {
        const fewer = Math.min(a, b);
        const more = Math.max(a, b);
        return overlayOpacityFor('challenge', fewer) >= overlayOpacityFor('challenge', more);
      })
    );
  });
});

describe('overlayOpacityForState', () => {
  it('is 0 on splash and success', () => {
    expect(overlayOpacityForState({ screen: 'splash' })).toBe(0);
    const playing = withCandles('challenge', 1);
    const success: GameState = { screen: 'success', playing, repair: computeRepair('F1') };
    expect(overlayOpacityForState(success)).toBe(0);
  });

  it('follows candles on playing, failure and ended screens', () => {
    expect(overlayOpacityForState({ screen: 'playing', playing: withCandles('challenge', 2) })).toBeCloseTo(0.6, 10);
    const one = withCandles('challenge', 1);
    expect(overlayOpacityForState({ screen: 'failure', playing: one, feedback })).toBeCloseTo(0.8, 10);
    expect(
      overlayOpacityForState({ screen: 'ended', playing: one, reason: 'attempts-exhausted', explanation })
    ).toBeCloseTo(0.8, 10);
    expect(overlayOpacityForState({ screen: 'playing', playing: withCandles('learning', 0) })).toBe(0);
  });
});

describe('lighting with real transitions', () => {
  it('darkens per measurement and stops at zero candles', () => {
    let s = initRoundFromScenario('challenge', scenario);
    const seen: number[] = [];
    for (let i = 0; i < 6; i++) {
      s = measureTP1ToTP6(s);
      seen.push(overlayOpacityFor(s.mode, s.candleCount));
    }
    [0.2, 0.4, 0.6, 0.8, 1, 1].forEach((v, i) => expect(seen[i]).toBeCloseTo(v, 10));
  });

  it('a wrong diagnosis burns one candle', () => {
    let s = initRoundFromScenario('challenge', scenario);
    s = step(s, { type: 'DIAGNOSIS_SELECTED', fault: 'F2' });
    const result = applyEvent(s, { type: 'DIAGNOSIS_SUBMITTED' });
    if (result.kind !== 'diagnosis' || result.outcome !== 'incorrect') throw new Error('expected incorrect');
    expect(result.state.candleCount).toBe(4);
    expect(overlayOpacityFor(result.state.mode, result.state.candleCount)).toBeCloseTo(0.2, 10);
  });

  it('Learning stays lit through measurements', () => {
    let s = initRoundFromScenario('learning', scenario);
    for (let i = 0; i < 6; i++) {
      s = measureTP1ToTP6(s);
      expect(overlayOpacityFor(s.mode, s.candleCount)).toBe(0);
    }
  });

  it('moving probes does not change opacity', () => {
    let s = initRoundFromScenario('challenge', scenario);
    s = measureTP1ToTP6(s);
    s = measureTP1ToTP6(s);
    const before = overlayOpacityFor(s.mode, s.candleCount);
    s = step(s, { type: 'TEST_POINT_CLICKED', tp: 'TP2' });
    s = step(s, { type: 'TEST_POINT_CLICKED', tp: 'TP3' });
    expect(overlayOpacityFor(s.mode, s.candleCount)).toBe(before);
  });
});
