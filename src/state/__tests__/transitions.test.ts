// src/state/__tests__/transitions.test.ts
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { TEST_POINTS } from '../../simulation/types.js';
import type { FaultId, TestPoint } from '../../simulation/types.js';
import { SCENARIOS, FAULT_LABELS } from '../../scenarios/library.js';
import { applyEvent, retryRound } from '../transitions.js';
import type { TransitionResult } from '../transitions.js';
import { CHALLENGE_MAX_ATTEMPTS } from '../gameState.js';
import type { PlayingState, GameMode } from '../gameState.js';
import { initRoundFromScenario } from '../roundInit.js';

interface ProbeState {
  red: TestPoint | null;
  black: TestPoint | null;
}

function applyProbeClick(state: ProbeState, tp: TestPoint): ProbeState {
  if (state.red === null) {
    return { red: tp, black: null };
  }
  if (state.black === null) {
    if (state.red === tp) return { red: null, black: null };
    return { red: state.red, black: tp };
  }
  return { red: tp, black: null };
}

const ALL_TPS: TestPoint[] = ['TP1', 'TP2', 'TP3', 'TP4', 'TP5', 'TP6'];

// Feature: haunted-bench, Property 1: Probe state invariant under arbitrary click sequences
describe('P1: Probe state invariant under arbitrary click sequences', () => {
  it('red and black are always null or valid TestPoint, and never equal', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...ALL_TPS), { maxLength: 20 }),
        (clicks) => {
          let state: ProbeState = { red: null, black: null };
          for (const tp of clicks) {
            state = applyProbeClick(state, tp);
            expect(state.red === null || ALL_TPS.includes(state.red)).toBe(true);
            expect(state.black === null || ALL_TPS.includes(state.black)).toBe(true);
            if (state.red !== null && state.black !== null) {
              expect(state.red).not.toBe(state.black);
            }
          }
        }
      ),
      { numRuns: 200 }
    );
  });
});

// Feature: haunted-bench, Property 2: Candle count decrements exactly on successful measurements
describe('P2: Candle count formula max(0, 5-n)', () => {
  it('candleCount after n measurements equals max(0, 5-n)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 }), (n) => {
        let count = 5;
        for (let i = 0; i < n; i++) count = Math.max(0, count - 1);
        expect(count).toBe(Math.max(0, 5 - n));
        expect(count).toBeGreaterThanOrEqual(0);
        expect(count).toBeLessThanOrEqual(5);
      }),
      { numRuns: 100 }
    );
  });
});

// --- Helpers for the real transition tests ---
function scenarioFor(fault: FaultId) {
  return SCENARIOS.find(s => s.fault === fault)!;
}
function baseState(overrides: Partial<PlayingState> = {}): PlayingState {
  return { ...initRoundFromScenario('challenge', scenarioFor('F1')), ...overrides };
}
function asPlaying(r: TransitionResult): PlayingState {
  if (r.kind !== 'playing') throw new Error('expected a playing result');
  return r.state;
}
type Incorrect = Extract<TransitionResult, { kind: 'diagnosis'; outcome: 'incorrect' }>;
type Correct = Extract<TransitionResult, { kind: 'diagnosis'; outcome: 'correct' }>;
function asIncorrect(r: TransitionResult): Incorrect {
  if (r.kind !== 'diagnosis' || r.outcome !== 'incorrect') throw new Error('expected incorrect');
  return r;
}
function asCorrect(r: TransitionResult): Correct {
  if (r.kind !== 'diagnosis' || r.outcome !== 'correct') throw new Error('expected correct');
  return r;
}
function measureOnce(state: PlayingState, red: TestPoint, black: TestPoint): PlayingState {
  let s = asPlaying(applyEvent(state, { type: 'TEST_POINT_CLICKED', tp: red }));
  s = asPlaying(applyEvent(s, { type: 'TEST_POINT_CLICKED', tp: black }));
  return asPlaying(applyEvent(s, { type: 'MEASURE' }));
}
function submit(state: PlayingState, fault: FaultId): TransitionResult {
  const selected = asPlaying(applyEvent(state, { type: 'DIAGNOSIS_SELECTED', fault }));
  return applyEvent(selected, { type: 'DIAGNOSIS_SUBMITTED' });
}

describe('Probe click transitions', () => {
  it('3.1: first click places red probe', () => {
    const s = asPlaying(applyEvent(baseState(), { type: 'TEST_POINT_CLICKED', tp: 'TP1' }));
    expect(s.probes.red).toBe('TP1');
    expect(s.probes.black).toBeNull();
  });
  it('3.2: second different click places black probe', () => {
    const s = baseState({ probes: { red: 'TP1', black: null } });
    const n = asPlaying(applyEvent(s, { type: 'TEST_POINT_CLICKED', tp: 'TP3' }));
    expect(n.probes.red).toBe('TP1');
    expect(n.probes.black).toBe('TP3');
  });
  it('3.3: clicking red probe point removes it', () => {
    const s = baseState({ probes: { red: 'TP1', black: null } });
    const n = asPlaying(applyEvent(s, { type: 'TEST_POINT_CLICKED', tp: 'TP1' }));
    expect(n.probes.red).toBeNull();
    expect(n.probes.black).toBeNull();
  });
  it('3.4: click when both placed moves red to new point, clears black', () => {
    const s = baseState({ probes: { red: 'TP1', black: 'TP3' } });
    const n = asPlaying(applyEvent(s, { type: 'TEST_POINT_CLICKED', tp: 'TP5' }));
    expect(n.probes.red).toBe('TP5');
    expect(n.probes.black).toBeNull();
  });
});

describe('Probe invariant with real transitions', () => {
  it('red and black are never equal when both are set', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...TEST_POINTS), { maxLength: 20 }),
        (clicks) => {
          let state = baseState();
          for (const tp of clicks) {
            state = asPlaying(applyEvent(state, { type: 'TEST_POINT_CLICKED', tp }));
            if (state.probes.red !== null && state.probes.black !== null) {
              expect(state.probes.red).not.toBe(state.probes.black);
            }
          }
        }
      ),
      { numRuns: 200 }
    );
  });
});

describe('MEASURE transitions', () => {
  it('candle decrements 5->4 on successful measurement', () => {
    const s = baseState({ probes: { red: 'TP1', black: 'TP6' } });
    expect(asPlaying(applyEvent(s, { type: 'MEASURE' })).candleCount).toBe(4);
  });
  it('candle decrements 1->0', () => {
    const s = baseState({ candleCount: 1, probes: { red: 'TP1', black: 'TP6' } });
    expect(asPlaying(applyEvent(s, { type: 'MEASURE' })).candleCount).toBe(0);
  });
  it('stays 0 when already 0, and the state is unchanged', () => {
    const s = baseState({ candleCount: 0, probes: { red: 'TP1', black: 'TP6' } });
    const n = asPlaying(applyEvent(s, { type: 'MEASURE' }));
    expect(n.candleCount).toBe(0);
    expect(n.evidenceLog).toHaveLength(0);
    expect(n).toEqual(s);
  });
  it('one probe placed leaves state unchanged', () => {
    const s = baseState({ probes: { red: 'TP1', black: null } });
    const n = asPlaying(applyEvent(s, { type: 'MEASURE' }));
    expect(n).toEqual(s);
    expect(n.candleCount).toBe(5);
    expect(n.evidenceLog).toHaveLength(0);
  });
  it('evidence log grows by one with index 1', () => {
    const s = baseState({ probes: { red: 'TP2', black: 'TP6' } });
    const n = asPlaying(applyEvent(s, { type: 'MEASURE' }));
    expect(n.evidenceLog).toHaveLength(1);
    expect(n.evidenceLog[0]!.index).toBe(1);
  });
  it('Learning mode does not decrement candles', () => {
    const s = { ...initRoundFromScenario('learning', scenarioFor('F1')), probes: { red: 'TP1' as TestPoint, black: 'TP6' as TestPoint } };
    const n = asPlaying(applyEvent(s, { type: 'MEASURE' }));
    expect(n.candleCount).toBe(5);
    expect(n.evidenceLog).toHaveLength(1);
  });
  it('the reading comes from the scenario fault', () => {
    const f1 = measureOnce(baseState(), 'TP2', 'TP6');
    expect(f1.multimeterDisplay).toEqual({ kind: 'voltage', value: 0 });
    const h1 = measureOnce(
      { ...initRoundFromScenario('challenge', scenarioFor('H1')) },
      'TP2',
      'TP6',
    );
    expect(h1.multimeterDisplay.kind).toBe('voltage');
    if (h1.multimeterDisplay.kind === 'voltage') {
      expect(h1.multimeterDisplay.value).toBeCloseTo(6.12, 2);
    }
  });
});

describe('Candle property with real transitions', () => {
  it('candleCount is max(0, 5-n) after n measurements; other events leave it alone', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 8 }), (n) => {
        let s = baseState();
        for (let i = 0; i < n; i++) s = measureOnce(s, 'TP1', 'TP6');
        expect(s.candleCount).toBe(Math.max(0, 5 - n));

        const before = s.candleCount;
        s = asPlaying(applyEvent(s, { type: 'TEST_POINT_CLICKED', tp: 'TP3' }));
        expect(s.candleCount).toBe(before);
        s = asPlaying(applyEvent(s, { type: 'DIAGNOSIS_SELECTED', fault: 'F2' }));
        expect(s.candleCount).toBe(before);
        s = asPlaying(applyEvent(s, { type: 'HINT_REQUESTED' }));
        expect(s.candleCount).toBe(before);
      }),
      { numRuns: 100 }
    );
  });
});

describe('DIAGNOSIS_SUBMITTED basics', () => {
  it('correct diagnosis returns outcome correct', () => {
    const r = submit(baseState(), 'F1');
    expect(r.kind).toBe('diagnosis');
    expect(asCorrect(r).outcome).toBe('correct');
  });
  it('incorrect diagnosis returns outcome incorrect', () => {
    const r = submit(baseState(), 'F2');
    expect(r.kind).toBe('diagnosis');
    expect(asIncorrect(r).outcome).toBe('incorrect');
  });
  it('no selection returns playing state unchanged', () => {
    const s = baseState({ diagnosisSelection: null });
    const r = applyEvent(s, { type: 'DIAGNOSIS_SUBMITTED' });
    expect(r.kind).toBe('playing');
    expect(asPlaying(r)).toBe(s);
  });
});

describe('Correct diagnosis and repair', () => {
  it('F1 repair moves the lamp from 0 V to 9 V', () => {
    const { repair } = asCorrect(submit(baseState(), 'F1'));
    expect(repair.before.lamp).toEqual({ kind: 'voltage', value: 0 });
    expect(repair.after.lamp).toEqual({ kind: 'voltage', value: 9 });
    expect(repair.circuitAfter).toBe('fault-free');
  });
  it('H2 repair moves the lamp from 6.12 V to 9 V', () => {
    const s = initRoundFromScenario('challenge', scenarioFor('H2'));
    const { repair } = asCorrect(submit(s, 'H2'));
    expect(repair.before.lamp.kind).toBe('voltage');
    if (repair.before.lamp.kind === 'voltage') {
      expect(repair.before.lamp.value).toBeCloseTo(6.12, 2);
    }
    expect(repair.after.lamp).toEqual({ kind: 'voltage', value: 9 });
  });
});

describe('Retry keeps the round', () => {
  it('keeps scenario, evidence, candles, attempts, probes and hint level', () => {
    const original = baseState();
    let s = measureOnce(original, 'TP2', 'TP6');
    s = measureOnce(s, 'TP3', 'TP6');
    const evidenceBefore = [...s.evidenceLog];
    expect(evidenceBefore).toHaveLength(2);

    const result = asIncorrect(submit(s, 'F2'));
    const retried = retryRound(result.state);

    expect(retried.scenario).toBe(original.scenario);
    expect(retried.scenario.fault).toBe('F1');
    expect(retried.evidenceLog).toEqual(evidenceBefore);
    expect(result.state.candleCount).toBe(2);
    expect(retried.candleCount).toBe(result.state.candleCount);
    expect(retried.attemptsUsed).toBe(1);
    expect(retried.probes).toEqual(result.state.probes);
    expect(retried.hintLevel).toBe(result.state.hintLevel);
    expect(retried.diagnosisSelection).toBeNull();
  });

  it('is deterministic and pure', () => {
    const s = baseState({ diagnosisSelection: 'F2' });
    expect(retryRound(retryRound(s))).toEqual(retryRound(s));
    expect(retryRound(s).diagnosisSelection).toBeNull();
    expect(s.diagnosisSelection).toBe('F2');
  });

  it('property: retry preserves scenario and evidence for every scenario', () => {
    const pairArb = fc
      .tuple(fc.constantFrom(...TEST_POINTS), fc.constantFrom(...TEST_POINTS))
      .filter(([a, b]) => a !== b);
    fc.assert(
      fc.property(
        fc.array(pairArb, { maxLength: 6 }),
        fc.constantFrom<GameMode>('challenge', 'learning'),
        (pairs, mode) => {
          for (const scenario of SCENARIOS) {
            let s = initRoundFromScenario(mode, scenario);
            for (const [red, black] of pairs) s = measureOnce(s, red, black);
            const evidenceBefore = [...s.evidenceLog];
            const wrong = scenario.candidates.find(c => c !== scenario.fault)!;
            const result = asIncorrect(submit(s, wrong));
            const retried = retryRound(result.state);
            expect(retried.scenario).toBe(scenario);
            expect(retried.scenario.fault).toBe(scenario.fault);
            expect(retried.evidenceLog).toEqual(evidenceBefore);
            expect(retried.diagnosisSelection).toBeNull();
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});

describe('Challenge wrong diagnosis', () => {
  it('first wrong answer costs a candle and leaves one attempt', () => {
    const s = baseState();
    const r = asIncorrect(submit(s, 'F2'));
    expect(r.state.candleCount).toBe(4);
    expect(r.feedback.candlePenalty).toBe(1);
    expect(r.feedback.attemptsLeft).toBe(1);
    expect(r.roundOver).toBe(false);
    expect(r.feedback.hint).toBeNull();
    expect(r.state.scenario.fault).toBe('F1');
    expect(r.state.evidenceLog).toEqual(s.evidenceLog);
  });

  it('after 2 measurements a wrong answer leaves 2 candles', () => {
    let s = measureOnce(baseState(), 'TP1', 'TP6');
    s = measureOnce(s, 'TP2', 'TP6');
    expect(s.candleCount).toBe(3);
    expect(asIncorrect(submit(s, 'F2')).state.candleCount).toBe(2);
  });

  it('second wrong answer ends the round', () => {
    const first = asIncorrect(submit(baseState(), 'F2'));
    const second = asIncorrect(submit(retryRound(first.state), 'F3'));
    expect(second.roundOver).toBe(true);
    expect(second.feedback.attemptsLeft).toBe(0);
    expect(second.state.attemptsUsed).toBe(CHALLENGE_MAX_ATTEMPTS);
  });

  it('candle count floors at 0', () => {
    const r = asIncorrect(submit(baseState({ candleCount: 0 }), 'F2'));
    expect(r.state.candleCount).toBe(0);
    expect(r.feedback.candlePenalty).toBe(0);
  });

  it('accepts a diagnosis at zero candles', () => {
    const r = asCorrect(submit(baseState({ candleCount: 0 }), 'F1'));
    expect(r.outcome).toBe('correct');
    expect(r.state.candleCount).toBe(0);
  });

  it('feedback text never names the true fault', () => {
    const first = asIncorrect(submit(baseState(), 'F2'));
    const second = asIncorrect(submit(retryRound(first.state), 'F3'));
    for (const r of [first, second]) {
      expect(r.feedback.summary).not.toContain(FAULT_LABELS.F1);
      expect(r.feedback.detail).not.toContain(FAULT_LABELS.F1);
    }
  });
});

describe('Learning wrong diagnosis', () => {
  function learning(): PlayingState {
    return initRoundFromScenario('learning', scenarioFor('F1'));
  }

  it('keeps candles and evidence', () => {
    const s = measureOnce(learning(), 'TP2', 'TP6');
    const r = asIncorrect(submit(s, 'F2'));
    expect(r.state.candleCount).toBe(5);
    expect(r.state.evidenceLog).toEqual(s.evidenceLog);
    expect(r.feedback.candlePenalty).toBe(0);
  });

  it('hint level rises 1, 2, 3 and stays at 3; the round never ends', () => {
    let s = learning();
    const levels: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = asIncorrect(submit(s, 'F2'));
      expect(r.roundOver).toBe(false);
      levels.push(r.state.hintLevel);
      s = retryRound(r.state);
    }
    expect(levels).toEqual([1, 2, 3, 3, 3]);
  });

  it('feedback hint equals the state hint text; attemptsLeft is null', () => {
    const r = asIncorrect(submit(learning(), 'F2'));
    expect(typeof r.feedback.hint).toBe('string');
    expect(r.feedback.hint).not.toBe('');
    expect(r.feedback.hint).toBe(r.state.hintText);
    expect(r.feedback.attemptsLeft).toBeNull();
  });

  it('cites the contradicting measurement without naming the true fault', () => {
    const s = measureOnce(learning(), 'TP2', 'TP6');
    const r = asIncorrect(submit(s, 'F2'));
    expect(r.feedback.summary).toContain('measurement #1');
    expect(r.feedback.summary).not.toContain(FAULT_LABELS.F1);
    expect(r.feedback.detail).not.toContain(FAULT_LABELS.F1);
  });
});

describe('HINT_REQUESTED', () => {
  it('Learning mode raises the level 1, 2, 3, 3 with hint text', () => {
    let s = initRoundFromScenario('learning', scenarioFor('F1'));
    const levels: number[] = [];
    for (let i = 0; i < 4; i++) {
      s = asPlaying(applyEvent(s, { type: 'HINT_REQUESTED' }));
      levels.push(s.hintLevel);
      expect(typeof s.hintText).toBe('string');
      expect(s.hintText).not.toBe('');
    }
    expect(levels).toEqual([1, 2, 3, 3]);
  });

  it('Challenge mode ignores hint requests', () => {
    const s = baseState();
    const n = asPlaying(applyEvent(s, { type: 'HINT_REQUESTED' }));
    expect(n).toBe(s);
    expect(n.hintLevel).toBe(0);
  });
});

describe('Moving probes clears the stale reading', () => {
  const click = (s: PlayingState, tp: TestPoint): PlayingState =>
    asPlaying(applyEvent(s, { type: 'TEST_POINT_CLICKED', tp }));

  it('a new click or a click on the red probe blanks a displayed reading', () => {
    const measured = measureOnce(baseState(), 'TP2', 'TP6');
    expect(measured.multimeterDisplay.kind).toBe('voltage');

    const moved = click(measured, 'TP4');
    expect(moved.multimeterDisplay).toEqual({ kind: 'blank' });
    expect(moved.probes).toEqual({ red: 'TP4', black: null });

    const sameAsRed = click(measured, 'TP2');
    expect(sameAsRed.multimeterDisplay).toEqual({ kind: 'blank' });
  });

  it('placing probes keeps the display blank; measuring then moving blanks again', () => {
    let s = click(baseState(), 'TP1');
    expect(s.multimeterDisplay).toEqual({ kind: 'blank' });
    s = click(s, 'TP3');
    expect(s.multimeterDisplay).toEqual({ kind: 'blank' });
    s = asPlaying(applyEvent(s, { type: 'MEASURE' }));
    expect(s.multimeterDisplay.kind).toBe('voltage');
    s = click(s, 'TP3');
    expect(s.probes).toEqual({ red: 'TP3', black: null });
    expect(s.multimeterDisplay).toEqual({ kind: 'blank' });
  });

  it('removing the red probe blanks the display', () => {
    const s = baseState({
      probes: { red: 'TP1', black: null },
      multimeterDisplay: { kind: 'voltage', value: 9 },
    });
    const n = click(s, 'TP1');
    expect(n.probes).toEqual({ red: null, black: null });
    expect(n.multimeterDisplay).toEqual({ kind: 'blank' });
  });

  it('moving probes never measures or spends anything', () => {
    const measured = measureOnce(baseState(), 'TP2', 'TP6');
    expect(measured.candleCount).toBe(4);
    const evidence = [...measured.evidenceLog];
    expect(evidence).toHaveLength(1);
    let s = measured;
    for (const tp of ['TP1', 'TP3', 'TP3', 'TP5', 'TP4'] as TestPoint[]) {
      s = click(s, tp);
      expect(s.candleCount).toBe(4);
      expect(s.evidenceLog).toEqual(evidence);
      expect(s.attemptsUsed).toBe(0);
      expect(s.hintLevel).toBe(measured.hintLevel);
      expect(s.hintText).toBe(measured.hintText);
      expect(s.diagnosisSelection).toBe(measured.diagnosisSelection);
      expect(s.multimeterDisplay).toEqual({ kind: 'blank' });
    }
  });

  function exhausted(): PlayingState {
    return baseState({
      candleCount: 0,
      probes: { red: 'TP1', black: 'TP6' },
      multimeterDisplay: { kind: 'voltage', value: 9 },
      evidenceLog: [{ index: 1, red: 'TP1', black: 'TP6', result: { kind: 'voltage', value: 9 } }],
    });
  }

  it('with no candles left, moving probes blanks the display and MEASURE does nothing', () => {
    const start = exhausted();
    let s = click(start, 'TP2');
    s = click(s, 'TP5');
    expect(s.multimeterDisplay).toEqual({ kind: 'blank' });
    expect(s.candleCount).toBe(0);
    expect(s.evidenceLog).toEqual(start.evidenceLog);

    const after = asPlaying(applyEvent(s, { type: 'MEASURE' }));
    expect(after.evidenceLog).toEqual(start.evidenceLog);
    expect(after.candleCount).toBe(0);
    expect(after.multimeterDisplay).toEqual({ kind: 'blank' });
    expect(after).toEqual(s);
  });

  it('diagnosis stays usable in the exhausted, blanked state', () => {
    const start = exhausted();
    const blanked = click(click(start, 'TP2'), 'TP5');

    const wrong = asIncorrect(submit(blanked, 'F2'));
    expect(wrong.outcome).toBe('incorrect');
    expect(wrong.roundOver).toBe(false);
    expect(wrong.state.attemptsUsed).toBe(1);
    expect(wrong.state.candleCount).toBe(0);
    expect(wrong.feedback.candlePenalty).toBe(0);
    expect(wrong.state.evidenceLog).toEqual(start.evidenceLog);

    expect(asCorrect(submit(blanked, 'F1')).outcome).toBe('correct');
  });

  it('Learning mode: moving a probe keeps hint and evidence', () => {
    let s = measureOnce(initRoundFromScenario('learning', scenarioFor('F1')), 'TP2', 'TP6');
    s = asPlaying(applyEvent(s, { type: 'HINT_REQUESTED' }));
    expect(s.hintLevel).toBe(1);
    const moved = click(s, 'TP4');
    expect(moved.multimeterDisplay).toEqual({ kind: 'blank' });
    expect(moved.hintText).toBe(s.hintText);
    expect(moved.hintLevel).toBe(s.hintLevel);
    expect(moved.evidenceLog).toEqual(s.evidenceLog);
  });

  it('property: display is blank after any click; evidence counts only valid measurements', () => {
    type Step = { kind: 'click'; tp: TestPoint } | { kind: 'measure' };
    const stepArb: fc.Arbitrary<Step> = fc.oneof(
      fc.constantFrom(...TEST_POINTS).map(tp => ({ kind: 'click' as const, tp })),
      fc.constant({ kind: 'measure' as const }),
    );
    fc.assert(
      fc.property(fc.array(stepArb, { maxLength: 15 }), (steps) => {
        let s = initRoundFromScenario('challenge', scenarioFor('F1'));
        let expected = 0;
        for (const step of steps) {
          if (step.kind === 'click') {
            s = asPlaying(applyEvent(s, { type: 'TEST_POINT_CLICKED', tp: step.tp }));
            expect(s.multimeterDisplay).toEqual({ kind: 'blank' });
          } else {
            if (s.probes.red !== null && s.probes.black !== null && s.candleCount > 0) expected++;
            s = asPlaying(applyEvent(s, { type: 'MEASURE' }));
          }
          expect(s.evidenceLog.length).toBe(expected);
        }
      }),
      { numRuns: 100 }
    );
  });
});
