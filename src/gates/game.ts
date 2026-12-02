// src/gates/game.ts
// Pure reducer for one Possessed Gates round. No DOM access.

import { INPUT_NAMES, evaluate, inputKey } from './logic.js';
import type { Bit, GateId, Inputs } from './logic.js';
import {
  AMBIGUOUS_SUBMIT,
  MATCH_SUMMARY,
  chooseClueInput,
  explainLost,
  explainRight,
  explainWrong,
  matchingCandidates,
} from './evidence.js';
import type { EvidenceRow } from './evidence.js';
import { getLevel } from './levels.js';
import { MSG } from './content.js';

export const CANDLES = 3;
export const ATTEMPTS = 2;

export interface GateState {
  level: number;
  inputCount: 1 | 2 | 3;
  candidates: readonly GateId[];
  behavior: GateId;
  inputs: Bit[];
  candles: number;
  attemptsLeft: number;
  evidence: EvidenceRow[];
  /** Provided clues, kept separate from measured evidence. */
  clues: EvidenceRow[];
  /** True once any clue has been revealed. */
  guided: boolean;
  displayed: 'untested' | Bit;
  selected: GateId | null;
  pendingRepeat: boolean;
  status: 'active' | 'won' | 'lost';
  lastFeedback: { id: string; text: string } | null;
  rejected: GateId[];
  revision: number;
}

export type GateAction =
  | { type: 'TOGGLE'; index: number }
  | { type: 'TEST' }
  | { type: 'CONFIRM_REPEAT' }
  | { type: 'CANCEL_REPEAT' }
  | { type: 'SELECT'; behavior: GateId }
  | { type: 'DIAGNOSE' }
  | { type: 'REVEAL_CLUE' }
  | { type: 'NEW_ROUND'; rng: () => number; level?: number };

function freshRound(level: number, rng: () => number, revision: number): GateState {
  const lv = getLevel(level);
  const len = lv.candidates.length;
  const index = Math.min(len - 1, Math.max(0, Math.floor(rng() * len)));
  const behavior = lv.candidates[index] ?? (lv.candidates[0] as GateId);
  return {
    level: lv.id,
    inputCount: lv.inputs,
    candidates: lv.candidates,
    behavior,
    inputs: new Array<Bit>(lv.inputs).fill(0),
    candles: CANDLES,
    attemptsLeft: ATTEMPTS,
    evidence: [],
    clues: [],
    guided: false,
    displayed: 'untested',
    selected: null,
    pendingRepeat: false,
    status: 'active',
    lastFeedback: null,
    rejected: [],
    revision,
  };
}

export function newRound(level: number, rng: () => number): GateState {
  return freshRound(level, rng, 0);
}

export function lanternText(inputs: Inputs, out: Bit): string {
  const names = inputs.map((v, i) => `${INPUT_NAMES[i] ?? '?'}=${v}`).join(', ');
  return `${names}: the lantern is ${out === 1 ? 'ON' : 'OFF'}.`;
}

function allRows(s: GateState): EvidenceRow[] {
  return [...s.evidence, ...s.clues];
}

/** The clue vector REVEAL_CLUE would add, or null when a clue is not allowed. */
function clueInputFor(s: GateState): Bit[] | null {
  if (s.status !== 'active' || s.candles !== 0 || s.pendingRepeat) return null;
  const rows = allRows(s);
  if (matchingCandidates(s.candidates, rows).length <= 1) return null;
  return chooseClueInput(s.candidates, rows, s.inputCount);
}

export function canRevealClue(s: GateState): boolean {
  return clueInputFor(s) !== null;
}

export function matchSummary(s: GateState): { count: number; text: string } {
  const count = matchingCandidates(s.candidates, allRows(s)).length;
  return { count, text: MATCH_SUMMARY(count) };
}

/** True when the current inputs already have a recorded evidence row. */
export function isRecorded(s: GateState): boolean {
  const key = inputKey(s.inputs);
  return s.evidence.some((r) => inputKey(r.inputs) === key);
}

export function reduce(s: GateState, action: GateAction): GateState {
  if (action.type === 'NEW_ROUND') {
    return freshRound(action.level ?? s.level, action.rng, s.revision + 1);
  }
  if (s.status !== 'active') return s;
  const rev = s.revision + 1;

  switch (action.type) {
    case 'TOGGLE': {
      const i = action.index;
      if (!Number.isInteger(i) || i < 0 || i >= s.inputCount) return s;
      const inputs = s.inputs.slice();
      inputs[i] = inputs[i] === 0 ? 1 : 0;
      return { ...s, inputs, displayed: 'untested', pendingRepeat: false, revision: rev };
    }
    case 'TEST': {
      if (s.candles <= 0 || s.pendingRepeat) return s;
      if (isRecorded(s)) {
        return {
          ...s,
          pendingRepeat: true,
          lastFeedback: { id: `repeat-${rev}`, text: MSG.repeatWarning },
          revision: rev,
        };
      }
      const out = evaluate(s.behavior, s.inputs);
      return {
        ...s,
        candles: s.candles - 1,
        evidence: [...s.evidence, { inputs: s.inputs.slice(), out }],
        displayed: out,
        lastFeedback: { id: `test-${rev}`, text: lanternText(s.inputs, out) },
        revision: rev,
      };
    }
    case 'CONFIRM_REPEAT': {
      if (!s.pendingRepeat || s.candles <= 0) return s;
      const out = evaluate(s.behavior, s.inputs);
      return {
        ...s,
        candles: s.candles - 1,
        displayed: out,
        pendingRepeat: false,
        lastFeedback: { id: `test-${rev}`, text: lanternText(s.inputs, out) },
        revision: rev,
      };
    }
    case 'CANCEL_REPEAT': {
      if (!s.pendingRepeat) return s;
      return { ...s, pendingRepeat: false, revision: rev };
    }
    case 'SELECT': {
      if (!s.candidates.includes(action.behavior)) return s;
      if (s.rejected.includes(action.behavior)) return s;
      if (s.selected === action.behavior) return s;
      return { ...s, selected: action.behavior, revision: rev };
    }
    case 'REVEAL_CLUE': {
      const inputs = clueInputFor(s);
      if (inputs === null) return s;
      const out = evaluate(s.behavior, inputs);
      return {
        ...s,
        clues: [...s.clues, { inputs, out }],
        guided: true,
        lastFeedback: { id: `clue-${rev}`, text: `Provided clue: ${lanternText(inputs, out)}` },
        revision: rev,
      };
    }
    case 'DIAGNOSE': {
      const guess = s.selected;
      if (guess === null) return s;
      const m = matchingCandidates(s.candidates, allRows(s));
      if (m.length === 1 && m[0] !== s.behavior) {
        throw new Error('Invariant violated: the only matching rule is not the hidden rule');
      }
      if (m.includes(guess)) {
        if (m.length > 1) {
          return {
            ...s,
            lastFeedback: { id: `ambiguous-${rev}`, text: AMBIGUOUS_SUBMIT },
            revision: rev,
          };
        }
        return {
          ...s,
          status: 'won',
          pendingRepeat: false,
          lastFeedback: {
            id: `won-${rev}`,
            text: explainRight(s.behavior, s.candidates, s.evidence, s.clues),
          },
          revision: rev,
        };
      }
      if (s.attemptsLeft <= 1) {
        return {
          ...s,
          status: 'lost',
          attemptsLeft: 0,
          pendingRepeat: false,
          lastFeedback: {
            id: `lost-${rev}`,
            text: explainLost(s.behavior, getLevel(s.level)),
          },
          revision: rev,
        };
      }
      return {
        ...s,
        attemptsLeft: s.attemptsLeft - 1,
        rejected: [...s.rejected, guess],
        selected: null,
        pendingRepeat: false,
        lastFeedback: { id: `wrong-${rev}`, text: explainWrong(guess, s.evidence, s.clues) },
        revision: rev,
      };
    }
  }
}
