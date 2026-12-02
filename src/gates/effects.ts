// src/gates/effects.ts
// Pure presentation helpers. No DOM, no state.

import { atmosphereFor, type AtmosphereStage } from './atmosphere.js';
import type { EvidenceRow } from './evidence.js';
import { allInputVectors, evaluate, inputKey } from './logic.js';
import type { Bit, GateId } from './logic.js';

/**
 * First recorded row that contradicts the guess: measured rows in recorded order,
 * then clues. Returns null when no recorded row contradicts it.
 */
export function locateContradiction(
  guess: GateId,
  measured: readonly EvidenceRow[],
  clues: readonly EvidenceRow[] = [],
): { row: EvidenceRow; source: 'tested' | 'clue' } | null {
  const m = measured.find((r) => evaluate(guess, r.inputs) !== r.out);
  if (m) return { row: m, source: 'tested' };
  const c = clues.find((r) => evaluate(guess, r.inputs) !== r.out);
  if (c) return { row: c, source: 'clue' };
  return null;
}

export type RowSource = 'tested' | 'clue' | 'unseen';

/**
 * One entry per input vector of the level, in allInputVectors order.
 * 'tested' wins over 'clue' when both hold the vector; otherwise 'unseen'.
 * Carries no outputs and does not modify its arguments.
 */
export function rowSources(
  inputCount: 1 | 2 | 3,
  evidence: readonly EvidenceRow[],
  clues: readonly EvidenceRow[],
): { inputs: Bit[]; source: RowSource }[] {
  const tested = new Set(evidence.map((r) => inputKey(r.inputs)));
  const clued = new Set(clues.map((r) => inputKey(r.inputs)));
  return allInputVectors(inputCount).map((inputs) => {
    const key = inputKey(inputs);
    const source: RowSource = tested.has(key) ? 'tested' : clued.has(key) ? 'clue' : 'unseen';
    return { inputs, source };
  });
}

/**
 * Candle extinguish effect for a candle-count change.
 * `spent` is true exactly when prev is 1..3 and next === prev - 1.
 * `stage` comes from atmosphereFor (the stage does not depend on reduced scares).
 */
export function candleEffect(
  prev: number,
  next: number,
): { spent: boolean; stage: AtmosphereStage } {
  const spent = Number.isInteger(prev) && prev >= 1 && prev <= 3 && next === prev - 1;
  const stage = atmosphereFor({ candles: next, status: 'active', reducedScares: false }).stage;
  return { spent, stage };
}

/**
 * True exactly on the step where a round goes from active to lost, and only
 * when scares are not reduced. Candles reaching 0 alone never sets 'lost'.
 */
export type Ending = 'win' | 'loss' | null;

/** The ending reached by this step: only active to won or active to lost. */
export function endingFor(prev: { status: string }, next: { status: string }): Ending {
  if (prev.status !== 'active') return null;
  if (next.status === 'won') return 'win';
  if (next.status === 'lost') return 'loss';
  return null;
}

export function lossThunder(
  prev: { status: string },
  next: { status: string },
  reducedScares: boolean,
): boolean {
  return prev.status === 'active' && next.status === 'lost' && !reducedScares;
}
