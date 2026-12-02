// src/gates/__tests__/palette.test.ts
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { PALETTE, TEXT_PAIRS, contrastRatio, luminance } from '../palette.js';
import type { PaletteKey } from '../palette.js';

const cssRaw: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');
const css: string = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');

interface Rule {
  selectors: string[];
  body: string;
  media: string | null;
}

interface Block {
  kind: 'media' | 'keyframes' | 'step' | 'rule';
  prelude: string;
  bodyStart: number;
}

/** Minimal parser: collects style rules, ignoring @keyframes bodies and their step selectors. */
function parseRules(source: string): Rule[] {
  const rules: Rule[] = [];
  const stack: Block[] = [];
  let preludeStart = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') {
      const prelude = source.slice(preludeStart, i).trim();
      const parent = stack[stack.length - 1];
      let kind: Block['kind'];
      if (prelude.startsWith('@media')) kind = 'media';
      else if (prelude.startsWith('@keyframes')) kind = 'keyframes';
      else if (parent !== undefined && parent.kind === 'keyframes') kind = 'step';
      else kind = 'rule';
      stack.push({ kind, prelude, bodyStart: i + 1 });
      preludeStart = i + 1;
    } else if (ch === '}') {
      const block = stack.pop();
      if (block !== undefined && block.kind === 'rule') {
        const mediaBlock = [...stack].reverse().find((b) => b.kind === 'media');
        rules.push({
          selectors: block.prelude
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length > 0),
          body: source.slice(block.bodyStart, i),
          media: mediaBlock === undefined ? null : mediaBlock.prelude,
        });
      }
      preludeStart = i + 1;
    }
  }
  expect(stack).toHaveLength(0);
  return rules;
}

const rules = parseRules(css);

const VAR_NAMES: Record<PaletteKey, string> = {
  page: '--pg-page',
  panel: '--pg-panel',
  raised: '--pg-raised',
  text: '--pg-text',
  textSecondary: '--pg-text-2',
  violet: '--pg-violet',
  mint: '--pg-mint',
  orange: '--pg-orange',
  error: '--pg-error',
  border: '--pg-border',
};

const paletteKeys = Object.keys(PALETTE) as PaletteKey[];

describe('contrast helpers', () => {
  it('computes luminance of black and white', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#FFFFFF')).toBeCloseTo(1, 10);
  });

  it('gives 21 for black on white in either order', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 8);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 8);
  });

  it('is symmetric and at least 1 for palette colors', () => {
    for (const x of paletteKeys) {
      expect(contrastRatio(PALETTE[x], PALETTE[x])).toBeCloseTo(1, 10);
      for (const y of paletteKeys) {
        expect(contrastRatio(PALETTE[x], PALETTE[y])).toBeCloseTo(
          contrastRatio(PALETTE[y], PALETTE[x]),
          10,
        );
        expect(contrastRatio(PALETTE[x], PALETTE[y])).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe('TEXT_PAIRS', () => {
  it('is not empty', () => {
    expect(TEXT_PAIRS.length).toBeGreaterThan(0);
  });

  for (const pair of TEXT_PAIRS) {
    it(`${pair.name} meets ${pair.min}:1`, () => {
      expect(contrastRatio(PALETTE[pair.fg], PALETTE[pair.bg])).toBeGreaterThanOrEqual(pair.min);
    });
  }

  it('lists no light text on mint, violet or orange fills', () => {
    const fills: PaletteKey[] = ['mint', 'violet', 'orange'];
    for (const pair of TEXT_PAIRS) {
      if (fills.includes(pair.bg)) {
        expect(pair.fg).not.toBe('text');
        expect(pair.fg).not.toBe('textSecondary');
      }
    }
  });

  it('documents why: light text fails 4.5 on mint, violet and orange', () => {
    expect(contrastRatio(PALETTE.text, PALETTE.mint)).toBeLessThan(4.5);
    expect(contrastRatio(PALETTE.text, PALETTE.violet)).toBeLessThan(4.5);
    expect(contrastRatio(PALETTE.text, PALETTE.orange)).toBeLessThan(4.5);
  });

  it('shows dark text passes on those fills', () => {
    expect(contrastRatio(PALETTE.page, PALETTE.mint)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE.page, PALETTE.violet)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE.page, PALETTE.orange)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('gates.css', () => {
  it('parses into rules', () => {
    expect(rules.length).toBeGreaterThan(10);
  });

  it('declares every PALETTE hex in the .pg-root variable block', () => {
    const rootRule = rules.find(
      (r) => r.media === null && r.selectors.length === 1 && r.selectors[0] === '.pg-root',
    );
    expect(rootRule).toBeDefined();
    const body = (rootRule?.body ?? '').toLowerCase();
    for (const key of paletteKeys) {
      expect(body).toContain(PALETTE[key].toLowerCase());
      const declaration = new RegExp(`${VAR_NAMES[key]}\\s*:\\s*${PALETTE[key]}\\s*;`, 'i');
      expect(declaration.test(rootRule?.body ?? '')).toBe(true);
    }
  });

  it('starts every selector with a .pg- class', () => {
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        expect(selector.startsWith('.pg-'), `selector "${selector}"`).toBe(true);
      }
    }
  });

  it('does not target body, html, #app or the shared dialog', () => {
    for (const rule of rules) {
      for (const selector of rule.selectors) {
        expect(/(^|[\s>+~(,])(body|html)(?![\w-])/i.test(selector), selector).toBe(false);
        expect(selector.includes('#app'), selector).toBe(false);
        expect(selector.includes('.hb-dialog'), selector).toBe(false);
        expect(selector.includes('#hb-dialog'), selector).toBe(false);
      }
    }
  });

  it('never sets a font-size in px', () => {
    const matches = [...css.matchAll(/font-size\s*:\s*([^;}]+)/gi)];
    expect(matches.length).toBeGreaterThan(0);
    for (const m of matches) {
      expect(/px/i.test(m[1] ?? ''), m[0]).toBe(false);
    }
  });

  it('never hides overflow', () => {
    expect(/overflow(-x|-y)?\s*:\s*hidden/i.test(css)).toBe(false);
  });

  it('turns animation off under prefers-reduced-motion: reduce', () => {
    const reduced = rules.filter(
      (r) => r.media !== null && /prefers-reduced-motion\s*:\s*reduce/.test(r.media),
    );
    expect(reduced.length).toBeGreaterThan(0);
    expect(reduced.some((r) => /animation\s*:\s*none/.test(r.body))).toBe(true);
  });
});
