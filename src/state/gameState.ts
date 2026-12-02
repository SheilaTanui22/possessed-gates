// src/state/gameState.ts
import type { FaultId, TestPoint, MeasurementResult } from '../simulation/types.js';
import type { Difficulty, Scenario } from '../scenarios/library.js';

export type GameMode = 'challenge' | 'learning';

export const CHALLENGE_CANDLES = 5;
export const CHALLENGE_MAX_ATTEMPTS = 2;
export const MAX_HINT_LEVEL = 3;

export interface EvidenceEntry {
  index: number; // 1-based
  red: TestPoint;
  black: TestPoint;
  result: MeasurementResult;
}

export type ProbeState = { red: TestPoint | null; black: TestPoint | null };

export type MultimeterDisplay =
  | { kind: 'blank' }
  | { kind: 'voltage'; value: number }
  | { kind: 'floating' }
  | { kind: 'error' };

export interface PlayingState {
  mode: GameMode;
  difficulty: Difficulty;
  /** The fault of the round is scenario.fault. There is no separate activeFault field. */
  scenario: Scenario;
  candleCount: number;
  /** Incorrect Diagnosis_Attempts so far this round. */
  attemptsUsed: number;
  /** 0 until a hint has been shown; capped at MAX_HINT_LEVEL. */
  hintLevel: number;
  probes: ProbeState;
  evidenceLog: EvidenceEntry[];
  diagnosisSelection: FaultId | null;
  multimeterDisplay: MultimeterDisplay;
  hintText: string | null;
}

export interface CircuitReading {
  /** Lamp voltage TP4 to TP5 from the simulator. */
  lamp: MeasurementResult;
  currentMilliamps: number;
}

export interface RepairSummary {
  repairedFault: FaultId;
  circuitAfter: 'fault-free';
  before: CircuitReading;
  after: CircuitReading;
  /** Restored-circuit voltages TPn relative to TP6, from the simulator. */
  restoredNodes: Record<'TP1' | 'TP2' | 'TP3' | 'TP4' | 'TP5', MeasurementResult>;
}

export interface WrongDiagnosisFeedback {
  chosen: FaultId;
  summary: string;
  detail: string;
  /** Learning mode only. */
  hint: string | null;
  /** Challenge mode only. */
  attemptsLeft: number | null;
  /** Candles removed by this wrong diagnosis (1 in Challenge unless already at zero, else 0). */
  candlePenalty: number;
}

export interface RoundExplanation {
  /** Scenario title. Reveals the fault, so only use it after the round ends. */
  title: string;
  faultLabel: string;
  lines: string[];
}

export type GameState =
  | { screen: 'splash' }
  | { screen: 'playing'; playing: PlayingState }
  | { screen: 'success'; playing: PlayingState; repair: RepairSummary }
  | { screen: 'failure'; playing: PlayingState; feedback: WrongDiagnosisFeedback }
  | {
      screen: 'ended';
      playing: PlayingState;
      reason: 'attempts-exhausted' | 'explained';
      explanation: RoundExplanation;
    };
