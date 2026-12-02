// Scene locations: mapping, art metadata, markup and CSS references. Written, not run.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { newRound } from '../game.js';
import { initialPractice } from '../practice.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import { atmosphereFor } from '../atmosphere.js';
import { LOCATIONS, locationForLevel, locationForScreen } from '../locations.js';
import type { LocationId } from '../locations.js';
import { buildPracticeHtml, buildTitleHtml, sceneHtml } from '../view.js';
import type { ViewState } from '../view.js';

const ASSETS = [
  'Moonlit crouching skeleton (1).png',
  'Moonlit Crouching Skeleton.png',
  'Moonlit Floating Cloth Ghost.png',
  'Moonlit Haunted Stone Room.png',
  'Moonlit Skeleton Peeking Inward.png',
  'Moonlit Skeletons by Haunted Gates.png',
  'Possessed Gates_ Ghostly Logic Puzzle.png',
];

function view(level: number): ViewState {
  return {
    game: newRound(level, () => 0),
    progress: { ...DEFAULT_PROGRESS, seenGates: [] },
    menuOpen: false,
    confirmingExit: false,
    animate: false,
  };
}

describe('location mapping', () => {
  it('maps every level 1 to 7', () => {
    const expected: LocationId[] = [
      'stone-room',
      'stone-room',
      'chapel',
      'chapel',
      'crypt',
      'crypt',
      'clock-tower',
    ];
    expected.forEach((id, i) => expect(locationForLevel(i + 1), `level ${i + 1}`).toBe(id));
  });

  it('clamps and rounds other numbers into 1 to 7', () => {
    expect(locationForLevel(0)).toBe('stone-room');
    expect(locationForLevel(-5)).toBe('stone-room');
    expect(locationForLevel(99)).toBe('clock-tower');
    expect(locationForLevel(4.6)).toBe('crypt');
    expect(locationForLevel(Number.NaN)).toBe('stone-room');
  });

  it('maps both screens', () => {
    expect(locationForScreen('title')).toBe('campfire');
    expect(locationForScreen('practice')).toBe('library');
  });
});

describe('location art metadata', () => {
  it('has no art for library, chapel, crypt and clock tower', () => {
    for (const id of ['library', 'chapel', 'crypt', 'clock-tower'] as const) {
      expect(LOCATIONS[id].artFile, id).toBeNull();
      expect(LOCATIONS[id].suggestedFile.endsWith('.png')).toBe(true);
    }
    expect(LOCATIONS.library.suggestedFile).toBe('Moonlit Haunted Library.png');
    expect(LOCATIONS.chapel.suggestedFile).toBe('Moonlit Ruined Chapel.png');
    expect(LOCATIONS.crypt.suggestedFile).toBe('Moonlit Underground Crypt.png');
    expect(LOCATIONS['clock-tower'].suggestedFile).toBe('Storm-lit Clock Tower.png');
  });

  it('has art for campfire and stone room, and every artFile exists', () => {
    expect(LOCATIONS.campfire.artFile).not.toBeNull();
    expect(LOCATIONS['stone-room'].artFile).not.toBeNull();
    for (const loc of Object.values(LOCATIONS)) {
      expect(loc.id in LOCATIONS).toBe(true);
      if (loc.artFile !== null) expect(ASSETS, loc.id).toContain(loc.artFile);
    }
  });
});

describe('markup', () => {
  it('sceneHtml emits data-location and the pg-loc class', () => {
    for (const [level, id] of [
      [1, 'stone-room'],
      [3, 'chapel'],
      [5, 'crypt'],
      [7, 'clock-tower'],
    ] as const) {
      const h = sceneHtml(view(level));
      expect(h, `level ${level}`).toContain(`data-location="${id}"`);
      expect(h).toContain(`pg-loc-${id}`);
      expect(h).toContain('pg-art pg-art-room');
      expect(h.includes('data-art="missing"')).toBe(id !== 'stone-room');
    }
  });

  it('buildPracticeHtml marks the library and the title marks the campfire', () => {
    const p = buildPracticeHtml(initialPractice(), { reducedScares: false });
    expect(p).toContain('data-location="library"');
    expect(p).not.toContain('pg-art-ghost');
    expect(p).not.toContain('pg-art-skel');
    expect(buildTitleHtml({ progress: { ...DEFAULT_PROGRESS, seenGates: [] } })).toContain('data-location="campfire"');
  });
});

describe('gates.css location rules', () => {
  const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: (m[1] ?? '').trim(),
    body: m[2] ?? '',
  }));

  it('references the stone room image only from the stone-room rule', () => {
    const hits = rules.filter((r) => r.body.includes('Moonlit Haunted Stone Room.png'));
    expect(hits.map((r) => r.selector)).toEqual(['.pg-loc-stone-room .pg-art-room']);
  });

  it('references the campfire image only from the title backdrop', () => {
    const hits = rules.filter((r) => r.body.includes('Moonlit Skeletons by Haunted Gates.png'));
    expect(hits.map((r) => r.selector)).toEqual(['.pg-title-backdrop']);
  });

  it('gives fallback locations a gradient with no url()', () => {
    const fallback = rules.filter((r) => /pg-loc-(chapel|crypt|clock-tower)\s+\.pg-art-room|data-location="library"\]\s+\.pg-prac-art-room/.test(r.selector));
    expect(fallback.length).toBe(4);
    for (const r of fallback) {
      expect(r.body, r.selector).not.toContain('url(');
      expect(r.body, r.selector).toContain('gradient(');
    }
    const base = rules.filter((r) => r.selector === '.pg-art-room' || r.selector === '.pg-prac-art-room');
    expect(base.length).toBe(2);
    for (const r of base) expect(r.body).not.toContain('url(');
  });

  it('never mirrors or recolours a room background', () => {
    const room = rules.filter((r) => /art-room/.test(r.selector));
    expect(room.length).toBeGreaterThan(0);
    for (const r of room) {
      expect(r.body).not.toContain('scaleX(-1)');
      expect(r.body).not.toContain('hue-rotate');
      expect(r.body).not.toMatch(/filter\s*:/);
    }
  });
});

describe('ghost never covers the lantern (chapel and clock tower)', () => {
  const raw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodyOf = (selector: string): string => {
    const m = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find((r) => (r[1] ?? '').trim() === selector);
    return m?.[2] ?? '';
  };
  const pct = (body: string, prop: string): number => {
    const m = new RegExp(`(?:^|[\\s;])${prop}:\\s*(-?[\\d.]+)%`).exec(body);
    if (!m) throw new Error(`missing ${prop}`);
    return Number(m[1]);
  };

  // Lantern box in stage percentages. scene.ts draws in a 640x360 viewBox with
  // preserveAspectRatio meet, and the stage is 16:9, so x% = x/640 and y% = y/360.
  // The .pg-lantern group is translate(90 10); inside it the plate is x 382..478,
  // the bracket rect ends at x 530, and y runs from -8 (bracket top) to 154 (plate
  // bottom). In viewBox units that is x 472..620, y 2..164.
  const LANTERN = { left: (472 / 640) * 100, right: (620 / 640) * 100, top: (2 / 360) * 100, bottom: (164 / 360) * 100 };

  // transform-origin is 50% 12% of the box; no --pg-ghost-y is set by any stage rule.
  const ORIGIN_Y = 0.12;
  const maxScale = Math.max(
    ...[0, 1, 2, 3].map((c) => atmosphereFor({ candles: c, status: 'active', reducedScares: false }).ghostScale),
  );

  function scaledBox(selector: string): { left: number; right: number; top: number; bottom: number } {
    const b = bodyOf(selector);
    const left = pct(b, 'left');
    const top = pct(b, 'top');
    const w = pct(b, 'width');
    const h = pct(b, 'height');
    const cx = left + w / 2;
    const oy = top + h * ORIGIN_Y;
    return {
      left: cx - (w * maxScale) / 2,
      right: cx + (w * maxScale) / 2,
      top: oy + (top - oy) * maxScale,
      bottom: oy + (top + h - oy) * maxScale,
    };
  }

  it('uses the documented maximum ghost scale', () => {
    expect(maxScale).toBe(1.6);
  });

  for (const sel of ['.pg-loc-chapel .pg-art-ghost', '.pg-loc-clock-tower .pg-art-ghost']) {
    it(`${sel} at the maximum scale stays inside the stage and clear of the lantern`, () => {
      const g = scaledBox(sel);
      expect(g.left).toBeGreaterThanOrEqual(0);
      expect(g.right).toBeLessThanOrEqual(100);
      // Horizontal clearance of at least 1% of the stage width.
      expect(g.right).toBeLessThanOrEqual(LANTERN.left - 1);
    });
  }
});
