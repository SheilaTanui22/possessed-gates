// src/gates/__tests__/lastFlameSequence.test.ts
// Timing helpers for the zero-candle sequence, plus STATIC checks of controller.ts.
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { LAST_FLAME_MS, lastFlamePhase, lastFlameTriggers } from '../lastFlame.js';
import { newRound, reduce } from '../game.js';
import type { GateAction } from '../game.js';
import { GATE_IDS } from '../logic.js';

describe('lastFlamePhase', () => {
  it('changes phase at 1200, 2600 and 4200 ms', () => {
    expect(LAST_FLAME_MS).toEqual({ flameEnd: 1200, unseenEnd: 2600, total: 4200 });
    expect(lastFlamePhase(0)).toBe('flame');
    expect(lastFlamePhase(1199)).toBe('flame');
    expect(lastFlamePhase(1200)).toBe('unseen');
    expect(lastFlamePhase(2599)).toBe('unseen');
    expect(lastFlamePhase(2600)).toBe('see');
    expect(lastFlamePhase(4199)).toBe('see');
    expect(lastFlamePhase(4200)).toBe('final');
    expect(lastFlamePhase(60000)).toBe('final');
  });

  it('treats negative and non-finite values as 0', () => {
    expect(lastFlamePhase(-500)).toBe('flame');
    expect(lastFlamePhase(Number.NaN)).toBe('flame');
    expect(lastFlamePhase(Number.NEGATIVE_INFINITY)).toBe('flame');
  });
});

describe('lastFlameTriggers truth table', () => {
  const s = (candles: number, status = 'active') => ({ candles, status });

  it('is true only for active 1+ to active 0', () => {
    expect(lastFlameTriggers(s(3), s(2))).toBe(false);
    expect(lastFlameTriggers(s(2), s(1))).toBe(false);
    expect(lastFlameTriggers(s(1), s(0))).toBe(true);
    expect(lastFlameTriggers(s(1), s(0, 'won'))).toBe(false);
    expect(lastFlameTriggers(s(1), s(0, 'lost'))).toBe(false);
    expect(lastFlameTriggers(s(0), s(0))).toBe(false);
    expect(lastFlameTriggers(s(0, 'active'), s(0, 'lost'))).toBe(false);
    expect(lastFlameTriggers(s(1, 'lost'), s(0, 'lost'))).toBe(false);
  });
});

const levelArb = fc.integer({ min: 1, max: 7 });
const rngValueArb = fc.integer({ min: 0, max: 9999 }).map((n) => n / 10000);
const actionArb: fc.Arbitrary<GateAction> = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: -1, max: 3 }).map((index): GateAction => ({ type: 'TOGGLE', index })) },
  { weight: 6, arbitrary: fc.constant<GateAction>({ type: 'TEST' }) },
  { weight: 3, arbitrary: fc.constant<GateAction>({ type: 'CONFIRM_REPEAT' }) },
  { weight: 1, arbitrary: fc.constant<GateAction>({ type: 'CANCEL_REPEAT' }) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(...GATE_IDS).map((behavior): GateAction => ({ type: 'SELECT', behavior })),
  },
  { weight: 2, arbitrary: fc.constant<GateAction>({ type: 'DIAGNOSE' }) },
  { weight: 2, arbitrary: fc.constant<GateAction>({ type: 'REVEAL_CLUE' }) },
);

describe('lastFlameTriggers over real rounds', () => {
  it('fires at most once per round, exactly on the step candles first reach 0', () => {
    // **Validates: Requirements 9, 16**
    fc.assert(
      fc.property(levelArb, rngValueArb, fc.array(actionArb, { maxLength: 60 }), (level, seed, actions) => {
        let state = newRound(level, () => seed);
        let fired = 0;
        for (const action of actions) {
          const next = reduce(state, action);
          const fires = lastFlameTriggers(state, next);
          expect(fires).toBe(state.candles > 0 && next.candles === 0 && next.status === 'active');
          if (fires) {
            fired++;
            expect(state.status).toBe('active');
          }
          state = next;
        }
        expect(fired).toBeLessThanOrEqual(1);
        if (state.candles === 0 && fired === 0) {
          // Only possible when no step took a candle to zero from above (round started at 0).
          expect(newRound(level, () => seed).candles).toBe(0);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe('STATIC: controller.ts zero-candle wiring (text reads, not behaviour)', () => {
  const ctl: string = readFileSync(new URL('../controller.ts', import.meta.url), 'utf8');
  const code = ctl.replace(/\/\/.*$/gm, '');
  const body = (name: string): string => {
    const start = code.indexOf(`function ${name}(`);
    expect(start, name).toBeGreaterThanOrEqual(0);
    const next = code.indexOf('\nfunction ', start + 1);
    return code.slice(start, next < 0 ? undefined : next);
  };

  it('increments roundSeq in startLevel', () => {
    expect(body('startLevel')).toContain('roundSeq++');
    expect([...code.matchAll(/roundSeq\+\+/g)]).toHaveLength(1);
  });

  it('starts the sequence only once per round, keyed by the round id', () => {
    const apply = body('apply');
    expect(apply).toContain('lastFlameTriggers(prev, next)');
    expect(apply).toContain('lastFlame?.round !== roundSeq');
    expect([...code.matchAll(/lastFlame = \{ round:/g)]).toHaveLength(1);
  });

  it('calls clearLastFlame in startLevel, goTitle, openPractice, unmountGates and on a non-active result', () => {
    for (const fn of ['startLevel', 'goTitle', 'openPractice', 'unmountGates']) {
      expect(body(fn), fn).toContain('clearLastFlame()');
    }
    expect(body('apply')).toMatch(/if \(next\.status !== 'active'\) clearLastFlame\(\)/);
  });

  it('passes lastFlameElapsed only for the current round at zero candles', () => {
    const r = body('renderContent');
    expect(r).toContain('lastFlame.round === roundSeq');
    expect(r).toContain("game.status === 'active'");
    expect(r).toContain('game.candles === 0');
    expect(r).toMatch(/\.\.\.\(lfElapsed !== null \? \{ lastFlameElapsed: lfElapsed \} : \{\}\)/);
    expect([...code.matchAll(/lastFlameElapsed/g)]).toHaveLength(1);
  });

  it('skips breath and timer under reduced scares and motion, and ties no thunder to candles', () => {
    const fx = body('startLastFlameEffects');
    expect(fx).toContain('if (progress.reducedScares) return;');
    expect(fx).toContain('prefersReducedMotion()');
    expect(fx).toContain('lastFlameBreath(');
    expect(fx).not.toContain('thunder');
    expect(body('apply')).not.toMatch(/thunder\([^)]*candles/);
    expect([...code.matchAll(/audio\?\.thunder\(\)/g)]).toHaveLength(1);
  });

  it('still has exactly one audio?.success()', () => {
    expect([...code.matchAll(/audio\?\.success\(\)/g)]).toHaveLength(1);
  });
});
