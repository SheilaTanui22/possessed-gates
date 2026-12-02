// src/gates/__tests__/practiceEntry.test.ts
// Task 12.7: title Practice/Challenge labels, the "enter" path shared by the title
// and the Practice room, and Practice never touching stored progress.
//
// There is no DOM harness for the controller (mountGates needs a real element tree,
// dialog and document), so the controller is NOT run here. Instead:
//   1. bindHandlers (which tolerates fake elements) is exercised with a tiny fake
//      element tree built from the real view HTML.
//   2. STATIC checks read controller.ts as text. They check source shape, not runtime
//      behavior, and are labelled "static" below.
//   3. A purity test runs practiceReduce + buildPracticeHtml on a deep-frozen
//      progress object next to a recording StorageLike. Practice code never receives
//      storage or progress-writing functions, so zero writes is the expected result.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { MSG } from '../content.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import type { CampaignProgress, StorageLike } from '../progress.js';
import { PRACTICE_GATES, initialPractice, practiceReduce } from '../practice.js';
import type { PracticeAction } from '../practice.js';
import { bindHandlers, buildPracticeHtml, buildTitleHtml } from '../view.js';
import type { UiEvent } from '../view.js';

// ------------------------------------------------------------ fake elements

interface FakeNode {
  attrs: Record<string, string>;
  handlers: Record<string, ((ev: unknown) => void)[]>;
  getAttribute(name: string): string | null;
  addEventListener(type: string, fn: (ev: unknown) => void): void;
}

/** Builds fake nodes for every element with data-act in `html`, and a root exposing them. */
function fakeTree(html: string): { root: HTMLElement; nodes: FakeNode[] } {
  const nodes: FakeNode[] = [];
  const tag = /<(\w+)([^>]*\sdata-act="[^"]*"[^>]*)>/g;
  for (let m = tag.exec(html); m !== null; m = tag.exec(html)) {
    const attrs: Record<string, string> = {};
    const attr = /([\w-]+)="([^"]*)"/g;
    for (let a = attr.exec(m[2] ?? ''); a !== null; a = attr.exec(m[2] ?? '')) {
      attrs[a[1] as string] = a[2] as string;
    }
    const node: FakeNode = {
      attrs,
      handlers: {},
      getAttribute: (name) => (name in attrs ? (attrs[name] as string) : null),
      addEventListener: (type, fn) => {
        (node.handlers[type] ??= []).push(fn);
      },
    };
    nodes.push(node);
  }
  const root = { querySelectorAll: () => nodes } as unknown as HTMLElement;
  return { root, nodes };
}

function clickAct(html: string, act: string): UiEvent[] {
  const { root, nodes } = fakeTree(html);
  const sent: UiEvent[] = [];
  bindHandlers(root, (e) => sent.push(e));
  const target = nodes.find((n) => n.attrs['data-act'] === act);
  expect(target, `an element with data-act="${act}"`).toBeDefined();
  for (const fn of target?.handlers['click'] ?? []) fn({ detail: 1 });
  return sent;
}

function buttonText(html: string, focusKey: string): string | null {
  const m = new RegExp(`data-focus-key="${focusKey}"[^>]*>([^<]*)</button>`).exec(html);
  return m === null ? null : (m[1] as string);
}

const RETURNING: CampaignProgress = {
  ...DEFAULT_PROGRESS,
  seenGates: [],
  unlocked: 4,
  lastLevel: 3,
};

// --------------------------------------------------------------- view tests

describe('title labels (view)', () => {
  it('fresh progress: Challenge: Start challenge and Practice: Learn the gates', () => {
    const html = buildTitleHtml({ progress: DEFAULT_PROGRESS });
    expect(buttonText(html, 'enter')).toBe('Challenge: Start challenge');
    expect(buttonText(html, 'enter')).toBe(MSG.enter);
    expect(buttonText(html, 'practice')).toBe('Practice: Learn the gates');
    expect(buttonText(html, 'practice')).toBe(MSG.practice);
  });

  it('returning progress: Challenge: Continue campaign', () => {
    const html = buildTitleHtml({ progress: RETURNING });
    expect(buttonText(html, 'enter')).toBe('Challenge: Continue campaign');
    expect(buttonText(html, 'enter')).toBe(MSG.continue);
    expect(buttonText(html, 'practice')).toBe('Practice: Learn the gates');
  });

  it('progress with only unlocked > 1 also reads Continue campaign', () => {
    const html = buildTitleHtml({ progress: { ...DEFAULT_PROGRESS, seenGates: [], unlocked: 2 } });
    expect(buttonText(html, 'enter')).toBe(MSG.continue);
  });

  it('the challenge button is present and enabled with no prerequisite (no Practice state, nothing seen)', () => {
    const fresh = { ...DEFAULT_PROGRESS, seenGates: [], introSeen: false };
    const html = buildTitleHtml({ progress: fresh });
    const m = /<button[^>]*data-act="enter"[^>]*>/.exec(html);
    expect(m).not.toBeNull();
    expect(m?.[0]).not.toMatch(/disabled/);
    // Both entries are separate sibling buttons with their own act.
    expect(html).toContain('data-act="open-practice"');
  });

  it('Practice view labels its challenge button "Enter the challenge" with data-act="enter"', () => {
    const html = buildPracticeHtml(initialPractice(), { reducedScares: false });
    expect(buttonText(html, 'practice-enter')).toBe('Enter the challenge');
    expect(buttonText(html, 'practice-enter')).toBe(MSG.enterChallenge);
    const m = /<button[^>]*data-focus-key="practice-enter"[^>]*>/.exec(html);
    expect(m?.[0]).toContain('data-act="enter"');
    expect(m?.[0]).not.toMatch(/disabled/);
  });
});

// -------------------------------------------- bindHandlers with fake elements

describe('enter events via bindHandlers (fake element tree)', () => {
  it('title Challenge button sends { kind: "enter" }', () => {
    expect(clickAct(buildTitleHtml({ progress: DEFAULT_PROGRESS }), 'enter')).toEqual([{ kind: 'enter' }]);
    expect(clickAct(buildTitleHtml({ progress: RETURNING }), 'enter')).toEqual([{ kind: 'enter' }]);
  });

  it('Practice "Enter the challenge" button sends the same { kind: "enter" }', () => {
    const html = buildPracticeHtml(initialPractice(), { reducedScares: false });
    expect(clickAct(html, 'enter')).toEqual([{ kind: 'enter' }]);
  });

  it('title Practice button sends open-practice, not enter', () => {
    expect(clickAct(buildTitleHtml({ progress: DEFAULT_PROGRESS }), 'open-practice')).toEqual([
      { kind: 'open-practice' },
    ]);
  });
});

// ------------------------------------------------ STATIC checks on source text

/** STATIC: source text of controller.ts, with comments removed. Not runtime behavior. */
function controllerSource(): string {
  // @ts-ignore import.meta may not type-check without node types
  const text: string = readFileSync(new URL('../controller.ts', import.meta.url), 'utf8');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** STATIC: the text between the braces of top-level `function name(...) ... {`. */
function bodyOf(src: string, name: string): string {
  const head = new RegExp(`function ${name}\\([^)]*\\)[^{]*?:\\s*void\\s*\\{`).exec(src);
  expect(head, `function ${name} found in controller.ts`).not.toBeNull();
  const start = (head?.index ?? 0) + (head?.[0].length ?? 0);
  let depth = 1;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i);
  }
  throw new Error(`unbalanced braces in ${name}`);
}

const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

describe('STATIC checks on controller.ts text (source shape, not behavior)', () => {
  const src = controllerSource();

  it("sendTitle and sendPractice 'enter' cases each call continueCampaign() and return", () => {
    for (const fn of ['sendTitle', 'sendPractice']) {
      expect(bodyOf(src, fn)).toMatch(/case 'enter':\s*continueCampaign\(\);\s*return;/);
    }
  });

  it('continueCampaign body is exactly the startLevel(clamped lastLevel) call', () => {
    expect(squash(bodyOf(src, 'continueCampaign'))).toBe(
      'startLevel(Math.max(1, Math.min(progress.lastLevel, progress.unlocked)));',
    );
  });

  it('sendPractice, openPractice, leavePractice and applyPractice contain no progress writes', () => {
    const forbidden = [
      /\bsave\(/,
      /\brecordWin\b/,
      /\bsetLastLevel\b/,
      /\bsetSound\b/,
      /\bsetReducedScares\b/,
      /\bsaveProgress\b/,
    ];
    for (const fn of ['sendPractice', 'openPractice', 'leavePractice', 'applyPractice']) {
      const body = bodyOf(src, fn);
      for (const re of forbidden) expect(body, `${fn} must not match ${re}`).not.toMatch(re);
    }
  });

  it('title and practice both reach startLevel only through continueCampaign', () => {
    expect(bodyOf(src, 'sendPractice')).not.toMatch(/startLevel/);
    expect(bodyOf(src, 'sendTitle')).not.toMatch(/startLevel/);
  });
});

// ----------------------------------------------------- Progress stays unchanged

function deepFreeze<T>(o: T): T {
  if (o !== null && typeof o === 'object') {
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

/** Small seeded generator so the sequence is reproducible. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomAction(r: () => number): PracticeAction {
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T;
  switch (Math.floor(r() * 5)) {
    case 0:
      return r() < 0.3
        ? { type: 'SET_GATE', gate: pick(PRACTICE_GATES), arity: pick([2, 3] as const) }
        : { type: 'SET_GATE', gate: pick(PRACTICE_GATES) };
    case 1:
      return { type: 'TOGGLE', index: Math.floor(r() * 4) };
    case 2:
      return { type: 'PREDICT', bit: r() < 0.5 ? 0 : 1 };
    case 3:
      return { type: 'CHECK' };
    default:
      return { type: 'SET_EXPLORE', on: r() < 0.5 };
  }
}

describe('Practice leaves stored progress unchanged', () => {
  it('a long random practice sequence does not change a deep-frozen progress or write to storage', () => {
    // Practice code is never given storage or progress: practiceReduce takes only the
    // practice state, and buildPracticeHtml takes the practice state and a reducedScares
    // flag. The recorder below is therefore a sanity check that the objects stay
    // untouched, not proof about the controller.
    const progress = deepFreeze<CampaignProgress>({
      unlocked: 4,
      lastLevel: 3,
      reducedScares: true,
      introSeen: true,
      seenGates: ['AND', 'OR'],
      soundOn: true,
      volume: 0.25,
    });
    const before = JSON.stringify(progress);
    const writes: string[] = [];
    const storage: StorageLike = {
      getItem: () => before,
      setItem: (k, v) => {
        writes.push(`${k}=${v}`);
      },
    };
    expect(storage.getItem('x')).toBe(before);

    const r = lcg(12345);
    let ps = initialPractice();
    for (let i = 0; i < 2000; i++) {
      ps = practiceReduce(ps, randomAction(r));
      const html = buildPracticeHtml(ps, { reducedScares: progress.reducedScares });
      expect(html).toContain('data-region="practice"');
    }

    expect(writes).toEqual([]);
    expect(JSON.stringify(progress)).toBe(before);
    expect(Object.isFrozen(progress)).toBe(true);
  });
});
