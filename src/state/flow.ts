// src/state/flow.ts
//
// Pure app-level screen flow. render/app.ts holds the DOM and the mode/difficulty chosen on the
// splash screen; every screen change goes through reduceApp so the rules are testable.
import type { GameMode, GameState } from './gameState.js';
import type { Difficulty, Rng } from '../scenarios/library.js';
import type { GameEvent } from './transitions.js';
import { applyEvent, retryRound } from './transitions.js';
import { initRound } from './roundInit.js';
import { explainScenario } from './feedback.js';

export type AppEvent =
  | GameEvent
  | { type: 'MODE_SELECTED'; mode: GameMode }
  | { type: 'DIFFICULTY_SELECTED'; difficulty: Difficulty }
  | { type: 'ENTER_WORKSHOP' }
  | { type: 'RETRY' }
  | { type: 'NEW_CHALLENGE' }
  | { type: 'SHOW_EXPLANATION' };

export interface FlowContext {
  mode: GameMode;
  difficulty: Difficulty;
  rng: Rng;
}

export interface FailureActions {
  retry: boolean;
  newChallenge: boolean;
  showExplanation: boolean;
}

/** Which buttons the failure screen may offer. Challenge allows only trying again on the same case. */
export function failureActions(mode: GameMode): FailureActions {
  return mode === 'challenge'
    ? { retry: true, newChallenge: false, showExplanation: false }
    : { retry: true, newChallenge: true, showExplanation: true };
}

/** New challenge is allowed only once a round has ended (success or ended), or from a Learning failure screen. */
export function canStartNewChallenge(state: GameState): boolean {
  switch (state.screen) {
    case 'success':
    case 'ended':
      return true;
    case 'failure':
      return failureActions(state.playing.mode).newChallenge;
    case 'splash':
    case 'playing':
      return false;
  }
}

/**
 * Returns the next screen state. Events that are not allowed in the current state return the SAME
 * state object unchanged. MODE_SELECTED and DIFFICULTY_SELECTED only change the splash choices held
 * by the caller, so they return the state unchanged.
 */
export function reduceApp(state: GameState, event: AppEvent, ctx: FlowContext): GameState {
  switch (event.type) {
    case 'MODE_SELECTED':
    case 'DIFFICULTY_SELECTED':
      return state;

    case 'ENTER_WORKSHOP':
      return { screen: 'playing', playing: initRound(ctx.mode, ctx.difficulty, ctx.rng) };

    case 'NEW_CHALLENGE': {
      if (!canStartNewChallenge(state)) return state;
      const previous = state.screen === 'splash' ? undefined : state.playing.scenario.id;
      return { screen: 'playing', playing: initRound(ctx.mode, ctx.difficulty, ctx.rng, previous) };
    }

    case 'RETRY':
      return state.screen === 'failure'
        ? { screen: 'playing', playing: retryRound(state.playing) }
        : state;

    case 'SHOW_EXPLANATION':
      if (state.screen !== 'failure' || !failureActions(state.playing.mode).showExplanation) return state;
      return {
        screen: 'ended',
        playing: state.playing,
        reason: 'explained',
        explanation: explainScenario(state.playing.scenario),
      };

    default:
      break;
  }

  // The Hints dialog is also open on the Learning failure screen: advance the hint without leaving the screen.
  if (event.type === 'HINT_REQUESTED' && state.screen === 'failure') {
    const hinted = applyEvent(state.playing, event as GameEvent);
    return hinted.kind === 'playing' && hinted.state !== state.playing
      ? { ...state, playing: hinted.state }
      : state;
  }

  if (state.screen !== 'playing') return state;

  const result = applyEvent(state.playing, event as GameEvent);
  if (result.kind === 'playing') return { screen: 'playing', playing: result.state };
  if (result.outcome === 'correct') {
    return { screen: 'success', playing: result.state, repair: result.repair };
  }
  if (result.roundOver) {
    return {
      screen: 'ended',
      playing: result.state,
      reason: 'attempts-exhausted',
      explanation: explainScenario(result.state.scenario),
    };
  }
  return { screen: 'failure', playing: result.state, feedback: result.feedback };
}
