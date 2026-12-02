// src/state/__tests__/workshop.test.ts
import { describe, it, expect } from 'vitest';
import type { FaultId } from '../../simulation/types.js';
import type { GameMode, GameState } from '../gameState.js';
import { reduceApp } from '../flow.js';
import type { AppEvent, FlowContext } from '../flow.js';
import { activeMode, availableDialogs, dialogButtonLabel, evidenceCount, isDialogId } from '../workshop.js';

function ctxFor(mode: GameMode): FlowContext {
  return { mode, difficulty: 'easy', rng: () => 0 };
}

function go(mode: GameMode, state: GameState, ...events: AppEvent[]): GameState {
  const c = ctxFor(mode);
  return events.reduce<GameState>((s, e) => reduceApp(s, e, c), state);
}

function start(mode: GameMode): GameState {
  return go(mode, { screen: 'splash' }, { type: 'ENTER_WORKSHOP' });
}

/** Places TP2/TP6 probes, then measures `times` times (probes stay placed). */
function measureTimes(mode: GameMode, state: GameState, times: number): GameState {
  let s = go(mode, state, { type: 'TEST_POINT_CLICKED', tp: 'TP2' }, { type: 'TEST_POINT_CLICKED', tp: 'TP6' });
  for (let i = 0; i < times; i++) s = go(mode, s, { type: 'MEASURE' });
  return s;
}

function answer(mode: GameMode, state: GameState, fault: FaultId): GameState {
  return go(mode, state, { type: 'DIAGNOSIS_SELECTED', fault }, { type: 'DIAGNOSIS_SUBMITTED' });
}

function expectScreen(state: GameState, screen: GameState['screen']): GameState {
  if (state.screen !== screen) throw new Error(`expected ${screen}, got ${state.screen}`);
  return state;
}

describe('availableDialogs', () => {
  it('lists dialogs per screen and mode', () => {
    expect(availableDialogs({ screen: 'splash' })).toEqual(['rules']);
    expect(availableDialogs(start('challenge'))).toEqual(['evidence', 'rules']);
    expect(availableDialogs(start('learning'))).toEqual(['evidence', 'rules', 'hints']);

    const challengeFailure = expectScreen(answer('challenge', start('challenge'), 'F2'), 'failure');
    expect(availableDialogs(challengeFailure)).toEqual(['evidence', 'rules']);
    const learningFailure = expectScreen(answer('learning', start('learning'), 'F2'), 'failure');
    expect(availableDialogs(learningFailure)).toEqual(['evidence', 'rules', 'hints']);

    const success = expectScreen(answer('challenge', start('challenge'), 'F1'), 'success');
    expect(availableDialogs(success)).toEqual(['evidence', 'rules', 'explanation']);
    const ended = expectScreen(
      answer('challenge', go('challenge', challengeFailure, { type: 'RETRY' }), 'F2'),
      'ended',
    );
    expect(availableDialogs(ended)).toEqual(['evidence', 'rules', 'explanation']);
  });

  it('never offers explanation before a round ends, nor hints in Challenge', () => {
    const challengePlaying = start('challenge');
    const challengeFailure = answer('challenge', challengePlaying, 'F2');
    const challengeEnded = answer('challenge', go('challenge', challengeFailure, { type: 'RETRY' }), 'F2');
    const challengeSuccess = answer('challenge', challengePlaying, 'F1');
    for (const s of [{ screen: 'splash' } as GameState, challengePlaying, challengeFailure, challengeEnded, challengeSuccess]) {
      expect(availableDialogs(s)).not.toContain('hints');
    }
    const learningPlaying = start('learning');
    const learningFailure = answer('learning', learningPlaying, 'F2');
    for (const s of [challengePlaying, challengeFailure, learningPlaying, learningFailure]) {
      expect(availableDialogs(s)).not.toContain('explanation');
    }
  });
});

describe('evidenceCount and labels', () => {
  it('counts measurements and labels the evidence button', () => {
    expect(evidenceCount({ screen: 'splash' })).toBe(0);
    let s = go('challenge', start('challenge'), { type: 'TEST_POINT_CLICKED', tp: 'TP2' }, { type: 'TEST_POINT_CLICKED', tp: 'TP6' });
    const counts: number[] = [];
    for (let i = 0; i < 3; i++) {
      s = go('challenge', s, { type: 'MEASURE' });
      counts.push(evidenceCount(s));
    }
    expect(counts).toEqual([1, 2, 3]);
    expect(dialogButtonLabel('evidence', s)).toBe('Evidence (3)');
    expect(dialogButtonLabel('rules', s)).toBe('Rules');
    expect(dialogButtonLabel('hints', s)).toBe('Hints');
    expect(dialogButtonLabel('explanation', s)).toBe('Explanation');
  });
});

describe('persistence across game updates', () => {
  it('keeps evidence and rules through measure, wrong answer and retry in Challenge', () => {
    const measured = measureTimes('challenge', start('challenge'), 1);
    const moved = go('challenge', measured, { type: 'TEST_POINT_CLICKED', tp: 'TP3' });
    expect(evidenceCount(moved)).toBe(evidenceCount(measured));

    const failed = expectScreen(answer('challenge', measured, 'F2'), 'failure');
    const retried = go('challenge', failed, { type: 'RETRY' });
    for (const s of [failed, retried]) {
      expect(availableDialogs(s)).toContain('evidence');
      expect(availableDialogs(s)).toContain('rules');
      expect(evidenceCount(s)).toBe(evidenceCount(measured));
    }
  });

  it('keeps hints available through measure, wrong answer and retry in Learning', () => {
    const measured = measureTimes('learning', start('learning'), 1);
    const failed = answer('learning', measured, 'F2');
    const retried = go('learning', failed, { type: 'RETRY' });
    for (const s of [measured, failed, retried]) {
      expect(availableDialogs(s)).toContain('hints');
    }
  });
});

describe('activeMode', () => {
  it('uses the splash choice on splash and the round mode otherwise', () => {
    expect(activeMode({ screen: 'splash' }, 'learning')).toBe('learning');
    expect(activeMode({ screen: 'splash' }, 'challenge')).toBe('challenge');
    expect(activeMode(start('challenge'), 'learning')).toBe('challenge');
    expect(activeMode(start('learning'), 'challenge')).toBe('learning');
  });
});

describe('isDialogId', () => {
  it('accepts the four ids and rejects others', () => {
    for (const id of ['evidence', 'rules', 'hints', 'explanation']) expect(isDialogId(id)).toBe(true);
    expect(isDialogId('nope')).toBe(false);
    expect(isDialogId(undefined)).toBe(false);
  });
});
