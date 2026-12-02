// src/render/__tests__/dialogs.test.ts
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import type { FaultId } from '../../simulation/types.js';
import { FAULT_LABELS } from '../../scenarios/library.js';
import type { GameMode, GameState } from '../../state/gameState.js';
import { reduceApp } from '../../state/flow.js';
import type { AppEvent, FlowContext } from '../../state/flow.js';
import { DIALOG_IDS, availableDialogs } from '../../state/workshop.js';
import { dialogView } from '../dialogs.js';
import { escapeHtml } from '../html.js';

function go(mode: GameMode, state: GameState, ...events: AppEvent[]): GameState {
  const c: FlowContext = { mode, difficulty: 'easy', rng: () => 0 };
  return events.reduce<GameState>((s, e) => reduceApp(s, e, c), state);
}

const splash: GameState = { screen: 'splash' };

function start(mode: GameMode): GameState {
  return go(mode, splash, { type: 'ENTER_WORKSHOP' });
}

function measureTimes(mode: GameMode, state: GameState, times: number): GameState {
  let s = go(mode, state, { type: 'TEST_POINT_CLICKED', tp: 'TP2' }, { type: 'TEST_POINT_CLICKED', tp: 'TP6' });
  for (let i = 0; i < times; i++) s = go(mode, s, { type: 'MEASURE' });
  return s;
}

function answer(mode: GameMode, state: GameState, fault: FaultId): GameState {
  return go(mode, state, { type: 'DIAGNOSIS_SELECTED', fault }, { type: 'DIAGNOSIS_SUBMITTED' });
}

function bodyOf(id: Parameters<typeof dialogView>[0], state: GameState, splashMode: GameMode = 'challenge') {
  const view = dialogView(id, state, splashMode);
  if (view === null) throw new Error(`dialog ${id} unavailable`);
  return view;
}

describe('escapeHtml', () => {
  it('escapes special characters', () => {
    expect(escapeHtml('<b>"x" & \'y\'</b>')).toBe('&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;');
  });
  it('leaves plain text unchanged', () => {
    expect(escapeHtml('plain text 123')).toBe('plain text 123');
  });
});

describe('dialogView availability', () => {
  it('returns null for unavailable dialogs', () => {
    expect(dialogView('hints', start('challenge'), 'challenge')).toBeNull();
    expect(dialogView('explanation', start('learning'), 'learning')).toBeNull();
    expect(dialogView('evidence', splash, 'challenge')).toBeNull();
  });
});

describe('evidence view', () => {
  it('shows the count in the title and a slot for the log', () => {
    const s = measureTimes('challenge', start('challenge'), 2);
    const view = bodyOf('evidence', s);
    expect(view.title).toBe('Evidence log (2)');
    expect(view.bodyHtml).toContain('data-slot="evidence"');
  });
});

describe('rules view', () => {
  it('uses the splash choice on splash', () => {
    const learning = bodyOf('rules', splash, 'learning');
    expect(learning.title).toBe('Learning mode');
    expect(learning.bodyHtml).toContain('Unlimited');
    expect(bodyOf('rules', splash, 'challenge').bodyHtml).toContain('5 candles');
  });
  it("uses the round's own mode during a round", () => {
    expect(bodyOf('rules', start('challenge'), 'learning').bodyHtml).toContain('5 candles');
  });
});

describe('hints view', () => {
  it('shows level 0 with the first-hint button enabled', () => {
    const view = bodyOf('hints', start('learning'), 'learning');
    expect(view.bodyHtml).toContain('No hint requested yet.');
    expect(view.bodyHtml).toContain('Show first hint');
    expect(view.bodyHtml).not.toContain(' disabled');
  });

  it('shows level 1 with escaped hint text and next button', () => {
    const s = go('learning', start('learning'), { type: 'HINT_REQUESTED' });
    if (s.screen !== 'playing' || s.playing.hintText === null) throw new Error('expected hint');
    const view = bodyOf('hints', s, 'learning');
    expect(view.bodyHtml).toContain('Hint level 1 of 3.');
    expect(view.bodyHtml).toContain(escapeHtml(s.playing.hintText));
    expect(view.bodyHtml).toContain('Show next hint');
  });

  it('disables the button at the maximum level', () => {
    const h: AppEvent = { type: 'HINT_REQUESTED' };
    const s = go('learning', start('learning'), h, h, h);
    const view = bodyOf('hints', s, 'learning');
    expect(view.bodyHtml).toContain('Hint level 3 of 3.');
    expect(view.bodyHtml).toContain(' disabled');
    expect(view.bodyHtml).toContain('All hint levels shown');
  });

  it('escapes markup in hint text', () => {
    const s = go('learning', start('learning'), { type: 'HINT_REQUESTED' });
    if (s.screen !== 'playing') throw new Error('expected playing');
    const evil: GameState = { screen: 'playing', playing: { ...s.playing, hintText: '<script>alert(1)</script>' } };
    const html = bodyOf('hints', evil, 'learning').bodyHtml;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('keeps hint level and text after a wrong answer and Try again', () => {
    const hinted = go('learning', start('learning'), { type: 'HINT_REQUESTED' });
    const failed = answer('learning', hinted, 'F2');
    const retried = go('learning', failed, { type: 'RETRY' });
    if (retried.screen !== 'playing' || retried.playing.hintText === null) throw new Error('expected hint');
    const html = bodyOf('hints', retried, 'learning').bodyHtml;
    expect(html).toContain(`Hint level ${retried.playing.hintLevel} of 3.`);
    expect(html).toContain(escapeHtml(retried.playing.hintText));
  });
});

describe('explanation view', () => {
  it('explains the fault after a correct answer', () => {
    const s = answer('challenge', start('challenge'), 'F1');
    expect(s.screen).toBe('success');
    const view = bodyOf('explanation', s);
    expect(view.title).toBe('Explanation');
    expect(view.bodyHtml).toContain(escapeHtml(FAULT_LABELS.F1));
    expect(view.bodyHtml).toContain('9.00 V');
  });

  it('explains the fault after the round ends on attempts', () => {
    const failed = answer('challenge', start('challenge'), 'F2');
    const ended = answer('challenge', go('challenge', failed, { type: 'RETRY' }), 'F2');
    expect(ended.screen).toBe('ended');
    expect(bodyOf('explanation', ended).bodyHtml).toContain(escapeHtml(FAULT_LABELS.F1));
  });
});

describe('dialogView property', () => {
  const modes: GameMode[] = ['challenge', 'learning'];
  const states: GameState[] = [splash];
  for (const mode of modes) {
    const playing = start(mode);
    const failed = answer(mode, playing, 'F2');
    const success = answer(mode, playing, 'F1');
    const ended = mode === 'challenge'
      ? answer(mode, go(mode, failed, { type: 'RETRY' }), 'F2')
      : go(mode, failed, { type: 'SHOW_EXPLANATION' });
    states.push(playing, failed, success, ended);
  }

  it('is non-null exactly for available dialogs', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...states),
        fc.constantFrom(...DIALOG_IDS),
        fc.constantFrom(...modes),
        (state, id, splashMode) => {
          const view = dialogView(id, state, splashMode);
          return availableDialogs(state).includes(id) ? view !== null : view === null;
        },
      ),
      { numRuns: 100 },
    );
  });
});
