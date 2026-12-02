// src/gates/__tests__/effects.test.ts
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { candleEffect, endingFor, locateContradiction, lossThunder, rowSources } from '../effects.js';
import { WRONG_NOT_ESTABLISHED, explainWrong } from '../evidence.js';
import type { EvidenceRow } from '../evidence.js';
import { GATE_INFO } from '../content.js';
import { CANDLES, newRound, reduce } from '../game.js';
import type { GateAction } from '../game.js';
import { GATE_IDS, INPUT_NAMES, allInputVectors, evaluate, inputKey, supportsArity } from '../logic.js';
import type { Bit, GateId } from '../logic.js';

const NUM_RUNS = 100;

const levelArb = fc.integer({ min: 1, max: 7 });
const rngValueArb = fc.integer({ min: 0, max: 9999 }).map((n) => n / 10000);

const actionArb: fc.Arbitrary<GateAction> = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: -1, max: 3 }).map((index): GateAction => ({ type: 'TOGGLE', index })) },
  { weight: 5, arbitrary: fc.constant<GateAction>({ type: 'TEST' }) },
  { weight: 2, arbitrary: fc.constant<GateAction>({ type: 'CONFIRM_REPEAT' }) },
  { weight: 1, arbitrary: fc.constant<GateAction>({ type: 'CANCEL_REPEAT' }) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(...GATE_IDS).map((behavior): GateAction => ({ type: 'SELECT', behavior })),
  },
  { weight: 2, arbitrary: fc.constant<GateAction>({ type: 'DIAGNOSE' }) },
  { weight: 3, arbitrary: fc.constant<GateAction>({ type: 'REVEAL_CLUE' }) },
);
const actionsArb = fc.array(actionArb, { minLength: 0, maxLength: 40 });

describe('candleEffect', () => {
  it('spent is true exactly when next === prev - 1, for every count pair 0..3', () => {
    for (let prev = 0; prev <= 3; prev++) {
      for (let next = 0; next <= 3; next++) {
        expect(candleEffect(prev, next).spent).toBe(next === prev - 1);
      }
    }
  });

  it('is not spent for non-integer or out-of-range previous counts', () => {
    expect(candleEffect(0, -1).spent).toBe(false);
    expect(candleEffect(4, 3).spent).toBe(false);
    expect(candleEffect(1.5, 0.5).spent).toBe(false);
    expect(candleEffect(Number.NaN, Number.NaN).spent).toBe(false);
  });

  // Feature: possessed-gates, Property 11: Candle effect fires iff a candle is consumed
  it('Property 11: Candle effect fires iff a candle is consumed', () => {
    // **Validates: Requirements 16.1, 16.2, 16.3**
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        let state = newRound(level, () => seed);
        let spentSteps = 0;
        for (const action of actions) {
          const next = reduce(state, action);
          const { spent } = candleEffect(state.candles, next.candles);
          expect(spent).toBe(next.candles === state.candles - 1);
          if (spent) spentSteps += 1;
          state = next;
        }
        expect(spentSteps).toBe(CANDLES - state.candles);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

const inputCountArb = fc.constantFrom<1 | 2 | 3>(1, 2, 3);
const GATE_ARITY_PAIRS: readonly (readonly [GateId, 1 | 2 | 3])[] = GATE_IDS.flatMap((g) =>
  ([1, 2, 3] as const).filter((n) => supportsArity(g, n)).map((n) => [g, n] as const),
);
const gateArityArb = fc.constantFrom(...GATE_ARITY_PAIRS);
const bitArb = fc.constantFrom<Bit>(0, 1);

function rowsArb(n: 1 | 2 | 3): fc.Arbitrary<EvidenceRow[]> {
  return fc.array(
    fc.record({
      inputs: fc.array(bitArb, { minLength: n, maxLength: n }),
      out: bitArb,
    }),
    { minLength: 0, maxLength: 12 },
  );
}

describe('rowSources', () => {
  function check(n: 1 | 2 | 3, evidence: EvidenceRow[], clues: EvidenceRow[]): void {
    const evBefore = JSON.stringify(evidence);
    const clBefore = JSON.stringify(clues);
    const result = rowSources(n, evidence, clues);
    const vectors = allInputVectors(n);

    expect(result).toHaveLength(1 << n);
    const tested = new Set(evidence.map((r) => inputKey(r.inputs)));
    const clued = new Set(clues.map((r) => inputKey(r.inputs)));
    result.forEach((row, i) => {
      expect(row.inputs).toEqual(vectors[i]);
      const key = inputKey(row.inputs);
      expect(['tested', 'clue', 'unseen']).toContain(row.source);
      if (tested.has(key)) expect(row.source).toBe('tested');
      else if (clued.has(key)) expect(row.source).toBe('clue');
      else expect(row.source).toBe('unseen');
      // iff checks
      expect(row.source === 'tested').toBe(tested.has(key));
      expect(row.source === 'clue').toBe(clued.has(key) && !tested.has(key));
    });
    expect(JSON.stringify(evidence)).toBe(evBefore);
    expect(JSON.stringify(clues)).toBe(clBefore);
  }

  // Feature: possessed-gates, Property 12: Row sources partition the table
  it('Property 12: Row sources partition the table (real game states)', () => {
    // **Validates: Requirements 17.2, 17.3, 17.4, 17.11**
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        let state = newRound(level, () => seed);
        for (const action of actions) state = reduce(state, action);
        check(state.inputCount, state.evidence, state.clues);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 12: Row sources partition the table
  it('Property 12: Row sources partition the table (arbitrary rows)', () => {
    // **Validates: Requirements 17.2, 17.3, 17.4, 17.11**
    fc.assert(
      fc.property(
        inputCountArb.chain((n) => fc.tuple(fc.constant(n), rowsArb(n), rowsArb(n))),
        ([n, evidence, clues]) => {
          check(n, evidence, clues);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('locateContradiction and explainWrong', () => {
  const vecText = (inputs: readonly Bit[]): string =>
    inputs.map((v, i) => `${INPUT_NAMES[i] ?? '?'}=${v}`).join(', ');

  function check(
    n: 1 | 2 | 3,
    guess: GateId,
    measured: readonly EvidenceRow[],
    clues: readonly EvidenceRow[],
  ): void {
    const found = locateContradiction(guess, measured, clues);
    const contradicts = (r: EvidenceRow): boolean => evaluate(guess, r.inputs) !== r.out;
    const anyContradiction = measured.some(contradicts) || clues.some(contradicts);
    const text = explainWrong(guess, measured, clues);

    // null iff no recorded row contradicts the guess
    expect(found === null).toBe(!anyContradiction);

    // vectors that are neither measured nor clued must never be named
    const recorded = new Set([...measured, ...clues].map((r) => inputKey(r.inputs)));
    for (const v of allInputVectors(n)) {
      if (!recorded.has(inputKey(v))) expect(text).not.toContain(`(${vecText(v)})`);
    }

    if (found === null) {
      expect(text).toBe(WRONG_NOT_ESTABLISHED);
      expect(text).not.toMatch(/[ABC]=\d/);
      return;
    }

    // same reference, from the right list, first contradicting, measured preferred
    if (found.source === 'tested') {
      expect(measured.includes(found.row)).toBe(true);
      expect(found.row).toBe(measured.find(contradicts));
    } else {
      expect(measured.some(contradicts)).toBe(false);
      expect(clues.includes(found.row)).toBe(true);
      expect(found.row).toBe(clues.find(contradicts));
    }
    expect(evaluate(guess, found.row.inputs)).not.toBe(found.row.out);

    // wording is grounded in exactly that row
    const name = GATE_INFO[guess].technical.replace(' (fault)', '');
    const predicted = evaluate(guess, found.row.inputs) === 1 ? 'ON' : 'OFF';
    const recordedWord = found.row.out === 1 ? 'ON' : 'OFF';
    const lead = found.source === 'tested' ? 'your test recorded' : 'the provided clue shows';
    expect(text).toBe(
      `${name} predicts ${predicted} for this input (${vecText(found.row.inputs)}), but ${lead} ${recordedWord}.`,
    );
    expect(text.match(/\(([^)]*)\)/g)).toEqual([`(${vecText(found.row.inputs)})`]);
  }

  // Feature: possessed-gates, Property 15: Contradiction wording is grounded in a recorded row
  it('Property 15: Contradiction wording is grounded in a recorded row (real game states)', () => {
    // **Validates: Requirements 6.4, 6.10, 6.11**
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, fc.nat(), (level, seed, actions, pick) => {
        let state = newRound(level, () => seed);
        for (const action of actions) state = reduce(state, action);
        const guess = state.candidates[pick % state.candidates.length] as GateId;
        check(state.inputCount, guess, state.evidence, state.clues);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: possessed-gates, Property 15: Contradiction wording is grounded in a recorded row
  it('Property 15: Contradiction wording is grounded in a recorded row (arbitrary rows)', () => {
    // **Validates: Requirements 6.4, 6.10, 6.11**
    fc.assert(
      fc.property(
        gateArityArb.chain(([guess, n]) =>
          fc.tuple(fc.constant(n), fc.constant(guess), rowsArb(n), rowsArb(n)),
        ),
        ([n, guess, measured, clues]) => {
          check(n, guess, measured, clues);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('gate/arity pairs cover one-, two- and three-input cases', () => {
    for (const [g, n] of GATE_ARITY_PAIRS) {
      expect(supportsArity(g, n)).toBe(true);
    }
    const arities = new Set(GATE_ARITY_PAIRS.map(([, n]) => n));
    expect(arities.has(1)).toBe(true);
    expect(arities.has(2)).toBe(true);
    expect(arities.has(3)).toBe(true);
    const has = (g: GateId, n: number): boolean => GATE_ARITY_PAIRS.some(([pg, pn]) => pg === g && pn === n);
    expect(has('NOT', 1)).toBe(true);
    expect(has('BUFFER', 1)).toBe(true);
    expect(has('AND', 2)).toBe(true);
    expect(has('AND', 3)).toBe(true);
    expect(has('AND', 1)).toBe(false);
  });

  it('locateContradiction still rejects a row whose width the gate does not support', () => {
    expect(() => locateContradiction('AND', [], [{ inputs: [0], out: 0 }])).toThrow(RangeError);
  });
});

describe('lossThunder', () => {
  it('is true only for active -> lost with scares not reduced', () => {
    expect(lossThunder({ status: 'active' }, { status: 'lost' }, false)).toBe(true);
    expect(lossThunder({ status: 'lost' }, { status: 'lost' }, false)).toBe(false);
    expect(lossThunder({ status: 'active' }, { status: 'active' }, false)).toBe(false);
    expect(lossThunder({ status: 'active' }, { status: 'won' }, false)).toBe(false);
    expect(lossThunder({ status: 'active' }, { status: 'lost' }, true)).toBe(false);
  });

  it('is false when candles reach 0 but the round is still active', () => {
    const prev = { ...newRound(1, () => 0), candles: 1 };
    const next = { ...prev, candles: 0 };
    expect(next.status).toBe('active');
    expect(lossThunder(prev, next, false)).toBe(false);
  });

  it('fires at most once per sequence, exactly when status first becomes lost', () => {
    // **Validates: Requirements 16.1, 16.2**
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        let state = newRound(level, () => seed);
        let fired = 0;
        for (const action of actions) {
          const next = reduce(state, action);
          const t = lossThunder(state, next, false);
          expect(t).toBe(state.status !== 'lost' && next.status === 'lost');
          if (next.candles === 0 && next.status === 'active') expect(t).toBe(false);
          if (t) fired += 1;
          state = next;
        }
        expect(fired).toBeLessThanOrEqual(1);
        expect(fired).toBe(state.status === 'lost' ? 1 : 0);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('endingFor', () => {
  const st = (status: string) => ({ status });

  it('maps only active to won and active to lost', () => {
    expect(endingFor(st('active'), st('won'))).toBe('win');
    expect(endingFor(st('active'), st('lost'))).toBe('loss');
    expect(endingFor(st('active'), st('active'))).toBeNull();
    expect(endingFor(st('won'), st('won'))).toBeNull();
    expect(endingFor(st('lost'), st('lost'))).toBeNull();
  });

  it('is null for an ambiguous submit, a first wrong guess and reaching zero candles', () => {
    const T = (index: number): GateAction => ({ type: 'TOGGLE', index });
    const TEST: GateAction = { type: 'TEST' };
    // Level 1, hidden AND. One test (00) leaves AND and OR... ambiguous submit.
    const one = [TEST, { type: 'SELECT', behavior: 'AND' }, { type: 'DIAGNOSE' }] as GateAction[];
    let s = newRound(1, () => 0);
    for (const a of one) {
      const next = reduce(s, a);
      expect(endingFor(s, next)).toBeNull();
      s = next;
    }
    expect(s.lastFeedback?.id.startsWith('ambiguous-')).toBe(true);
    // First wrong guess with a unique match left.
    s = newRound(1, () => 0);
    for (const a of [TEST, T(0), TEST] as GateAction[]) s = reduce(s, a);
    for (const a of [{ type: 'SELECT', behavior: 'STUCK_ON' }, { type: 'DIAGNOSE' }] as GateAction[]) {
      const next = reduce(s, a);
      expect(endingFor(s, next)).toBeNull();
      s = next;
    }
    expect(s.lastFeedback?.id.startsWith('wrong-')).toBe(true);
    expect(s.status).toBe('active');
    // Candles reaching zero.
    s = newRound(1, () => 0);
    const seq: GateAction[] = [TEST, T(0), T(1), TEST, TEST, { type: 'CONFIRM_REPEAT' }];
    for (const a of seq) {
      const next = reduce(s, a);
      expect(endingFor(s, next)).toBeNull();
      s = next;
    }
    expect(s.candles).toBe(0);
    expect(s.status).toBe('active');
  });

  it('Property: non-null at most once per round, win when first won, loss when first lost', () => {
    // **Validates: ending is recorded once per round**
    fc.assert(
      fc.property(levelArb, rngValueArb, actionsArb, (level, seed, actions) => {
        let state = newRound(level, () => seed);
        let endings = 0;
        for (const action of actions) {
          const next = reduce(state, action);
          const e = endingFor(state, next);
          if (e !== null) endings++;
          expect(e === 'win').toBe(state.status === 'active' && next.status === 'won');
          expect(e === 'loss').toBe(state.status === 'active' && next.status === 'lost');
          state = next;
        }
        expect(endings).toBeLessThanOrEqual(1);
        expect(endings).toBe(state.status === 'active' ? 0 : 1);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
