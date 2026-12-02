// src/gates/__tests__/copy.test.ts
// Task 22.5: result-screen copy (loss, win, guided win, truth-table button) and the tab title.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { MSG } from '../content.js';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import { buildHtml } from '../view.js';
import type { ViewState } from '../view.js';

const TEST: GateAction = { type: 'TEST' };
const T0: GateAction = { type: 'TOGGLE', index: 0 };
const T1: GateAction = { type: 'TOGGLE', index: 1 };
const CONFIRM: GateAction = { type: 'CONFIRM_REPEAT' };
const REVEAL: GateAction = { type: 'REVEAL_CLUE' };
const DIAGNOSE: GateAction = { type: 'DIAGNOSE' };
const select = (behavior: GateState['behavior']): GateAction => ({ type: 'SELECT', behavior });

function run(s: GateState, actions: GateAction[]): GateState {
  let g = s;
  for (const a of actions) g = reduce(g, a);
  return g;
}

function page(game: GateState): string {
  const vs: ViewState = {
    game,
    progress: { ...DEFAULT_PROGRESS, seenGates: [] },
    menuOpen: false,
    confirmingExit: false,
    animate: false,
  };
  return buildHtml(vs);
}

const textOf = (h: string): string => h.replace(/<[^>]*>/g, '');
const count = (h: string, needle: string): number => h.split(needle).length - 1;

// Level 1 with rng () => 0: the hidden rule is AND ("All ON (AND)").
const win = (): GateState => run(newRound(1, () => 0), [TEST, T0, TEST, select('AND'), DIAGNOSE]);
const loss = (): GateState =>
  run(newRound(1, () => 0), [TEST, T0, TEST, select('STUCK_ON'), DIAGNOSE, select('OR'), DIAGNOSE]);
const guidedWin = (): GateState =>
  run(newRound(1, () => 0), [TEST, T0, T1, TEST, TEST, CONFIRM, REVEAL, select('AND'), DIAGNOSE]);

describe('loss copy', () => {
  it('names the hidden rule exactly once, after "The haunting remains."', () => {
    const g = loss();
    expect(g.status).toBe('lost');
    const t = textOf(page(g));
    expect(t).toContain('The haunting remains. The hidden rule was All ON (AND).');
    expect(count(t, 'The hidden rule was ')).toBe(1);
    expect(t).not.toContain('The rule stays hidden');
    expect(t).not.toContain('Return with new knowledge');
  });

  it('does not reveal the rule while the round is active', () => {
    const t = textOf(page(run(newRound(1, () => 0), [TEST])));
    expect(t).not.toContain('The hidden rule was');
    expect(t).not.toContain('All ON (AND)');
  });
});

describe('win copy', () => {
  it('says the curse is broken and does not claim the lantern is restored', () => {
    const t = textOf(page(win()));
    expect(t.toLowerCase()).toContain('the curse is broken');
    expect(t).toContain('Mechanism identified.');
    expect(t).not.toContain('lantern is restored');
  });

  it('shows "Solved with guidance" exactly once on a guided win', () => {
    const g = guidedWin();
    expect(g.guided).toBe(true);
    const h = page(g);
    expect(count(h, 'Solved with guidance')).toBe(1);
    expect(h.toLowerCase().split('solved with guidance').length - 1).toBe(1);
  });
});

describe('truth-table button', () => {
  it('uses the clearer label on win and loss screens', () => {
    expect(MSG.fullTruth).toBe('Show full truth table');
    for (const g of [win(), loss()]) {
      const h = page(g);
      expect(h).toMatch(
        /data-act="open-truth"[^>]*aria-haspopup="dialog">Show full truth table<\/button>/,
      );
    }
  });
});

describe('page title', () => {
  it('index.html title is "Possessed Gates"', () => {
    const html: string = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
    expect(html).toContain('<title>Possessed Gates</title>');
    expect(html).not.toContain('<title>Haunted Bench</title>');
  });
});
