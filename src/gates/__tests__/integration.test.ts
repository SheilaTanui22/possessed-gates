// src/gates/__tests__/integration.test.ts
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { renderSplash } from '../../render/screens/splash.js';
import type { AppEvent } from '../../state/flow.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import { buildTitleHtml } from '../view.js';

function fakeEl(): HTMLElement {
  return {
    innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => [],
  } as unknown as HTMLElement;
}

const noop = () => undefined;

type Listener = () => void;

interface CapturingEl {
  el: HTMLElement;
  selectors: string[];
  listeners: Record<string, { type: string; fn: Listener }[]>;
}

/** Fake whose querySelector returns a capturing stub only for the two entry buttons. */
function capturingEl(): CapturingEl {
  const selectors: string[] = [];
  const listeners: Record<string, { type: string; fn: Listener }[]> = {};
  const el = {
    innerHTML: '',
    querySelector: (sel: string) => {
      selectors.push(sel);
      if (sel !== '#enter-gates' && sel !== '#enter-workshop') return null;
      return {
        addEventListener: (type: string, fn: Listener) => {
          const list = listeners[sel] ?? [];
          list.push({ type, fn });
          listeners[sel] = list;
        },
      };
    },
    querySelectorAll: () => [],
  } as unknown as HTMLElement;
  return { el, selectors, listeners };
}

describe('splash entry button', () => {
  it('still renders with the original four arguments and no gates button', () => {
    const el = fakeEl();
    renderSplash(el, 'challenge', 'easy', noop);
    expect(el.innerHTML).not.toContain('id="enter-gates"');
    expect(el.innerHTML).not.toContain('Possessed Gates');
    expect(el.innerHTML).toContain('Enter the workshop');
    expect(el.innerHTML).toContain('id="enter-workshop"');
  });

  it('renders the gates button when a fifth argument is given, keeping the original controls', () => {
    const el = fakeEl();
    renderSplash(el, 'challenge', 'easy', noop, noop);
    expect(el.innerHTML).toContain('id="enter-gates"');
    expect(el.innerHTML).toContain('Possessed Gates');
    expect(el.innerHTML).toContain('Enter the workshop');
    expect(el.innerHTML).toContain('data-mode="challenge"');
    expect(el.innerHTML).toContain('data-mode="learning"');
    expect(el.innerHTML).toContain('data-difficulty="easy"');
    expect(el.innerHTML).toContain('data-difficulty="hard"');
  });

  it('calls the gates callback exactly once when its click listener fires', () => {
    const cap = capturingEl();
    let opened = 0;
    renderSplash(cap.el, 'challenge', 'easy', noop, () => {
      opened += 1;
    });
    expect(cap.selectors).toContain('#enter-gates');
    const gates = cap.listeners['#enter-gates'] ?? [];
    expect(gates.length).toBe(1);
    expect(gates[0]?.type).toBe('click');
    expect(opened).toBe(0);
    gates[0]?.fn();
    expect(opened).toBe(1);
  });

  it('dispatches ENTER_WORKSHOP exactly once from the original workshop listener', () => {
    const cap = capturingEl();
    const events: AppEvent[] = [];
    renderSplash(cap.el, 'challenge', 'easy', (e) => events.push(e), noop);
    const workshop = cap.listeners['#enter-workshop'] ?? [];
    expect(workshop.length).toBe(1);
    expect(workshop[0]?.type).toBe('click');
    expect(events.length).toBe(0);
    workshop[0]?.fn();
    expect(events).toEqual([{ type: 'ENTER_WORKSHOP' }]);
  });

  it('does not open the gates when the workshop listener fires', () => {
    const cap = capturingEl();
    let opened = 0;
    renderSplash(cap.el, 'learning', 'hard', noop, () => {
      opened += 1;
    });
    cap.listeners['#enter-workshop']?.[0]?.fn();
    expect(opened).toBe(0);
  });
});

// Structural integration check: reads source text, does not execute app.ts or the browser page.
describe('structural wiring (source text)', () => {
  it('index.html links gates.css', () => {
    const indexHtml: string = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
    expect(indexHtml).toContain('href="/src/gates.css"');
    expect(indexHtml).toContain('rel="stylesheet"');
  });

  it('structural source check: app.ts boots into the gates view', () => {
    const appTs: string = readFileSync(new URL('../../render/app.ts', import.meta.url), 'utf8');
    expect(appTs).toContain("if (view === 'gates') return;");
    expect(appTs).toContain("let view: 'workshop' | 'gates' = 'gates';");
    expect(appTs).toMatch(/export function initApp\(\): void \{\s*if \(view === 'gates'\) openGates\(\);/);
    expect(appTs).toContain('mountGates(app');
    expect(appTs).toContain('openGates');
  });
});

describe('title screen content', () => {
  const html = buildTitleHtml({ progress: DEFAULT_PROGRESS });

  it('has no workshop wording', () => {
    expect(html).not.toContain('Electrical Workshop');
    expect(html).not.toContain('Enter the workshop');
  });

  it('shows the game name, how to play and the level picker', () => {
    expect(html).toContain('Possessed Gates');
    expect(html).toContain('How to play');
    expect(html).toContain('Choose a level');
  });
});

describe('start screen structure', () => {
  function render(withGates: boolean): string {
    const el = fakeEl();
    if (withGates) renderSplash(el, 'challenge', 'easy', noop, noop);
    else renderSplash(el, 'challenge', 'easy', noop);
    return el.innerHTML;
  }

  it('has no placeholder text with or without the gates callback', () => {
    expect(render(false).toLowerCase()).not.toContain('placeholder');
    expect(render(true).toLowerCase()).not.toContain('placeholder');
  });

  it('labels the two experience sections', () => {
    const html = render(true);
    const gatesAt = html.indexOf('hb-exp--gates');
    const workshopAt = html.indexOf('hb-exp--workshop');
    expect(gatesAt).toBeGreaterThan(-1);
    expect(workshopAt).toBeGreaterThan(gatesAt);
    expect(html.slice(gatesAt, workshopAt)).toContain('Possessed Gates \u2014 logic mysteries');
    expect(html.slice(workshopAt)).toContain('Electrical Workshop \u2014 circuit troubleshooting');
  });

  it('keeps mode and difficulty buttons in the workshop section only', () => {
    const html = render(true);
    const workshopAt = html.indexOf('Electrical Workshop \u2014 circuit troubleshooting');
    const gatesSection = html.slice(html.indexOf('hb-exp--gates'), html.indexOf('hb-exp--workshop'));
    expect(workshopAt).toBeGreaterThan(-1);
    expect(html.indexOf('class="mode-btn')).toBeGreaterThan(workshopAt);
    expect(html.indexOf('class="difficulty-btn')).toBeGreaterThan(workshopAt);
    expect(gatesSection).not.toContain('mode-btn');
    expect(gatesSection).not.toContain('difficulty-btn');
    expect(gatesSection).not.toContain('enter-workshop');
  });
});

describe('start.css', () => {
  it('index.html links start.css', () => {
    const indexHtml: string = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
    expect(indexHtml).toContain('href="/src/start.css"');
  });

  it('scopes every selector under .hb-start with rem fonts and no overflow hidden', () => {
    const raw: string = readFileSync(new URL('../../start.css', import.meta.url), 'utf8');
    const css = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '');
    const selectors: string[] = [];
    for (const m of css.matchAll(/([^{}]+)\{/g)) {
      for (const part of (m[1] ?? '').split(',')) {
        const s = part.trim();
        if (s) selectors.push(s);
      }
    }
    expect(selectors.length).toBeGreaterThan(0);
    for (const s of selectors) expect(s.startsWith('.hb-start')).toBe(true);
    expect(css).not.toMatch(/font-size\s*:[^;]*px/);
    expect(css).not.toMatch(/overflow[a-z-]*\s*:\s*hidden/);
  });
});
