// src/state/transitions.ts
import { measure } from '../simulation/engine.js';
import { SimulationError } from '../simulation/types.js';
import type { FaultId, TestPoint } from '../simulation/types.js';
import type {
  EvidenceEntry,
  MultimeterDisplay,
  PlayingState,
  RepairSummary,
  WrongDiagnosisFeedback,
} from './gameState.js';
import { CHALLENGE_MAX_ATTEMPTS, MAX_HINT_LEVEL } from './gameState.js';
import { explainWrongDiagnosis, progressiveHint } from './feedback.js';
import { computeRepair } from './repair.js';

/** Events handled inside a round. App-level events (retry, new challenge, ...) live in render/app.ts. */
export type GameEvent =
  | { type: 'TEST_POINT_CLICKED'; tp: TestPoint }
  | { type: 'MEASURE' }
  | { type: 'DIAGNOSIS_SELECTED'; fault: FaultId }
  | { type: 'DIAGNOSIS_SUBMITTED' }
  | { type: 'HINT_REQUESTED' };

export type DiagnosisOutcome = 'correct' | 'incorrect';

export type TransitionResult =
  | { kind: 'playing'; state: PlayingState }
  | { kind: 'diagnosis'; outcome: 'correct'; state: PlayingState; repair: RepairSummary }
  | {
      kind: 'diagnosis';
      outcome: 'incorrect';
      state: PlayingState;
      feedback: WrongDiagnosisFeedback;
      /** True when a Challenge round has used all diagnosis attempts. */
      roundOver: boolean;
    };

/**
 * Retry after a wrong diagnosis: the same round continues. Scenario, fault, evidence, probes,
 * candles, attempt count and hint level are untouched; only the diagnosis selection is cleared.
 * No random choice is made, so the result is fully deterministic.
 */
export function retryRound(state: PlayingState): PlayingState {
  return { ...state, diagnosisSelection: null };
}

export function applyEvent(state: PlayingState, event: GameEvent): TransitionResult {
  switch (event.type) {
    case 'TEST_POINT_CLICKED': {
      const tp = event.tp;
      const { red, black } = state.probes;
      let probes: PlayingState['probes'];
      if (red === null) {
        probes = { red: tp, black: null };
      } else if (black === null) {
        probes = red === tp ? { red: null, black: null } : { red, black: tp };
      } else {
        probes = { red: tp, black: null };
      }
      return { kind: 'playing', state: { ...state, probes, multimeterDisplay: { kind: 'blank' } } };
    }

    case 'MEASURE': {
      const { red, black } = state.probes;
      if (red === null || black === null) return { kind: 'playing', state };
      if (state.mode === 'challenge' && state.candleCount <= 0) return { kind: 'playing', state };

      let display: MultimeterDisplay;
      let evidenceLog = state.evidenceLog;
      let candleCount = state.candleCount;
      try {
        const result = measure(state.scenario.fault, red, black);
        display = result.kind === 'voltage'
          ? { kind: 'voltage', value: result.value }
          : { kind: 'floating' };
        const entry: EvidenceEntry = { index: state.evidenceLog.length + 1, red, black, result };
        evidenceLog = [...state.evidenceLog, entry];
        if (state.mode === 'challenge') candleCount = Math.max(0, state.candleCount - 1);
      } catch (err) {
        if (err instanceof SimulationError) display = { kind: 'error' };
        else throw err;
      }
      return { kind: 'playing', state: { ...state, multimeterDisplay: display, evidenceLog, candleCount } };
    }

    case 'DIAGNOSIS_SELECTED':
      return { kind: 'playing', state: { ...state, diagnosisSelection: event.fault } };

    case 'DIAGNOSIS_SUBMITTED': {
      const chosen = state.diagnosisSelection;
      if (chosen === null) return { kind: 'playing', state };

      if (chosen === state.scenario.fault) {
        return { kind: 'diagnosis', outcome: 'correct', state, repair: computeRepair(state.scenario.fault) };
      }

      const attemptsUsed = state.attemptsUsed + 1;

      if (state.mode === 'challenge') {
        const attemptsLeft = Math.max(0, CHALLENGE_MAX_ATTEMPTS - attemptsUsed);
        const candlePenalty = state.candleCount > 0 ? 1 : 0;
        const roundOver = attemptsLeft === 0;
        const next: PlayingState = {
          ...state,
          attemptsUsed,
          candleCount: state.candleCount - candlePenalty,
          diagnosisSelection: null,
        };
        const detail = roundOver
          ? 'No diagnosis attempts remain.'
          : `You have ${attemptsLeft} diagnosis attempt${attemptsLeft === 1 ? '' : 's'} left.` +
            (candlePenalty > 0 ? ' The wrong answer cost you a candle.' : '');
        const feedback: WrongDiagnosisFeedback = {
          chosen,
          summary: 'That is not the fault.',
          detail,
          hint: null,
          attemptsLeft,
          candlePenalty,
        };
        return { kind: 'diagnosis', outcome: 'incorrect', state: next, feedback, roundOver };
      }

      // Learning mode: keep every measurement, ground the feedback in them, advance the hint.
      const hintLevel = Math.min(MAX_HINT_LEVEL, state.hintLevel + 1);
      const hintText = progressiveHint(hintLevel, state.scenario, state.evidenceLog);
      const explained = explainWrongDiagnosis(state.scenario, state.evidenceLog, chosen);
      const next: PlayingState = { ...state, attemptsUsed, hintLevel, hintText, diagnosisSelection: null };
      const feedback: WrongDiagnosisFeedback = {
        chosen,
        summary: explained.summary,
        detail: explained.detail,
        hint: hintText,
        attemptsLeft: null,
        candlePenalty: 0,
      };
      return { kind: 'diagnosis', outcome: 'incorrect', state: next, feedback, roundOver: false };
    }

    case 'HINT_REQUESTED': {
      if (state.mode !== 'learning') return { kind: 'playing', state };
      const hintLevel = Math.min(MAX_HINT_LEVEL, state.hintLevel + 1);
      return {
        kind: 'playing',
        state: { ...state, hintLevel, hintText: progressiveHint(hintLevel, state.scenario, state.evidenceLog) },
      };
    }
  }
}
