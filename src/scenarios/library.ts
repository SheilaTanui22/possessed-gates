// src/scenarios/library.ts
//
// Local scenario library. Pure data plus selection helpers.
// The library stores NO voltages: every reading comes from the simulation engine.
import type { FaultId } from '../simulation/types.js';

export type Difficulty = 'easy' | 'hard';
export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'hard'];

/** Random source returning a value in [0, 1). Injectable so tests are deterministic. */
export type Rng = () => number;

export interface Scenario {
  readonly id: string;
  readonly difficulty: Difficulty;
  /** Names the fault. Show it only after the round has ended. */
  readonly title: string;
  /** Shown during the round. Must never name the fault or an element. */
  readonly symptom: string;
  readonly fault: FaultId;
  readonly candidates: readonly FaultId[];
}

export const FAULT_LABELS: Readonly<Record<FaultId, string>> = {
  'fault-free': 'No fault (healthy circuit)',
  F1: 'Open wire between battery (+) and switch (TP1\u2013TP2)',
  F2: 'Open switch SW1 (TP2\u2013TP3)',
  F3: 'Open wire between switch and lamp (TP3\u2013TP4)',
  H1: 'High-resistance wire W1 (TP1\u2013TP2)',
  H2: 'High-resistance switch SW1 contacts (TP2\u2013TP3)',
  H3: 'High-resistance wire W2 (TP3\u2013TP4)',
  H4: 'High-resistance return wire W3 (TP5\u2013TP6)',
};

const EASY_CANDIDATES: readonly FaultId[] = ['F1', 'F2', 'F3'];
const HARD_CANDIDATES: readonly FaultId[] = ['H1', 'H2', 'H3', 'H4'];

export const SCENARIOS: readonly Scenario[] = [
  { id: 'easy-w1-open', difficulty: 'easy', title: 'Open wire at the battery',
    symptom: 'The lighthouse lamp is completely dark. Fog is rolling in off the sea.',
    fault: 'F1', candidates: EASY_CANDIDATES },
  { id: 'easy-sw1-open', difficulty: 'easy', title: 'Open switch contacts',
    symptom: 'The lighthouse lamp is completely dark. The tide is turning outside.',
    fault: 'F2', candidates: EASY_CANDIDATES },
  { id: 'easy-w2-open', difficulty: 'easy', title: 'Open wire before the lamp',
    symptom: 'The lighthouse lamp is completely dark. A cold draught moves through the workshop.',
    fault: 'F3', candidates: EASY_CANDIDATES },
  { id: 'hard-w1-resistive', difficulty: 'hard', title: 'Degraded wire at the battery',
    symptom: 'The lamp glows a weak orange, far dimmer than it should. Fog is rolling in off the sea.',
    fault: 'H1', candidates: HARD_CANDIDATES },
  { id: 'hard-sw1-resistive', difficulty: 'hard', title: 'Pitted switch contacts',
    symptom: 'The lamp glows a weak orange, far dimmer than it should. The tide is turning outside.',
    fault: 'H2', candidates: HARD_CANDIDATES },
  { id: 'hard-w2-resistive', difficulty: 'hard', title: 'Loose joint before the lamp',
    symptom: 'The lamp glows a weak orange, far dimmer than it should. A cold draught moves through the workshop.',
    fault: 'H3', candidates: HARD_CANDIDATES },
  { id: 'hard-w3-resistive', difficulty: 'hard', title: 'Corroded return wire',
    symptom: 'The lamp glows a weak orange, far dimmer than it should. The candles gutter in the damp air.',
    fault: 'H4', candidates: HARD_CANDIDATES },
];

export function scenariosFor(difficulty: Difficulty): Scenario[] {
  return SCENARIOS.filter(s => s.difficulty === difficulty);
}

export function getScenario(id: string): Scenario {
  const found = SCENARIOS.find(s => s.id === id);
  if (found === undefined) throw new Error(`Unknown scenario id: "${id}"`);
  return found;
}

/**
 * Choose a scenario of the given difficulty.
 * - Pure given the rng.
 * - excludeId is honoured only when the pool has more than one scenario.
 * - The index is clamped so rng() === 1 or a tiny negative value cannot overrun the pool.
 */
export function selectScenario(
  difficulty: Difficulty,
  rng: Rng = Math.random,
  excludeId?: string,
): Scenario {
  const pool = scenariosFor(difficulty);
  if (pool.length === 0) throw new Error(`No scenarios for difficulty "${difficulty}"`);
  const candidates =
    excludeId !== undefined && pool.length > 1 ? pool.filter(s => s.id !== excludeId) : pool;
  const raw = Math.floor(rng() * candidates.length);
  const index = Math.min(candidates.length - 1, Math.max(0, raw));
  return candidates[index]!;
}
