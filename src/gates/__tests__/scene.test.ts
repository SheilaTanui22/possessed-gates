import { describe, expect, it } from 'vitest';
import { atmosphereFor } from '../atmosphere.js';
import type { Atmosphere } from '../atmosphere.js';
import type { Bit } from '../logic.js';
import { renderScene } from '../scene.js';
import type { SceneView } from '../scene.js';
import { renderTitleScene } from '../titleScene.js';

function atmo(candles: number, status: 'active' | 'won' | 'lost' = 'active', reducedScares = false): Atmosphere {
  return atmosphereFor({ candles, status, reducedScares });
}

function view(over: Partial<SceneView> & { inputs: readonly Bit[] }): SceneView {
  return {
    displayed: 'untested',
    candles: 3,
    revision: 0,
    atmosphere: atmo(3),
    ...over,
  };
}

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;
const plateCount = (s: string, label: string): number => count(s, new RegExp(`>${label}</text>`, 'g'));

describe('renderScene arity', () => {
  it.each([
    [1, [1]],
    [2, [1, 0]],
    [3, [0, 1, 1]],
  ] as const)('renders %i pumpkins with matching plates', (n, bits) => {
    const svg = renderScene(view({ inputs: bits as readonly Bit[] }));
    expect(svg).toContain(`data-inputs="${n}"`);
    expect(count(svg, /data-pumpkin="/g)).toBe(n);
    expect(plateCount(svg, 'A')).toBe(1);
    expect(plateCount(svg, 'B')).toBe(n >= 2 ? 1 : 0);
    expect(plateCount(svg, 'C')).toBe(n >= 3 ? 1 : 0);
    expect(count(svg, /class="pg-wire pg-wire-[abc]"/g)).toBe(n);
  });

  it('uses the required svg attributes', () => {
    const svg = renderScene(view({ inputs: [0] }));
    expect(svg).toContain('viewBox="0 0 640 360"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('focusable="false"');
  });
});

describe('lantern label', () => {
  it.each([
    ['untested', 'UNTESTED'],
    [1, 'ON \u00B7 1'],
    [0, 'OFF \u00B7 0'],
  ] as const)('displayed %s shows %s', (displayed, label) => {
    const svg = renderScene(view({ inputs: [1, 0], displayed }));
    expect(svg).toContain(`>${label}</text>`);
  });

  it('keeps the lantern label while celebrating', () => {
    const svg = renderScene(
      view({ inputs: [0, 0], displayed: 0, atmosphere: atmo(2, 'won'), ended: 'won' }),
    );
    expect(svg).toContain('pg-celebrate');
    expect(svg).toContain('pg-particle');
    expect(svg).toContain('>OFF \u00B7 0</text>');
    expect(svg).toContain('data-lantern="off"');
  });
});

describe('candles and atmosphere', () => {
  it.each([0, 1, 2, 3])('lit candle count equals %i', (c) => {
    const svg = renderScene(view({ inputs: [1], candles: c, atmosphere: atmo(c) }));
    expect(count(svg, /data-lit="true"/g)).toBe(c);
    expect(count(svg, /data-lit="false"/g)).toBe(3 - c);
  });

  it('data-stage follows the atmosphere and darkness overlay tracks it', () => {
    const darkness: string[] = [];
    for (const c of [3, 2, 1, 0]) {
      const a = atmo(c);
      const svg = renderScene(view({ inputs: [1], candles: c, atmosphere: a }));
      expect(svg).toContain(`data-stage="${a.stage}"`);
      expect(svg).toContain(`class="pg-env-dark" width="640" height="360" fill="#000" opacity="${a.darkness}"`);
      darkness.push(String(a.darkness));
    }
    expect(new Set(darkness).size).toBe(4);
    for (const status of ['won', 'lost'] as const) {
      const a = atmo(1, status);
      const svg = renderScene(view({ inputs: [1], atmosphere: a, ended: status }));
      expect(svg).toContain(`data-stage="${a.stage}"`);
      expect(svg).toContain(`opacity="${a.darkness}"`);
    }
  });

  it('places the darkness overlay below labels, wires, enclosure, lantern and candles', () => {
    const svg = renderScene(view({ inputs: [1, 0, 1], candles: 1, atmosphere: atmo(1) }));
    const overlay = svg.indexOf('pg-env-dark');
    for (const marker of ['pg-wires', 'pg-pumpkin-plate', 'pg-enclosure"', 'pg-lantern"', 'class="pg-candle']) {
      expect(svg.indexOf(marker)).toBeGreaterThan(overlay);
    }
    expect(svg.indexOf('pg-skeletons')).toBeLessThan(overlay);
    expect(svg.indexOf('data-pumpkin=')).toBeLessThan(overlay);
  });

  it('puts the ghost above the overlay only in the dark stage', () => {
    const dark = renderScene(view({ inputs: [1], candles: 0, atmosphere: atmo(0) }));
    expect(dark.indexOf('pg-ghost-wrap')).toBeGreaterThan(dark.indexOf('pg-env-dark'));
    const lit = renderScene(view({ inputs: [1], candles: 3, atmosphere: atmo(3) }));
    expect(lit.indexOf('pg-ghost-wrap')).toBeLessThan(lit.indexOf('pg-env-dark'));
  });

  it('reduced scares adds a class and removes surrounding figures', () => {
    const full = renderScene(view({ inputs: [1], candles: 0, atmosphere: atmo(0) }));
    const soft = renderScene(view({ inputs: [1], candles: 0, atmosphere: atmo(0, 'active', true) }));
    expect(full).toContain('pg-extras');
    expect(full).not.toContain('pg-reduced-scares');
    expect(soft).toContain('pg-reduced-scares');
    expect(soft).not.toContain('pg-extras');
    expect(soft).not.toBe(full);
  });

  it('marks lost rounds as haunted with a settled ghost', () => {
    const svg = renderScene(view({ inputs: [1], atmosphere: atmo(1, 'lost'), ended: 'lost' }));
    expect(svg).toContain('pg-haunted');
    expect(svg).toContain('pg-ghost--settled');
  });
});

describe('purity and secrecy', () => {
  it('is a pure function of the view and names no gate', () => {
    const v = view({ inputs: [1, 0, 1], displayed: 1, candles: 2, atmosphere: atmo(2), revision: 4, animate: true });
    const a = renderScene(v);
    expect(renderScene(v)).toBe(a);
    expect(a).not.toMatch(/\b(AND|OR|NOT|NAND|NOR|XOR|XNOR|BUFFER|STUCK)\b/);
    expect(a).not.toContain('Always');
    expect(a).toContain('pg-anim');
  });
});

describe('room decoration', () => {
  const glowOpacity = (svg: string): number => {
    const m = svg.match(/class="pg-candleglow" opacity="([\d.]+)"/);
    expect(m).not.toBeNull();
    return Number((m as RegExpMatchArray)[1]);
  };
  const lanternGroup = (svg: string): string => {
    const start = svg.indexOf('<g class="pg-lantern"');
    // The candle glow group follows the lantern group in the scene, so stop there.
    const end = svg.indexOf('<g class="pg-candleglow"');
    return svg.slice(start, end);
  };
  const render = (c: number): string =>
    renderScene(view({ inputs: [1, 0], displayed: 1, candles: c, atmosphere: atmo(c) }));

  it('has cobwebs and moonbeams', () => {
    const svg = render(3);
    expect(count(svg, /class="pg-cobweb"/g)).toBe(2);
    expect(svg).toContain('class="pg-moonbeam"');
  });

  it('candle glow strictly decreases with lit candles and is zero at none', () => {
    const o = [3, 2, 1, 0].map((c) => glowOpacity(render(c)));
    expect(o[0]).toBeGreaterThan(o[1] as number);
    expect(o[1]).toBeGreaterThan(o[2] as number);
    expect(o[2]).toBeGreaterThan(o[3] as number);
    expect(o[3]).toBe(0);
  });

  it('keeps the glow outside the lantern and the lantern independent of candles', () => {
    const three = render(3);
    const none = render(0);
    expect(lanternGroup(three)).not.toContain('pg-candleglow');
    expect(lanternGroup(three)).toBe(lanternGroup(none));
    expect(three.indexOf('pg-candleglow')).toBeGreaterThan(three.indexOf('pg-env-dark'));
  });

  it('draws the ghost with at least three cloth layers', () => {
    expect(count(render(3), /class="pg-ghost-cloth"/g)).toBeGreaterThanOrEqual(3);
  });

  it('is identical for identical input', () => {
    expect(render(2)).toBe(render(2));
  });
});

describe('renderTitleScene', () => {
  const full = renderTitleScene({ reducedScares: false });
  const soft = renderTitleScene({ reducedScares: true });

  it('contains fire, skeletons, ghost and mist and is decorative', () => {
    expect(full).toContain('class="pg-fire"');
    expect(count(full, /class="pg-title-skeleton"/g)).toBeGreaterThanOrEqual(3);
    expect(full).toContain('pg-title-ghost');
    expect(full).toContain('pg-mist-a');
    expect(full).toContain('pg-mist-b');
    expect(full).toContain('aria-hidden="true"');
    expect(full).toContain('viewBox="0 0 1200 675"');
  });

  it('differs when scares are reduced', () => {
    expect(soft).not.toBe(full);
    expect(soft).toContain('pg-reduced-scares');
  });
});

describe('extra figures layering', () => {
  it('draws pg-extras above the darkness overlay and below the wires at candles 0', () => {
    const svg = renderScene(view({ inputs: [1], candles: 0, atmosphere: atmo(0) }));
    const extras = svg.indexOf('pg-extras');
    const overlay = svg.indexOf('pg-env-dark');
    expect(extras).toBeGreaterThan(-1);
    expect(extras).toBeGreaterThan(overlay);
    expect(extras).toBeLessThan(svg.indexOf('pg-wires'));
    expect(svg.indexOf('pg-skeletons')).toBeLessThan(overlay);
  });

  it('omits pg-extras at candles 3', () => {
    const svg = renderScene(view({ inputs: [1], candles: 3, atmosphere: atmo(3) }));
    expect(svg).not.toContain('pg-extras');
  });
});
