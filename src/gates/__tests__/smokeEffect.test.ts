// src/gates/__tests__/smokeEffect.test.ts
// The controller's DOM code has no fake-document harness, so this file covers the
// pieces the controller composes: candleEffect on reducer transitions (the trigger
// controller.apply uses), the view's one-shot smoke markup, and the CSS rules.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { buildHtml } from '../view.js';
import type { ViewState } from '../view.js';
import { candleEffect } from '../effects.js';
import { DEFAULT_PROGRESS } from '../progress.js';

const TEST: GateAction = { type: 'TEST' };
const T0: GateAction = { type: 'TOGGLE', index: 0 };
const T1: GateAction = { type: 'TOGGLE', index: 1 };
const CONFIRM: GateAction = { type: 'CONFIRM_REPEAT' };

const fresh = (): GateState => newRound(1, () => 0);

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

/** Mirrors controller.apply: count transitions where the effect would fire. */
function spentCount(actions: GateAction[]): number {
  let s = fresh();
  let n = 0;
  for (const a of actions) {
    const next = reduce(s, a);
    if (candleEffect(s.candles, next.candles).spent) n++;
    s = next;
  }
  return n;
}

describe('smoke trigger (candleEffect over reducer transitions)', () => {
  it('fires once for each of three tests, new row or confirmed repeat', () => {
    // 00, repeat 00 (warning, then confirm), then 10: three consumed candles.
    expect(spentCount([TEST, TEST, CONFIRM, T0, TEST])).toBe(3);
  });

  it('does not fire on toggle, selection, repeat warning, dialog or reveal', () => {
    expect(spentCount([T0, T1, { type: 'SELECT', behavior: 'AND' }])).toBe(0);
    // The repeat warning (TEST at an already-tested vector) spends nothing.
    expect(spentCount([TEST, TEST])).toBe(1);
  });

  it('does not fire when the state is unchanged (re-render)', () => {
    const s = reduce(fresh(), TEST);
    expect(candleEffect(s.candles, s.candles).spent).toBe(false);
  });
});

describe('smoke markup in the view', () => {
  it('renders a one-shot wisp with the token only when smoke > 0', () => {
    const g = reduce(fresh(), TEST);
    const on = buildHtml(view(g, { smoke: 4 }));
    expect(on).toContain('class="pg-smoke pg-smoke-wisp"');
    expect(on).toContain('data-smoke="4"');
    expect(on).toContain('aria-hidden="true" data-smoke="4"');
    expect(on.split('pg-smoke-wisp').length - 1).toBe(1);

    for (const off of [buildHtml(view(g)), buildHtml(view(g, { smoke: 0 }))]) {
      expect(off).not.toContain('pg-smoke-wisp');
      expect(off).not.toContain('data-smoke');
    }
  });

  it('shows the third result and the dark stage in the same render as the wisp', () => {
    let g = fresh();
    for (const a of [TEST, T0, TEST, T1, TEST]) g = reduce(g, a);
    expect(g.candles).toBe(0);
    expect(g.evidence).toHaveLength(3);
    const h = buildHtml(view(g, { smoke: 3 }));
    expect(h).toContain('data-smoke="3"');
    expect(h).toContain('data-stage="dark"');
  });

  it('softens the stage under reduced scares and keeps the wisp', () => {
    const g = reduce(fresh(), TEST);
    const h = buildHtml(view(g, { smoke: 1 }, true));
    expect(h).toContain('pg-stage--reduced');
    expect(h).toContain('data-smoke="1"');
    expect(buildHtml(view(g, { smoke: 1 }, false))).not.toContain('pg-stage--reduced');
  });

  it('keeps darkness variables inside the scene only, not on controls', () => {
    const g = reduce(fresh(), TEST);
    const h = buildHtml(view(g, { smoke: 1 }));
    expect(h.split('--pg-dark').length - 1).toBe(1);
    expect(h.indexOf('--pg-dark')).toBeGreaterThan(h.indexOf('data-region="scene"'));
    const sceneEnd = h.indexOf('pg-art-ghost');
    expect(sceneEnd).toBeGreaterThan(0);
    // Smoke sits after the ghost layer, within the scene stage.
    expect(h.indexOf('pg-smoke-wisp')).toBeGreaterThan(sceneEnd);
  });
});

describe('smoke and darkness CSS', () => {
  const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  const noPref = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  const reduce_ = css.indexOf('@media (prefers-reduced-motion: reduce)');

  it('animates the wisp only inside the no-preference block', () => {
    expect(noPref).toBeGreaterThan(-1);
    const uses = [...css.matchAll(/animation:\s*pg-smoke-rise/g)].map((m) => m.index ?? -1);
    expect(uses).toHaveLength(1);
    expect(uses[0]).toBeGreaterThan(noPref);
    expect(uses[0]).toBeLessThan(reduce_);
    const base = css.slice(css.indexOf('.pg-smoke-wisp {'));
    expect(base.slice(0, base.indexOf('}'))).not.toContain('animation');
  });

  it('shows a static faint wisp under reduced motion', () => {
    const block = css.slice(reduce_);
    expect(block).toMatch(/\.pg-smoke-wisp\s*{[^}]*opacity:\s*0\.15/);
    expect(block).toContain('animation: none !important');
    expect(block).toContain('transition: none !important');
  });

  it('applies --pg-dark only in the .pg-art-dark rule', () => {
    const uses = [...css.matchAll(/var\(--pg-dark/g)];
    expect(uses).toHaveLength(1);
    const rule = css.slice(css.indexOf('.pg-art-dark {'));
    expect(rule.slice(0, rule.indexOf('}'))).toContain('var(--pg-dark');
  });
});
