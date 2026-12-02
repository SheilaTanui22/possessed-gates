// src/gates/__tests__/game.test.ts
import { describe, it, expect } from 'vitest';
import {
  ATTEMPTS,
  CANDLES,
  canRevealClue,
  isRecorded,
  lanternText,
  matchSummary,
  newRound,
  reduce,
} from '../game.js';
import type { GateAction, GateState } from '../game.js';
import {
  AMBIGUOUS_SUBMIT,
  GATE_DISPLAY,
  MATCH_SUMMARY,
  explainLost,
  explainRight,
  explainWrong,
  matchingCandidates,
} from '../evidence.js';
import { getLevel } from '../levels.js';
import { MSG } from '../content.js';
import { evaluate, inputKey } from '../logic.js';
import { DEFAULT_PROGRESS, recordWin } from '../progress.js';

const rngAnd = () => 0;
const rngOr = () => 0.5;
const rngStuck = () => 0.99;

const L1 = (rng: () => number) => newRound(1, rng);

function run(state: GateState, ...actions: GateAction[]): GateState {
  return actions.reduce<GateState>((s, a) => reduce(s, a), state);
}

const toggleA: GateAction = { type: 'TOGGLE', index: 0 };
const toggleB: GateAction = { type: 'TOGGLE', index: 1 };
const test: GateAction = { type: 'TEST' };
const confirm: GateAction = { type: 'CONFIRM_REPEAT' };
const cancel: GateAction = { type: 'CANCEL_REPEAT' };
const diagnose: GateAction = { type: 'DIAGNOSE' };

const reveal: GateAction = { type: 'REVEAL_CLUE' };

function wonState(): GateState {
  const s = run(L1(rngAnd), test, toggleA, test, { type: 'SELECT', behavior: 'AND' }, diagnose);
  expect(s.status).toBe('won');
  return s;
}

function lostState(): GateState {
  const s = run(
    L1(rngAnd),
    test,
    toggleA,
    test,
    { type: 'SELECT', behavior: 'OR' },
    diagnose,
    { type: 'SELECT', behavior: 'STUCK_ON' },
    diagnose,
  );
  expect(s.status).toBe('lost');
  return s;
}

const everyAction: GateAction[] = [
  toggleA,
  toggleB,
  test,
  confirm,
  cancel,
  { type: 'SELECT', behavior: 'OR' },
  { type: 'SELECT', behavior: 'STUCK_ON' },
  diagnose,
  reveal,
];

describe('newRound', () => {
  it('starts with the documented values', () => {
    const s = L1(rngAnd);
    expect(s.level).toBe(1);
    expect(s.inputs).toEqual([0, 0]);
    expect(s.candles).toBe(CANDLES);
    expect(s.candles).toBe(3);
    expect(s.attemptsLeft).toBe(ATTEMPTS);
    expect(s.attemptsLeft).toBe(2);
    expect(s.displayed).toBe('untested');
    expect(s.evidence).toEqual([]);
    expect(s.clues).toEqual([]);
    expect(s.guided).toBe(false);
    expect(s.status).toBe('active');
    expect(s.selected).toBeNull();
    expect(s.pendingRepeat).toBe(false);
    expect(s.rejected).toEqual([]);
    expect(s.lastFeedback).toBeNull();
    expect(s.revision).toBe(0);
  });

  it('chooses the behavior from the injected rng', () => {
    expect(L1(() => 0).behavior).toBe('AND');
    expect(L1(() => 0.5).behavior).toBe('OR');
    expect(L1(() => 0.99).behavior).toBe('STUCK_ON');
    expect(L1(() => 1).behavior).toBe('STUCK_ON');
  });

  for (let n = 1; n <= 7; n++) {
    it(`level ${n}: start values match the level definition`, () => {
      const lv = getLevel(n);
      const s = newRound(n, rngAnd);
      expect(s.level).toBe(n);
      expect(s.inputCount).toBe(lv.inputs);
      expect(s.inputs).toHaveLength(lv.inputs);
      expect(s.inputs.every((b) => b === 0)).toBe(true);
      expect(s.candidates).toEqual(lv.candidates);
      expect(s.candles).toBe(3);
      expect(s.attemptsLeft).toBe(2);
    });

    it(`level ${n}: rng selects every candidate`, () => {
      const lv = getLevel(n);
      lv.candidates.forEach((g, i) => {
        const s = newRound(n, () => (i + 0.5) / lv.candidates.length);
        expect(s.behavior).toBe(g);
      });
    });
  }

  it('clamps out-of-range levels', () => {
    expect(newRound(0, rngAnd).level).toBe(1);
    expect(newRound(99, rngAnd).level).toBe(7);
  });
});

describe('toggling', () => {
  it('flips the chosen input, spends nothing, and keeps evidence', () => {
    const s0 = run(L1(rngOr), test);
    const s1 = reduce(s0, toggleA);
    expect(s1.inputs).toEqual([1, 0]);
    expect(s1.candles).toBe(s0.candles);
    expect(s1.evidence).toEqual(s0.evidence);
    expect(s1.displayed).toBe('untested');
    const s2 = reduce(s1, toggleB);
    expect(s2.inputs).toEqual([1, 1]);
    expect(s2.candles).toBe(s0.candles);
    const s3 = run(s2, toggleA, toggleB);
    expect(s3.inputs).toEqual([0, 0]);
  });

  it('clears the displayed output after a test', () => {
    const tested = run(L1(rngStuck), test);
    expect(tested.displayed).toBe(1);
    expect(reduce(tested, toggleB).displayed).toBe('untested');
  });

  it('rejects out-of-range or non-integer indices with the same object', () => {
    const l1 = L1(rngAnd);
    expect(reduce(l1, { type: 'TOGGLE', index: 2 })).toBe(l1);
    expect(reduce(l1, { type: 'TOGGLE', index: -1 })).toBe(l1);
    expect(reduce(l1, { type: 'TOGGLE', index: 0.5 })).toBe(l1);
    expect(reduce(l1, { type: 'TOGGLE', index: Number.NaN })).toBe(l1);
    const l2 = newRound(2, rngAnd);
    expect(reduce(l2, { type: 'TOGGLE', index: 1 })).toBe(l2);
    const l5 = newRound(5, rngAnd);
    expect(reduce(l5, { type: 'TOGGLE', index: 3 })).toBe(l5);
    expect(reduce(l5, { type: 'TOGGLE', index: 2 }).inputs).toEqual([0, 0, 1]);
  });

  it('does not mutate the previous inputs array', () => {
    const s0 = L1(rngAnd);
    const s1 = reduce(s0, toggleA);
    expect(s0.inputs).toEqual([0, 0]);
    expect(s1.inputs).not.toBe(s0.inputs);
  });
});

describe('testing', () => {
  it('spends one candle and records one row per new test', () => {
    const s0 = L1(rngOr);
    const s1 = reduce(s0, test);
    expect(s1.candles).toBe(2);
    expect(s1.evidence).toEqual([{ inputs: [0, 0], out: 0 }]);
    expect(s1.displayed).toBe(0);
    const s2 = run(s1, toggleA, test);
    expect(s2.candles).toBe(1);
    expect(s2.evidence).toEqual([
      { inputs: [0, 0], out: 0 },
      { inputs: [1, 0], out: 1 },
    ]);
    expect(s2.displayed).toBe(1);
    const s3 = run(s2, toggleB, test);
    expect(s3.candles).toBe(0);
    expect(s3.evidence).toHaveLength(3);
    expect(s3.evidence[2]).toEqual({ inputs: [1, 1], out: 1 });
  });

  it('reports the lantern text with input names', () => {
    const s = run(L1(rngOr), toggleA, test);
    expect(s.lastFeedback?.text).toBe('A=1, B=0: the lantern is ON.');
    expect(s.lastFeedback?.text).toBe(lanternText([1, 0], 1));
    const one = run(newRound(2, rngAnd), test);
    expect(one.lastFeedback?.text).toMatch(/^A=0: the lantern is (ON|OFF)\.$/);
  });

  it('records one-input rows of length 1', () => {
    const s = run(newRound(2, rngAnd), test, toggleA, test);
    expect(s.evidence.map((r) => r.inputs)).toEqual([[0], [1]]);
    expect(s.candles).toBe(1);
  });

  it('rejects a test at zero candles with the same object', () => {
    const spent = run(L1(rngAnd), test, toggleA, test, toggleB, test);
    expect(spent.candles).toBe(0);
    const ready = reduce(spent, toggleA);
    const after = reduce(ready, test);
    expect(after).toBe(ready);
    expect(after.lastFeedback).toBe(ready.lastFeedback);
    expect(after.evidence).toBe(ready.evidence);
  });

  it('keeps at most three unique rows, since only three candles exist', () => {
    let s = L1(rngOr);
    const actions: GateAction[] = [
      test,
      toggleA,
      test,
      toggleB,
      test,
      toggleA,
      test,
      toggleB,
      test,
      toggleA,
      test,
    ];
    for (const a of actions) {
      s = reduce(s, a);
      expect(s.evidence.length).toBeLessThanOrEqual(3);
      const keys = s.evidence.map((r) => r.inputs.join(''));
      expect(new Set(keys).size).toBe(keys.length);
    }
    expect(s.candles).toBe(0);
    expect(s.evidence).toHaveLength(3);
  });

  it('never spends two candles on a double TEST of the same inputs', () => {
    const s = run(L1(rngOr), test, test);
    expect(s.candles).toBe(2);
    expect(s.pendingRepeat).toBe(true);
    expect(isRecorded(s)).toBe(true);
  });

  it('keeps the hidden behavior through tests and wrong answers', () => {
    let s = L1(rngStuck);
    const seq: GateAction[] = [
      test,
      toggleA,
      test,
      { type: 'SELECT', behavior: 'AND' },
      diagnose,
      toggleB,
      test,
      { type: 'SELECT', behavior: 'OR' },
      diagnose,
    ];
    for (const a of seq) {
      s = reduce(s, a);
      expect(s.behavior).toBe('STUCK_ON');
    }
    expect(s.status).toBe('lost');
  });

  it('with zero candles, SELECT and DIAGNOSE still work', () => {
    const spent = run(L1(rngAnd), test, toggleA, test, toggleB, test);
    expect(spent.candles).toBe(0);
    const picked = reduce(spent, { type: 'SELECT', behavior: 'AND' });
    expect(picked.selected).toBe('AND');
    expect(reduce(picked, diagnose).status).toBe('won');
    expect(reduce(picked, diagnose).guided).toBe(false);
  });
});

describe('repeated tests', () => {
  it('warns on a known input without spending a candle', () => {
    const tested = reduce(L1(rngAnd), test);
    const warned = reduce(tested, test);
    expect(warned).not.toBe(tested);
    expect(warned.pendingRepeat).toBe(true);
    expect(warned.candles).toBe(tested.candles);
    expect(warned.evidence).toEqual(tested.evidence);
    expect(warned.lastFeedback?.text).toBe(MSG.repeatWarning);
  });

  it('rejects another test while a repeat is pending', () => {
    const warned = run(L1(rngAnd), test, test);
    expect(reduce(warned, test)).toBe(warned);
  });

  it('cancel clears the flag at no cost', () => {
    const warned = run(L1(rngAnd), test, test);
    const cancelled = reduce(warned, cancel);
    expect(cancelled.pendingRepeat).toBe(false);
    expect(cancelled.candles).toBe(warned.candles);
    expect(cancelled.evidence).toEqual(warned.evidence);
  });

  it('confirm spends one candle and adds no row', () => {
    const warned = run(L1(rngOr), test, test);
    const confirmed = reduce(warned, confirm);
    expect(confirmed.candles).toBe(warned.candles - 1);
    expect(confirmed.evidence).toEqual(warned.evidence);
    expect(confirmed.evidence).toHaveLength(1);
    expect(confirmed.pendingRepeat).toBe(false);
    expect(confirmed.displayed).toBe(0);
  });

  it('confirm is rejected at zero candles', () => {
    const spent = run(L1(rngAnd), test, toggleA, test, toggleB, test);
    const warnedAttempt = reduce(spent, confirm);
    expect(warnedAttempt).toBe(spent);
  });

  it('toggling clears a pending repeat without spending', () => {
    const warned = run(L1(rngAnd), test, test);
    const toggled = reduce(warned, toggleA);
    expect(toggled.pendingRepeat).toBe(false);
    expect(toggled.candles).toBe(warned.candles);
    expect(toggled.displayed).toBe('untested');
  });

  it('rejects confirm and cancel when no repeat is pending', () => {
    const s = L1(rngAnd);
    expect(reduce(s, confirm)).toBe(s);
    expect(reduce(s, cancel)).toBe(s);
  });
});

describe('selecting and diagnosing', () => {
  it('rejects diagnose without a selection', () => {
    const s = L1(rngAnd);
    expect(reduce(s, diagnose)).toBe(s);
  });

  it('selecting changes only the selection', () => {
    const s = L1(rngAnd);
    const picked = reduce(s, { type: 'SELECT', behavior: 'OR' });
    expect(picked.selected).toBe('OR');
    expect(picked.candles).toBe(s.candles);
    expect(picked.attemptsLeft).toBe(s.attemptsLeft);
    expect(picked.status).toBe('active');
    const again = reduce(picked, { type: 'SELECT', behavior: 'OR' });
    expect(again).toBe(picked);
  });

  it('rejects a non-candidate selection', () => {
    const s = L1(rngAnd);
    expect(reduce(s, { type: 'SELECT', behavior: 'XOR' })).toBe(s);
    expect(reduce(s, { type: 'SELECT', behavior: 'NOT' })).toBe(s);
  });

  it('first wrong diagnosis keeps the round and explains from the evidence', () => {
    const s0 = run(L1(rngAnd), toggleA, test, { type: 'SELECT', behavior: 'OR' });
    const s1 = reduce(s0, diagnose);
    expect(s1.status).toBe('active');
    expect(s1.attemptsLeft).toBe(1);
    expect(s1.level).toBe(s0.level);
    expect(s1.behavior).toBe('AND');
    expect(s1.evidence).toEqual(s0.evidence);
    expect(s1.candles).toBe(s0.candles);
    expect(s1.inputs).toEqual(s0.inputs);
    expect(s1.rejected).toEqual(['OR']);
    expect(s1.selected).toBeNull();
    expect(s1.lastFeedback?.text).toBe(explainWrong('OR', s0.evidence));
    expect(s1.lastFeedback?.text).toBe(
      'OR predicts ON for this input (A=1, B=0), but your test recorded OFF.',
    );
  });

  it('cannot reselect a rejected choice', () => {
    const s1 = run(L1(rngAnd), test, toggleA, test, { type: 'SELECT', behavior: 'OR' }, diagnose);
    expect(s1.rejected).toEqual(['OR']);
    expect(reduce(s1, { type: 'SELECT', behavior: 'OR' })).toBe(s1);
    const other = reduce(s1, { type: 'SELECT', behavior: 'STUCK_ON' });
    expect(other.selected).toBe('STUCK_ON');
  });

  it('second wrong diagnosis ends the round as lost', () => {
    const lost = lostState();
    expect(lost.attemptsLeft).toBe(0);
    expect(lost.behavior).toBe('AND');
    expect(lost.lastFeedback?.text).toBe(explainLost('AND', getLevel(1)));
  });

  it('correct diagnosis wins, with an explanation from the evidence', () => {
    const s = run(L1(rngAnd), test, toggleA, test, { type: 'SELECT', behavior: 'AND' });
    const won = reduce(s, diagnose);
    expect(won.status).toBe('won');
    expect(won.lastFeedback?.text).toBe(explainRight('AND', s.candidates, s.evidence));
  });

  it('wins on the second attempt after one wrong guess', () => {
    const s = run(
      L1(rngOr),
      test,
      toggleA,
      test,
      { type: 'SELECT', behavior: 'AND' },
      diagnose,
      { type: 'SELECT', behavior: 'OR' },
      diagnose,
    );
    expect(s.status).toBe('won');
    expect(s.attemptsLeft).toBe(1);
  });

  it('diagnosing costs no candle', () => {
    const s = run(L1(rngAnd), test, { type: 'SELECT', behavior: 'OR' }, diagnose);
    expect(s.candles).toBe(2);
  });
});

describe('finished rounds are frozen', () => {
  for (const [name, make] of [
    ['won', wonState],
    ['lost', lostState],
  ] as const) {
    for (const action of everyAction) {
      const detail =
        action.type === 'TOGGLE'
          ? `${action.type} ${action.index}`
          : action.type === 'SELECT'
            ? `${action.type} ${action.behavior}`
            : action.type;
      it(`${name}: ${detail} returns the same object`, () => {
        const s = make();
        expect(reduce(s, action)).toBe(s);
      });
    }
  }
});

describe('NEW_ROUND', () => {
  it('resets a dirty round, keeps the level, and uses the injected rng', () => {
    const dirty = run(
      L1(rngAnd),
      test,
      toggleA,
      toggleB,
      test,
      { type: 'SELECT', behavior: 'OR' },
      diagnose,
    );
    const fresh = reduce(dirty, { type: 'NEW_ROUND', rng: rngOr });
    expect(fresh.level).toBe(1);
    expect(fresh.behavior).toBe('OR');
    expect(fresh.inputs).toEqual([0, 0]);
    expect(fresh.candles).toBe(3);
    expect(fresh.attemptsLeft).toBe(2);
    expect(fresh.evidence).toEqual([]);
    expect(fresh.displayed).toBe('untested');
    expect(fresh.selected).toBeNull();
    expect(fresh.pendingRepeat).toBe(false);
    expect(fresh.rejected).toEqual([]);
    expect(fresh.lastFeedback).toBeNull();
    expect(fresh.status).toBe('active');
    expect(fresh.revision).toBe(dirty.revision + 1);
  });

  it('works from finished rounds', () => {
    expect(reduce(wonState(), { type: 'NEW_ROUND', rng: rngStuck }).status).toBe('active');
    const afterLoss = reduce(lostState(), { type: 'NEW_ROUND', rng: rngStuck });
    expect(afterLoss.status).toBe('active');
    expect(afterLoss.behavior).toBe('STUCK_ON');
  });

  it('allows the same behavior in consecutive rounds', () => {
    const first = L1(rngAnd);
    const second = reduce(first, { type: 'NEW_ROUND', rng: rngAnd });
    expect(second.behavior).toBe(first.behavior);
  });

  it('switches level when given and draws candidates from the new level', () => {
    const lv = getLevel(7);
    lv.candidates.forEach((g, i) => {
      const s = reduce(L1(rngAnd), {
        type: 'NEW_ROUND',
        rng: () => (i + 0.5) / lv.candidates.length,
        level: 7,
      });
      expect(s.level).toBe(7);
      expect(s.inputCount).toBe(3);
      expect(s.inputs).toEqual([0, 0, 0]);
      expect(s.candidates).toEqual(lv.candidates);
      expect(s.behavior).toBe(g);
    });
    const toOne = reduce(L1(rngAnd), { type: 'NEW_ROUND', rng: rngAnd, level: 2 });
    expect(toOne.inputs).toEqual([0]);
    expect(reduce(toOne, { type: 'SELECT', behavior: 'AND' })).toBe(toOne);
  });
});

const select = (behavior: GateState['behavior']): GateAction => ({ type: 'SELECT', behavior });

describe('ambiguous submissions', () => {
  // Level 1, test 00 only: AND and OR both match.
  for (const [label, guess] of [
    ['the hidden rule', 'AND'],
    ['a matching non-hidden rule', 'OR'],
  ] as const) {
    it(`submitting ${label} consumes no guess and does not end the round`, () => {
      const before = run(L1(rngAnd), test, select(guess));
      expect(matchingCandidates(before.candidates, before.evidence)).toEqual(['AND', 'OR']);
      const after = reduce(before, diagnose);
      expect(after.status).toBe('active');
      expect(after.attemptsLeft).toBe(2);
      expect(after.rejected).toEqual([]);
      expect(after.selected).toBe(guess);
      expect(after.behavior).toBe('AND');
      expect(after.evidence).toEqual(before.evidence);
      expect(after.clues).toEqual([]);
      expect(after.candles).toBe(before.candles);
      expect(after.lastFeedback?.text).toBe(AMBIGUOUS_SUBMIT);
      expect(after.lastFeedback?.id).toBe(`ambiguous-${before.revision + 1}`);
      expect(after.lastFeedback?.text).not.toContain('hidden rule');
      expect(after.lastFeedback?.text).not.toContain(GATE_DISPLAY[after.behavior]);
      expect(after.revision).toBe(before.revision + 1);
    });
  }

  it('with no evidence every submission is ambiguous', () => {
    const after = run(L1(rngAnd), select('AND'), diagnose);
    expect(after.status).toBe('active');
    expect(after.attemptsLeft).toBe(2);
    expect(after.lastFeedback?.text).toBe(AMBIGUOUS_SUBMIT);
  });
});

describe('contradicted submissions', () => {
  it('consumes one guess and quotes a real recorded row', () => {
    const before = run(L1(rngAnd), test, select('STUCK_ON'));
    const after = reduce(before, diagnose);
    expect(after.status).toBe('active');
    expect(after.attemptsLeft).toBe(1);
    expect(after.rejected).toEqual(['STUCK_ON']);
    expect(after.selected).toBeNull();
    const row = after.evidence[0];
    expect(row).toBeDefined();
    expect(after.lastFeedback?.text).toContain(
      `(${row!.inputs.map((v, i) => `${'ABC'[i]}=${v}`).join(', ')})`,
    );
    expect(after.lastFeedback?.id).toBe(`wrong-${before.revision + 1}`);
    expect(after.behavior).toBe(before.behavior);
    expect(after.evidence).toEqual(before.evidence);
    expect(after.clues).toEqual(before.clues);
    expect(after.candles).toBe(before.candles);
    expect(after.inputs).toEqual(before.inputs);
  });

  it('a second contradicted submission loses the round', () => {
    const s = run(
      L1(rngAnd),
      test,
      toggleA,
      test,
      select('STUCK_ON'),
      diagnose,
      select('OR'),
      diagnose,
    );
    expect(s.status).toBe('lost');
    expect(s.attemptsLeft).toBe(0);
    expect(s.lastFeedback?.text).toBe(explainLost('AND', getLevel(1)));
  });

  it('an ambiguous submission between wrong guesses does not change attempts', () => {
    const s = run(L1(rngAnd), test, select('STUCK_ON'), diagnose, select('OR'), diagnose);
    expect(s.status).toBe('active');
    expect(s.attemptsLeft).toBe(1);
    expect(s.lastFeedback?.text).toBe(AMBIGUOUS_SUBMIT);
  });
});

describe('unique identification', () => {
  it('wins when the evidence leaves one rule, and unlocks the next level', () => {
    const s = run(L1(rngAnd), test, toggleA, test, select('AND'), diagnose);
    expect(s.status).toBe('won');
    expect(s.guided).toBe(false);
    expect(s.lastFeedback?.id).toMatch(/^won-/);
    const progress = recordWin(DEFAULT_PROGRESS, s.level);
    expect(progress.unlocked).toBe(2);
  });

  it('matchSummary reports the matching count', () => {
    const fresh = L1(rngAnd);
    expect(matchSummary(fresh)).toEqual({ count: 3, text: MATCH_SUMMARY(3) });
    const one = run(fresh, test, toggleA, test);
    expect(matchSummary(one)).toEqual({ count: 1, text: MATCH_SUMMARY(1) });
  });
});

describe('REVEAL_CLUE', () => {
  const L4 = (i: number) => newRound(4, () => (i + 0.5) / 4);
  // Level 4 spends all candles on 11 and two confirmed repeats.
  const spentOn11 = (i: number): GateState =>
    run(
      L4(i),
      toggleA,
      toggleB,
      test,
      test,
      confirm,
      test,
      confirm,
    );

  it('is rejected while candles remain', () => {
    const s = run(L1(rngAnd), test);
    expect(s.candles).toBeGreaterThan(0);
    expect(canRevealClue(s)).toBe(false);
    expect(reduce(s, reveal)).toBe(s);
  });

  it('is rejected when only one candidate matches', () => {
    const s = run(L1(rngAnd), test, toggleA, test, toggleB, test);
    expect(s.candles).toBe(0);
    expect(matchSummary(s).count).toBe(1);
    expect(canRevealClue(s)).toBe(false);
    expect(reduce(s, reveal)).toBe(s);
  });

  it('is rejected while a repeat is pending', () => {
    const s = { ...spentOn11(0), pendingRepeat: true };
    expect(canRevealClue(s)).toBe(false);
    expect(reduce(s, reveal)).toBe(s);
  });

  it('is rejected after the round ends', () => {
    const lost = lostState();
    expect(reduce(lost, reveal)).toBe(lost);
  });

  for (const [i, hidden] of [
    [0, 'AND'],
    [1, 'OR'],
    [3, 'XNOR'],
  ] as const) {
    it(`reveals clues one by one until one rule matches (hidden ${hidden})`, () => {
      let s = spentOn11(i);
      expect(s.behavior).toBe(hidden);
      expect(s.candles).toBe(0);
      expect(s.evidence).toHaveLength(1);
      const evidence = s.evidence;
      let steps = 0;
      while (canRevealClue(s)) {
        const prev = s;
        s = reduce(s, reveal);
        steps++;
        expect(s).not.toBe(prev);
        const clue = s.clues[s.clues.length - 1]!;
        const seen = [...prev.evidence, ...prev.clues].map((r) => inputKey(r.inputs));
        expect(seen).not.toContain(inputKey(clue.inputs));
        expect(clue.out).toBe(evaluate(s.behavior, clue.inputs));
        expect(s.clues).toHaveLength(prev.clues.length + 1);
        expect(s.candles).toBe(0);
        expect(s.evidence).toBe(evidence);
        expect(s.displayed).toBe(prev.displayed);
        expect(s.guided).toBe(true);
        expect(s.lastFeedback?.id).toBe(`clue-${prev.revision + 1}`);
        expect(s.lastFeedback?.text).toBe(`Provided clue: ${lanternText(clue.inputs, clue.out)}`);
        expect(steps).toBeLessThanOrEqual(3);
      }
      expect(steps).toBeGreaterThan(0);
      expect(matchSummary(s).count).toBe(1);
      const won = run(s, select(hidden), diagnose);
      expect(won.status).toBe('won');
      expect(won.guided).toBe(true);
      expect(won.candles).toBe(0);
    });
  }

  it('NEW_ROUND clears clues and guided', () => {
    const s = reduce(spentOn11(0), reveal);
    expect(s.guided).toBe(true);
    const fresh = reduce(s, { type: 'NEW_ROUND', rng: rngAnd });
    expect(fresh.clues).toEqual([]);
    expect(fresh.guided).toBe(false);
  });

  it('a contradiction from a clue is worded as a provided clue', () => {
    const s = reduce(spentOn11(0), reveal);
    const clue = s.clues[0]!;
    const contradicted = s.candidates.find(
      (g) =>
        evaluate(g, clue.inputs) !== clue.out &&
        s.evidence.every((r) => evaluate(g, r.inputs) === r.out),
    );
    expect(contradicted).toBeDefined();
    const after = run(s, select(contradicted!), diagnose);
    expect(after.attemptsLeft).toBe(1);
    expect(after.lastFeedback?.text).toContain('the provided clue shows');
    expect(after.lastFeedback?.text).toBe(explainWrong(contradicted!, s.evidence, s.clues));
  });

  it('explainRight labels clue rows as provided clues', () => {
    let s = spentOn11(0);
    while (canRevealClue(s)) s = reduce(s, reveal);
    const won = run(s, select('AND'), diagnose);
    expect(won.lastFeedback?.text).toContain('Provided clue');
    expect(won.lastFeedback?.text).toBe(explainRight('AND', s.candidates, s.evidence, s.clues));
  });
});
