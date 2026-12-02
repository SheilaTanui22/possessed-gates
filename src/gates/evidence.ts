// src/gates/evidence.ts
// Pure evidence classification and explanations. Uses only recorded rows.

import { INPUT_NAMES, allInputVectors, evaluate, inputKey } from './logic.js';
import type { Bit, GateId } from './logic.js';
import { GATE_INFO } from './content.js';
import { signature } from './levels.js';
import type { Level } from './levels.js';

export interface EvidenceRow {
  inputs: Bit[];
  out: Bit;
}

export type Classification =
  | { status: 'possible' }
  | { status: 'ruled-out'; contradiction: EvidenceRow };

/** Plain-language names used in sentences. */
export const GATE_DISPLAY: Record<GateId, string> = {
  AND: 'AND',
  OR: 'OR',
  NOT: 'NOT',
  NAND: 'NAND',
  NOR: 'NOR',
  XOR: 'XOR',
  XNOR: 'XNOR',
  BUFFER: 'Buffer',
  STUCK_ON: 'Always on',
  STUCK_OFF: 'Always off',
};

export const WRONG_NOT_ESTABLISHED =
  'That rule still fits your evidence, but it is not the hidden one. Your tests had not ruled it out.';

export const MATCH_SUMMARY = (n: number): string =>
  n === 1
    ? 'Your evidence identifies one rule. Select it to unlock the next level.'
    : `${n} rules match your evidence. Test another input combination.`;

export const AMBIGUOUS_SUBMIT = 'This rule fits, but your tests have not distinguished it yet.';

export const ZERO_CANDLE_CLUE_HINT =
  'Your candles are spent and more than one rule still matches. Reveal a distinguishing clue to continue.';

export function classify(
  candidates: readonly GateId[],
  ev: readonly EvidenceRow[],
): Partial<Record<GateId, Classification>> {
  const result: Partial<Record<GateId, Classification>> = {};
  for (const g of candidates) {
    const bad = ev.find((row) => evaluate(g, row.inputs) !== row.out);
    result[g] = bad ? { status: 'ruled-out', contradiction: bad } : { status: 'possible' };
  }
  return result;
}

export function possibleBehaviors(
  candidates: readonly GateId[],
  ev: readonly EvidenceRow[],
): GateId[] {
  const c = classify(candidates, ev);
  return candidates.filter((g) => c[g]?.status === 'possible');
}

/** Candidates that match every recorded row. Several may match incomplete evidence. */
export function matchingCandidates(
  candidates: readonly GateId[],
  rows: readonly EvidenceRow[],
): GateId[] {
  return possibleBehaviors(candidates, rows);
}

/**
 * Picks an unseen input vector that best splits the candidates still matching
 * the rows. Returns null when at most one candidate matches or no unseen vector
 * makes the matching candidates disagree.
 */
export function chooseClueInput(
  candidates: readonly GateId[],
  rows: readonly EvidenceRow[],
  inputCount: 1 | 2 | 3,
): Bit[] | null {
  const matching = matchingCandidates(candidates, rows);
  if (matching.length <= 1) return null;
  const seen = new Set(rows.map((r) => inputKey(r.inputs)));
  let best: Bit[] | null = null;
  let bestDistinct = 0;
  let bestLargest = Number.POSITIVE_INFINITY;
  for (const v of allInputVectors(inputCount)) {
    if (seen.has(inputKey(v))) continue;
    let ones = 0;
    for (const g of matching) ones += evaluate(g, v);
    const zeros = matching.length - ones;
    const distinct = (ones > 0 ? 1 : 0) + (zeros > 0 ? 1 : 0);
    if (distinct < 2) continue;
    const largest = Math.max(ones, zeros);
    if (distinct > bestDistinct || (distinct === bestDistinct && largest < bestLargest)) {
      best = v;
      bestDistinct = distinct;
      bestLargest = largest;
    }
  }
  return best;
}

export function uniquelySupported(
  candidates: readonly GateId[],
  ev: readonly EvidenceRow[],
): GateId | null {
  const p = possibleBehaviors(candidates, ev);
  return p.length === 1 ? (p[0] ?? null) : null;
}

export function rowText(row: EvidenceRow): string {
  const names = row.inputs.map((v, i) => `${INPUT_NAMES[i] ?? '?'}=${v}`).join(', ');
  return `${names} ${row.out === 1 ? 'lit the lantern' : 'left the lantern off'}`;
}

/** Measured rows are checked first, then provided clues. */
export function explainWrong(
  guess: GateId,
  measured: readonly EvidenceRow[],
  clues: readonly EvidenceRow[] = [],
): string {
  const name = GATE_INFO[guess].technical.replace(' (fault)', '');
  const onOff = (b: Bit): string => (b === 1 ? 'ON' : 'OFF');
  const say = (row: EvidenceRow, recorded: string): string => {
    const vec = row.inputs.map((v, i) => `${INPUT_NAMES[i] ?? '?'}=${v}`).join(', ');
    return `${name} predicts ${onOff(evaluate(guess, row.inputs))} for this input (${vec}), but ${recorded} ${onOff(row.out)}.`;
  };
  const m = measured.find((r) => evaluate(guess, r.inputs) !== r.out);
  if (m) return say(m, 'your test recorded');
  const c = clues.find((r) => evaluate(guess, r.inputs) !== r.out);
  if (c) return say(c, 'the provided clue shows');
  return WRONG_NOT_ESTABLISHED;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;
}

export function explainRight(
  hidden: GateId,
  candidates: readonly GateId[],
  measured: readonly EvidenceRow[],
  clues: readonly EvidenceRow[] = [],
): string {
  const ev = [...measured, ...clues];
  const c = classify(candidates, ev);
  const parts: string[] = [];
  const done = new Set<GateId>();
  for (const other of candidates) {
    if (other === hidden || done.has(other)) continue;
    const ci = c[other];
    if (!ci || ci.status !== 'ruled-out') continue;
    const row = ci.contradiction;
    const group: GateId[] = [];
    for (const o of candidates) {
      if (o === hidden || done.has(o)) continue;
      const co = c[o];
      if (co && co.status === 'ruled-out' && co.contradiction === row) {
        group.push(o);
        done.add(o);
      }
    }
    const label = clues.includes(row) ? 'Provided clue' : 'Row';
    parts.push(`${label} ${rowText(row)}, which rules out ${joinNames(group.map((g) => GATE_DISPLAY[g]))}.`);
  }
  return parts.join(' ');
}

/** Distinguishing-evidence explanation. The hidden rule is named once, in the ending banner, not here. */
export function explainLost(_hidden: GateId, level: Level): string {
  const keys = level.verification;
  const sequence = keys.join(', then ');
  const patterns = level.candidates
    .map((g) => `${GATE_DISPLAY[g]} ${signature(g, keys)}`)
    .join(', ');
  return (
    `Testing ${sequence} separates every rule in this level because each rule gives a different pattern: ${patterns}.`
  );
}
