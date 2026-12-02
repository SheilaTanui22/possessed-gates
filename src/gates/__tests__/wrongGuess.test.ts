// src/gates/__tests__/wrongGuess.test.ts
// Example tests for wrong-guess contradiction locating (task 11.4).
import { describe, it, expect } from 'vitest';
import { reduce, newRound } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { AMBIGUOUS_SUBMIT } from '../evidence.js';
import { buildEvidenceBody, contradictionFor, feedbackHtml, stripHtml } from '../view.js';

const rng = (): number => 0;

function run(s: GateState, ...actions: GateAction[]): GateState {
  return actions.reduce((acc, a) => reduce(acc, a), s);
}

// Level 1 candidates are AND, OR, STUCK_ON, so rng () => 0 hides AND.

/** Hidden AND. One test at A=1, B=0 records OFF; only AND still matches. */
function measuredRound(): GateState {
  const s = run(newRound(1, rng), { type: 'TOGGLE', index: 0 }, { type: 'TEST' });
  expect(s.behavior).toBe('AND');
  expect(s.evidence).toEqual([{ inputs: [1, 0], out: 0 }]);
  return s;
}

/**
 * Hidden AND. One test at 00, then two confirmed repeats spend the other
 * candles without adding evidence. AND and OR both still match.
 */
function ambiguousRound(): GateState {
  const s = run(
    newRound(1, rng),
    { type: 'TEST' },
    { type: 'TEST' },
    { type: 'CONFIRM_REPEAT' },
    { type: 'TEST' },
    { type: 'CONFIRM_REPEAT' },
  );
  expect(s.candles).toBe(0);
  expect(s.evidence).toHaveLength(1);
  expect(s.clues).toHaveLength(0);
  return s;
}

/** Guided round: the clue is the only row that rules out OR. */
function guidedRound(): GateState {
  const s = run(ambiguousRound(), { type: 'REVEAL_CLUE' });
  expect(s.guided).toBe(true);
  expect(s.clues).toHaveLength(1);
  return s;
}

const VECTOR = /[A-C]=\d(?:, [A-C]=\d)*/g;

function vectorText(inputs: readonly number[]): string {
  return inputs.map((v, i) => `${'ABC'[i]}=${v}`).join(', ');
}

describe('wrong guess wording', () => {
  it('names the prediction against a measured row', () => {
    const s = run(measuredRound(), { type: 'SELECT', behavior: 'OR' }, { type: 'DIAGNOSE' });
    expect(s.lastFeedback?.id.startsWith('wrong-')).toBe(true);
    expect(s.lastFeedback?.text).toBe(
      'OR predicts ON for this input (A=1, B=0), but your test recorded OFF.',
    );
  });

  it('uses the provided-clue wording for a clue row', () => {
    const before = guidedRound();
    const clue = before.clues[0]!;
    expect(clue.out).toBe(0);
    const s = run(before, { type: 'SELECT', behavior: 'OR' }, { type: 'DIAGNOSE' });
    expect(s.lastFeedback?.text).toBe(
      `OR predicts ON for this input (${vectorText(clue.inputs)}), but the provided clue shows OFF.`,
    );
    expect(s.lastFeedback?.text).toContain('but the provided clue shows');
  });
});

describe('wrong guess reveals nothing unrecorded', () => {
  for (const [name, make] of [
    ['measured', measuredRound],
    ['guided', guidedRound],
  ] as const) {
    it(`${name}: every input vector shown is in evidence or clues`, () => {
      const s = run(make(), { type: 'SELECT', behavior: 'OR' }, { type: 'DIAGNOSE' });
      expect(s.lastFeedback?.id.startsWith('wrong-')).toBe(true);
      const known = new Set([...s.evidence, ...s.clues].map((r) => vectorText(r.inputs)));
      const html = [feedbackHtml(s), buildEvidenceBody(s), stripHtml(s)].join('\n');
      const found = html.match(VECTOR) ?? [];
      expect(found.length).toBeGreaterThan(0);
      for (const v of found) expect(known.has(v)).toBe(true);
    });
  }
});

describe('state after a wrong diagnosis', () => {
  it('changes only attemptsLeft, rejected, lastFeedback and the documented selection and revision', () => {
    const before = run(measuredRound(), { type: 'SELECT', behavior: 'OR' });
    const after = reduce(before, { type: 'DIAGNOSE' });
    expect(after.status).toBe('active');
    expect(after.attemptsLeft).toBe(before.attemptsLeft - 1);
    expect(after.rejected).toEqual(['OR']);
    expect(after.lastFeedback).not.toEqual(before.lastFeedback);
    expect(after.behavior).toBe(before.behavior);
    expect(after.evidence).toEqual(before.evidence);
    expect(after.clues).toEqual(before.clues);
    expect(after.candles).toBe(before.candles);
    expect(after.inputs).toEqual(before.inputs);
    expect(after.displayed).toBe(before.displayed);
    expect(after.guided).toBe(before.guided);
    // The reducer also clears the selection, clears pendingRepeat and bumps revision.
    expect(after).toEqual({
      ...before,
      attemptsLeft: after.attemptsLeft,
      rejected: after.rejected,
      lastFeedback: after.lastFeedback,
      selected: null,
      pendingRepeat: false,
      revision: before.revision + 1,
    });
  });

  it('keeps clues, candles and displayed unchanged in a guided round', () => {
    const before = run(guidedRound(), { type: 'SELECT', behavior: 'OR' });
    const after = reduce(before, { type: 'DIAGNOSE' });
    expect(after.clues).toBe(before.clues);
    expect(after.evidence).toBe(before.evidence);
    expect(after.candles).toBe(0);
    expect(after.displayed).toBe(before.displayed);
    expect(after.guided).toBe(true);
  });
});

describe('contradiction marking', () => {
  it('marks the measured row in the evidence body and feedback', () => {
    const s = run(measuredRound(), { type: 'SELECT', behavior: 'OR' }, { type: 'DIAGNOSE' });
    const hit = contradictionFor(s);
    expect(hit?.source).toBe('tested');
    expect(hit?.row).toBe(s.evidence[0]);
    const body = buildEvidenceBody(s);
    expect(body).toContain('Contradicts this rule');
    expect(body).toContain('pg-row-contradicts');
    const fb = feedbackHtml(s);
    expect(fb).toContain('data-contradiction');
    expect(fb).toContain('Contradicting row: A=1, B=0 → OFF (your test)');
  });

  it('marks the clue in the evidence body, the strip clue list and feedback', () => {
    const s = run(guidedRound(), { type: 'SELECT', behavior: 'OR' }, { type: 'DIAGNOSE' });
    const hit = contradictionFor(s);
    expect(hit?.source).toBe('clue');
    expect(hit?.row).toBe(s.clues[0]);
    const body = buildEvidenceBody(s);
    expect(body).toContain('Contradicts this rule');
    expect(body).toContain('pg-row-contradicts');
    const strip = stripHtml(s);
    expect(strip).toContain('Contradicts this rule');
    expect(strip).toContain('pg-row-contradicts');
    const fb = feedbackHtml(s);
    expect(fb).toContain('data-contradiction');
    expect(fb).toContain('(provided clue)');
  });

  it('shows no marking before any wrong guess', () => {
    const s = measuredRound();
    expect(contradictionFor(s)).toBeNull();
    expect(buildEvidenceBody(s)).not.toContain('Contradicts this rule');
    expect(buildEvidenceBody(s)).not.toContain('pg-row-contradicts');
  });
});

describe('ambiguous submit is unchanged', () => {
  it('gives the ambiguous text and spends no guess', () => {
    const before = run(ambiguousRound(), { type: 'SELECT', behavior: 'AND' });
    const after = reduce(before, { type: 'DIAGNOSE' });
    expect(after.status).toBe('active');
    expect(after.attemptsLeft).toBe(before.attemptsLeft);
    expect(after.rejected).toEqual([]);
    expect(after.lastFeedback?.id.startsWith('ambiguous-')).toBe(true);
    expect(after.lastFeedback?.text).toBe(AMBIGUOUS_SUBMIT);
    expect(contradictionFor(after)).toBeNull();
    expect(feedbackHtml(after)).toContain(AMBIGUOUS_SUBMIT);
    expect(feedbackHtml(after)).not.toContain('data-contradiction');
  });

  it('gives identical feedback text for every matching candidate', () => {
    const base = ambiguousRound();
    const texts = (['AND', 'OR'] as const).map((g) => {
      const after = run(base, { type: 'SELECT', behavior: g }, { type: 'DIAGNOSE' });
      expect(after.attemptsLeft).toBe(base.attemptsLeft);
      expect(after.rejected).toEqual([]);
      return after.lastFeedback?.text;
    });
    expect(texts).toEqual([AMBIGUOUS_SUBMIT, AMBIGUOUS_SUBMIT]);
  });
});
