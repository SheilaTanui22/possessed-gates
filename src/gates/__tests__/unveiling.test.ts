// src/gates/__tests__/unveiling.test.ts
// Task 10.4. The controller's DOM code has no fake-document harness (see the header of
// smokeEffect.test.ts), so the Unveiling is tested through the real reducer and the pure
// view builders. Checks labelled "static check" read controller.ts / gates.css as text.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { buildHtml, buildUnveilingBody, resultHtml } from '../view.js';
import type { ViewState } from '../view.js';
import { gateSymbolSvg, hasStandardSymbol } from '../symbols.js';
import { DEFAULT_PROGRESS } from '../progress.js';

const TEST: GateAction = { type: 'TEST' };
const T0: GateAction = { type: 'TOGGLE', index: 0 };
const T1: GateAction = { type: 'TOGGLE', index: 1 };
const CONFIRM: GateAction = { type: 'CONFIRM_REPEAT' };
const REVEAL: GateAction = { type: 'REVEAL_CLUE' };
const DIAGNOSE: GateAction = { type: 'DIAGNOSE' };
const select = (behavior: 'AND'): GateAction => ({ type: 'SELECT', behavior });

function run(level: number, actions: GateAction[]): GateState {
  // rng () => 0 picks the first candidate, which is AND on levels 1, 5 and 6.
  let s = newRound(level, () => 0);
  for (const a of actions) s = reduce(s, a);
  return s;
}

function view(game: GateState, unveilAnimating?: boolean): ViewState {
  return {
    game,
    progress: { ...DEFAULT_PROGRESS, seenGates: [] },
    menuOpen: false,
    confirmingExit: false,
    animate: false,
    ...(unveilAnimating === undefined ? {} : { unveilAnimating }),
  };
}

// Two inputs (level 1): 00 and 10 rule out STUCK_ON and OR, leaving the hidden AND.
const PRE_WIN_2 = [TEST, T0, TEST, select('AND')];
// Three inputs (level 6): 000 and 100 rule out XNOR and XOR/OR, leaving the hidden AND.
const PRE_WIN_3 = [TEST, T0, TEST, select('AND')];
// Guided (level 1): 00, 11, repeat 11 empties the candles while AND and OR both fit.
const PRE_CLUE = [TEST, T0, T1, TEST, TEST, CONFIRM];

const count = (h: string, needle: string): number => h.split(needle).length - 1;

describe('winning keeps recorded outputs unchanged', () => {
  for (const [name, level, pre] of [
    ['2-input level 1', 1, PRE_WIN_2],
    ['3-input level 6', 6, PRE_WIN_3],
  ] as const) {
    it(`${name}: displayed, evidence and clues are identical after the winning DIAGNOSE`, () => {
      const before = run(level, [...pre]);
      expect(before.status).toBe('active');
      const snap = structuredClone({
        displayed: before.displayed,
        evidence: before.evidence,
        clues: before.clues,
      });
      const after = reduce(before, DIAGNOSE);
      expect(after.status).toBe('won');
      expect(after.displayed).toEqual(snap.displayed);
      expect(after.evidence).toEqual(snap.evidence);
      expect(after.clues).toEqual(snap.clues);
    });

    it(`${name}: rendering the won state does not mutate it`, () => {
      const won = run(level, [...pre, DIAGNOSE]);
      const snap = structuredClone(won);
      for (const animating of [true, false]) {
        buildHtml(view(won, animating));
        resultHtml(won, animating);
        buildUnveilingBody(won, animating);
        expect(won).toEqual(snap);
      }
    });
  }
});

describe('Unveiling table', () => {
  it('2 inputs: 4 rows labelled Tested / Unseen with row classes and symbol', () => {
    const won = run(1, [...PRE_WIN_2, DIAGNOSE]);
    const h = buildUnveilingBody(won, false);
    expect(count(h, '<tr class="pg-urow')).toBe(4);
    expect(h).toContain('class="pg-utable"');
    expect(count(h, 'pg-row--tested')).toBe(2);
    expect(count(h, 'pg-row--unseen')).toBe(2);
    expect(count(h, 'pg-row--clue')).toBe(0);
    expect(count(h, '<td class="pg-usrc">Tested</td>')).toBe(2);
    expect(count(h, '<td class="pg-usrc">Unseen</td>')).toBe(2);
    expect(hasStandardSymbol('AND')).toBe(true);
    expect(h).toContain(gateSymbolSvg('AND'));
  });

  it('3 inputs: 8 rows, 2 Tested and 6 Unseen', () => {
    const won = run(6, [...PRE_WIN_3, DIAGNOSE]);
    const h = buildUnveilingBody(won, false);
    expect(count(h, '<tr class="pg-urow')).toBe(8);
    expect(count(h, '<td class="pg-usrc">Tested</td>')).toBe(2);
    expect(count(h, '<td class="pg-usrc">Unseen</td>')).toBe(6);
  });

  it('is empty unless the round is won', () => {
    expect(buildUnveilingBody(run(1, [...PRE_WIN_2]), true)).toBe('');
    expect(resultHtml(run(1, [...PRE_WIN_2]), true)).toBe('');
  });

  it('shows the demonstration indicator separately from the lantern, and Next level at once', () => {
    const won = run(1, [...PRE_WIN_2, DIAGNOSE]);
    for (const animating of [true, false]) {
      const r = resultHtml(won, animating);
      expect(count(r, 'Truth-table demonstration')).toBe(1);
      expect(r).toContain('class="pg-demo"');
      expect(r).toContain('data-act="next-level"');
      // Next level precedes the Unveiling body, so it is on screen from the first frame.
      expect(r.indexOf('data-act="next-level"')).toBeLessThan(r.indexOf('data-region="unveiling"'));
      const room = buildHtml(view(won, animating));
      expect(room).toContain('data-act="next-level"');
      // The demonstration is in the result panel, not the scene that shows the lantern.
      expect(room.indexOf('pg-demo"')).toBeGreaterThan(room.indexOf('data-region="result"'));
    }
  });
});

describe('Skip control', () => {
  const won = run(1, [...PRE_WIN_2, DIAGNOSE]);

  it('is present only while animating', () => {
    expect(count(buildUnveilingBody(won, true), 'data-act="skip-unveil"')).toBe(1);
    expect(buildUnveilingBody(won, false)).not.toContain('skip-unveil');
    expect(buildHtml(view(won, true))).toContain('data-act="skip-unveil"');
    expect(buildHtml(view(won, false))).not.toContain('skip-unveil');
    expect(buildHtml(view(won))).not.toContain('skip-unveil');
  });

  it('is absent from active rounds', () => {
    expect(buildHtml(view(run(1, [TEST]), true))).not.toContain('skip-unveil');
  });
});

describe('guided win', () => {
  it('shows "Solved with guidance" and labels the provided clue row "Clue"', () => {
    const stuck = run(1, PRE_CLUE);
    expect(stuck.candles).toBe(0);
    const clued = reduce(stuck, REVEAL);
    expect(clued.clues).toHaveLength(1);
    const won = reduce(reduce(clued, select('AND')), DIAGNOSE);
    expect(won.status).toBe('won');
    expect(won.guided).toBe(true);
    const h = buildUnveilingBody(won, false);
    // The phrase now appears once, in the result heading; the unveiling body no longer repeats it.
    expect(h).not.toContain('Solved with guidance');
    expect(count(resultHtml(won), 'Solved with guidance')).toBe(1);
    expect(count(h, '<td class="pg-usrc">Clue</td>')).toBe(1);
    expect(count(h, 'pg-row--clue')).toBe(1);
    expect(count(h, '<td class="pg-usrc">Tested</td>')).toBe(2);
    expect(count(h, '<td class="pg-usrc">Unseen</td>')).toBe(1);
  });

  it('does not show the guidance label on an unguided win', () => {
    const won = run(1, [...PRE_WIN_2, DIAGNOSE]);
    expect(buildUnveilingBody(won, false)).not.toContain('Solved with guidance');
    expect(resultHtml(won)).not.toContain('Solved with guidance');
  });
});

describe('static checks of controller.ts and gates.css (text reads, not behaviour)', () => {
  const ctl: string = readFileSync(new URL('../controller.ts', import.meta.url), 'utf8');
  const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

  it('static check: the skip-unveil branch makes no audio call', () => {
    const start = ctl.indexOf("case 'skip-unveil':");
    const end = ctl.indexOf("case 'next-level':", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const body = ctl.slice(start, end).replace(/\/\/.*$/gm, '');
    expect(body).not.toMatch(/audio/i);
    expect(body).toContain('clearUnveil()');
  });

  it('static check: audio.success() is called once, on the active-to-won transition in apply', () => {
    expect(count(ctl, 'audio?.success()')).toBe(1);
    expect(ctl).toMatch(/prev\.status === 'active' && next\.status === 'won'\) audio\?\.success\(\)/);
  });

  it('static check: startUnveil is skipped under reduced motion, so no Skip control renders', () => {
    const start = ctl.indexOf('function startUnveil');
    const body = ctl.slice(start, ctl.indexOf('unveilAnimating = true', start));
    expect(body).toMatch(/if \(prefersReducedMotion\(\)\) return;/);
  });

  it('static check: the reduce block hides .pg-skip', () => {
    const reduceAt = css.indexOf('@media (prefers-reduced-motion: reduce)');
    expect(reduceAt).toBeGreaterThan(-1);
    expect(css.slice(reduceAt)).toMatch(/\.pg-unveil \.pg-skip[^{]*{[^}]*display:\s*none/);
  });
});
