// src/gates/__tests__/practiceScene.test.ts
// Task 14.4: Practice scene pumpkins, lantern visibility, wires, preference buttons.
// Written, not run. The controller is not mounted; the static checks at the end read
// controller.ts as text and are labelled as such.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { evaluate, INPUT_NAMES } from '../logic.js';
import type { Bit } from '../logic.js';
import { PRACTICE_GATES, initialPractice, practiceReduce } from '../practice.js';
import type { PracticeState } from '../practice.js';
import { bindHandlers, buildPracticeHtml } from '../view.js';
import type { UiEvent } from '../view.js';

// ------------------------------------------------------------------ helpers

const OUT_WIRE = 'd="M278 100 H324"';

function html(ps: PracticeState, reducedScares = false, soundOn = false): string {
  return buildPracticeHtml(ps, { reducedScares, soundOn });
}

/** A practice state for `gate` (optionally 3 inputs) with the given input bits. */
function stateWith(gate: (typeof PRACTICE_GATES)[number], bits: readonly Bit[], arity?: 2 | 3): PracticeState {
  let ps = practiceReduce(
    initialPractice(),
    arity !== undefined ? { type: 'SET_GATE', gate, arity } : { type: 'SET_GATE', gate },
  );
  bits.forEach((b, i) => {
    if (b === 1) ps = practiceReduce(ps, { type: 'TOGGLE', index: i });
  });
  return ps;
}

function combos(n: number): Bit[][] {
  const out: Bit[][] = [];
  for (let m = 0; m < 1 << n; m++) {
    out.push(Array.from({ length: n }, (_, i) => ((m >> (n - 1 - i)) & 1) as Bit));
  }
  return out;
}

function checked(ps: PracticeState, bit: Bit): PracticeState {
  return practiceReduce(practiceReduce(ps, { type: 'PREDICT', bit }), { type: 'CHECK' });
}

interface Pumpkin {
  index: number;
  cls: string;
  text: string;
}

function pumpkins(h: string): Pumpkin[] {
  const out: Pumpkin[] = [];
  const re = /<g class="pg-ppump (pg-ppump--(?:on|off))" data-pumpkin="(\d+)">([\s\S]*?)<\/g>/g;
  for (let m = re.exec(h); m !== null; m = re.exec(h)) {
    const label = /<text class="pg-ppump-label"[^>]*>([^<]*)<\/text>/.exec(m[3] as string);
    out.push({ index: Number(m[2]), cls: m[1] as string, text: label?.[1] ?? '' });
  }
  return out;
}

function lanternState(h: string): string | null {
  return /data-practice-lantern="(\w+)"/.exec(h)?.[1] ?? null;
}

function lanternText(h: string): string | null {
  return /class="pg-plantern-label"[^>]*>([^<]*)</.exec(h)?.[1] ?? null;
}

/** Number of input wires (paths starting at x 62) carrying the glow class. */
function litInputWires(h: string): number {
  return (h.match(/<path class="pg-pwire pg-pwire--on" d="M62 /g) ?? []).length;
}

function inputWireCount(h: string): number {
  return (h.match(/<path class="pg-pwire[^"]*" d="M62 /g) ?? []).length;
}

function outWireGlows(h: string): boolean {
  return h.includes(`class="pg-pwire pg-pwire--on" ${OUT_WIRE}`);
}

function buttonTag(h: string, focusKey: string): string {
  const m = new RegExp(`<button[^>]*data-focus-key="${focusKey}"[^>]*>[^<]*</button>`).exec(h);
  expect(m, `button ${focusKey}`).not.toBeNull();
  return m?.[0] ?? '';
}

// --------------------------------------------------------------- pumpkins

describe('pumpkin count and states', () => {
  it('has 1 pumpkin for NOT and 2 for every other gate', () => {
    for (const g of PRACTICE_GATES) {
      expect(pumpkins(html(stateWith(g, []))).length).toBe(g === 'NOT' ? 1 : 2);
    }
  });

  it('has 3 pumpkins after SET_GATE XOR with arity 3', () => {
    const ps = stateWith('XOR', [], 3);
    expect(ps.inputs.length).toBe(3);
    expect(pumpkins(html(ps)).length).toBe(3);
  });

  it('each pumpkin class and ON/OFF text match the inputs after toggles', () => {
    const cases: Array<[(typeof PRACTICE_GATES)[number], 2 | 3 | undefined]> = [
      ['NOT', undefined],
      ['AND', undefined],
      ['XOR', 3],
      ['XNOR', 3],
    ];
    for (const [g, arity] of cases) {
      const n = g === 'NOT' ? 1 : (arity ?? 2);
      for (const bits of combos(n)) {
        const ps = stateWith(g, bits, arity);
        const ps2 = pumpkins(html(ps));
        expect(ps2.length).toBe(n);
        ps2.forEach((p, i) => {
          const on = ps.inputs[i] === 1;
          expect(p.index).toBe(i);
          expect(p.cls).toBe(on ? 'pg-ppump--on' : 'pg-ppump--off');
          expect(p.text).toBe(`${INPUT_NAMES[i]} ${on ? 'ON' : 'OFF'}`);
        });
      }
    }
  });
});

// ---------------------------------------------------------------- lantern

describe('lantern visibility in prediction mode', () => {
  it('is untested (with visible UNTESTED text and no output-wire glow) for every gate and input combo', () => {
    for (const g of PRACTICE_GATES) {
      const arities: Array<2 | 3 | undefined> = g === 'XOR' || g === 'XNOR' ? [undefined, 3] : [undefined];
      for (const arity of arities) {
        const n = g === 'NOT' ? 1 : (arity ?? 2);
        for (const bits of combos(n)) {
          const h = html(stateWith(g, bits, arity));
          expect(lanternState(h)).toBe('untested');
          expect(lanternText(h)).toBe('UNTESTED');
          expect(outWireGlows(h)).toBe(false);
        }
      }
    }
  });

  it('stays untested after PREDICT alone, and shows evaluate() after PREDICT + CHECK', () => {
    for (const g of PRACTICE_GATES) {
      const n = g === 'NOT' ? 1 : 2;
      for (const bits of combos(n)) {
        const base = stateWith(g, bits);
        const out = evaluate(g, bits);
        expect(lanternState(html(practiceReduce(base, { type: 'PREDICT', bit: 1 })))).toBe('untested');
        for (const pred of [0, 1] as const) {
          const h = html(checked(base, pred));
          expect(lanternState(h)).toBe(out === 1 ? 'on' : 'off');
          expect(lanternText(h)).toBe(out === 1 ? 'ON' : 'OFF');
          expect(outWireGlows(h)).toBe(out === 1);
        }
      }
    }
  });

  it('returns to untested after any TOGGLE, SET_GATE or SET_EXPLORE following a check', () => {
    const base = checked(stateWith('OR', [1, 0]), 1);
    expect(lanternState(html(base))).toBe('on');
    const after = [
      practiceReduce(base, { type: 'TOGGLE', index: 0 }),
      practiceReduce(base, { type: 'TOGGLE', index: 1 }),
      practiceReduce(base, { type: 'SET_GATE', gate: 'AND' }),
      practiceReduce(base, { type: 'SET_GATE', gate: 'OR' }),
      practiceReduce(practiceReduce(base, { type: 'SET_EXPLORE', on: true }), { type: 'SET_EXPLORE', on: false }),
    ];
    for (const ps of after) {
      const h = html(ps);
      expect(lanternState(h)).toBe('untested');
      expect(lanternText(h)).toBe('UNTESTED');
      expect(outWireGlows(h)).toBe(false);
    }
  });
});

describe('lantern in explore mode', () => {
  it('equals evaluate() immediately on every toggle', () => {
    for (const g of PRACTICE_GATES) {
      let ps = practiceReduce(stateWith(g, []), { type: 'SET_EXPLORE', on: true });
      const check = (): void => {
        const out = evaluate(g, ps.inputs);
        const h = html(ps);
        expect(lanternState(h)).toBe(out === 1 ? 'on' : 'off');
        expect(lanternText(h)).toBe(out === 1 ? 'ON' : 'OFF');
        expect(outWireGlows(h)).toBe(out === 1);
      };
      check();
      for (let i = 0; i < 6; i++) {
        ps = practiceReduce(ps, { type: 'TOGGLE', index: i % ps.inputs.length });
        check();
      }
    }
  });

  it('stays live when the gate changes while exploring', () => {
    const ps = practiceReduce(practiceReduce(initialPractice(), { type: 'SET_EXPLORE', on: true }), {
      type: 'SET_GATE',
      gate: 'NOT',
    });
    expect(lanternState(html(ps))).toBe('on');
  });
});

// ------------------------------------------------------------------ wires

describe('input wires', () => {
  it('glow exactly for the inputs that are 1', () => {
    for (const [g, arity] of [['NOT', undefined], ['AND', undefined], ['XOR', 3]] as const) {
      const n = g === 'NOT' ? 1 : (arity ?? 2);
      for (const bits of combos(n)) {
        const h = html(stateWith(g, bits, arity));
        expect(inputWireCount(h)).toBe(n);
        expect(litInputWires(h)).toBe(bits.filter((b) => b === 1).length);
        // Per wire, in order.
        const wires = [...h.matchAll(/<path class="pg-pwire( pg-pwire--on)?" d="M62 /g)].map((m) => m[1] !== undefined);
        expect(wires).toEqual(bits.map((b) => b === 1));
      }
    }
  });
});

// ------------------------------------------------- scene content and classes

describe('scene content', () => {
  it('has no candle or guess text and no Challenge art classes', () => {
    for (const g of PRACTICE_GATES) {
      for (const h of [html(stateWith(g, [])), html(checked(stateWith(g, []), 1))]) {
        expect(h).toContain('data-practice-scene');
        expect(h).not.toMatch(/candle/i);
        expect(h).not.toMatch(/guess/i);
        expect(h).not.toContain('pg-art-ghost');
        expect(h).not.toContain('pg-art-skel');
      }
    }
  });

  it('adds pg-practice--reduced only under reduced scares', () => {
    expect(html(initialPractice(), true)).toContain('pg-practice--reduced');
    expect(html(initialPractice(), false)).not.toContain('pg-practice--reduced');
  });
});

// ------------------------------------------------------------ preference buttons

describe('Sound and Reduced scares buttons', () => {
  it('show the label and aria-pressed for both values', () => {
    for (const on of [false, true]) {
      const sound = buttonTag(html(initialPractice(), false, on), 'practice-sound');
      expect(sound).toContain(`aria-pressed="${on}"`);
      expect(sound).toContain(`>Sound: ${on ? 'On' : 'Off'}<`);
      // Reduced scares now lives in the More menu (rendered open) as a menuitemcheckbox.
      const open = buildPracticeHtml(initialPractice(), { reducedScares: on, soundOn: false, menuOpen: true });
      const m = /<button[^>]*data-focus-key="pm-scares"[^>]*>[\s\S]*?<\/button>/.exec(open);
      expect(m, 'menu item pm-scares').not.toBeNull();
      const scares = m?.[0] ?? '';
      expect(scares).toContain('role="menuitemcheckbox"');
      expect(scares).toContain(`aria-checked="${on}"`);
      expect(scares).toContain(`Reduced scares: ${on ? 'On' : 'Off'}`);
    }
  });

  it('keeps the More menu closed by default and lists its three items when open', () => {
    const closed = html(initialPractice());
    expect(closed).toContain('data-act="practice-menu"');
    expect(closed).toContain('aria-expanded="false"');
    expect(closed).not.toContain('id="pg-practice-menu"');
    const open = buildPracticeHtml(initialPractice(), { reducedScares: false, menuOpen: true });
    expect(open).toContain('aria-expanded="true"');
    for (const key of ['pm-soundset', 'pm-scares', 'pm-back']) expect(open).toContain(`data-focus-key="${key}"`);
  });

  it('defaults Sound to Off when soundOn is omitted', () => {
    const h = buildPracticeHtml(initialPractice(), { reducedScares: false });
    expect(buttonTag(h, 'practice-sound')).toContain('Sound: Off');
  });

  it('send toggle-sound and toggle-scares through bindHandlers (fake element tree)', () => {
    // The menu is rendered open so the Reduced scares menu item exists.
    const h = buildPracticeHtml(initialPractice(), { reducedScares: false, menuOpen: true });
    const nodes: Array<{
      attrs: Record<string, string>;
      handlers: Array<(ev: unknown) => void>;
    }> = [];
    const tag = /<(\w+)([^>]*\sdata-act="[^"]*"[^>]*)>/g;
    for (let m = tag.exec(h); m !== null; m = tag.exec(h)) {
      const attrs: Record<string, string> = {};
      const attr = /([\w-]+)="([^"]*)"/g;
      for (let a = attr.exec(m[2] ?? ''); a !== null; a = attr.exec(m[2] ?? '')) {
        attrs[a[1] as string] = a[2] as string;
      }
      nodes.push({ attrs, handlers: [] });
    }
    const fakes = nodes.map((n) => ({
      getAttribute: (name: string) => (name in n.attrs ? (n.attrs[name] as string) : null),
      addEventListener: (type: string, fn: (ev: unknown) => void) => {
        if (type === 'click') n.handlers.push(fn);
      },
    }));
    const root = { querySelectorAll: () => fakes } as unknown as HTMLElement;
    const sent: UiEvent[] = [];
    bindHandlers(root, (e) => sent.push(e));
    for (const act of ['toggle-sound', 'toggle-scares']) {
      const n = nodes.find((x) => x.attrs['data-act'] === act);
      expect(n, act).toBeDefined();
      for (const fn of n?.handlers ?? []) fn({ detail: 1 });
    }
    expect(sent).toEqual([{ kind: 'toggle-sound' }, { kind: 'toggle-scares' }]);
  });
});

// ------------------------------------------------ STATIC checks on controller.ts

/** STATIC: controller.ts text with comments removed. Source shape, not runtime behavior. */
function controllerSource(): string {
  // @ts-ignore import.meta may not type-check without node types
  const text: string = readFileSync(new URL('../controller.ts', import.meta.url), 'utf8');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** STATIC: text of a top-level function, from its signature to the first "\n}" line. */
function fnText(src: string, name: string): string {
  const m = new RegExp(`function ${name}\\([^)]*\\)[^{]*\\{[\\s\\S]*?\\n\\}`).exec(src);
  expect(m, `function ${name} in controller.ts`).not.toBeNull();
  return m?.[0] ?? '';
}

describe('STATIC checks on controller.ts text (source shape, not behavior)', () => {
  const src = controllerSource();

  it("currentCue returns mode 'library' for the practice screen and 'practice' for the title", () => {
    const body = fnText(src, 'currentCue');
    expect(body).toMatch(/screen === 'practice'\)\s*\{\s*return \{[^}]*mode: 'library'/);
    expect(body).toMatch(/screen === 'title'\)\s*return \{[^}]*mode: 'practice'/);
    // The room branch uses audioCueFor and carries no practice mode.
    expect(body).toMatch(/return audioCueFor\(screen === 'room' \? game : null, progress\.reducedScares\);/);
  });

  it('renderContent calls updateAudio, so every screen change updates the cue', () => {
    expect(fnText(src, 'renderContent')).toMatch(/updateAudio\(\);/);
  });

  it('opening Sound settings from the Practice More menu returns focus to practice-menu', () => {
    expect(src).toMatch(/openDialog\('sound', screen === 'practice' \? 'practice-menu' : 'soundset'\)/);
  });
});
