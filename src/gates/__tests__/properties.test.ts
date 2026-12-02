// src/gates/__tests__/properties.test.ts
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { AMBIGUOUS_SUBMIT, classify, matchingCandidates, possibleBehaviors } from '../evidence.js';
import { GATE_IDS, inputKey } from '../logic.js';
import { getLevel } from '../levels.js';
import { literalOut } from './literalTables.js';

const NUM_RUNS = 100;

const levelArb = fc.integer({ min: 1, max: 7 });
const rngValueArb = fc.integer({ min: 0, max: 9999 }).map((n) => n / 10000);

const actionArb: fc.Arbitrary<GateAction> = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: -1, max: 3 }).map((index): GateAction => ({ type: 'TOGGLE', index })) },
  { weight: 5, arbitrary: fc.constant<GateAction>({ type: 'TEST' }) },
  { weight: 1, arbitrary: fc.constant<GateAction>({ type: 'CONFIRM_REPEAT' }) },
  { weight: 1, arbitrary: fc.constant<GateAction>({ type: 'CANCEL_REPEAT' }) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(...GATE_IDS).map((behavior): GateAction => ({ type: 'SELECT', behavior })),
  },
  { weight: 2, arbitrary: fc.constant<GateAction>({ type: 'DIAGNOSE' }) },
  { weight: 3, arbitrary: fc.constant<GateAction>({ type: 'REVEAL_CLUE' }) },
);
const actionsArb = fc.array(actionArb, { minLength: 0, maxLength: 40 });

function step(
  level: number,
  seed: number,
  actions: readonly GateAction[],
  visit: (prev: GateState, action: GateAction, next: GateState) => void,
): GateState {
  let state = newRound(level, () => seed);
  for (const action of actions) {
    const next = reduce(state, action);
    visit(state, action, next);
    state = next;
  }
  return state;
}

describe('Possessed Gates properties', () => {
  // Feature: possessed-gates, Property 1: Hidden behavior and level are fixed; evidence matches the literal truth table
  it('Property 1: Hidden behavior and level are fixed; evidence matches the literal truth table', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        const start = newRound(level, () => seed);
        step(level, seed, actions, (_prev, _action, next) => {
          expect(next.behavior).toBe(start.behavior);
          expect(next.level).toBe(start.level);
          expect(next.candidates).toEqual(getLevel(level).candidates);
          for (const r of [...next.evidence, ...next.clues]) {
            expect(r.out).toBe(literalOut(next.behavior, inputKey(r.inputs)));
          }
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 2: The hidden behavior is never ruled out
  it('Property 2: The hidden behavior is never ruled out', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        step(level, seed, actions, (_prev, _action, next) => {
          const rows = [...next.evidence, ...next.clues];
          expect(classify(next.candidates, rows)[next.behavior]?.status).toBe('possible');
          expect(possibleBehaviors(next.candidates, rows)).toContain(next.behavior);
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 3: Candle accounting
  it('Property 3: Candle accounting', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        step(level, seed, actions, (prev, action, next) => {
          const known = prev.evidence.some((r) => inputKey(r.inputs) === inputKey(prev.inputs));
          const newRowTest =
            action.type === 'TEST' &&
            prev.status === 'active' &&
            prev.candles > 0 &&
            !prev.pendingRepeat &&
            !known;
          const confirmed =
            action.type === 'CONFIRM_REPEAT' &&
            prev.status === 'active' &&
            prev.pendingRepeat &&
            prev.candles > 0;
          const spent = newRowTest || confirmed ? 1 : 0;
          expect(next.candles).toBe(prev.candles - spent);
          expect(next.candles).toBeGreaterThanOrEqual(0);
          expect(next.candles).toBeLessThanOrEqual(3);
          expect(next.evidence.length).toBe(prev.evidence.length + (newRowTest ? 1 : 0));
          expect(next.evidence.length).toBeLessThanOrEqual(3);
          expect(next.evidence.length).toBeLessThanOrEqual(3 - next.candles);
          const keys = next.evidence.map((r) => inputKey(r.inputs));
          expect(new Set(keys).size).toBe(keys.length);
          expect(next.inputs).toHaveLength(getLevel(level).inputs);
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 4: Toggle invalidates output and preserves the record
  it('Property 4: Toggle invalidates output and preserves the record', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        step(level, seed, actions, (prev, action, next) => {
          if (action.type !== 'TOGGLE') return;
          const valid =
            prev.status === 'active' &&
            Number.isInteger(action.index) &&
            action.index >= 0 &&
            action.index < prev.inputCount;
          if (!valid) {
            expect(next).toBe(prev);
            return;
          }
          expect(next.displayed).toBe('untested');
          expect(next.pendingRepeat).toBe(false);
          expect(next.evidence).toEqual(prev.evidence);
          expect(next.candles).toBe(prev.candles);
          next.inputs.forEach((v, i) => {
            expect(v).toBe(i === action.index ? (prev.inputs[i] === 0 ? 1 : 0) : prev.inputs[i]);
          });
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 5: Attempts and endings
  it('Property 5: Attempts and endings', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        step(level, seed, actions, (prev, action, next) => {
          expect(next.attemptsLeft).toBeGreaterThanOrEqual(0);
          expect(next.attemptsLeft).toBeLessThanOrEqual(prev.attemptsLeft);
          if (prev.status !== 'active') {
            expect(next).toBe(prev);
            return;
          }
          if (action.type === 'SELECT') {
            if (!prev.candidates.includes(action.behavior) || prev.rejected.includes(action.behavior)) {
              expect(next).toBe(prev);
            }
            return;
          }
          if (action.type !== 'DIAGNOSE') {
            expect(next.attemptsLeft).toBe(prev.attemptsLeft);
            expect(next.status).toBe('active');
            return;
          }
          if (prev.selected === null) {
            expect(next).toBe(prev);
            return;
          }
          const guess = prev.selected;
          expect(next.candles).toBe(prev.candles);
          expect(next.evidence).toEqual(prev.evidence);
          expect(next.clues).toEqual(prev.clues);
          expect(next.inputs).toEqual(prev.inputs);
          expect(next.behavior).toBe(prev.behavior);
          const matching = matchingCandidates(prev.candidates, [...prev.evidence, ...prev.clues]);
          if (matching.includes(guess) && matching.length > 1) {
            expect(next.status).toBe('active');
            expect(next.attemptsLeft).toBe(prev.attemptsLeft);
            expect(next.rejected).toEqual(prev.rejected);
            expect(next.selected).toBe(prev.selected);
            expect(next.lastFeedback?.text).toBe(AMBIGUOUS_SUBMIT);
          } else if (matching.includes(guess)) {
            expect(matching).toEqual([prev.behavior]);
            expect(next.status).toBe('won');
          } else if (prev.attemptsLeft === 2) {
            expect(next.status).toBe('active');
            expect(next.attemptsLeft).toBe(1);
            expect(next.rejected).toContain(guess);
            expect(next.selected).toBeNull();
          } else {
            expect(next.status).toBe('lost');
            expect(next.attemptsLeft).toBe(0);
          }
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 8: Clues only appear at zero candles and never relight
  it('Property 8: Clues only grow at zero candles; candles never increase', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        step(level, seed, actions, (prev, action, next) => {
          expect(next.candles).toBeLessThanOrEqual(prev.candles);
          if (next.clues.length > prev.clues.length) {
            expect(action.type).toBe('REVEAL_CLUE');
            expect(prev.candles).toBe(0);
            expect(prev.pendingRepeat).toBe(false);
            expect(next.clues.length).toBe(prev.clues.length + 1);
            expect(next.guided).toBe(true);
            expect(next.evidence).toBe(prev.evidence);
            expect(next.candles).toBe(0);
            const clue = next.clues[next.clues.length - 1];
            const seen = [...prev.evidence, ...prev.clues].map((r) => inputKey(r.inputs));
            expect(seen).not.toContain(inputKey(clue?.inputs ?? []));
          } else {
            expect(next.clues).toBe(prev.clues);
          }
          expect(next.guided).toBe(next.clues.length > 0);
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 9: Wins need unique identification
  it('Property 9: A win means exactly one match, and it is the hidden rule', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        step(level, seed, actions, (prev, _action, next) => {
          if (prev.status === 'active' && next.status === 'won') {
            const m = matchingCandidates(next.candidates, [...next.evidence, ...next.clues]);
            expect(m).toEqual([next.behavior]);
            expect(next.selected).toBe(next.behavior);
          }
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 10: Guesses are spent only on contradicted submissions
  it('Property 10: attemptsLeft decreases only on contradicted submissions', () => {
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        step(level, seed, actions, (prev, action, next) => {
          if (next.attemptsLeft === prev.attemptsLeft) return;
          expect(action.type).toBe('DIAGNOSE');
          expect(prev.selected).not.toBeNull();
          const m = matchingCandidates(prev.candidates, [...prev.evidence, ...prev.clues]);
          expect(prev.selected === null ? true : m.includes(prev.selected)).toBe(false);
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 6: Finished rounds are frozen
  it('Property 6: Finished rounds are frozen', () => {
    fc.assert(
      fc.property(
        levelArb,
        rngValueArb,
        actionsArb,
        fc.array(actionArb, { minLength: 1, maxLength: 10 }),
        (level, seed, actions, later) => {
          let state = newRound(level, () => seed);
          for (const a of actions) state = reduce(state, a);
          if (state.status === 'active') return;
          for (const a of later) expect(reduce(state, a)).toBe(state);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 7: New round resets
  it('Property 7: New round resets', () => {
    fc.assert(
      fc.property(
        levelArb,
        rngValueArb,
        actionsArb,
        rngValueArb,
        fc.option(levelArb, { nil: undefined }),
        (level, seed, actions, nextSeed, nextLevel) => {
          const prior = step(level, seed, actions, () => undefined);
          const action: GateAction =
            nextLevel === undefined
              ? { type: 'NEW_ROUND', rng: () => nextSeed }
              : { type: 'NEW_ROUND', rng: () => nextSeed, level: nextLevel };
          const fresh = reduce(prior, action);
          const lv = getLevel(nextLevel ?? prior.level);
          const expectedBehavior =
            lv.candidates[Math.min(lv.candidates.length - 1, Math.floor(nextSeed * lv.candidates.length))];
          expect(fresh.level).toBe(lv.id);
          expect(fresh.behavior).toBe(expectedBehavior);
          expect(fresh.candidates).toEqual(lv.candidates);
          expect(fresh.inputs).toEqual(new Array(lv.inputs).fill(0));
          expect(fresh.displayed).toBe('untested');
          expect(fresh.candles).toBe(3);
          expect(fresh.attemptsLeft).toBe(2);
          expect(fresh.evidence).toEqual([]);
          expect(fresh.clues).toEqual([]);
          expect(fresh.guided).toBe(false);
          expect(fresh.lastFeedback).toBeNull();
          expect(fresh.rejected).toEqual([]);
          expect(fresh.selected).toBeNull();
          expect(fresh.pendingRepeat).toBe(false);
          expect(fresh.status).toBe('active');
          expect(fresh.revision).toBe(prior.revision + 1);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
