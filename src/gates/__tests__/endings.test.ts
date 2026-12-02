// src/gates/__tests__/endings.test.ts
// Win and loss endings: banner markup, scene classes, one-shot animation flag, CSS and audio-call
// discipline. Rendering goes through the real reducer and the pure view builders. Checks labelled
// "STATIC" read controller.ts / gates.css as text (the controller has no fake-document harness).
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { ENDING } from '../content.js';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { getLevel } from '../levels.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import { buildHtml, resultHtml } from '../view.js';
import type { ViewState } from '../view.js';

const TEST: GateAction = { type: 'TEST' };
const T0: GateAction = { type: 'TOGGLE', index: 0 };
const T1: GateAction = { type: 'TOGGLE', index: 1 };
const CONFIRM: GateAction = { type: 'CONFIRM_REPEAT' };
const REVEAL: GateAction = { type: 'REVEAL_CLUE' };
const DIAGNOSE: GateAction = { type: 'DIAGNOSE' };
const select = (behavior: GameBehavior): GateAction => ({ type: 'SELECT', behavior });
type GameBehavior = GateState['behavior'];

function run(s: GateState, actions: GateAction[]): GateState {
  let g = s;
  for (const a of actions) g = reduce(g, a);
  return g;
}

/** Toggles the inputs to `key` (for example '110'), then tests. */
function testKey(s: GateState, key: string): GateState {
  let g = s;
  for (let i = 0; i < key.length; i++) {
    if (g.inputs[i] !== Number(key[i])) g = reduce(g, { type: 'TOGGLE', index: i });
  }
  return reduce(g, TEST);
}

function view(game: GateState, over: Partial<ViewState> = {}): ViewState {
  return {
    game,
    progress: { ...DEFAULT_PROGRESS, seenGates: [] },
    menuOpen: false,
    confirmingExit: false,
    animate: false,
    ...over,
  };
}

const realWin = (): GateState =>
  run(newRound(1, () => 0), [TEST, T0, TEST, select('AND'), DIAGNOSE]);

const realLoss = (): GateState => {
  const g = run(newRound(1, () => 0), [TEST, T0, TEST]);
  return run(g, [select('STUCK_ON'), DIAGNOSE, select('OR'), DIAGNOSE]);
};

const textOf = (h: string): string => h.replace(/<[^>]*>/g, '');
const count = (h: string, needle: string): number => h.split(needle).length - 1;

describe('win ending', () => {
  it('shows the banner, Next level and the unveiling body in the same render', () => {
    const won = realWin();
    expect(won.status).toBe('won');
    const h = buildHtml(view(won, { ending: 'win', endingFresh: true }));
    expect(h).toContain('data-ending="win"');
    expect(textOf(h)).toContain(ENDING.win.title);
    expect(textOf(h)).toContain(ENDING.win.line);
    expect(textOf(h)).not.toContain(ENDING.win.finalTitle);
    expect(h).toContain('Rule identified');
    expect(h).toContain('data-act="next-level"');
    expect(h.indexOf('data-act="next-level"')).toBeLessThan(h.indexOf('data-region="unveiling"'));
    for (const label of ['Tested', 'Unseen']) expect(h).toContain(`<td class="pg-usrc">${label}</td>`);
  });

  it('a guided win keeps "Solved with guidance", the Clue label and the banner', () => {
    const stuck = run(newRound(1, () => 0), [TEST, T0, T1, TEST, TEST, CONFIRM]);
    expect(stuck.candles).toBe(0);
    const won = run(stuck, [REVEAL, select('AND'), DIAGNOSE]);
    expect(won.status).toBe('won');
    expect(won.guided).toBe(true);
    const h = buildHtml(view(won, { ending: 'win' }));
    expect(h).toContain('Solved with guidance');
    expect(h).toContain('data-ending="win"');
    expect(h).toContain('<td class="pg-usrc">Clue</td>');
  });

  it('level 7 shows the final title and the campaign completion line', () => {
    let g = newRound(7, () => 0);
    for (const key of getLevel(7).verification) g = testKey(g, key);
    g = run(g, [select(g.behavior), DIAGNOSE]);
    expect(g.status).toBe('won');
    const h = resultHtml(g);
    expect(textOf(h)).toContain(ENDING.win.finalTitle);
    expect(h).toContain('data-ending="win"');
    expect(h).toContain('pg-campaign-complete');
    expect(h).not.toContain('data-act="next-level"');
  });
});

describe('loss ending', () => {
  it('shows the loss banner, the hidden rule, Retry and Back to title in the first render', () => {
    const lost = realLoss();
    expect(lost.status).toBe('lost');
    const h = buildHtml(view(lost, { ending: 'loss', endingFresh: true }));
    expect(h).toContain('data-ending="loss"');
    expect(h).not.toContain('data-ending="win"');
    expect(textOf(h)).toContain(ENDING.loss.title);
    expect(textOf(h)).toContain(ENDING.loss.line);
    expect(h).toContain('Rule not found');
    expect(textOf(h)).toContain('The haunting remains. The hidden rule was All ON (AND).');
    expect(h).toContain('data-act="retry"');
    expect(h).toContain('data-act="back"');
  });
});

describe('no ending while active', () => {
  it('ambiguous submit: no banner, no spent guess', () => {
    const before = run(newRound(1, () => 0), [TEST, select('AND')]);
    const after = reduce(before, DIAGNOSE);
    expect(after.status).toBe('active');
    expect(after.attemptsLeft).toBe(before.attemptsLeft);
    expect(after.lastFeedback?.id.startsWith('ambiguous-')).toBe(true);
    const h = buildHtml(view(after));
    expect(h).not.toContain('data-ending');
    expect(h).not.toContain('pg-stage--ending');
  });

  it('first wrong guess: no banner, one attempt left', () => {
    const g = run(newRound(1, () => 0), [TEST, T0, TEST, select('STUCK_ON'), DIAGNOSE]);
    expect(g.status).toBe('active');
    expect(g.attemptsLeft).toBe(1);
    expect(g.lastFeedback?.id.startsWith('wrong-')).toBe(true);
    const h = buildHtml(view(g));
    expect(h).not.toContain('data-ending');
    expect(h).not.toContain('pg-stage--ending');
  });

  it('zero candles, still active: no banner', () => {
    const g = run(newRound(1, () => 0), [TEST, T0, T1, TEST, TEST, CONFIRM]);
    expect(g.candles).toBe(0);
    expect(g.status).toBe('active');
    expect(buildHtml(view(g))).not.toContain('data-ending');
  });
});

describe('one-shot animation classes', () => {
  for (const [name, game, kind] of [
    ['win', realWin(), 'win'],
    ['loss', realLoss(), 'loss'],
  ] as const) {
    it(`${name}: enter classes only when endingFresh is true`, () => {
      const fresh = buildHtml(view(game, { ending: kind, endingFresh: true }));
      expect(fresh).toContain('pg-ending--enter');
      expect(fresh).toContain('pg-stage--ending-enter');
      expect(fresh).toContain(`pg-stage--ending-${kind}`);
      const plain = buildHtml(view(game, { ending: kind }));
      expect(plain).not.toContain('pg-ending--enter');
      expect(plain).not.toContain('pg-stage--ending-enter');
      expect(plain).toContain(`pg-stage--ending-${kind}`);
      expect(plain).toContain(`data-ending="${kind}"`);
      expect(count(plain, 'data-ending=')).toBe(1);
    });
  }
});

describe('rendering is pure', () => {
  it('does not mutate the game state or the progress', () => {
    for (const game of [realWin(), realLoss()]) {
      const kind = game.status === 'won' ? 'win' : 'loss';
      const progress = { ...DEFAULT_PROGRESS, seenGates: [] as string[] };
      const gameBefore = structuredClone(game);
      const progressBefore = structuredClone(progress);
      buildHtml({ ...view(game, { ending: kind, endingFresh: true }), progress: progress as never });
      resultHtml(game, true, true);
      expect(game).toEqual(gameBefore);
      expect(progress).toEqual(progressBefore);
    }
  });
});

describe('re-renders do not replay the ending', () => {
  it('a settled re-render is identical, and the fresh render differs only by the enter classes', () => {
    for (const game of [realWin(), realLoss()]) {
      const kind = game.status === 'won' ? 'win' : 'loss';
      const settledA = buildHtml(view(game, { ending: kind }));
      const settledB = buildHtml(view(game, { ending: kind }));
      expect(settledB).toBe(settledA);
      const fresh = buildHtml(view(game, { ending: kind, endingFresh: true }));
      const stripped = fresh
        .split(' pg-ending--enter')
        .join('')
        .split(' pg-stage--ending-enter')
        .join('');
      expect(stripped).toBe(settledA);
    }
  });

  it('the ending does not change recorded evidence, candles, outputs or attempts in the markup source state', () => {
    const won = realWin();
    const snapshot = {
      evidence: structuredClone(won.evidence),
      clues: structuredClone(won.clues),
      candles: won.candles,
      attemptsLeft: won.attemptsLeft,
      displayed: won.displayed,
    };
    buildHtml(view(won, { ending: 'win', endingFresh: true }));
    expect({
      evidence: won.evidence,
      clues: won.clues,
      candles: won.candles,
      attemptsLeft: won.attemptsLeft,
      displayed: won.displayed,
    }).toEqual(snapshot);
    // A finished round ignores further actions, so no later step can raise a second ending.
    expect(reduce(won, TEST)).toBe(won);
    expect(reduce(won, DIAGNOSE)).toBe(won);
  });
});

// ---------------------------------------------------------------- STATIC: CSS

const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
const css = raw.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');

function keyframeBody(name: string): string {
  const start = css.indexOf(`@keyframes ${name} {`);
  expect(start, name).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', start) + 1, i);
  }
  throw new Error('unterminated keyframes');
}

const END_KEYFRAMES = [
  'pg-end-ghost-recede',
  'pg-end-mist-rise',
  'pg-end-skel-fade',
  'pg-end-ghost-loom',
  'pg-end-banner-in',
];

describe('STATIC: ending CSS', () => {
  it('ending keyframes change only opacity and transform', () => {
    for (const name of END_KEYFRAMES) {
      const body = keyframeBody(name);
      const props = [...body.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      expect(props.length, name).toBeGreaterThan(0);
      for (const p of props) expect(['opacity', 'transform'], `${name}: ${p}`).toContain(p);
    }
  });

  it('ending animations run once and only inside no-preference', () => {
    const uses = [...css.matchAll(/animation\s*:\s*pg-end-[^;]*;/g)];
    expect(uses.length).toBeGreaterThan(0);
    for (const m of uses) {
      expect(m[0]).not.toContain('infinite');
      const media = css.lastIndexOf('@media', m.index);
      expect(css.slice(media, media + 60)).toContain('prefers-reduced-motion: no-preference');
    }
  });

  it('the reduced-scares loss ghost does not animate or grow', () => {
    const sel = '.pg-stage.pg-stage--reduced.pg-stage--ending-loss .pg-art-ghost {';
    const bodies: string[] = [];
    for (let i = css.indexOf(sel); i >= 0; i = css.indexOf(sel, i + 1)) {
      bodies.push(css.slice(i, css.indexOf('}', i)));
    }
    expect(bodies.length).toBeGreaterThan(0);
    for (const b of bodies) {
      expect(b).toContain('animation: none');
      for (const m of b.matchAll(/scale\(([\d.]+)\)/g)) expect(Number(m[1])).toBeLessThanOrEqual(1);
      const s = /--pg-ghost-s:\s*([\d.]+)/.exec(b);
      if (s) expect(Number(s[1])).toBeLessThanOrEqual(1);
    }
  });

  it('keeps palette rules: no hidden overflow, no px font-size, one var(--pg-dark, final reduce block last', () => {
    expect(/overflow(-x|-y)?\s*:\s*hidden/i.test(raw)).toBe(false);
    for (const m of raw.matchAll(/font-size\s*:\s*([^;}]+)/gi)) expect(m[1]).not.toMatch(/\dpx/);
    expect(count(raw, 'var(--pg-dark')).toBe(1);
    const reduceAt = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
    expect(css.indexOf('@media', reduceAt + 1)).toBe(-1);
    expect(css.indexOf('.pg-ending {')).toBeLessThan(reduceAt);
  });
});

// ------------------------------------------------------- STATIC: controller.ts

const ctl: string = (readFileSync(new URL('../controller.ts', import.meta.url), 'utf8') as string).replace(
  /\r\n/g,
  '\n',
);

function fnBody(src: string, header: string): string {
  const i = src.indexOf(header);
  expect(i, header).toBeGreaterThan(-1);
  const next = src.indexOf('\n}\n', i);
  return src.slice(i, next);
}

describe('STATIC: controller ending wiring', () => {
  it('records the ending once per round', () => {
    expect(count(ctl, 'ending = { round:')).toBe(1);
    expect(ctl).toMatch(/if \(end !== null && ending\?\.round !== roundSeq\) \{\s*ending = \{ round:/);
  });

  it('clearEnding() runs in startLevel, goTitle, openPractice and unmountGates', () => {
    for (const h of [
      'function startLevel(',
      'function goTitle(',
      'function openPractice(',
      'export function unmountGates(',
    ]) {
      expect(fnBody(ctl, h), h).toContain('clearEnding()');
    }
  });

  it('keeps exactly one audio?.success() and one audio?.thunder()', () => {
    expect(count(ctl, 'audio?.success()')).toBe(1);
    expect(count(ctl, 'audio?.thunder()')).toBe(1);
  });
});
