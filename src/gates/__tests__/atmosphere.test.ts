// src/gates/__tests__/atmosphere.test.ts
import { describe, it, expect } from 'vitest';
import { ZERO_CANDLE_MESSAGE, atmosphereFor } from '../atmosphere.js';
import type { AtmosphereStage } from '../atmosphere.js';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { LEVELS } from '../levels.js';

const active = (candles: number, reducedScares = false) =>
  atmosphereFor({ candles, status: 'active', reducedScares });

describe('atmosphereFor', () => {
  it('maps candles to stages while active', () => {
    const stages: [number, AtmosphereStage][] = [
      [3, 'moonlit'],
      [2, 'dim'],
      [1, 'near-dark'],
      [0, 'dark'],
    ];
    for (const [c, stage] of stages) expect(active(c).stage).toBe(stage);
  });

  it('uses the specified values', () => {
    expect(active(3)).toEqual({
      stage: 'moonlit',
      darkness: 0.05,
      ghostOpacity: 0.3,
      ghostScale: 1.0,
      skeletonOpacity: 0.15,
      mistOpacity: 0.25,
      moonOpacity: 1,
      reducedScares: false,
    });
    expect([3, 2, 1, 0].map((c) => active(c).darkness)).toEqual([0.05, 0.45, 0.8, 1]);
    expect([3, 2, 1, 0].map((c) => active(c).ghostOpacity)).toEqual([0.3, 0.55, 0.8, 0.95]);
    expect([3, 2, 1, 0].map((c) => active(c).ghostScale)).toEqual([1.0, 1.15, 1.35, 1.6]);
    expect([3, 2, 1, 0].map((c) => active(c).skeletonOpacity)).toEqual([0.15, 0.35, 0.65, 0.9]);
    expect(active(0).darkness).toBe(1);
    expect(active(0).moonOpacity).toBe(0.15);
  });

  it('darkness strictly increases and ghost/skeleton opacity increase as candles drop', () => {
    for (const [hi, lo] of [
      [3, 2],
      [2, 1],
      [1, 0],
    ] as const) {
      expect(active(lo).darkness).toBeGreaterThan(active(hi).darkness);
      expect(active(lo).ghostOpacity).toBeGreaterThan(active(hi).ghostOpacity);
      expect(active(lo).skeletonOpacity).toBeGreaterThan(active(hi).skeletonOpacity);
    }
  });

  it('won is dispelled with no darkness', () => {
    for (const c of [0, 1, 2, 3]) {
      const a = atmosphereFor({ candles: c, status: 'won', reducedScares: false });
      expect(a.stage).toBe('dispelled');
      expect(a.darkness).toBe(0);
      expect(a.moonOpacity).toBe(1);
      expect(a.ghostOpacity).toBe(0);
      expect(a.skeletonOpacity).toBe(0.15);
      expect(a.mistOpacity).toBe(0.2);
    }
  });

  it('lost is haunted with a visible ghost', () => {
    for (const c of [0, 1, 2, 3]) {
      const a = atmosphereFor({ candles: c, status: 'lost', reducedScares: false });
      expect(a.stage).toBe('haunted');
      expect(a.ghostOpacity).toBeGreaterThanOrEqual(0.65);
      expect(a.darkness).toBe(active(c).darkness);
    }
  });

  it('reduced scares lowers intensity, keeps full darkness and a static scale without changing stage', () => {
    for (const c of [0, 1, 2, 3]) {
      const full = active(c);
      const calm = active(c, true);
      expect(calm.stage).toBe(full.stage);
      expect(calm.reducedScares).toBe(true);
      expect(calm.ghostOpacity).toBeCloseTo(full.ghostOpacity * 0.6, 10);
      expect(calm.skeletonOpacity).toBeCloseTo(full.skeletonOpacity * 0.6, 10);
      expect(calm.ghostScale).toBe(1);
      expect(calm.darkness).toBe(full.darkness);
    }
    const lostCalm = atmosphereFor({ candles: 0, status: 'lost', reducedScares: true });
    expect(lostCalm.stage).toBe('haunted');
    expect(lostCalm.darkness).toBe(1);
  });

  it('clamps candle input', () => {
    expect(active(7)).toEqual(active(3));
    expect(active(-2)).toEqual(active(0));
    expect(active(2.9)).toEqual(active(2));
    expect(active(Number.NaN)).toEqual(active(0));
  });

  it('exports the zero-candle message', () => {
    expect(ZERO_CANDLE_MESSAGE).toBe(
      'The candles are out. Your evidence remains. Identify the rule.',
    );
  });
});

function atmosphereOf(s: GateState, reducedScares = false) {
  return atmosphereFor({ candles: s.candles, status: s.status, reducedScares });
}

function run(s: GateState, ...actions: GateAction[]): GateState {
  return actions.reduce<GateState>((acc, a) => reduce(acc, a), s);
}

describe('no hidden-rule dependency', () => {
  it('is identical across candidates that reach the same candles/status', () => {
    for (const lv of LEVELS) {
      const toggles: GateAction[] = Array.from({ length: lv.inputs }, (_, i) => ({
        type: 'TOGGLE',
        index: i,
      }));
      const script: GateAction[] = [
        { type: 'TEST' },
        toggles[0] as GateAction,
        { type: 'TEST' },
      ];
      const results = lv.candidates.map((_, i) => {
        const s = run(
          newRound(lv.id, () => (i + 0.5) / lv.candidates.length),
          ...script,
        );
        return { s, a: atmosphereOf(s) };
      });
      const first = results[0];
      expect(first).toBeDefined();
      for (const r of results) {
        expect(r.s.candles).toBe(first?.s.candles);
        expect(r.s.status).toBe(first?.s.status);
        expect(r.a).toEqual(first?.a);
      }
      // Also after a wrong-then-right diagnosis path where the status matches.
      const fresh = lv.candidates.map((_, i) =>
        atmosphereOf(newRound(lv.id, () => (i + 0.5) / lv.candidates.length)),
      );
      for (const a of fresh) expect(a).toEqual(fresh[0]);
    }
  });
});

describe('stage follows candles only', () => {
  it('a confirmed repeat changes the stage; cancel, toggle and diagnose do not', () => {
    const base = run(newRound(1, () => 0.5), { type: 'TEST' });
    expect(base.candles).toBe(2);
    const stage = atmosphereOf(base).stage;
    expect(stage).toBe('dim');

    const warned = reduce(base, { type: 'TEST' });
    expect(warned.pendingRepeat).toBe(true);
    expect(atmosphereOf(warned).stage).toBe(stage);

    expect(atmosphereOf(reduce(warned, { type: 'CANCEL_REPEAT' })).stage).toBe(stage);
    expect(atmosphereOf(reduce(base, { type: 'TOGGLE', index: 0 })).stage).toBe(stage);

    const wrong = run(
      base,
      { type: 'SELECT', behavior: 'AND' },
      { type: 'DIAGNOSE' },
    );
    expect(wrong.status).toBe('active');
    expect(atmosphereOf(wrong).stage).toBe(stage);

    const confirmed = reduce(warned, { type: 'CONFIRM_REPEAT' });
    expect(confirmed.candles).toBe(1);
    expect(atmosphereOf(confirmed).stage).toBe('near-dark');
    expect(atmosphereOf(confirmed).stage).not.toBe(stage);
  });
});
