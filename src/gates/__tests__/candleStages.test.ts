import { describe, expect, it } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';

import { atmosphereFor } from '../atmosphere.js';

const active = (candles: number, reducedScares = false) =>
  atmosphereFor({ candles, status: 'active', reducedScares });

describe('per-candle stage progression values', () => {
  it('ghost opacity strictly increases 3 -> 2 -> 1 -> 0 with a noticeable first step', () => {
    const g = [3, 2, 1, 0].map((c) => active(c).ghostOpacity);
    for (let i = 1; i < g.length; i++) expect(g[i]).toBeGreaterThan(g[i - 1] as number);
    expect((g[1] as number) - (g[0] as number)).toBeGreaterThanOrEqual(0.15);
  });

  it('skeletons are barely there at 3 and emerge at 1', () => {
    expect(active(3).skeletonOpacity).toBeLessThanOrEqual(0.25);
    expect(active(1).skeletonOpacity - active(2).skeletonOpacity).toBeGreaterThanOrEqual(0.2);
    expect(active(1).skeletonOpacity).toBeGreaterThanOrEqual(0.6);
  });

  it('the room is nearly black at 0', () => {
    expect(active(0).darkness).toBeGreaterThanOrEqual(0.8);
  });

  it('ghost scale grows toward the player and reduced scares never exceeds the 3-candle scale', () => {
    expect(active(1).ghostScale).toBeGreaterThan(active(2).ghostScale);
    expect(active(0).ghostScale).toBeGreaterThan(active(1).ghostScale);
    for (const c of [0, 1, 2, 3]) expect(active(c, true).ghostScale).toBeLessThanOrEqual(active(3).ghostScale + 0.05);
  });

  it('stage values do not depend on anything but candles, status and reducedScares', () => {
    expect(active(2)).toEqual(active(2));
  });
});

describe('candle stage CSS', () => {
  const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');

  const ruleFor = (selector: string): string => {
    const i = css.indexOf(selector + ' {');
    expect(i, selector).toBeGreaterThan(-1);
    return css.slice(i, css.indexOf('}', i));
  };

  it('near-dark and dark ghost rules no longer push the ghost down (growth is scale only)', () => {
    expect(ruleFor('.pg-stage[data-stage="near-dark"] .pg-art-ghost')).not.toMatch(/--pg-ghost-y:\s*[1-9]/);
    expect(ruleFor('.pg-stage[data-stage="dark"] .pg-art-ghost')).not.toMatch(/--pg-ghost-y:\s*[1-9]/);
  });

  it('the base ghost transform and drift keyframes include the translateY var', () => {
    expect(ruleFor('.pg-art-ghost')).toContain('translateY(var(--pg-ghost-y');
    const kf = css.slice(css.indexOf('@keyframes pg-art-ghost-drift'));
    expect(kf.slice(0, kf.indexOf('@keyframes pg-art-ghost-shiver'))).toContain('--pg-ghost-y');
  });

  it('reduced scares resets --pg-ghost-y after the stage rules', () => {
    const sel = '.pg-stage.pg-stage--reduced[data-stage] .pg-art-ghost';
    expect(ruleFor(sel)).toMatch(/--pg-ghost-y:\s*0/);
    expect(css.indexOf(sel)).toBeGreaterThan(css.indexOf('.pg-stage[data-stage="dark"] .pg-art-ghost'));
  });

  it('the ghost transform transition lives in the no-preference block', () => {
    const noPref = css.indexOf('@media (prefers-reduced-motion: no-preference)');
    const t = css.indexOf('transform 1.2s');
    expect(t).toBeGreaterThan(-1);
    expect(t).toBeGreaterThan(noPref);
  });

  it('the last reduce block disables ghost transform movement and animation', () => {
    const start = css.lastIndexOf('@media (prefers-reduced-motion: reduce)');
    expect(start).toBeGreaterThan(-1);
    const block = css.slice(start);
    const m = block.match(/\.pg-root \.pg-art-ghost\s*\{[^}]*\}/);
    expect(m).not.toBeNull();
    expect(m?.[0]).toContain('animation: none');
    expect(m?.[0]).toContain('transition: none');
    expect(m?.[0]).toMatch(/transform:\s*scale\(var\(--pg-ghost-s/);
    expect(m?.[0]).not.toContain('translateY');
  });
});
