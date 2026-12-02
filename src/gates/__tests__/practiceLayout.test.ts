// Practice layout markers: header order, two-column regions, truth-table dialog, mode control, CSS text checks.
// Written, not run.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { PRACTICE_GATES, initialPractice, practiceReduce, shownOutput } from '../practice.js';
import type { PracticeState } from '../practice.js';
import { buildPracticeHtml, buildPracticeTruthBody } from '../view.js';

function page(ps: PracticeState, menuOpen = false): string {
  return buildPracticeHtml(ps, { reducedScares: false, soundOn: false, menuOpen });
}

function count(h: string, needle: string): number {
  return h.split(needle).length - 1;
}

function header(h: string): string {
  const m = /<header class="pg-practice-head">[\s\S]*?<\/header>/.exec(h);
  expect(m, 'header element').not.toBeNull();
  return m![0];
}

function region(h: string, cls: string): string {
  const start = h.indexOf(`<div class="${cls}">`);
  expect(start, `region ${cls}`).toBeGreaterThanOrEqual(0);
  return h.slice(start);
}

describe('practice header', () => {
  it('orders title, Sound, Enter the challenge, More inside the header', () => {
    const h = page(initialPractice());
    const head = header(h);
    const idx = [
      head.indexOf('Practice room'),
      head.indexOf('data-focus-key="practice-sound"'),
      head.indexOf('data-focus-key="practice-enter"'),
      head.indexOf('data-focus-key="practice-menu"'),
    ];
    for (const i of idx) expect(i).toBeGreaterThanOrEqual(0);
    expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    expect(head).toContain('Enter the challenge');
  });

  it('keeps Reduced scares, Sound settings and Back to title out of the closed header', () => {
    const closed = header(page(initialPractice()));
    expect(closed).not.toMatch(/Reduced scares/i);
    expect(closed).not.toMatch(/Sound settings/i);
    expect(closed).not.toContain('Back to title');
    expect(closed).not.toContain('role="menu"');

    const open = header(page(initialPractice(), true));
    expect(open).toContain('data-focus-key="pm-scares"');
    expect(open).toContain('data-focus-key="pm-soundset"');
    expect(open).toContain('data-focus-key="pm-back"');
  });
});

describe('practice two-column regions', () => {
  it('puts the scene in the scene column and the controls in the side column', () => {
    const ps = initialPractice();
    const h = page(ps);
    expect(h).toContain('<div class="pg-practice-body">');
    const scenecol = h.indexOf('<div class="pg-practice-scenecol">');
    const side = h.indexOf('<div class="pg-practice-side">');
    expect(scenecol).toBeGreaterThan(0);
    expect(side).toBeGreaterThan(scenecol);

    const sceneHtml = h.slice(scenecol, side);
    expect(sceneHtml).toContain('data-practice-scene');
    expect(h.slice(side)).not.toContain('data-practice-scene');

    const controls = h.slice(side);
    expect(count(controls, 'data-act="practice-gate"')).toBe(7);
    expect(count(controls, 'data-act="practice-toggle"')).toBe(2);
    expect(controls).toContain('data-act="practice-check"');
    expect(controls).toContain('data-practice-result');
    expect(controls).toContain('Lantern:');
    expect(sceneHtml).not.toContain('data-act="practice-gate"');
    expect(sceneHtml).not.toContain('data-act="practice-check"');
    expect(region(h, 'pg-practice-side')).toContain('practice-toggle');
  });
});

describe('practice truth table dialog', () => {
  it('has no inline table and offers a dialog trigger', () => {
    for (const gate of PRACTICE_GATES) {
      const h = page(initialPractice(gate));
      expect(h).not.toContain('<table');
      expect(h).toContain('data-act="practice-truth"');
      expect(h).toMatch(/data-act="practice-truth"[^>]*aria-haspopup="dialog"/);
    }
  });

  it('dialog body has 2^n rows and the reference note', () => {
    for (const gate of PRACTICE_GATES) {
      const ps = initialPractice(gate);
      const body = buildPracticeTruthBody(ps);
      const n = ps.inputs.length;
      expect(body).toContain('<table');
      expect(body).toContain('Reference table for this gate.');
      expect(count(body, '<tr')).toBe(2 ** n + 1); // body rows plus the header row
    }
    const three = practiceReduce(initialPractice('XOR'), { type: 'SET_GATE', gate: 'XOR', arity: 3 });
    expect(three.inputs.length).toBe(3);
    expect(count(buildPracticeTruthBody(three), '<tr')).toBe(9);
  });

  it('highlights the current row only when the output is shown', () => {
    const ps = initialPractice('AND');
    const predicted = practiceReduce(ps, { type: 'PREDICT', bit: 1 });
    const checked = practiceReduce(predicted, { type: 'CHECK' });
    const explore = practiceReduce(ps, { type: 'SET_EXPLORE', on: true });

    for (const s of [ps, predicted]) {
      expect(shownOutput(s)).toBeNull();
      const b = buildPracticeTruthBody(s);
      expect(b).not.toContain('pg-prow--current');
      expect(b).not.toContain('Current inputs');
    }
    for (const s of [checked, explore]) {
      expect(shownOutput(s)).not.toBeNull();
      const b = buildPracticeTruthBody(s);
      expect(count(b, 'pg-prow--current')).toBe(1);
      expect(b).toContain('Current inputs');
    }
  });
});

describe('practice mode control', () => {
  it('is a single explore button reflecting the mode', () => {
    const predict = page(initialPractice());
    expect(count(predict, 'data-act="practice-explore"')).toBe(1);
    expect(predict).toMatch(/data-act="practice-explore"[^>]*aria-pressed="false"/);
    expect(predict).toContain('Mode: Predict then check');
    expect(predict).not.toContain('Mode: Explore freely');

    const ex = page(practiceReduce(initialPractice(), { type: 'SET_EXPLORE', on: true }));
    expect(count(ex, 'data-act="practice-explore"')).toBe(1);
    expect(ex).toMatch(/data-act="practice-explore"[^>]*aria-pressed="true"/);
    expect(ex).toContain('Mode: Explore freely');
    expect(ex).not.toContain('Mode: Predict then check');
  });
});

describe('practice CSS text (static)', () => {
  const css: string = readFileSync(new URL('../../gates.css', import.meta.url), 'utf8');

  // The desktop block: the @media (min-width: 64rem) that contains the .pg-practice grid rule.
  const marker = css.indexOf('grid-template-rows: auto minmax(0, 1fr)');
  const mediaStart = css.lastIndexOf('@media (min-width: 64rem)', marker);
  const mediaEnd = css.indexOf('\n}\n', marker);
  const desktop = marker >= 0 && mediaStart >= 0 ? css.slice(mediaStart, mediaEnd) : '';

  function rule(scope: string, selector: string): string {
    const esc = selector.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&');
    const m = new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`).exec(scope);
    expect(m, `rule ${selector}`).not.toBeNull();
    return m![1] ?? '';
  }

  it('finds the desktop practice block', () => {
    expect(marker).toBeGreaterThan(0);
    expect(mediaStart).toBeGreaterThanOrEqual(0);
    expect(desktop).toContain('.pg-practice {');
  });

  it('uses minmax(0, ...) columns and rows in the desktop grid', () => {
    expect(rule(desktop, '.pg-practice')).toMatch(/grid-template-rows:\s*auto minmax\(0, 1fr\)/);
    expect(rule(desktop, '.pg-practice-body')).toMatch(/grid-template-columns:\s*minmax\(0,[^)]*\)\s+minmax\(18rem,/);
  });

  it('lets both columns shrink and the controls column scroll', () => {
    expect(rule(desktop, '.pg-practice-scenecol')).toMatch(/min-height:\s*0/);
    expect(rule(desktop, '.pg-practice-side')).toMatch(/min-height:\s*0/);
    const side = rule(desktop, '.pg-practice-side');
    expect(side).toMatch(/overflow-y:\s*auto/);
    expect(side).not.toMatch(/overflow(-y)?:\s*hidden/);
    expect(rule(desktop, '.pg-practice')).not.toMatch(/overflow(-y)?:\s*hidden/);
  });

  it('sets no practice min-height above 12rem', () => {
    const re = /(\.pg-(?:practice|prac|pmode|presult|pgate|pinfo|pexample)[^{]*)\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    let seen = 0;
    while ((m = re.exec(css)) !== null) {
      const mh = /min-height:\s*([\d.]+)(rem|px|vh|dvh)?/.exec(m[2] ?? '');
      if (!mh) continue;
      seen++;
      if (mh[2] === 'rem') expect(Number(mh[1]), (m[1] ?? '').trim()).toBeLessThanOrEqual(12);
      else expect(Number(mh[1]), (m[1] ?? '').trim()).toBe(0);
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('practice CSS fixes (static text)', () => {
  const css: string = (readFileSync(new URL('../../gates.css', import.meta.url), 'utf8') as string).replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const body = (selector: string): string => {
    const esc = selector.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&');
    const m = new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css);
    expect(m, `rule ${selector}`).not.toBeNull();
    return m![1] ?? '';
  };

  it('scopes Practice headings so global heading styles do not leak', () => {
    const m = /(?:^|\n)\s*\.pg-practice h1,\s*\.pg-practice h2,\s*\.pg-practice h3\s*\{([^}]*)\}/.exec(css);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/letter-spacing:\s*normal/);
    expect(m![1]).toMatch(/text-shadow:\s*none/);
    expect(m![1]).toMatch(/font-family:/);
    expect(m![1]).toMatch(/color:\s*var\(--pg-text\)/);
  });

  it('keeps UNTESTED inside the lantern body with a smaller nowrap label', () => {
    const r = body('.pg-plantern--untested .pg-plantern-label');
    expect(r).toMatch(/font-size:\s*0\.375rem/);
    expect(r).toMatch(/white-space:\s*nowrap/);
  });

  it('puts the right skeleton in the lower corner below the lantern', () => {
    const r = body('.pg-prac-skel-right');
    expect(r).toMatch(/bottom:\s*0;/);
    expect(r).toMatch(/height:\s*22%/);
  });

  it('desktop scene width rule outranks the base width rule', () => {
    expect(css).toContain('.pg-prac-wrap .pg-prac-scene {');
    expect(body('.pg-prac-wrap .pg-prac-scene')).toMatch(/min\(100cqw, calc\(100cqh \* 2\)\)/);
  });
});
