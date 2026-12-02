// src/state/roundInit.ts
import type { Difficulty, Rng, Scenario } from '../scenarios/library.js';
import { selectScenario } from '../scenarios/library.js';
import type { GameMode, PlayingState } from './gameState.js';
import { CHALLENGE_CANDLES } from './gameState.js';

/** Build a fresh round for a known scenario. */
export function initRoundFromScenario(mode: GameMode, scenario: Scenario): PlayingState {
  return {
    mode,
    difficulty: scenario.difficulty,
    scenario,
    candleCount: CHALLENGE_CANDLES,
    attemptsUsed: 0,
    hintLevel: 0,
    probes: { red: null, black: null },
    evidenceLog: [],
    diagnosisSelection: null,
    multimeterDisplay: { kind: 'blank' },
    hintText: null,
  };
}

/**
 * Start a round: choose a scenario of the difficulty (injectable rng, optional exclusion of the
 * previous scenario) and build the initial state. Mode and difficulty are independent.
 */
export function initRound(
  mode: GameMode,
  difficulty: Difficulty,
  rng: Rng = Math.random,
  previousScenarioId?: string,
): PlayingState {
  return initRoundFromScenario(mode, selectScenario(difficulty, rng, previousScenarioId));
}
