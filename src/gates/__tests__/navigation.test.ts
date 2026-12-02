// src/gates/__tests__/navigation.test.ts
// Clear navigation (task 20.4): Guide, leave/stay confirmation, Choose level, level boundaries.
// Rendering goes through the real reducer and the pure view builders. Checks labelled "STATIC"
// read controller.ts as text, because the controller has no fake-document harness.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { ENDING, MSG } from '../content.js';
import { nextLevelOf, shouldConfirmExit } from '../controller.js';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { LEVEL_COUNT, getLevel } from '../levels.js';
import { DEFAULT_PROGRESS, isUnlocked, recordWin, setLastLevel } from '../progress.js';
import type { CampaignProgress } from '../progress.js';
import { initialPractice } from '../practice.js';
import {
  MENU_ITEMS,
  buildHtml,
  buildLevelsBody,
  buildPracticeHtml,
  exitConfirmHtml,
  guideButtonHtml,
  menuItemsFor,
  resultHtml,
} from '../view.js';
import type { ViewState } from '../view.js';

const TEST: GateAction = { type: 'TEST' };
const T0: GateAction = { type: 'TOGGLE', index: 0 };
const DIAGNOSE: GateAction = { type: 'DIAGNOSE' };
type Behavior = GateState['behavior'];
const select = (behavior: Behavior): GateAction => ({ type: 'SELECT', behavior });

function run(s: GateState, actions: GateAction[]): GateState {
  let g = s;
  for (const a of actions) g = reduce(g, a);
  return g;
}

function testKey(s: GateState, key: string): GateState {
  let g = s;
  for (let i = 0; i < key.length; i++) {
    if (g.inputs[i] !== Number(key[i])) g = reduce(g, { type: 'TOGGLE', index: i });
  }
  return reduce(g, TEST);
}

function progressWith(unlocked: number): CampaignProgress {
  return { ...DEFAULT_PROGRESS, seenGates: [], unlocked };
}

function view(game: GateState, over: Partial<ViewState> = {}): ViewState {
  return {
    game,
    progress: progressWith(1),
    menuOpen: false,
    confirmingExit: false,
    animate: false,
    ...over,
  };
}

const textOf = (h: string): string => h.replace(/<[^>]*>/g, '');
const count = (h: string, needle: string): number => h.split(needle).length - 1;

const realWin = (): GateState =>
  run(newRound(1, () => 0), [TEST, T0, TEST, select('AND'), DIAGNOSE]);

const realLoss = (): GateState => {
  const g = run(newRound(1, () => 0), [TEST, T0, TEST]);
  return run(g, [select('STUCK_ON'), DIAGNOSE, select('OR'), DIAGNOSE]);
};

const finalWin = (): GateState => {
  let g = newRound(7, () => 0);
  // The level's own verification inputs identify the rule, as in endings.test.ts.
  for (const key of getLevel(7).verification) g = testKey(g, key);
  return run(g, [select(g.behavior), DIAGNOSE]);
};

/** Mid-round: inputs toggled, two tests, one wrong guess, a selected answer. */
const midRound = (): GateState =>
  run(newRound(1, () => 0), [TEST, T0, TEST, select('STUCK_ON'), DIAGNOSE, select('OR')]);

// ------------------------------------------------------------ STATIC helpers

const ctl: string = (readFileSync(new URL('../controller.ts', import.meta.url), 'utf8') as string)
  .replace(/\r\n/g, '\n')
  .replace(/\/\/.*$/gm, '');

function fnBody(name: string): string {
  const start = ctl.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const next = ctl.indexOf('\nfunction ', start + 1);
  return ctl.slice(start, next < 0 ? undefined : next);
}

function caseBody(fn: string, label: string): string {
  const s = fnBody(fn);
  const at = s.indexOf(`case '${label}':`);
  expect(at, `${fn}:${label}`).toBeGreaterThanOrEqual(0);
  const rest = s.slice(at + 1);
  const end = rest.search(/\n {4}case '|\n {4}default:/);
  return end < 0 ? rest : rest.slice(0, end);
}

const FORBIDDEN_FOR_GUIDE = [
  'renderContent',
  'rerenderUi',
  'reduce(',
  'apply(',
  'startLevel',
  'goTitle',
  'clearLastFlame',
  'clearEnding',
  'stopCues',
  'audio?.',
  'audio.',
];

// ------------------------------------------------- 1. Guide preserves state

describe('Guide open and close keep the round', () => {
  it('STATIC: open-guide only opens the How to play dialog (room and practice)', () => {
    for (const fn of ['sendRoom', 'sendPractice']) {
      const b = caseBody(fn, 'open-guide');
      expect(b, fn).toContain("openDialog('howto'");
      for (const bad of FORBIDDEN_FOR_GUIDE) expect(b, `${fn} ${bad}`).not.toContain(bad);
    }
  });

  it('STATIC: closing a dialog never touches the round, ending, last flame or sound cues', () => {
    for (const fn of ['finishClose', 'closeDialog']) {
      const b = fnBody(fn);
      for (const bad of ['reduce(', 'startLevel', 'clearEnding', 'clearLastFlame', 'stopCues', 'renderContent']) {
        expect(b, `${fn} ${bad}`).not.toContain(bad);
      }
    }
  });

  it('STATIC: openDialog does not render, reduce or call audio', () => {
    const b = fnBody('openDialog');
    for (const bad of ['renderContent', 'reduce(', 'startLevel', 'clearEnding', 'clearLastFlame', 'audio']) {
      expect(b, bad).not.toContain(bad);
    }
  });

  it('the mid-round view is the same markup every time and has no dialog-dependent output', () => {
    const g = midRound();
    expect(g.status).toBe('active');
    expect(g.candles).toBe(1);
    expect(g.attemptsLeft).toBe(1);
    expect(g.evidence).toHaveLength(2);
    expect(g.selected).not.toBeNull();
    const before = buildHtml(view(g));
    const after = buildHtml(view(g));
    expect(after).toBe(before);
    expect(before).not.toContain('<dialog');
  });

  it('the Challenge header has Guide before More, and Practice has Guide', () => {
    const h = buildHtml(view(newRound(1, () => 0)));
    expect(h).toContain(guideButtonHtml());
    expect(count(h, 'data-act="open-guide"')).toBe(1);
    expect(h.indexOf('data-act="open-guide"')).toBeLessThan(h.indexOf('data-act="menu"'));
    expect(h).toContain('data-focus-key="guide"');
    const p = buildPracticeHtml(initialPractice(), { reducedScares: false });
    expect(p).toContain('data-act="open-guide"');
    expect(p).toContain('data-focus-key="guide"');
  });
});

// ------------------------------------------------------ 2. Cancelled navigation

describe('leave confirmation', () => {
  it('shows the prompt with Leave puzzle and Stay here', () => {
    const h = buildHtml(view(midRound(), { confirmingExit: true }));
    const t = textOf(h);
    expect(t).toContain('Leave this puzzle? Your current tests and guesses will be reset.');
    expect(t).toContain('Leave puzzle');
    expect(t).toContain('Stay here');
    expect(h).toContain('data-act="leave"');
    expect(h).toContain('data-act="stay"');
    expect(exitConfirmHtml()).toContain(MSG.leavePrompt);
  });

  it('STATIC: stay keeps the round and runs no cleanup', () => {
    const b = caseBody('sendRoom', 'stay');
    for (const bad of ['startLevel', 'goTitle', 'clearLastFlame', 'clearEnding', 'stopCues', 'reduce(', 'apply(']) {
      expect(b, bad).not.toContain(bad);
    }
    expect(b).toContain('confirmingExit = false');
  });

  it('STATIC: leave starts the pending level or goes to the title', () => {
    const b = caseBody('sendRoom', 'leave');
    expect(b).toContain('startLevel(target)');
    expect(b).toContain('goTitle()');
  });

  it('STATIC: a level choice with progress sets pendingLevel and asks first', () => {
    const b = fnBody('chooseLevel');
    expect(b).toContain('shouldConfirmExit(game)');
    expect(b).toContain('pendingLevel = n');
    expect(b).toContain('confirmingExit = true');
    // startLevel is the last statement, reached only when nothing needs confirming.
    expect(b.indexOf('confirmingExit = true')).toBeLessThan(b.lastIndexOf('startLevel(n)'));
  });

  it('shouldConfirmExit: true for an active round with progress, false otherwise', () => {
    const fresh = newRound(1, () => 0);
    expect(shouldConfirmExit(fresh)).toBe(false);
    expect(shouldConfirmExit(run(fresh, [TEST]))).toBe(true);
    expect(shouldConfirmExit(midRound())).toBe(true);
    expect(shouldConfirmExit(realWin())).toBe(false);
    expect(shouldConfirmExit(realLoss())).toBe(false);
  });
});

// ------------------------------------------------- 3. Unlocked-level access

describe('Choose level', () => {
  it('lists only unlocked levels as selectable, marks the current one, disables the rest', () => {
    const h = buildLevelsBody(progressWith(3), 2);
    expect(count(h, 'data-act="choose-level"')).toBe(3);
    expect(count(h, ' disabled ')).toBe(LEVEL_COUNT - 3);
    expect(count(h, 'aria-current="true"')).toBe(1);
    expect(h).toMatch(/data-level="2"[^>]*aria-current="true"/);
    for (let n = 4; n <= LEVEL_COUNT; n++) expect(h).toContain(`aria-label="Level ${n}, locked"`);
    expect(h).not.toContain('data-level="4"');
  });

  it('STATIC: chooseLevel and startLevel refuse locked levels', () => {
    for (const fn of ['chooseLevel', 'startLevel']) {
      expect(fnBody(fn), fn).toContain('if (!isUnlocked(progress, n)) return;');
    }
  });

  it('isUnlocked follows progress, and setLastLevel never lowers unlocks', () => {
    const p = progressWith(5);
    expect(isUnlocked(p, 5)).toBe(true);
    expect(isUnlocked(p, 6)).toBe(false);
    expect(setLastLevel(p, 2).unlocked).toBe(5);
    expect(setLastLevel(p, 7).unlocked).toBe(5);
    expect(setLastLevel(p, 7).lastLevel).toBe(5);
    expect(recordWin(setLastLevel(p, 1), 1).unlocked).toBe(5);
  });

  it('a fresh round has three candles and two guesses on any level', () => {
    for (let n = 1; n <= LEVEL_COUNT; n++) {
      const g = newRound(n, () => 0);
      expect(g.candles).toBe(3);
      expect(g.attemptsLeft).toBe(2);
      expect(g.evidence).toHaveLength(0);
      expect(g.level).toBe(n);
    }
  });

  it('STATIC: startLevel builds a fresh round and cleans up once', () => {
    const b = fnBody('startLevel');
    expect(b).toContain('newRound(n, rng)');
    expect(b).toContain('clearLastFlame()');
    expect(b).toContain('clearEnding()');
    expect(b).toContain('pendingLevel = null');
    expect(b).toContain('confirmingExit = false');
  });
});

// ------------------------------------------------------ 4. Level boundaries

describe('first and final level', () => {
  it('Previous level is absent on Level 1 and present, before Choose level, on 2..7', () => {
    expect(menuItemsFor(1).some((m) => m.act === 'prev-level')).toBe(false);
    expect(menuItemsFor(1)).toEqual(MENU_ITEMS);
    expect(menuItemsFor(undefined)).toEqual(MENU_ITEMS);
    for (let n = 2; n <= LEVEL_COUNT; n++) {
      const items = menuItemsFor(n);
      expect(items).toHaveLength(MENU_ITEMS.length + 1);
      const acts = items.map((m) => m.act);
      expect(acts.indexOf('prev-level')).toBeGreaterThanOrEqual(0);
      expect(acts.indexOf('prev-level')).toBe(acts.indexOf('open-levels') - 1);
    }
    const open = buildHtml(view(newRound(1, () => 0), { menuOpen: true }));
    expect(open).not.toContain('data-act="prev-level"');
    expect(open).toContain('Choose level');
    const open2 = buildHtml(view(newRound(2, () => 0), { menuOpen: true }));
    expect(open2).toContain('data-act="prev-level"');
  });

  it('nextLevelOf is null on the last level', () => {
    expect(nextLevelOf(LEVEL_COUNT)).toBeNull();
    expect(nextLevelOf(1)).toBe(2);
  });

  it('the final-level win has no Next level and shows the completion text', () => {
    const g = finalWin();
    expect(g.status).toBe('won');
    expect(g.level).toBe(LEVEL_COUNT);
    const h = resultHtml(g);
    expect(h).not.toContain('data-act="next-level"');
    expect(textOf(h)).toContain(ENDING.win.finalTitle);
    expect(textOf(h)).toContain('THE FINAL CURSE IS BROKEN.');
    expect(textOf(h)).toContain('Campaign complete.');
    for (const act of ['replay', 'open-levels', 'open-truth', 'back']) {
      expect(h).toContain(`data-act="${act}"`);
    }
  });

  it('a non-final win offers Next level, Replay level and Choose level', () => {
    const h = resultHtml(realWin());
    for (const act of ['next-level', 'replay', 'open-levels']) expect(h).toContain(`data-act="${act}"`);
    expect(h).toContain('data-focus-key="res-levels"');
    expect(h).not.toContain('data-act="open-guide"');
  });

  it('a Level 1 loss offers Retry, Choose level and Guide, and nothing about a previous level', () => {
    const g = realLoss();
    expect(g.status).toBe('lost');
    const h = resultHtml(g);
    for (const act of ['retry', 'open-levels', 'open-guide']) expect(h).toContain(`data-act="${act}"`);
    expect(h).toContain('data-focus-key="res-guide"');
    expect(h).not.toContain('next-level');
    expect(h).not.toContain('Previous level');
  });
});
