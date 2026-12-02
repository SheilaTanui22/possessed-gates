// src/state/__tests__/flowHints.test.ts
import { describe, it, expect } from 'vitest';
import type { FaultId } from '../../simulation/types.js';
import type { GameMode, GameState, PlayingState } from '../gameState.js';
import { reduceApp } from '../flow.js';
import type { AppEvent, FlowContext } from '../flow.js';
import { dialogView } from '../../render/dialogs.js';
import { escapeHtml } from '../../render/html.js';

function ctxFor(mode: GameMode): FlowContext {
  return { mode, difficulty: 'easy', rng: () => 0 };
}

function go(ctx: FlowContext, state: GameState, ...events: AppEvent[]): GameState {
  return events.reduce<GameState>((s, e) => reduceApp(s, e, ctx), state);
}

function toFailure(ctx: FlowContext, fault: FaultId = 'F2'): GameState {
  return go(
    ctx,
    { screen: 'splash' },
    { type: 'ENTER_WORKSHOP' },
    { type: 'TEST_POINT_CLICKED', tp: 'TP2' },
    { type: 'TEST_POINT_CLICKED', tp: 'TP6' },
    { type: 'MEASURE' },
    { type: 'DIAGNOSIS_SELECTED', fault },
    { type: 'DIAGNOSIS_SUBMITTED' },
  );
}

function expectFailure(state: GameState): Extract<GameState, { screen: 'failure' }> {
  if (state.screen !== 'failure') throw new Error(`expected failure, got ${state.screen}`);
  return state;
}

function playingOf(state: GameState): PlayingState {
  if (state.screen === 'splash') throw new Error('no playing state on splash');
  return state.playing;
}

const HINT: AppEvent = { type: 'HINT_REQUESTED' };

describe('HINT_REQUESTED outside the playing screen', () => {
  const learning = ctxFor('learning');
  const challenge = ctxFor('challenge');

  it('advances the hint on the Learning failure screen without changing anything else', () => {
    const before = expectFailure(toFailure(learning));
    expect(before.playing.hintLevel).toBe(1);
    const after = expectFailure(go(learning, before, HINT));
    expect(after.playing.hintLevel).toBe(2);
    expect(after.playing.hintText).toBeTruthy();
    expect(after.playing.evidenceLog).toEqual(before.playing.evidenceLog);
    expect(after.playing.candleCount).toBe(before.playing.candleCount);
    expect(after.playing.attemptsUsed).toBe(before.playing.attemptsUsed);
    expect(after.playing.scenario).toBe(before.playing.scenario);
    expect(after.feedback).toBe(before.feedback);
  });

  it('caps the hint level at 3 and stays on the failure screen', () => {
    const atCap = expectFailure(go(learning, toFailure(learning), HINT, HINT));
    expect(atCap.playing.hintLevel).toBe(3);
    const again = expectFailure(go(learning, atCap, HINT));
    expect({ level: again.playing.hintLevel, text: again.playing.hintText }).toEqual({
      level: atCap.playing.hintLevel,
      text: atCap.playing.hintText,
    });
  });

  it('shows the requested hint in the Hints dialog on the failure screen', () => {
    const after = expectFailure(go(learning, toFailure(learning), HINT));
    const view = dialogView('hints', after, 'learning');
    expect(view).not.toBeNull();
    expect(view!.bodyHtml).toContain('Hint level 2 of 3.');
    expect(view!.bodyHtml).toContain(escapeHtml(after.playing.hintText!));
  });

  it('keeps the hint requested on the failure screen after Retry', () => {
    const after = expectFailure(go(learning, toFailure(learning), HINT));
    const retried = go(learning, after, { type: 'RETRY' });
    expect(retried.screen).toBe('playing');
    expect(playingOf(retried).hintLevel).toBe(after.playing.hintLevel);
    expect(playingOf(retried).hintText).toBe(after.playing.hintText);
    expect(playingOf(retried).evidenceLog).toEqual(after.playing.evidenceLog);
  });

  it('ignores the request on a Challenge failure screen', () => {
    const failure = toFailure(challenge);
    expect(failure.screen).toBe('failure');
    expect(go(challenge, failure, HINT)).toBe(failure);
  });

  it('ignores the request on the splash, success and ended screens', () => {
    const splash: GameState = { screen: 'splash' };
    expect(go(learning, splash, HINT)).toBe(splash);

    const success = toFailure(learning, 'F1');
    expect(success.screen).toBe('success');
    expect(go(learning, success, HINT)).toBe(success);

    const ended = go(learning, toFailure(learning), { type: 'SHOW_EXPLANATION' });
    expect(ended.screen).toBe('ended');
    expect(go(learning, ended, HINT)).toBe(ended);
  });
});
