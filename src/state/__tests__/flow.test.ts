// src/state/__tests__/flow.test.ts
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import type { FaultId } from '../../simulation/types.js';
import { FAULT_LABELS } from '../../scenarios/library.js';
import type { GameState, PlayingState } from '../gameState.js';
import { canStartNewChallenge, failureActions, reduceApp } from '../flow.js';
import type { AppEvent, FlowContext } from '../flow.js';

const ctx: FlowContext = { mode: 'challenge', difficulty: 'easy', rng: () => 0 };
const learningCtx: FlowContext = { ...ctx, mode: 'learning' };

function go(state: GameState, ...events: AppEvent[]): GameState {
  return events.reduce<GameState>((s, e) => reduceApp(s, e, ctx), state);
}

function goWith(c: FlowContext, state: GameState, ...events: AppEvent[]): GameState {
  return events.reduce<GameState>((s, e) => reduceApp(s, e, c), state);
}

function start(c: FlowContext = ctx): GameState {
  return reduceApp({ screen: 'splash' }, { type: 'ENTER_WORKSHOP' }, c);
}

const measureEvents: AppEvent[] = [
  { type: 'TEST_POINT_CLICKED', tp: 'TP2' },
  { type: 'TEST_POINT_CLICKED', tp: 'TP6' },
  { type: 'MEASURE' },
];

function measure(state: GameState, c: FlowContext = ctx): GameState {
  return goWith(c, state, ...measureEvents);
}

function answerEvents(fault: FaultId): AppEvent[] {
  return [{ type: 'DIAGNOSIS_SELECTED', fault }, { type: 'DIAGNOSIS_SUBMITTED' }];
}

function answer(state: GameState, fault: FaultId, c: FlowContext = ctx): GameState {
  return goWith(c, state, ...answerEvents(fault));
}

function expectScreen<S extends GameState['screen']>(
  state: GameState,
  screen: S,
): Extract<GameState, { screen: S }> {
  if (state.screen !== screen) throw new Error(`expected screen ${screen}, got ${state.screen}`);
  return state as Extract<GameState, { screen: S }>;
}

function playingOf(state: GameState): PlayingState {
  if (state.screen === 'splash') throw new Error('no round on splash');
  return state.playing;
}

describe('failureActions', () => {
  it('Challenge offers only retry; Learning offers everything', () => {
    expect(failureActions('challenge')).toEqual({ retry: true, newChallenge: false, showExplanation: false });
    expect(failureActions('learning')).toEqual({ retry: true, newChallenge: true, showExplanation: true });
  });
});

describe('canStartNewChallenge', () => {
  it('is allowed only after a round ends or on a Learning failure screen', () => {
    expect(canStartNewChallenge({ screen: 'splash' })).toBe(false);
    expect(canStartNewChallenge(start())).toBe(false);
  });

  it('covers success, ended and failure screens', () => {
    const success = answer(start(), 'F1');
    expect(canStartNewChallenge(expectScreen(success, 'success'))).toBe(true);

    const failure = answer(start(), 'F2');
    const ended = answer(go(failure, { type: 'RETRY' }), 'F2');
    expect(canStartNewChallenge(expectScreen(ended, 'ended'))).toBe(true);

    expect(canStartNewChallenge(expectScreen(failure, 'failure'))).toBe(false);

    const learningFailure = answer(start(learningCtx), 'F2', learningCtx);
    expect(canStartNewChallenge(expectScreen(learningFailure, 'failure'))).toBe(true);
  });
});

describe('Challenge first wrong answer', () => {
  it('shows the failure screen with one attempt left and a penalty applied', () => {
    const failure = expectScreen(answer(measure(measure(start())), 'F2'), 'failure');
    expect(failure.playing.attemptsUsed).toBe(1);
    expect(failure.playing.candleCount).toBe(2);
    expect(failure.feedback.attemptsLeft).toBe(1);
  });

  it('refuses NEW_CHALLENGE and SHOW_EXPLANATION', () => {
    const failure = answer(measure(start()), 'F2');
    expect(go(failure, { type: 'NEW_CHALLENGE' })).toBe(failure);
    expect(go(failure, { type: 'SHOW_EXPLANATION' })).toBe(failure);
  });

  it('leaves the state unchanged for any sequence of refused events (property)', () => {
    const failure = answer(measure(start()), 'F2');
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('NEW_CHALLENGE', 'SHOW_EXPLANATION'), { minLength: 1, maxLength: 6 }),
        (names) => {
          const events: AppEvent[] = names.map((n): AppEvent =>
            n === 'NEW_CHALLENGE' ? { type: 'NEW_CHALLENGE' } : { type: 'SHOW_EXPLANATION' });
          expect(go(failure, ...events)).toBe(failure);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('Try again', () => {
  it('keeps scenario, evidence, probes and candles', () => {
    const measured = measure(measure(start()));
    const before = expectScreen(measured, 'playing').playing;
    const failure = expectScreen(answer(measured, 'F2'), 'failure');
    const retried = expectScreen(go(failure, { type: 'RETRY' }), 'playing').playing;

    expect(retried.scenario).toBe(before.scenario);
    expect(retried.scenario.fault).toBe('F1');
    expect(retried.evidenceLog).toEqual(before.evidenceLog);
    expect(retried.probes).toEqual(failure.playing.probes);
    expect(retried.candleCount).toBe(2);
    expect(retried.attemptsUsed).toBe(1);
    expect(retried.diagnosisSelection).toBeNull();
  });
});

describe('Second wrong answer', () => {
  it('ends the round and reveals the fault', () => {
    const failure = answer(measure(start()), 'F2');
    const afterRetry = go(failure, { type: 'RETRY' });
    const afterSelect = go(afterRetry, { type: 'DIAGNOSIS_SELECTED', fault: 'F2' });
    const next = go(afterSelect, { type: 'DIAGNOSIS_SUBMITTED' });
    expect(next.screen).not.toBe('failure');

    const ended = expectScreen(next, 'ended');
    expect(ended.reason).toBe('attempts-exhausted');
    expect(ended.explanation.faultLabel).toBe(FAULT_LABELS.F1);
    expect(ended.explanation.title).toBe(ended.playing.scenario.title);
    expect(ended.explanation.lines.length).toBeGreaterThan(0);
    expect(ended.explanation.lines.some(l => l.includes('9.00 V'))).toBe(true);

    expect(go(ended, { type: 'RETRY' })).toBe(ended);
    expect(go(ended, { type: 'SHOW_EXPLANATION' })).toBe(ended);
  });

  it('allows New challenge, which starts a fresh round', () => {
    const ended = expectScreen(answer(go(answer(measure(start()), 'F2'), { type: 'RETRY' }), 'F2'), 'ended');
    const fresh = expectScreen(go(ended, { type: 'NEW_CHALLENGE' }), 'playing').playing;
    expect(fresh.scenario.id).not.toBe(ended.playing.scenario.id);
    expect(fresh.attemptsUsed).toBe(0);
    expect(fresh.candleCount).toBe(5);
    expect(fresh.evidenceLog).toEqual([]);
    expect(fresh.mode).toBe('challenge');
  });
});

describe('Correct diagnosis', () => {
  it('shows the repair on the first attempt', () => {
    const success = expectScreen(answer(start(), 'F1'), 'success');
    expect(success.repair.before.lamp).toEqual({ kind: 'voltage', value: 0 });
    expect(success.repair.after.lamp).toEqual({ kind: 'voltage', value: 9 });
    const fresh = go(success, { type: 'NEW_CHALLENGE' });
    expect(fresh.screen).toBe('playing');
  });

  it('shows the repair on the second attempt', () => {
    const failure = answer(start(), 'F2');
    const success = expectScreen(answer(go(failure, { type: 'RETRY' }), 'F1'), 'success');
    expect(success.repair.before.lamp).toEqual({ kind: 'voltage', value: 0 });
    expect(success.repair.after.lamp).toEqual({ kind: 'voltage', value: 9 });
    expect(go(success, { type: 'NEW_CHALLENGE' }).screen).toBe('playing');
  });
});

describe('Learning mode', () => {
  it('allows unlimited retries and never ends the round on wrong answers', () => {
    let state = measure(start(learningCtx), learningCtx);
    const evidence = playingOf(state).evidenceLog;
    expect(evidence.length).toBe(1);
    for (let i = 0; i < 5; i++) {
      state = answer(state, 'F2', learningCtx);
      expect(state.screen).toBe('failure');
      state = goWith(learningCtx, state, { type: 'RETRY' });
      expect(state.screen).toBe('playing');
    }
    expect(playingOf(state).evidenceLog).toEqual(evidence);
  });

  it('offers Show explanation and New challenge on the failure screen', () => {
    const failure = answer(start(learningCtx), 'F2', learningCtx);
    const ended = expectScreen(goWith(learningCtx, failure, { type: 'SHOW_EXPLANATION' }), 'ended');
    expect(ended.reason).toBe('explained');

    const next = expectScreen(goWith(learningCtx, failure, { type: 'NEW_CHALLENGE' }), 'playing');
    expect(next.playing.scenario.id).not.toBe(playingOf(failure).scenario.id);
  });
});

describe('Candle penalties', () => {
  it('costs one candle per wrong answer without measurements', () => {
    const failure = expectScreen(answer(start(), 'F2'), 'failure');
    expect(failure.playing.candleCount).toBe(4);
    const retried = expectScreen(go(failure, { type: 'RETRY' }), 'playing');
    expect(retried.playing.candleCount).toBe(4);
    const ended = expectScreen(answer(retried, 'F2'), 'ended');
    expect(ended.playing.candleCount).toBe(3);
  });

  it('never drops below zero and still offers only Try again', () => {
    let state = measure(start());
    for (let i = 0; i < 4; i++) state = go(state, { type: 'MEASURE' });
    expect(playingOf(state).candleCount).toBe(0);
    const failure = expectScreen(answer(state, 'F2'), 'failure');
    expect(failure.playing.candleCount).toBe(0);
    expect(failureActions(failure.playing.mode)).toEqual({ retry: true, newChallenge: false, showExplanation: false });
    expect(go(failure, { type: 'NEW_CHALLENGE' })).toBe(failure);
  });
});

describe('Probes after Try again', () => {
  it('clears the meter without changing candles or evidence', () => {
    const failure = answer(measure(start()), 'F2');
    const retried = expectScreen(go(failure, { type: 'RETRY' }), 'playing').playing;
    const moved = expectScreen(go(
      { screen: 'playing', playing: retried },
      { type: 'TEST_POINT_CLICKED', tp: 'TP3' },
    ), 'playing').playing;
    expect(moved.multimeterDisplay).toEqual({ kind: 'blank' });
    expect(moved.candleCount).toBe(retried.candleCount);
    expect(moved.evidenceLog).toEqual(retried.evidenceLog);
  });
});

describe('Splash choices', () => {
  it('MODE_SELECTED and DIFFICULTY_SELECTED return the same state', () => {
    const splash: GameState = { screen: 'splash' };
    expect(reduceApp(splash, { type: 'MODE_SELECTED', mode: 'learning' }, ctx)).toBe(splash);
    expect(reduceApp(splash, { type: 'DIFFICULTY_SELECTED', difficulty: 'hard' }, ctx)).toBe(splash);
  });
});
