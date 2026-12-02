// src/gates/__tests__/artLayers.test.ts
// Image-layered scene, header Sound button, title backdrop and asset references.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { atmosphereFor } from '../atmosphere.js';
import { newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import { renderScene } from '../scene.js';
import type { SceneView } from '../scene.js';
import type { Bit } from '../logic.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import type { CampaignProgress } from '../progress.js';
import { buildHtml, buildTitleHtml, sceneHtml } from '../view.js';
import type { ViewState } from '../view.js';

const TEST: GateAction = { type: 'TEST' };
const T0: GateAction = { type: 'TOGGLE', index: 0 };
const T1: GateAction = { type: 'TOGGLE', index: 1 };

// Level 1 (two inputs): each distinct test spends one candle.
const BY_CANDLES: Record<number, GateAction[]> = {
  3: [],
  2: [TEST],
  1: [TEST, T0, TEST],
  0: [TEST, T0, TEST, T1, TEST],
};

function round(candles: number): GateState {
  return (BY_CANDLES[candles] as GateAction[]).reduce<GateState>(
    (s, a) => reduce(s, a),
    newRound(1, () => 0),
  );
}

function progress(over: Partial<CampaignProgress> = {}): CampaignProgress {
  return { ...DEFAULT_PROGRESS, seenGates: [], ...over };
}

function vs(game: GateState, over: Partial<ViewState> = {}): ViewState {
  return { game, progress: progress(), menuOpen: false, confirmingExit: false, animate: false, ...over };
}

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;

function view(over: Partial<SceneView> & { inputs: readonly Bit[] }): SceneView {
  return {
    displayed: 'untested',
    candles: 3,
    revision: 0,
    atmosphere: atmosphereFor({ candles: 3, status: 'active', reducedScares: false }),
    ...over,
  };
}

describe('stage markup', () => {
  it('sets data-stage and --pg-dark from the atmosphere for candles 3, 2, 1, 0', () => {
    for (const c of [3, 2, 1, 0]) {
      const g = round(c);
      expect(g.candles).toBe(c);
      const a = atmosphereFor({ candles: c, status: 'active', reducedScares: false });
      const h = sceneHtml(vs(g));
      expect(h).toContain('<div class="pg-scene-wrap" data-region="scene" aria-hidden="true"><div class="pg-stage');
      expect(h).toContain(`data-stage="${a.stage}"`);
      expect(h).toContain(`--pg-dark:${a.darkness};`);
      expect(h).toContain(`--pg-ghost-o:${a.ghostOpacity};`);
      expect(h).toContain(`--pg-moon-o:${a.moonOpacity}`);
      expect(buildHtml(vs(g))).toContain(`data-stage="${a.stage}"`);
    }
  });

  it('draws the art layers in order', () => {
    const h = sceneHtml(vs(round(3)));
    const order = [
      'pg-art pg-art-room',
      'pg-art pg-art-dark',
      'pg-art pg-art-mist',
      'pg-art-skel-left',
      'pg-art-skel-right',
      'pg-art pg-art-ghost',
      '<svg',
    ].map((m) => h.indexOf(m));
    for (const i of order) expect(i).toBeGreaterThan(-1);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
  });

  it('adds the extra skeleton only at zero candles and not with reduced scares', () => {
    expect(sceneHtml(vs(round(0)))).toContain('pg-art-skel-extra');
    expect(sceneHtml(vs(round(0), { progress: progress({ reducedScares: true }) }))).not.toContain(
      'pg-art-skel-extra',
    );
    for (const c of [3, 2, 1]) expect(sceneHtml(vs(round(c)))).not.toContain('pg-art-skel-extra');
  });

  it('marks reduced scares and animation on the stage', () => {
    const h = sceneHtml(vs(round(3), { progress: progress({ reducedScares: true }), animate: true }));
    expect(h).toContain('pg-stage pg-stage--reduced pg-anim');
  });

  it('uses the layered svg and no image data in the stage', () => {
    const h = sceneHtml(vs(round(1)));
    expect(h).toContain('pg-scene--layered');
    expect(h).not.toContain('pg-env-dark');
    expect(h).not.toContain('pg-ghost-wrap');
  });
});

describe('renderScene image mode', () => {
  it('is layered, has no opaque background, backdrop, ghost or darkness overlay', () => {
    const svg = renderScene(
      view({ inputs: [1, 0], displayed: 1, candles: 0, atmosphere: atmosphereFor({ candles: 0, status: 'active', reducedScares: false }), art: 'image' }),
    );
    expect(svg).toContain('pg-scene--layered');
    expect(svg).not.toContain('pg-env-dark');
    expect(svg).not.toContain('pg-ghost-wrap');
    expect(svg).not.toContain('pg-extras');
    expect(svg).not.toContain('pg-skeletons');
    expect(svg).not.toContain('pg-room-wall');
    expect(svg).not.toContain('<rect width="640" height="360" fill="#090D1A"/>');
    expect(svg).toContain('>ON \u00B7 1</text>');
  });

  it('keeps one wire per input and one glow per active input', () => {
    for (const [inputs, displayed] of [
      [[1, 0], 1],
      [[1, 1, 1], 0],
      [[0, 0], 'untested'],
      [[1], 1],
    ] as const) {
      const svg = renderScene(view({ inputs: inputs as readonly Bit[], displayed, art: 'image' }));
      const ones = inputs.filter((b) => b === 1).length;
      expect(count(svg, /class="pg-wire pg-wire-[abc]"/g)).toBe(inputs.length);
      expect(count(svg, /class="pg-wireglow pg-wireglow-[abc]"/g)).toBe(ones);
      expect(count(svg, /class="pg-wireglow pg-wireglow-out"/g)).toBe(displayed === 1 ? 1 : 0);
    }
  });

  it('draws glows in the default svg mode too', () => {
    const svg = renderScene(view({ inputs: [1, 0], displayed: 1 }));
    expect(count(svg, /class="pg-wireglow pg-wireglow-[abc]"/g)).toBe(1);
    expect(svg).not.toContain('pg-scene--layered');
    expect(svg).toContain('pg-env-dark');
  });

  it('shows each lantern state label', () => {
    for (const [displayed, label] of [['untested', 'UNTESTED'], [1, 'ON \u00B7 1'], [0, 'OFF \u00B7 0']] as const) {
      expect(renderScene(view({ inputs: [1, 0], displayed, art: 'image' }))).toContain(`>${label}</text>`);
    }
  });
});

describe('header Sound button', () => {
  it('reflects progress.soundOn in aria-pressed and visible text', () => {
    const off = buildHtml(vs(round(3)));
    const tagOff = /<button[^>]*data-act="header-sound"[^>]*>/.exec(off)?.[0] ?? '';
    expect(tagOff).toContain('aria-pressed="false"');
    expect(tagOff).toContain('data-focus-key="hdr-sound"');
    expect(off).toContain('>Sound: Off</button>');
    const on = buildHtml(vs(round(3), { progress: progress({ soundOn: true }) }));
    expect(/<button[^>]*data-act="header-sound"[^>]*>/.exec(on)?.[0]).toContain('aria-pressed="true"');
    expect(on).toContain('>Sound: On</button>');
  });

  it('puts a decorative wordmark before the h1 and the Sound button before More', () => {
    const h = buildHtml(vs(round(3)));
    expect(h).toContain('<span class="pg-wordmark" aria-hidden="true">Possessed Gates</span>');
    expect(h.indexOf('pg-wordmark')).toBeLessThan(h.indexOf('<h1'));
    expect(h.indexOf('data-act="header-sound"')).toBeLessThan(h.indexOf('data-act="menu"'));
  });
});

describe('title art', () => {
  it('uses the image backdrop and a details level picker, with no svg scene', () => {
    const t = buildTitleHtml({ progress: progress() });
    expect(t).toContain('pg-title-backdrop');
    expect(t).toContain('pg-title-ghost-img');
    expect(t).not.toContain('<svg');
    expect(t).toContain('<details class="pg-title-levels"><summary class="pg-btn pg-btn-quiet">Choose level</summary>');
    expect(t).toContain('<legend>Choose a level</legend>');
    expect(t).not.toContain('pg-title--reduced');
    expect(buildTitleHtml({ progress: progress({ reducedScares: true }) })).toContain('pg-title--reduced');
  });
});

describe('asset references', () => {
  const css: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
  const USED = [
    'Moonlit Haunted Stone Room.png',
    'Moonlit Floating Cloth Ghost.png',
    'Moonlit Skeleton Peeking Inward.png',
    'Moonlit Crouching Skeleton.png',
    'Moonlit crouching skeleton (1).png',
    'Moonlit Skeletons by Haunted Gates.png',
  ];

  it('references the six used images from gates.css and never the mockup', () => {
    for (const name of USED) expect(css, name).toContain(name);
    expect(css).not.toContain('Possessed Gates_ Ghostly Logic Puzzle.png');
  });

  it('references images only from the CSS, never from gates TypeScript', () => {
    for (const file of ['view.ts', 'scene.ts', 'titleScene.ts', 'controller.ts']) {
      const text: string = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
      expect(text, file).not.toContain('.png');
    }
  });
});
