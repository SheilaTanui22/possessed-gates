// src/gates/__tests__/lastFlame.test.ts
// Zero-candle cinematic text in the Challenge scene: markup, phases and CSS numbers.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { atmosphereFor } from '../atmosphere.js';
import { GATE_INFO, ZERO_CANDLE_SCENE } from '../content.js';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { matchingCandidates } from '../evidence.js';
import { LEVELS } from '../levels.js';
import { allInputVectors } from '../logic.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import { hypothesesHtml, sceneHtml } from '../view.js';
import type { ViewState } from '../view.js';

const TEST: GateAction = { type: 'TEST' };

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

/** Run `n` real tests through game actions. Cycles through the level's input vectors and confirms repeats. */
function spend(s: GateState, n: number): GateState {
  let g = s;
  const vectors = allInputVectors(g.inputCount);
  for (let i = 0; i < n; i++) {
    const v = vectors[i % vectors.length] as readonly number[];
    v.forEach((bit, idx) => {
      if (g.inputs[idx] !== bit) g = reduce(g, { type: 'TOGGLE', index: idx });
    });
    const before = g.candles;
    g = reduce(g, TEST);
    if (g.pendingRepeat) g = reduce(g, { type: 'CONFIRM_REPEAT' });
    expect(g.candles, `test ${i + 1} on level ${g.level} spends a candle`).toBe(before - 1);
  }
  return g;
}

const round = (level = 1, r = 0) => newRound(level, () => r);
/** The last-flame element only (it has no nested div). */
const block = (h: string): string => {
  const i = h.indexOf('data-lastflame');
  if (i < 0) return '';
  const start = h.lastIndexOf('<div', i);
  return h.slice(start, h.indexOf('</div>', start) + '</div>'.length);
};
const textOf = (h: string): string => h.replace(/<[^>]*>/g, '');
const zero = (): GateState => spend(round(), 3);

describe('zero-candle sequence markup', () => {
  it('contains every sequence message and the hint, with no quotation marks', () => {
    const g = zero();
    expect(g.candles).toBe(0);
    expect(g.status).toBe('active');
    const b = block(sceneHtml(view(g)));
    expect(b).toContain('data-lastflame');
    for (const l of ZERO_CANDLE_SCENE.flame) expect(b).toContain(`<span>${l}</span>`);
    expect(b).toContain(ZERO_CANDLE_SCENE.unseen);
    expect(b).toContain(ZERO_CANDLE_SCENE.see);
    expect(b).toContain(ZERO_CANDLE_SCENE.hint);
    expect(textOf(b)).not.toMatch(/["“”‘’']/);
    expect(b).not.toContain('&quot;');
  });

  it('adds the composition class on the stage at zero candles only', () => {
    const g = zero();
    expect(sceneHtml(view(g))).toContain('pg-stage--lastflame');
    for (const n of [0, 1, 2]) {
      expect(sceneHtml(view(spend(round(), n)))).not.toContain('pg-stage--lastflame');
    }
  });

  it('shows only the reduced line under reduced scares, with no sequence even given an elapsed time', () => {
    const g = zero();
    for (const over of [{}, { lastFlameElapsed: 0 }, { lastFlameElapsed: 1500 }]) {
      const h = sceneHtml(view(g, over, true));
      const b = block(h);
      expect(b).toContain('pg-lastflame--reduced');
      expect(b).toContain('data-phase="final"');
      expect(b).not.toMatch(/data-phase="(flame|unseen|see)"/);
      expect(b).not.toContain('pg-lastflame--playing');
      expect(b).not.toContain('--pg-lf-t');
      expect(h).not.toContain('pg-stage--lf-playing');
      expect(textOf(b)).toBe('The candles are out. Your evidence remains.');
      expect(b).not.toContain(ZERO_CANDLE_SCENE.see);
      expect(b).not.toContain(ZERO_CANDLE_SCENE.flame[0]);
    }
  });

  it('derives data-phase from the elapsed time', () => {
    const g = zero();
    const phase = (e: number | undefined): string | undefined =>
      block(sceneHtml(view(g, e === undefined ? {} : { lastFlameElapsed: e }))).match(
        /data-phase="(\w+)"/,
      )?.[1];
    expect(phase(0)).toBe('flame');
    expect(phase(1500)).toBe('unseen');
    expect(phase(3000)).toBe('see');
    expect(phase(5000)).toBe('final');
    expect(phase(undefined)).toBe('final');
  });

  it('marks playing and sets the negative delay only while elapsed is below 4200', () => {
    const g = zero();
    for (const e of [0, 1500, 4199]) {
      const h = sceneHtml(view(g, { lastFlameElapsed: e }));
      expect(block(h)).toContain('pg-lastflame--playing');
      expect(block(h)).toContain(`--pg-lf-t:-${e}ms`);
      expect(h).toContain('pg-stage--lf-playing');
    }
    for (const over of [{}, { lastFlameElapsed: 4200 }, { lastFlameElapsed: 9000 }]) {
      const h = sceneHtml(view(g, over));
      expect(block(h)).not.toContain('pg-lastflame--playing');
      expect(h).not.toContain('--pg-lf-t');
      expect(h).not.toContain('pg-stage--lf-playing');
    }
  });

  it('is absent at 3, 2 and 1 candles even with an elapsed time', () => {
    for (const n of [0, 1, 2]) {
      const g = spend(round(), n);
      expect(g.candles).toBe(3 - n);
      const h = sceneHtml(view(g, { lastFlameElapsed: 0 }));
      expect(h).not.toContain('data-lastflame');
      expect(h).not.toContain('pg-stage--lf-playing');
    }
  });

  it('is absent when the round is lost', () => {
    let g = spend(round(1, 0), 3);
    const contradicted = g.candidates.filter(
      (c) => !matchingCandidates([c], [...g.evidence, ...g.clues]).length,
    );
    expect(contradicted.length).toBeGreaterThanOrEqual(2);
    expect(contradicted).not.toContain(g.behavior);
    for (const [i, w] of contradicted.slice(0, 2).entries()) {
      g = reduce(g, { type: 'SELECT', behavior: w });
      g = reduce(g, { type: 'DIAGNOSE' });
      if (i === 0) {
        expect(g.status).toBe('active');
        expect(g.attemptsLeft).toBe(1);
        expect(g.lastFeedback?.id.startsWith('wrong-')).toBe(true);
      }
    }
    expect(g.status).toBe('lost');
    const h = sceneHtml(view(g, { lastFlameElapsed: 0 }));
    expect(h).not.toContain('data-lastflame');
    expect(h).not.toContain('pg-stage--lastflame');
  });

  it('is absent when the round is won', () => {
    let g = zero();
    g = reduce(g, { type: 'SELECT', behavior: g.behavior });
    g = reduce(g, { type: 'DIAGNOSE' });
    expect(g.status).toBe('won');
    const h = sceneHtml(view(g, { lastFlameElapsed: 0 }));
    expect(h).not.toContain('data-lastflame');
    expect(h).not.toContain('pg-stage--lastflame');
  });
});

describe('text is constant and secret-free', () => {
  it('is identical for every hidden behaviour on every level and has no gate names', () => {
    const baseline = block(sceneHtml(view(spend(round(1, 0), 3))));
    expect(baseline).not.toBe('');
    for (const lv of LEVELS) {
      for (let k = 0; k < lv.candidates.length; k++) {
        const r = (k + 0.01) / lv.candidates.length;
        const start = round(lv.id, r);
        const g = spend(start, 3);
        expect(g.candles).toBe(0);
        expect(g.behavior).toBe(start.behavior);
        expect(g.status).toBe('active');
        expect(block(sceneHtml(view(g)))).toBe(baseline);
      }
    }
    for (const info of Object.values(GATE_INFO)) {
      expect(baseline).not.toContain(info.technical);
      expect(baseline).not.toContain(info.label);
    }
  });

  it('does not change game state and keeps the Identify control', () => {
    let g = zero();
    g = reduce(g, { type: 'SELECT', behavior: g.candidates[0] as GateState['behavior'] });
    const before = JSON.parse(JSON.stringify(g));
    sceneHtml(view(g, { smoke: 1, lastFlameElapsed: 800 }));
    expect(g).toEqual(before);
    expect(g.candles).toBe(0);
    expect(g.attemptsLeft).toBe(before.attemptsLeft);
    expect(hypothesesHtml(g)).toMatch(/data-act="diagnose"[^>]*data-focus-key="diagnose"(?![^>]*disabled)/);
  });
});

// ---------------------------------------------------------------- CSS

const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
const css = raw.replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');

function ruleBody(selector: string): string {
  const i = css.indexOf(selector + ' {');
  expect(i, selector).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf('}', i));
}

function pct(body: string, prop: string): number {
  const m = new RegExp(`(?:^|[\\s;{])${prop}:\\s*(-?[\\d.]+)(?:%|\\s*;)`).exec(body);
  expect(m, prop).not.toBeNull();
  return Number(m?.[1]);
}

/** Text of a keyframes block, with nested braces matched. */
function keyframes(name: string): string {
  const start = css.indexOf(`@keyframes ${name} {`);
  expect(start, name).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = css.indexOf('{', start); i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error('unbalanced braces');
}

describe('last-flame CSS composition numbers', () => {
  const textBody = ruleBody('.pg-lastflame');
  const ghostBody = ruleBody('.pg-stage.pg-stage--lastflame .pg-art-ghost');
  const textLeft = pct(textBody, 'left');
  const textWidth = pct(textBody, 'width');
  const textTop = pct(textBody, 'top');
  const textBottomFromTop = 100 - pct(textBody, 'bottom');

  it('is non-interactive and the text box is wide enough', () => {
    expect(textBody).toMatch(/pointer-events:\s*none/);
    expect(textWidth).toBeGreaterThanOrEqual(40);
    expect(textTop).toBeGreaterThanOrEqual(0);
    expect(textBottomFromTop).toBeGreaterThan(textTop);
  });

  it('keeps the text box right edge left of the scaled ghost left edge', () => {
    const scale = atmosphereFor({ candles: 0, status: 'active', reducedScares: false }).ghostScale;
    const gLeft = pct(ghostBody, 'left');
    const gWidth = pct(ghostBody, 'width');
    const centre = gLeft + gWidth / 2;
    const scaledLeft = centre - (gWidth * scale) / 2;
    const scaledRight = centre + (gWidth * scale) / 2;
    expect(textLeft + textWidth).toBeLessThan(scaledLeft);
    expect(scaledRight).toBeLessThanOrEqual(100);
  });

  it('puts every skeleton fully below the text box', () => {
    for (const sel of [
      '.pg-stage.pg-stage--lastflame .pg-art-skel-left',
      '.pg-stage.pg-stage--lastflame .pg-art-skel-right',
      '.pg-stage.pg-stage--lastflame .pg-art-skel-extra',
    ]) {
      const b = ruleBody(sel);
      const top = 100 - pct(b, 'bottom') - pct(b, 'height');
      expect(top, sel).toBeGreaterThanOrEqual(textBottomFromTop);
    }
  });

  it('removes the old text rules and the old fade', () => {
    expect(css).not.toContain('pg-lastflame-head');
    expect(css).not.toContain('pg-lastflame-line');
    expect(css).not.toContain('pg-lastflame-hint');
    expect(css).not.toContain('pg-lastflame-in');
    expect(css).not.toContain('pg-lastflame--enter');
  });

  it('sizes last-flame text without px and never hides overflow', () => {
    const sizes = [...css.matchAll(/\.pg-(?:lf|lastflame)[^{]*\{([^}]*)\}/g)].flatMap((m) =>
      [...(m[1] ?? '').matchAll(/font-size:\s*([^;]+);/g)].map((x) => x[1] ?? ''),
    );
    expect(sizes.length).toBeGreaterThan(0);
    for (const v of sizes) expect(v).not.toMatch(/\d\s*px/);
    expect(sizes.some((v) => v.includes('cqw'))).toBe(true);
    expect(/overflow(-x|-y)?\s*:\s*hidden/i.test(css)).toBe(false);
  });

  it('shows the final state by default: flame and unseen hidden, see and hint visible', () => {
    expect(ruleBody('.pg-lf-flame,\n.pg-lf-unseen')).toMatch(/opacity:\s*0/);
    expect(ruleBody('.pg-lf-see,\n.pg-lf-hint,\n.pg-lf-reduced')).toMatch(/opacity:\s*1/);
  });
});

describe('last-flame CSS animations', () => {
  const noPref = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  const reduceAt = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
  const names = ['pg-lf-flame', 'pg-lf-unseen', 'pg-lf-see', 'pg-lf-hint', 'pg-lf-ghost'];

  it('keyframes touch only opacity and transform', () => {
    for (const n of names) {
      const kf = keyframes(n);
      const props = [...kf.matchAll(/([a-z-]+)\s*:[^;{}]+;/g)].map((m) => m[1]);
      expect(props.length, n).toBeGreaterThan(0);
      for (const p of props) expect(['opacity', 'transform'], `${n}: ${p}`).toContain(p);
    }
  });

  it('runs each once, never infinite, only inside the no-preference block', () => {
    for (const n of names) {
      const uses = [...css.matchAll(new RegExp(`animation:\\s*${n}\\b[^;]*;`, 'g'))];
      expect(uses, n).toHaveLength(1);
      expect(uses[0]?.[0], n).not.toContain('infinite');
      expect(uses[0]?.[0], n).toMatch(/\s1 both;/);
      expect(uses[0]?.index ?? -1, n).toBeGreaterThan(noPref);
      expect(uses[0]?.index ?? -1, n).toBeLessThan(css.indexOf('@keyframes pg-fade-in'));
    }
  });

  it('keeps the grow keyframes used once and the reduce block last', () => {
    expect([...css.matchAll(/animation:\s*pg-ghost-grow/g)]).toHaveLength(1);
    expect(reduceAt).toBeGreaterThan(css.indexOf('@keyframes pg-lf-ghost'));
    expect(css.indexOf('@media', reduceAt + 1)).toBe(-1);
    expect(css.slice(reduceAt)).toContain('animation: none !important');
  });

  it('places the ghost sequence after the grow rule', () => {
    expect(css.indexOf('.pg-stage.pg-stage--lf-playing .pg-art-ghost {')).toBeGreaterThan(
      css.indexOf('.pg-stage--grew .pg-art-ghost {'),
    );
  });
});
