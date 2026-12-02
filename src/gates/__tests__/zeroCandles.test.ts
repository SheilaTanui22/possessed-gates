// src/gates/__tests__/zeroCandles.test.ts
// Darkness stages, hidden mechanism at zero candles, one-shot growth markup and CSS.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { atmosphereFor } from '../atmosphere.js';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { sceneHtml, stripHtml } from '../view.js';
import type { ViewState } from '../view.js';
import { DEFAULT_PROGRESS } from '../progress.js';

const TEST: GateAction = { type: 'TEST' };
const T0: GateAction = { type: 'TOGGLE', index: 0 };
const T1: GateAction = { type: 'TOGGLE', index: 1 };

function atCandles(n: 0 | 1 | 2 | 3): GateState {
  const script: GateAction[] = [TEST, T0, TEST, T1, TEST];
  let s = newRound(1, () => 0);
  for (const a of script.slice(0, [0, 1, 3, 5][3 - n])) s = reduce(s, a);
  return s;
}

function view(game: GateState, over: Partial<ViewState> = {}, reduced = false): ViewState {
  return {
    game,
    progress: { ...DEFAULT_PROGRESS, seenGates: [], reducedScares: reduced },
    menuOpen: false,
    confirmingExit: false,
    animate: false,
    ...over,
  };
}

const stripTags = (h: string) => h.replace(/<[^>]*>/g, ' ');

describe('zero-candle scene markup', () => {
  it('emits data-candles for 3, 2, 1 and 0 and the matching candle count', () => {
    for (const n of [3, 2, 1, 0] as const) {
      const g = atCandles(n);
      expect(g.candles).toBe(n);
      expect(sceneHtml(view(g))).toContain(`data-candles="${n}"`);
    }
  });

  it('is fully dark at zero candles and still emits ghost and skeleton layers', () => {
    const g = atCandles(0);
    const h = sceneHtml(view(g));
    expect(h).toContain('--pg-dark:1;');
    expect(h).toContain('pg-art-ghost');
    expect(h).toContain('pg-art-skel-left');
    expect(h).toContain('pg-art-skel-right');
  });

  it('keeps the recorded lantern text after three tests with distinct inputs', () => {
    const g = atCandles(0);
    expect(g.evidence).toHaveLength(3);
    const text = stripTags(stripHtml(g));
    expect(text).toContain('Lantern:');
    expect(stripHtml(g)).toContain(`Lantern: ${g.displayed === 1 ? 'ON · 1' : 'OFF · 0'}`);
  });

  it('adds pg-stage--grew and --pg-from-* only when smoke > 0', () => {
    const g = atCandles(2);
    const on = sceneHtml(view(g, { smoke: 1 }));
    expect(on).toContain('pg-stage--grew');
    const prev = atmosphereFor({ candles: 3, status: 'active', reducedScares: false });
    expect(on).toContain(`--pg-from-dark:${prev.darkness};`);
    expect(on).toContain(`--pg-from-ghost-o:${prev.ghostOpacity};`);
    expect(on).toContain(`--pg-from-ghost-s:${prev.ghostScale};`);
    expect(on).toContain(`--pg-from-skel-o:${prev.skeletonOpacity}`);
    expect(on.split('--pg-dark').length - 1).toBe(1);
    for (const off of [sceneHtml(view(g)), sceneHtml(view(g, { smoke: 0 }))]) {
      expect(off).not.toContain('pg-stage--grew');
      expect(off).not.toContain('--pg-from-');
    }
  });
});

describe('stage values', () => {
  const at = (c: number, r = false) => atmosphereFor({ candles: c, status: 'active', reducedScares: r });

  it('ghost scale is 1, 1.15, 1.35, 1.6 and static 1 under reduced scares', () => {
    expect([3, 2, 1, 0].map((c) => at(c).ghostScale)).toEqual([1, 1.15, 1.35, 1.6]);
    for (const c of [0, 1, 2, 3]) expect(at(c, true).ghostScale).toBe(1);
  });

  it('reduced scares keeps the full darkness', () => {
    for (const c of [0, 1, 2, 3]) expect(at(c, true).darkness).toBe(at(c).darkness);
  });
});

describe('zero-candle CSS', () => {
  const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

  const body = (selector: string): string => {
    const i = css.indexOf(selector + ' {');
    expect(i, selector).toBeGreaterThan(-1);
    return css.slice(i, css.indexOf('}', i));
  };

  it('hides the mechanism by visibility at zero candles, excluding won', () => {
    const sel = '.pg-stage[data-candles="0"]:not(.pg-stage--won) .pg-scene';
    expect(body(sel)).toMatch(/visibility:\s*hidden/);
    expect(body('.pg-stage')).not.toMatch(/opacity/);
  });

  it('hides the mist at zero candles', () => {
    expect(body('.pg-stage[data-candles="0"] .pg-art-mist')).toMatch(/opacity:\s*0/);
  });

  it('clips the stage and never hides overflow', () => {
    expect(body('.pg-stage')).toContain('clip-path: inset(0)');
    expect(/overflow(-x|-y)?\s*:\s*hidden/i.test(css)).toBe(false);
  });

  it('uses the grow keyframes only inside the no-preference block', () => {
    const noPref = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    const uses = [...css.matchAll(/animation:\s*pg-ghost-grow/g)].map((m) => m.index ?? -1);
    expect(uses).toHaveLength(1);
    expect(uses[0]).toBeGreaterThan(noPref);
    expect(uses[0]).toBeLessThan(css.indexOf('@keyframes pg-fade-in'));
    expect(css).toContain('@keyframes pg-ghost-grow');
    expect(css).toContain('@keyframes pg-dark-fall');
    expect(css).toContain('@keyframes pg-skel-rise');
  });

  it('keeps var(--pg-dark in the dark overlay rule only', () => {
    expect([...css.matchAll(/var\(--pg-dark/g)]).toHaveLength(1);
  });
});
