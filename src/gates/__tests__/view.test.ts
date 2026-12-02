// src/gates/__tests__/view.test.ts
import { describe, it, expect } from 'vitest';
import { canRevealClue, newRound, reduce } from '../game.js';
import type { GateAction, GateState } from '../game.js';
import {
  MENU_ITEMS,
  bindHandlers,
  buildEvidenceBody,
  buildGateIntroBody,
  buildHowToBody,
  buildHtml,
  buildLevelsBody,
  buildRulesBody,
  buildSoundBody,
  buildTitleHtml,
  buildTruthTableBody,
  renderGates,
} from '../view.js';
import type { UiEvent, ViewState } from '../view.js';
import { renderScene } from '../scene.js';
import { atmosphereFor, ZERO_CANDLE_MESSAGE } from '../atmosphere.js';
import { shouldConfirmExit, liveMessageChanged, nextMenuIndex } from '../controller.js';
import { GATE_IDS, evaluate } from '../logic.js';
import type { GateId } from '../logic.js';
import { LEVELS, getLevel } from '../levels.js';
import { GATE_INFO, TITLE_SUBTITLE } from '../content.js';
import { AMBIGUOUS_SUBMIT, ZERO_CANDLE_CLUE_HINT } from '../evidence.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import type { CampaignProgress } from '../progress.js';

function rngFor(level: number, id: GateId): number {
  const lv = getLevel(level);
  const idx = lv.candidates.indexOf(id);
  if (idx < 0) throw new Error(`${id} is not a candidate of level ${level}`);
  return (idx + 0.5) / lv.candidates.length;
}

function play(level: number, rngValue: number, ...actions: GateAction[]): GateState {
  return actions.reduce<GateState>((s, a) => reduce(s, a), newRound(level, () => rngValue));
}

function playAs(level: number, id: GateId, ...actions: GateAction[]): GateState {
  return play(level, rngFor(level, id), ...actions);
}

const T0: GateAction = { type: 'TOGGLE', index: 0 };
const T1: GateAction = { type: 'TOGGLE', index: 1 };
const TEST: GateAction = { type: 'TEST' };
const CONFIRM: GateAction = { type: 'CONFIRM_REPEAT' };
const select = (behavior: GateId): GateAction => ({ type: 'SELECT', behavior });
const DIAGNOSE: GateAction = { type: 'DIAGNOSE' };

// Level 1 spends every candle on 00, 10, 11.
const SPEND_ALL: GateAction[] = [TEST, T0, TEST, T1, TEST];

// Level 1, hidden AND: three tests at 00 leave AND and OR matching with zero candles.
const AMBIGUOUS_ZERO: GateAction[] = [TEST, TEST, CONFIRM, TEST, CONFIRM];

/** The level's verification sequence as actions: it identifies exactly one rule. */
function identifyingActions(level: number): GateAction[] {
  const keys = getLevel(level).verification.length;
  return keys === 2 ? [TEST, T0, TEST] : [TEST, T0, TEST, T1, TEST];
}

/** A round won through uniquely identifying evidence. */
function identified(level: number, id: GateId): GateState {
  return playAs(level, id, ...identifyingActions(level), select(id), DIAGNOSE);
}

function progress(over: Partial<CampaignProgress> = {}): CampaignProgress {
  return { ...DEFAULT_PROGRESS, seenGates: [], ...over };
}

function vs(game: GateState, over: Partial<ViewState> = {}): ViewState {
  return {
    game,
    progress: progress(),
    menuOpen: false,
    confirmingExit: false,
    animate: false,
    ...over,
  };
}

function html(game: GateState, over: Partial<ViewState> = {}): string {
  return buildHtml(vs(game, over));
}

function fakeEl(): HTMLElement {
  return {
    innerHTML: '',
    querySelector: () => null,
    querySelectorAll: () => [],
  } as unknown as HTMLElement;
}

function firstMatch(re: RegExp, source: string): string {
  const m = re.exec(source);
  if (m === null) throw new Error(`no match for ${String(re)}`);
  return m[0];
}

function buttonTag(source: string, act: string): string {
  return firstMatch(new RegExp(`<button[^>]*data-act="${act}"[^>]*>`), source);
}

function toggleTag(source: string, index: number): string {
  return firstMatch(
    new RegExp(`<button[^>]*data-act="toggle"[^>]*data-index="${index}"[^>]*>`),
    source,
  );
}

function radioTag(source: string, id: GateId): string {
  return firstMatch(new RegExp(`<input type="radio"[^>]*value="${id}"[^>]*>`), source);
}

function cardOf(source: string, id: GateId): string {
  const cards = source.match(/<div class="pg-card"[^>]*>[\s\S]*?<\/details><\/div>/g) ?? [];
  const found = cards.find((c) => c.includes(`value="${id}"`));
  if (found === undefined) throw new Error(`no card for ${id}`);
  return found;
}

function count(source: string, needle: string): number {
  return source.split(needle).length - 1;
}

/** Removes every <section>/<div> element carrying data-allow-labels. Such regions are never nested. */
function stripAllowed(source: string): string {
  let out = source;
  for (;;) {
    const open = /<(section|div)\b[^>]*\bdata-allow-labels\b[^>]*>/.exec(out);
    if (open === null) return out;
    const tag = open[1] ?? '';
    const start = open.index;
    const scan = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
    scan.lastIndex = start + open[0].length;
    let depth = 1;
    let end = -1;
    for (;;) {
      const m = scan.exec(out);
      if (m === null) break;
      if (m[1] === '/') depth -= 1;
      else depth += 1;
      if (depth === 0) {
        end = m.index + m[0].length;
        break;
      }
    }
    if (end < 0) throw new Error('unclosed data-allow-labels region');
    out = out.slice(0, start) + out.slice(end);
  }
}

describe('header', () => {
  it('shows the level, candles with three icons, and guesses', () => {
    const h = html(play(1, 0));
    expect(h).toContain('Level 1 of 7 · First haunting</h1>');
    expect(h).toContain('data-focus-key="title"');
    expect(h).toContain('aria-label="Candles: 3 of 3"');
    expect(h).toContain('Candles: 3 of 3</span>');
    expect(count(h, 'pg-flame-icon--lit')).toBe(3);
    expect(count(h, 'pg-flame-icon--out')).toBe(0);
    expect(h).toContain('Guesses left: 2 of 2');
    const after = html(play(1, 0, TEST));
    expect(after).toContain('Candles: 2 of 3');
    expect(count(after, 'pg-flame-icon--lit')).toBe(2);
    expect(count(after, 'pg-flame-icon--out')).toBe(1);
  });

  it('names the current level title', () => {
    expect(html(play(4, 0))).toContain('Level 4 of 7 · The twins');
  });

  it('has no tagline paragraph in the room', () => {
    expect(html(play(1, 0))).not.toContain('pg-tagline');
  });
});

describe('switches', () => {
  it('renders one switch per input of the level', () => {
    expect(count(html(play(1, 0)), 'data-act="toggle"')).toBe(2);
    expect(count(html(play(2, 0)), 'data-act="toggle"')).toBe(1);
    expect(count(html(play(5, 0)), 'data-act="toggle"')).toBe(3);
  });

  it('shows Switch C only in three-input levels', () => {
    expect(html(play(5, 0))).toContain('aria-label="Switch C"');
    expect(html(play(1, 0))).not.toContain('Switch C');
    expect(html(play(2, 0))).not.toContain('Switch B');
  });

  it('shows aria-pressed false and OFF · 0 at the start', () => {
    const h = html(play(1, 0));
    for (const [i, letter] of [[0, 'A'], [1, 'B']] as const) {
      const tag = toggleTag(h, i);
      expect(tag).toContain('aria-pressed="false"');
      expect(tag).toContain(`aria-label="Switch ${letter}"`);
      expect(tag).toContain(`data-focus-key="sw-${letter.toLowerCase()}"`);
      expect(h).toContain(`${letter}: OFF · 0`);
    }
  });

  it('shows aria-pressed true and ON · 1 after TOGGLE', () => {
    const h = html(play(1, 0, T0));
    expect(toggleTag(h, 0)).toContain('aria-pressed="true"');
    expect(h).toContain('A: ON · 1');
    expect(toggleTag(h, 1)).toContain('aria-pressed="false"');
    expect(h).toContain('B: OFF · 0');
  });
});

describe('lantern output', () => {
  it('shows Untested., a result after a test, and Untested. again after a toggle', () => {
    expect(html(play(1, 0))).toContain('Lantern: Untested.');
    const tested = html(play(1, 0, TEST));
    expect(tested).toContain('Lantern: OFF · 0');
    expect(tested).not.toContain('Untested.');
    const afterToggle = html(play(1, 0, TEST, T0));
    expect(afterToggle).toContain('Lantern: Untested.');
    expect(afterToggle).not.toContain('Lantern: OFF · 0');
  });

  it('shows ON · 1 for a lit result', () => {
    expect(html(playAs(1, 'STUCK_ON', TEST))).toContain('Lantern: ON · 1');
  });
});

describe('Test button and candles', () => {
  it('is enabled while candles remain', () => {
    expect(buttonTag(html(play(1, 0)), 'test')).not.toContain('disabled');
    expect(buttonTag(html(play(1, 0, TEST)), 'test')).not.toContain('disabled');
  });

  it('is disabled at zero candles with the exact message', () => {
    const h = html(play(1, 0, ...SPEND_ALL));
    expect(buttonTag(h, 'test')).toContain(' disabled');
    expect(h).toContain(`<p class="pg-warning" data-no-candles>${ZERO_CANDLE_MESSAGE}</p>`);
    expect(h).toContain('Candles: 0 of 3');
    expect(count(h, 'pg-flame-icon--out')).toBe(3);
  });

  it('does not show the zero-candle message while candles remain', () => {
    expect(html(play(1, 0, TEST))).not.toContain(ZERO_CANDLE_MESSAGE);
  });

  it('keeps diagnosis radios and the Identify button usable at zero candles', () => {
    const none = play(1, 0, ...SPEND_ALL);
    const h0 = html(none);
    for (const b of ['AND', 'OR', 'STUCK_ON'] as const) {
      expect(radioTag(h0, b)).not.toContain('disabled');
    }
    expect(buttonTag(h0, 'diagnose')).toContain(' disabled');
    const h1 = html(reduce(none, select('AND')));
    expect(radioTag(h1, 'AND')).toContain(' checked');
    expect(buttonTag(h1, 'diagnose')).not.toContain('disabled');
  });
});

describe('repeat-test warning', () => {
  it('is absent before and after one test', () => {
    const h = html(play(1, 0, TEST));
    expect(h).not.toContain('Already tested.');
    expect(h).not.toContain('Test again — spend 1 candle');
  });

  it('appears after testing the same inputs twice and disappears after cancel', () => {
    const pending = html(play(1, 0, TEST, TEST));
    expect(pending).toContain('Already tested.');
    expect(pending).toContain('Test again — spend 1 candle');
    expect(pending).toContain('Candles: 2 of 3');
    expect(buttonTag(pending, 'test')).toContain(' disabled');
    const cancelled = html(play(1, 0, TEST, TEST, { type: 'CANCEL_REPEAT' }));
    expect(cancelled).not.toContain('Already tested.');
    expect(cancelled).not.toContain('Test again — spend 1 candle');
  });
});

describe('hypotheses', () => {
  it('disables Identify until a hypothesis is selected', () => {
    expect(buttonTag(html(play(1, 0)), 'diagnose')).toContain(' disabled');
    expect(buttonTag(html(play(1, 0, select('OR'))), 'diagnose')).not.toContain('disabled');
  });

  it('renders exactly the level candidates as cards', () => {
    const l1 = html(play(1, 0));
    expect(count(l1, '<div class="pg-card"')).toBe(3);
    expect(l1).toContain('<div class="pg-cards">');
    const l2 = html(play(2, 0));
    expect(count(l2, '<div class="pg-card"')).toBe(3);
    for (const id of ['BUFFER', 'NOT', 'STUCK_OFF'] as const) expect(l2).toContain(`value="${id}"`);
    expect(l2).not.toContain('value="AND"');
    const l7 = html(play(7, 0));
    expect(count(l7, '<div class="pg-card"')).toBe(6);
    expect(l7).toContain('pg-cards pg-cards--many');
    expect(html(play(3, 0))).not.toContain('pg-cards--many');
  });

  it('shows the heading, note and a visually hidden legend', () => {
    const h = html(play(1, 0));
    expect(h).toContain('<h2>Identify the hidden rule.</h2>');
    expect(h).toContain('Each card is a prediction about the same hidden mechanism.');
    expect(h).toContain('<legend class="pg-sr">Candidate rules for this level</legend>');
  });

  it('wraps every radio in a label card', () => {
    const h = html(play(1, 0));
    expect(h.match(/<label class="pg-card-main"[^>]*>\s*<input type="radio"/g)?.length).toBe(3);
    expect(count(h, '</label>')).toBe(3);
  });

  it('puts a Why? details toggle on every card, outside the radio label', () => {
    const h = html(play(1, 0));
    expect(count(h, '<details class="pg-card-more">')).toBe(3);
    for (const b of ['AND', 'OR', 'STUCK_ON'] as const) {
      const card = cardOf(h, b);
      expect(card.indexOf('<details')).toBeGreaterThan(card.indexOf('</label>'));
      expect(card).toContain('<summary>Why?</summary>');
    }
  });

  it('adds the kind note for fault and comparison candidates inside Why?', () => {
    const h = html(play(2, 0));
    const card = cardOf(h, 'STUCK_OFF');
    expect(card.slice(card.indexOf('<details'))).toContain('Fault behavior, not a standard logic gate.');
  });

  it('shows the full contradiction sentence inside the details of a ruled-out card only', () => {
    const h = html(playAs(1, 'STUCK_ON', TEST));
    const ruled = cardOf(h, 'AND');
    expect(ruled.slice(ruled.indexOf('<details'))).toContain(
      'AND predicts OFF for this input (A=0, B=0), but your test recorded ON.',
    );
    expect(cardOf(h, 'STUCK_ON')).not.toContain('pg-card-why');
  });

  it('formats the contradicting row for the arity', () => {
    const h2 = html(playAs(1, 'STUCK_ON', TEST));
    const label = cardOf(h2, 'AND');
    expect(label.slice(0, label.indexOf('</label>'))).toContain('✕ Ruled out by A=0, B=0 (lit)');
    expect(cardOf(h2, 'STUCK_ON')).toContain('✓ Matches tests so far');
    const h1 = html(playAs(2, 'STUCK_OFF', T0, TEST));
    const buffer = cardOf(h1, 'BUFFER');
    expect(buffer).toContain('✕ Ruled out by A=1 (dark)');
    expect(buffer).not.toContain('B=');
    const h3 = html(playAs(5, 'NAND', T0, TEST));
    expect(h3).toContain('A=1, B=0, C=0');
  });

  it('marks a rejected card with Already guessed — not it', () => {
    const h = html(playAs(1, 'STUCK_ON', TEST, select('AND'), DIAGNOSE));
    expect(cardOf(h, 'AND')).toContain('Already guessed — not it');
    expect(cardOf(h, 'AND')).toContain('data-rejected="true"');
  });

  it('says Matches tests so far on every card before any test', () => {
    const h = html(play(1, 0.5));
    expect(count(h, 'Matches tests so far')).toBe(3);
    expect(h).not.toContain('Still possible');
    expect(h).not.toContain('Ruled out');
  });

  it('disables the rejected guess after a wrong diagnosis and keeps the room', () => {
    const g = playAs(1, 'STUCK_ON', TEST, select('AND'), DIAGNOSE);
    expect(g.status).toBe('active');
    const h = html(g);
    expect(radioTag(h, 'AND')).toContain(' disabled');
    expect(radioTag(h, 'OR')).not.toContain('disabled');
    expect(h).toContain('Guesses left: 1 of 2');
    expect(h).toContain('data-region="scene"');
    expect(h).toContain('data-region="switches"');
    expect(h).not.toContain('data-region="result"');
  });
});

describe('feedback', () => {
  it('labels wrong-guess feedback as diagnosis feedback', () => {
    const h = html(playAs(1, 'STUCK_ON', TEST, select('AND'), DIAGNOSE));
    expect(h).toContain('<strong>Diagnosis feedback:</strong>');
    const region = firstMatch(/<div class="pg-feedback"[\s\S]*?<\/div>/, h);
    expect(region).toContain('data-allow-labels');
  });

  it('shows no diagnosis feedback after a plain test', () => {
    const h = html(play(1, 0, TEST));
    expect(h).not.toContain('Diagnosis feedback:');
    expect(h).toContain('data-region="feedback"');
  });
});

describe('result screens', () => {
  it('explains a unique-evidence win from the recorded rows', () => {
    const g = play(1, 0, TEST, T0, TEST, select('AND'), DIAGNOSE);
    expect(g.status).toBe('won');
    const h = html(g);
    expect(h).toContain('data-region="result"');
    expect(h).toContain('Rule identified');
    expect(h).toContain('Row A=1, B=0 left the lantern off');
    expect(h).toContain('Row A=0, B=0 left the lantern off');
    expect(h).not.toContain('had not ruled out every alternative');
  });

  it('treats an ambiguous submission as feedback, not a win or a loss', () => {
    for (const evidence of [[], [TEST]] as GateAction[][]) {
      const g = playAs(1, 'AND', ...evidence, select('OR'), DIAGNOSE);
      expect(g.status).toBe('active');
      const h = html(g);
      expect(h).toContain(
        `<p class="pg-feedback-ambiguous"><strong>Diagnosis feedback:</strong> ${AMBIGUOUS_SUBMIT}</p>`,
      );
      expect(h).toContain('Guesses left: 2 of 2');
      expect(h).not.toContain('data-region="result"');
      expect(h).not.toContain('(hidden rule)');
      expect(radioTag(h, 'OR')).not.toContain('disabled');
      expect(radioTag(h, 'OR')).toContain(' checked');
    }
  });

  it('shows the explanation and no ambiguity sentence on a unique-evidence win', () => {
    const h = html(identified(1, 'AND'));
    expect(h).not.toContain(AMBIGUOUS_SUBMIT);
    expect(h).toContain('Rule identified');
    expect(h).not.toContain('Solved with guidance');
    expect(h).not.toContain('You used provided clues');
  });

  it('keeps diagnostic output for the last tested inputs on the won screen', () => {
    const h = html(identified(1, 'AND'));
    expect(h).toContain('Diagnostic output for A=1, B=0: Lantern OFF · 0');
  });

  it('shows Next level, Replay, truth table and Back to title on a win below level 7', () => {
    const g = identified(1, 'AND');
    const h = html(g);
    expect(buttonTag(h, 'next-level')).toContain('data-focus-key="next-level"');
    expect(buttonTag(h, 'next-level')).toContain('class="pg-btn pg-btn-primary pg-btn-next"');
    expect(h.indexOf('data-act="next-level"')).toBeLessThan(h.indexOf('data-act="replay"'));
    expect(h.indexOf('data-act="replay"')).toBeLessThan(h.indexOf('data-act="open-truth"'));
    expect(h.indexOf('data-act="open-truth"')).toBeLessThan(h.indexOf('data-act="back"'));
    expect(h).toContain('>Next level</button>');
    expect(h).toContain('data-act="replay"');
    expect(h).toContain('>Replay level</button>');
    expect(h).toContain('data-act="open-truth"');
    expect(h).toContain('>Back to title</button>');
    expect(h).not.toContain('data-act="retry"');
    expect(h).not.toContain('Campaign complete.');
  });

  it('shows Campaign complete. instead of Next level at level 7', () => {
    const g = identified(7, 'XOR');
    expect(g.status).toBe('won');
    const h = html(g);
    expect(h).toContain('Campaign complete.');
    expect(h).not.toContain('data-act="next-level"');
    expect(h).toContain('data-act="replay"');
    expect(h).toContain('data-act="back"');
  });

  it('shows Retry level and no Next level on a loss', () => {
    const g = playAs(1, 'STUCK_ON', TEST, select('AND'), DIAGNOSE, select('OR'), DIAGNOSE);
    expect(g.status).toBe('lost');
    const h = html(g);
    expect(h).toContain('Rule not found');
    expect(buttonTag(h, 'retry')).toContain('pg-btn-primary');
    expect(buttonTag(h, 'retry')).toContain('data-focus-key="retry"');
    expect(h).not.toContain('data-act="next-level"');
    expect(h).not.toContain('data-act="replay"');
    expect(h).toContain('data-act="back"');
    expect(h).not.toContain('(hidden rule)');
    expect(buttonTag(h, 'open-truth')).toContain('aria-haspopup="dialog"');
    expect(h).toContain('Guesses left: 0 of 2');
  });

  it('adds Choose level after Replay on wins and Choose level plus Guide after Retry on a loss', () => {
    const idx = (h: string, key: string) => h.indexOf(`data-focus-key="${key}"`);
    const tag = (h: string, key: string) => firstMatch(new RegExp(`<button[^>]*data-focus-key="${key}"[^>]*>`), h);
    for (const lvl of [1, 7]) {
      const h = html(identified(lvl, lvl === 1 ? 'AND' : 'XOR'));
      expect(tag(h, 'res-levels')).toContain('data-act="open-levels"');
      expect(tag(h, 'res-levels')).toContain('aria-haspopup="dialog"');
      expect(h).toContain('>Choose level</button>');
      expect(idx(h, 'replay')).toBeLessThan(idx(h, 'res-levels'));
      expect(idx(h, 'res-levels')).toBeLessThan(idx(h, 'truth'));
      expect(h).not.toContain('data-focus-key="res-guide"');
      expect(h).not.toContain('Previous level');
    }
    const lost = html(playAs(1, 'STUCK_ON', TEST, select('AND'), DIAGNOSE, select('OR'), DIAGNOSE));
    expect(idx(lost, 'retry')).toBeLessThan(idx(lost, 'res-levels'));
    expect(idx(lost, 'res-levels')).toBeLessThan(idx(lost, 'res-guide'));
    expect(idx(lost, 'res-guide')).toBeLessThan(idx(lost, 'truth'));
    expect(tag(lost, 'res-guide')).toContain('data-act="open-guide"');
    expect(tag(lost, 'res-guide')).toContain('aria-haspopup="dialog"');
    expect(lost).not.toContain('Previous level');
  });
});

describe('exit confirmation', () => {
  it('shows the panel only when confirmingExit is true', () => {
    const g = play(1, 0, TEST);
    const on = html(g, { confirmingExit: true });
    expect(on).toContain('data-region="exit-confirm"');
    expect(on).toContain('Leave this puzzle? Your current tests and guesses will be reset.');
    expect(on).toContain('>Stay here</button>');
    expect(on).toContain('>Leave puzzle</button>');
    expect(html(g)).not.toContain('data-region="exit-confirm"');
  });
});

describe('dialog bodies', () => {
  it('buildHowToBody has the three exact steps and the facts', () => {
    const body = buildHowToBody();
    expect(body).toContain('<li>Toggle the pumpkins.</li>');
    expect(body).toContain('<li>Spend a candle to test the lantern.</li>');
    expect(body).toContain('<li>Use the evidence to identify its rule.</li>');
    expect(body).toContain('two guesses');
    expect(body).toContain('the round does not end');
  });

  it('buildRulesBody explains gate kinds correctly', () => {
    const body = buildRulesBody();
    expect(body).toContain('odd number of inputs');
    expect(body).toContain('even number of inputs');
    expect(body).not.toMatch(/exactly one/i);
    expect(body).toContain('Takes one input.');
    expect(body).toContain('Faults are not standard logic gates.');
    expect(body).toContain('<h3>Comparison</h3>');
    expect(body).toContain('BUFFER');
    expect(body).toContain('STUCK_ON');
    expect(body).toContain('STUCK_OFF');
  });

  it('buildEvidenceBody adapts its columns to the arity', () => {
    const one = buildEvidenceBody(play(2, 0));
    expect(one).toContain('<th scope="col">A</th><th scope="col">Output</th>');
    expect(one).not.toContain('>B<');
    expect(one).toContain('colspan="2"');
    expect(one).toContain('No tests yet.');
    const two = buildEvidenceBody(play(1, 0));
    expect(two).toContain('<th scope="col">B</th><th scope="col">Output</th>');
    expect(two).not.toContain('>C<');
    const three = buildEvidenceBody(play(5, 0, T0, TEST));
    expect(three).toContain('<th scope="col">C</th><th scope="col">Output</th>');
    expect(count(three, '<tr>')).toBe(2);
    expect(three).toContain('<td class="pg-bit">1</td><td class="pg-bit">0</td><td class="pg-bit">0</td>');
  });

  it('buildEvidenceBody lists one row per test', () => {
    const body = buildEvidenceBody(play(1, 0, TEST, T0, TEST));
    expect(count(body, '<tr>')).toBe(3);
    expect(body).toContain('<td class="pg-bit">0 · dark</td>');
    expect(body).not.toContain('No tests yet.');
  });

  it('buildTruthTableBody is empty while active', () => {
    expect(buildTruthTableBody(play(1, 0))).toBe('');
    expect(buildTruthTableBody(play(1, 0, TEST))).toBe('');
  });

  it('buildTruthTableBody marks the hidden rule once after the round ends', () => {
    const lost = playAs(3, 'NOR', TEST, select('AND'), DIAGNOSE, select('OR'), DIAGNOSE);
    expect(lost.status).toBe('lost');
    const table = buildTruthTableBody(lost);
    expect(count(table, '(hidden rule)')).toBe(1);
    expect(table).toContain('NOR (hidden rule)');
    expect(count(table, '<tr>')).toBe(5);
    expect(table).toContain('>NAND<');
    const won = identified(5, 'AND');
    const t3 = buildTruthTableBody(won);
    expect(count(t3, '<tr>')).toBe(9);
    expect(count(t3, '(hidden rule)')).toBe(1);
    const one = identified(2, 'STUCK_OFF');
    const t1 = buildTruthTableBody(one);
    expect(count(t1, '<tr>')).toBe(3);
    expect(t1).toContain('STUCK_OFF (fault) (hidden rule)');
    expect(buildTruthTableBody(identified(7, 'XNOR'))).toContain('>XOR<');
  });

  it('keeps dialog bodies out of the room markup', () => {
    const h = html(play(1, 0, TEST));
    expect(h).not.toContain('class="pg-table"');
    expect(h).not.toContain('Toggle the pumpkins.');
  });
});

describe('gate intro body', () => {
  it('lists the introduced gates with a truth-table reference', () => {
    const lv = getLevel(3);
    const body = buildGateIntroBody(lv, lv.introduces);
    expect(body).toContain('Not all ON');
    expect(body).toContain('NAND');
    expect(body).toContain('None ON');
    expect(body).toContain('<details class="pg-intro-ref"><summary>Truth table reference</summary>');
    expect(count(body, '<tr>')).toBe(5);
    const l2 = getLevel(2);
    const b2 = buildGateIntroBody(l2, l2.introduces);
    expect(b2).toContain('Fault behavior, not a standard logic gate.');
    expect(b2).toContain('Comparison behavior');
    expect(count(b2, '<tr>')).toBe(3);
  });

  it('includes the level note when present', () => {
    const lv = getLevel(5);
    expect(buildGateIntroBody(lv, [])).toContain(lv.note ?? 'missing');
  });

  it('is identical whatever the hidden behavior is', () => {
    const a = play(4, 0);
    const b = play(4, 0.99);
    expect(a.behavior).not.toBe(b.behavior);
    const la = getLevel(a.level);
    const lb = getLevel(b.level);
    expect(buildGateIntroBody(la, la.introduces)).toBe(buildGateIntroBody(lb, lb.introduces));
  });
});

describe('levels body and title screen', () => {
  const prog = progress({ unlocked: 3, lastLevel: 2 });

  it('enables unlocked levels, disables locked ones with Locked, and marks the current one', () => {
    const body = buildLevelsBody(prog, 2);
    expect(count(body, 'data-act="choose-level"')).toBe(3);
    for (const n of [1, 2, 3]) {
      const tag = firstMatch(new RegExp(`<button[^>]*data-focus-key="lvl-${n}"[^>]*>`), body);
      expect(tag).not.toContain('disabled');
      expect(tag).toContain(`data-level="${n}"`);
    }
    for (const n of [4, 5, 6, 7]) {
      const tag = firstMatch(new RegExp(`<button[^>]*data-focus-key="lvl-${n}"[^>]*>`), body);
      expect(tag).toContain('disabled');
      expect(tag).toContain(`aria-label="Level ${n}, locked"`);
    }
    expect(count(body, '>Locked</span>')).toBe(4);
    expect(count(body, 'aria-current="true"')).toBe(1);
    expect(firstMatch(/<button[^>]*data-focus-key="lvl-2"[^>]*>/, body)).toContain('aria-current="true"');
    expect(body).toContain('1 · First haunting');
    expect(count(buildLevelsBody(prog, null), 'aria-current')).toBe(0);
  });

  it('shows the title, subtitle and Enter button for fresh progress', () => {
    const t = buildTitleHtml({ progress: progress() });
    expect(t).toContain('data-region="title"');
    expect(t).toContain('<h1 tabindex="-1" data-focus-key="title">Possessed Gates</h1>');
    expect(t).toContain(TITLE_SUBTITLE);
    expect(t).toContain('Three candles. Two guesses. Unmask the hidden rule.');
    expect(t).toContain('>Challenge: Start challenge</button>');
    expect(t).not.toContain('Continue campaign');
    expect(buttonTag(t, 'enter')).toContain('data-focus-key="enter"');
    expect(buttonTag(t, 'open-howto')).toContain('data-focus-key="howto"');
    expect(t).toContain('<legend>Choose a level</legend>');
    expect(count(t, 'data-act="choose-level"')).toBe(1);
    expect(count(t, 'Level 2, locked')).toBe(1);
    expect(t).toContain('aria-hidden="true"');
    expect(t).toContain('pg-title-scene');
  });

  it('shows Continue campaign and the last level once progress exists', () => {
    const t = buildTitleHtml({ progress: prog });
    expect(t).toContain('>Challenge: Continue campaign</button>');
    expect(t).not.toContain('Challenge: Start challenge');
    expect(t).toContain('Level 2: The mirror');
    expect(count(t, 'data-act="choose-level"')).toBe(3);
  });

  it('reflects Reduced scares in aria-pressed and text', () => {
    const offHtml = buildTitleHtml({ progress: progress() });
    const off = buttonTag(offHtml, 'toggle-scares');
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain('data-focus-key="scares"');
    expect(offHtml).toContain('>Reduced scares: Off</button>');
    const on = buildTitleHtml({ progress: progress({ reducedScares: true }) });
    expect(buttonTag(on, 'toggle-scares')).toContain('aria-pressed="true"');
    expect(on).toContain('>Reduced scares: On</button>');
  });

  it('shows the Sound toggle and Sound settings button', () => {
    const offHtml = buildTitleHtml({ progress: progress() });
    const off = buttonTag(offHtml, 'toggle-sound');
    expect(off).toContain('aria-pressed="false"');
    expect(off).toContain('data-focus-key="sound"');
    expect(offHtml).toContain('>Sound: Off</button>');
    const settings = buttonTag(offHtml, 'open-sound');
    expect(settings).toContain('data-focus-key="soundset"');
    expect(offHtml).toContain('>Sound settings</button>');
    const onHtml = buildTitleHtml({ progress: progress({ soundOn: true }) });
    expect(buttonTag(onHtml, 'toggle-sound')).toContain('aria-pressed="true"');
    expect(onHtml).toContain('>Sound: On</button>');
  });

  it('buildSoundBody has a toggle, a labelled volume slider and the muted-by-default note', () => {
    const body = buildSoundBody(progress({ volume: 0.35 }));
    expect(body).toContain('>Sound: Off</button>');
    expect(buttonTag(body, 'toggle-sound')).toContain('aria-pressed="false"');
    const input = firstMatch(/<input[^>]*type="range"[^>]*>/, body);
    expect(input).toContain('min="0"');
    expect(input).toContain('max="100"');
    expect(input).toContain('step="5"');
    expect(input).toContain('value="35"');
    expect(input).toContain('data-act="set-volume"');
    expect(input).toContain('aria-label="Volume"');
    expect(input).toContain('id="pg-volume"');
    expect(body).toContain('<label for="pg-volume">Volume</label>');
    expect(body).toContain('35%');
    expect(body).toContain('Sound starts muted and only plays after you turn it on. It is never needed to play.');
    expect(buildSoundBody(progress({ soundOn: true }))).toContain('>Sound: On</button>');
    expect(buildSoundBody(progress())).toContain('value="50"');
  });

  it('contains no electrical workshop text', () => {
    const t = buildTitleHtml({ progress: progress() });
    expect(/workshop|electrical|multimeter|circuit/i.test(t)).toBe(false);
  });

  it('lists seven levels in the level data', () => {
    expect(LEVELS).toHaveLength(7);
  });
});

describe('More menu', () => {
  it('renders a closed menu button with no items', () => {
    const h = html(play(1, 0));
    const tag = buttonTag(h, 'menu');
    expect(tag).toContain('aria-haspopup="menu"');
    expect(tag).toContain('aria-expanded="false"');
    expect(tag).toContain('aria-controls="pg-menu"');
    expect(tag).toContain('data-focus-key="menu"');
    expect(h).toContain('More ⋯');
    expect(h).not.toContain('role="menuitem');
    expect(h).not.toContain('id="pg-menu"');
  });

  it('renders seven items when open, with Sound and Reduced scares as menuitemcheckbox', () => {
    const h = html(play(1, 0), { menuOpen: true });
    expect(buttonTag(h, 'menu')).toContain('aria-expanded="true"');
    expect(h).toContain('<ul id="pg-menu" class="pg-menu" role="menu" aria-label="More">');
    expect(count(h, 'role="menuitem"')).toBe(5);
    expect(count(h, 'role="menuitemcheckbox"')).toBe(2);
    expect(count(h, '<li role="none">')).toBe(7);
    expect(count(h, 'tabindex="-1" data-act')).toBe(7);
    expect(MENU_ITEMS).toHaveLength(7);
    for (const [act, key, label] of [
      ['open-rules', 'mi-rules', 'Rules'],
      ['open-howto', 'mi-howto', 'How to play'],
      ['open-levels', 'mi-levels', 'Choose level'],
      ['toggle-sound', 'mi-sound', 'Sound: Off'],
      ['open-sound', 'mi-soundset', 'Sound settings…'],
      ['toggle-scares', 'mi-scares', 'Reduced scares: Off'],
      ['back', 'mi-back', 'Back to title'],
    ] as const) {
      const tag = buttonTag(h, act);
      expect(tag).toContain(`data-focus-key="${key}"`);
      expect(h).toContain(`${label}</button>`);
    }
    const sound = buttonTag(h, 'toggle-sound');
    expect(sound).toContain('role="menuitemcheckbox"');
    expect(sound).toContain('aria-checked="false"');
    expect(buttonTag(h, 'open-sound')).toContain('role="menuitem"');
    const scares = buttonTag(h, 'toggle-scares');
    expect(scares).toContain('role="menuitemcheckbox"');
    expect(scares).toContain('aria-checked="false"');
    expect(firstMatch(/<ul id="pg-menu"[\s\S]*?<\/ul>/, h)).not.toContain('✓');
  });

  it('offers Previous level above Level 1 only, before Choose level', () => {
    const one = html(play(1, 0), { menuOpen: true });
    expect(one).not.toContain('data-act="prev-level"');
    const two = html(play(2, 0), { menuOpen: true });
    expect(buttonTag(two, 'prev-level')).toContain('data-focus-key="mi-prev"');
    expect(two).toContain('Previous level</button>');
    expect(two.indexOf('data-act="prev-level"')).toBeLessThan(two.indexOf('data-act="open-levels"'));
    expect(count(two, '<li role="none">')).toBe(8);
  });

  it('shows Sound: On with aria-checked true when sound is on', () => {
    const h = html(play(1, 0), { menuOpen: true, progress: progress({ soundOn: true }) });
    expect(buttonTag(h, 'toggle-sound')).toContain('aria-checked="true"');
    expect(h).toContain('Sound: On</button>');
    expect(h).not.toContain('Sound: Off');
  });

  it('reflects the reduced-scares preference with aria-checked and a visible check', () => {
    const h = html(play(1, 0), { menuOpen: true, progress: progress({ reducedScares: true }) });
    expect(buttonTag(h, 'toggle-scares')).toContain('aria-checked="true"');
    expect(firstMatch(/<ul id="pg-menu"[\s\S]*?<\/ul>/, h)).toContain('✓');
  });

  it('keeps Rules and Back out of the header row', () => {
    const h = html(play(1, 0));
    expect(h).not.toContain('data-act="open-rules"');
    expect(h).not.toContain('data-act="back"');
  });
});

describe('control strip', () => {
  it('shows Evidence (N) with the number of recorded rows', () => {
    const tag0 = buttonTag(html(play(1, 0)), 'open-evidence');
    expect(tag0).toContain('aria-haspopup="dialog"');
    expect(tag0).toContain('data-focus-key="evidence"');
    expect(html(play(1, 0))).toContain('>Evidence (0)</button>');
    expect(html(play(1, 0, TEST))).toContain('>Evidence (1)</button>');
    expect(html(play(1, 0, TEST, T0, TEST))).toContain('>Evidence (2)</button>');
    expect(html(play(1, 0, TEST, TEST, CONFIRM))).toContain('>Evidence (1)</button>');
  });

  it('shows the latest-result summary before and after a test', () => {
    expect(html(play(1, 0))).toContain('<p class="pg-latest pg-bit">Latest: no tests yet</p>');
    expect(html(play(1, 0, TEST))).toContain('Latest: A=0, B=0 → OFF · 0');
    expect(html(playAs(1, 'STUCK_ON', T0, TEST))).toContain('Latest: A=1, B=0 → ON · 1');
    expect(html(playAs(2, 'NOT', T0, TEST))).toContain('Latest: A=1 → OFF · 0');
  });

  it('does not render the evidence table in the room', () => {
    expect(html(play(1, 0, TEST))).not.toContain('Evidence log');
  });
});

describe('scene', () => {
  it('wraps the scene in an aria-hidden region and marks the ended state only after the round', () => {
    const active = html(play(1, 0, TEST));
    expect(active).toContain('<div class="pg-scene-wrap" data-region="scene" aria-hidden="true">');
    expect(active).not.toContain('pg-celebrate');
    expect(active).not.toContain('pg-haunted');
    const won = html(identified(1, 'AND'));
    expect(won).toContain('pg-celebrate');
  });
});

describe('bindHandlers', () => {
  it('tolerates elements without nodes', () => {
    expect(() => bindHandlers(fakeEl(), () => undefined)).not.toThrow();
  });

  function fakeNode(attrs: Record<string, string>): {
    node: HTMLElement;
    fire: (type: string, ev?: Record<string, unknown>) => void;
  } {
    const listeners: Record<string, (ev: Event) => void> = {};
    const node = {
      getAttribute: (n: string) => attrs[n] ?? null,
      addEventListener: (t: string, f: (ev: Event) => void) => {
        listeners[t] = f;
      },
    } as unknown as HTMLElement;
    return {
      node,
      fire: (type, ev = {}) => listeners[type]?.({ preventDefault: () => undefined, ...ev } as unknown as Event),
    };
  }

  function bind(...nodes: HTMLElement[]): UiEvent[] {
    const sent: UiEvent[] = [];
    const el = { querySelectorAll: () => nodes } as unknown as HTMLElement;
    bindHandlers(el, (e) => sent.push(e));
    return sent;
  }

  it('sends toggle with the parsed index, choose-level with the level, and simple kinds', () => {
    const t = fakeNode({ 'data-act': 'toggle', 'data-index': '2' });
    const c = fakeNode({ 'data-act': 'choose-level', 'data-level': '4' });
    const s = fakeNode({ 'data-act': 'next-level' });
    const sent = bind(t.node, c.node, s.node);
    t.fire('click');
    c.fire('click');
    s.fire('click');
    expect(sent).toEqual([
      { kind: 'toggle', index: 2 },
      { kind: 'choose-level', level: 4 },
      { kind: 'next-level' },
    ]);
  });

  it('ignores double activation and held-key repeats on Test', () => {
    const t = fakeNode({ 'data-act': 'test' });
    const sent = bind(t.node);
    t.fire('click', { detail: 1 });
    t.fire('click', { detail: 2 });
    t.fire('keydown', { repeat: true });
    t.fire('click', { detail: 0 });
    t.fire('click', { detail: 0 });
    expect(sent).toEqual([
      { kind: 'test', ignore: false },
      { kind: 'test', ignore: true },
      { kind: 'test', ignore: true },
      { kind: 'test', ignore: false },
    ]);
  });

  it('sends select only for known gate ids', () => {
    const good = fakeNode({ 'data-act': 'select', value: 'XOR' });
    const bad = fakeNode({ 'data-act': 'select', value: 'bogus' });
    const sent = bind(good.node, bad.node);
    good.fire('change');
    bad.fire('change');
    expect(sent).toEqual([{ kind: 'select', behavior: 'XOR' }]);
  });

  it('sends menu-key for navigation keys on menu items and checkbox items', () => {
    const item = fakeNode({ 'data-act': 'back', role: 'menuitem' });
    const box = fakeNode({ 'data-act': 'toggle-scares', role: 'menuitemcheckbox' });
    const sent = bind(item.node, box.node);
    item.fire('keydown', { key: 'ArrowDown' });
    box.fire('keydown', { key: 'Escape' });
    box.fire('keydown', { key: 'Tab' });
    box.fire('keydown', { key: 'x' });
    expect(sent).toEqual([
      { kind: 'menu-key', key: 'ArrowDown' },
      { kind: 'menu-key', key: 'Escape' },
      { kind: 'menu-key', key: 'Tab' },
    ]);
  });
});

describe('nextMenuIndex', () => {
  it('wraps ArrowDown and ArrowUp', () => {
    expect(nextMenuIndex(0, 'ArrowDown', 3)).toBe(1);
    expect(nextMenuIndex(2, 'ArrowDown', 3)).toBe(0);
    expect(nextMenuIndex(1, 'ArrowUp', 3)).toBe(0);
    expect(nextMenuIndex(0, 'ArrowUp', 3)).toBe(2);
  });

  it('jumps with Home and End', () => {
    expect(nextMenuIndex(2, 'Home', 3)).toBe(0);
    expect(nextMenuIndex(0, 'End', 3)).toBe(2);
  });

  it('starts at the ends when nothing is focused', () => {
    expect(nextMenuIndex(-1, 'ArrowDown', 3)).toBe(0);
    expect(nextMenuIndex(-1, 'ArrowUp', 3)).toBe(2);
  });

  it('returns null for other keys and for an empty menu', () => {
    expect(nextMenuIndex(0, 'a', 3)).toBeNull();
    expect(nextMenuIndex(0, 'Escape', 3)).toBeNull();
    expect(nextMenuIndex(0, 'Tab', 3)).toBeNull();
    expect(nextMenuIndex(0, 'ArrowDown', 0)).toBeNull();
    expect(nextMenuIndex(0, 'Home', 0)).toBeNull();
  });
});

describe('chrome', () => {
  it('renderGates writes buildHtml output into the element', () => {
    const el = fakeEl();
    const v = vs(playAs(1, 'OR', TEST));
    renderGates(el, v);
    expect(el.innerHTML).toBe(buildHtml(v));
    expect(el.innerHTML.length).toBeGreaterThan(0);
  });
});

describe('leak test', () => {
  const LABEL_WORDS: string[] = [];
  for (const id of GATE_IDS) {
    LABEL_WORDS.push(id, GATE_INFO[id].technical.replace(' (fault)', ''), GATE_INFO[id].label);
  }
  LABEL_WORDS.push('Always on', 'Always off', 'Buffer', 'Both switches', 'Either or both');
  const FORBIDDEN: readonly [string, RegExp][] = [...new Set(LABEL_WORDS)].map(
    (w): [string, RegExp] => [w, new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)],
  );

  function statesFor(level: number, hidden: GateId): [string, GateState][] {
    const lv = getLevel(level);
    const zeros = new Array<0>(lv.inputs).fill(0);
    // A candidate the all-off test contradicts, so guessing it is a real wrong guess.
    const wrong = lv.candidates.find(
      (c) => evaluate(c, zeros) !== evaluate(hidden, zeros),
    ) as GateId;
    const as = (...a: GateAction[]): GateState => playAs(level, hidden, ...a);
    // Three tests at the all-off inputs: zero candles with one measured row.
    const zeroCandles = as(TEST, TEST, CONFIRM, TEST, CONFIRM);
    const states: [string, GateState][] = [
      ['fresh', as()],
      ['after toggles', as(T0)],
      ['after one test', as(TEST)],
      ['after two tests', as(TEST, T0, TEST)],
      ['repeat pending', as(TEST, TEST)],
      ['zero candles', as(TEST, T0, TEST, TEST, CONFIRM)],
      ['after a wrong diagnosis', as(TEST, select(wrong), DIAGNOSE)],
      ['after an ambiguous submission', as(select(hidden), DIAGNOSE)],
      ['zero candles, one measured row', zeroCandles],
    ];
    if (canRevealClue(zeroCandles)) {
      const one = reduce(zeroCandles, { type: 'REVEAL_CLUE' });
      states.push(['zero candles with clue button', zeroCandles], ['after one clue', one]);
      if (canRevealClue(one)) {
        states.push(['after two clues', reduce(one, { type: 'REVEAL_CLUE' })]);
      }
    }
    return states;
  }

  it('reveals no gate label outside label-allowed regions, for every level and hidden rule', () => {
    for (const lv of LEVELS) {
      for (const hidden of lv.candidates) {
        for (const [name, g] of statesFor(lv.id, hidden)) {
          expect(g.status, `${lv.id}/${hidden}/${name}`).toBe('active');
          for (const menuOpen of [false, true]) {
            const stripped = stripAllowed(html(g, { menuOpen }));
            expect(stripped).toContain('data-region="scene"');
            for (const [word, re] of FORBIDDEN) {
              expect(re.test(stripped), `level ${lv.id} / ${hidden} / ${name}: found ${word}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it('keeps the clue list and the control strip free of gate names', () => {
    for (const lv of LEVELS) {
      for (const hidden of lv.candidates) {
        const start = playAs(lv.id, hidden, TEST, TEST, CONFIRM, TEST, CONFIRM);
        const withClue = canRevealClue(start) ? reduce(start, { type: 'REVEAL_CLUE' }) : start;
        const h = html(withClue);
        const regions = [
          firstMatch(/<section class="pg-panel pg-strip"[\s\S]*?<\/section>/, h),
          ...(withClue.clues.length > 0
            ? [firstMatch(/<div class="pg-clues"[\s\S]*?<\/ul><\/div>/, h)]
            : []),
        ];
        for (const region of regions) {
          for (const [word, re] of FORBIDDEN) {
            expect(re.test(region), `level ${lv.id} / ${hidden}: region contains ${word}`).toBe(false);
          }
        }
      }
    }
  });

  it('self-checks the remover on a nested-tag sample', () => {
    const sample =
      '<div>keep</div><section data-allow-labels><div>AND</div><p>OR</p></section><p>after</p>';
    expect(stripAllowed(sample)).toBe('<div>keep</div><p>after</p>');
  });

  it('produces identical label-free markup for every hidden rule of a level', () => {
    for (const lv of LEVELS) {
      for (const actions of [[], [T0]] as GateAction[][]) {
        const outputs = lv.candidates.map((hidden) =>
          stripAllowed(html(playAs(lv.id, hidden, ...actions), { menuOpen: true })),
        );
        const [first, ...rest] = outputs;
        expect(first).toBeDefined();
        for (const other of rest) expect(other).toBe(first);
      }
    }
  });

  it('produces identical scene markup with no gate label for every hidden rule', () => {
    const lv = getLevel(7);
    const scenes = lv.candidates.map((hidden) => {
      const g = playAs(7, hidden);
      return renderScene({
        inputs: g.inputs,
        displayed: g.displayed,
        candles: g.candles,
        revision: g.revision,
        atmosphere: atmosphereFor({ candles: g.candles, status: g.status, reducedScares: false }),
        animate: false,
      });
    });
    const [first, ...rest] = scenes;
    for (const other of rest) expect(other).toBe(first);
    for (const scene of scenes) {
      for (const [word, re] of FORBIDDEN) {
        expect(re.test(scene), `scene contains ${word}`).toBe(false);
      }
    }
  });

  it('gives rules and how-to text with no solving sequence', () => {
    for (const body of [buildRulesBody(), buildHowToBody()]) {
      for (const pair of ['00 and 10', '00 and 01', '00 with 10', '00 with 01', '10 and 00', '01 and 00']) {
        expect(body).not.toContain(pair);
      }
      expect(/\b(00|01|10|11|000|100|110)\b/.test(body)).toBe(false);
    }
  });
});

describe('controller pure helpers', () => {
  it('shouldConfirmExit is false for a fresh round and for toggles alone', () => {
    expect(shouldConfirmExit(play(1, 0))).toBe(false);
    expect(shouldConfirmExit(play(1, 0, T0, T1))).toBe(false);
  });

  it('shouldConfirmExit is true after a test, a spent repeat, or an attempt', () => {
    expect(shouldConfirmExit(play(1, 0, TEST))).toBe(true);
    expect(shouldConfirmExit(play(1, 0, TEST, TEST, CONFIRM))).toBe(true);
    // An ambiguous submission spends no guess; only a contradicted one does.
    const guessed = playAs(1, 'STUCK_ON', TEST, select('AND'), DIAGNOSE);
    expect(guessed.attemptsLeft).toBe(1);
    expect(shouldConfirmExit(guessed)).toBe(true);
  });

  it('shouldConfirmExit is false once the round is won or lost', () => {
    const won = identified(1, 'AND');
    expect(won.status).toBe('won');
    expect(shouldConfirmExit(won)).toBe(false);
    const lost = playAs(1, 'STUCK_ON', TEST, select('AND'), DIAGNOSE, select('OR'), DIAGNOSE);
    expect(lost.status).toBe('lost');
    expect(shouldConfirmExit(lost)).toBe(false);
  });

  it('liveMessageChanged is false for a null or repeated id and true for a new id', () => {
    expect(liveMessageChanged(null, null)).toBe(false);
    expect(liveMessageChanged('test-1', null)).toBe(false);
    expect(liveMessageChanged('test-1', 'test-1')).toBe(false);
    expect(liveMessageChanged(null, 'test-1')).toBe(true);
    expect(liveMessageChanged('test-1', 'test-2')).toBe(true);
  });
});

describe('match summary', () => {
  const THREE = '3 rules match your evidence. Test another input combination.';
  const ONE = 'Your evidence identifies one rule. Select it to unlock the next level.';

  it('reports three matches before any test', () => {
    const h = html(play(1, 0));
    expect(h).toContain(`<p class="pg-match-summary" data-match-count="3">${THREE}</p>`);
    expect(h.indexOf('pg-match-summary')).toBeLessThan(h.indexOf('<fieldset>'));
  });

  it('reports one match once the evidence identifies a rule', () => {
    const h = html(play(1, 0, TEST, T0, TEST));
    expect(h).toContain(`<p class="pg-match-summary" data-match-count="1">${ONE}</p>`);
  });

  it('never calls several matches several correct answers', () => {
    const h = html(play(1, 0));
    expect(/correct answers?/i.test(h)).toBe(false);
  });

  it('counts provided clues as evidence', () => {
    const g = reduce(play(1, 0, ...AMBIGUOUS_ZERO), { type: 'REVEAL_CLUE' });
    expect(html(g)).toContain('data-match-count="1"');
  });
});

describe('zero candles and clues', () => {
  it('shows the reveal button and hint only at zero candles with two or more matches', () => {
    const g = play(1, 0, ...AMBIGUOUS_ZERO);
    expect(g.candles).toBe(0);
    expect(canRevealClue(g)).toBe(true);
    const h = html(g);
    expect(h).toContain(ZERO_CANDLE_MESSAGE);
    expect(h).toContain(ZERO_CANDLE_CLUE_HINT);
    const tag = buttonTag(h, 'reveal-clue');
    expect(tag).toContain('data-focus-key="clue"');
    expect(tag).toContain('class="pg-btn"');
    expect(h).toContain('>Reveal a distinguishing clue</button>');
  });

  it('hides the button while candles remain', () => {
    const h = html(play(1, 0, TEST));
    expect(h).not.toContain('data-act="reveal-clue"');
    expect(h).not.toContain(ZERO_CANDLE_CLUE_HINT);
  });

  it('hides the button at zero candles when one rule already matches', () => {
    const g = play(1, 0, ...SPEND_ALL);
    expect(g.candles).toBe(0);
    const h = html(g);
    expect(h).toContain(ZERO_CANDLE_MESSAGE);
    expect(h).not.toContain('data-act="reveal-clue"');
    expect(h).not.toContain(ZERO_CANDLE_CLUE_HINT);
    expect(h).not.toContain('pg-clues');
  });

  it('lists provided clues apart from measured evidence and leaves Latest unchanged', () => {
    const before = play(1, 0, ...AMBIGUOUS_ZERO);
    const after = reduce(before, { type: 'REVEAL_CLUE' });
    expect(after.clues).toHaveLength(1);
    const h = html(after);
    expect(h).toContain('<div class="pg-clues" data-region="clues">');
    expect(h).toContain('<p class="pg-clues-title">Provided clues (not your tests)</p>');
    expect(h).toMatch(/<li class="pg-bit">Clue: A=\d, B=\d → (ON|OFF) · [01]<\/li>/);
    expect(h).toContain('Latest: A=0, B=0 → OFF · 0');
    expect(h).toContain('>Evidence (1)</button>');
    expect(h).not.toContain('data-act="reveal-clue"');
    expect(html(before)).not.toContain('pg-clues');
  });

  it('marks a card ruled out by a clue and explains it as a provided clue', () => {
    const g = reduce(play(1, 0, ...AMBIGUOUS_ZERO), { type: 'REVEAL_CLUE' });
    const h = html(g);
    const or = cardOf(h, 'OR');
    expect(or).toContain('data-state="ruled-out"');
    expect(or).toContain('✕ Ruled out by A=0, B=1 (dark) — provided clue');
    expect(or.slice(or.indexOf('<details'))).toContain('the provided clue shows');
    expect(cardOf(h, 'AND')).toContain('✓ Matches tests so far');
  });

  it('evidence dialog separates Your tests from Provided clues', () => {
    const g = reduce(play(1, 0, ...AMBIGUOUS_ZERO), { type: 'REVEAL_CLUE' });
    const body = buildEvidenceBody(g);
    expect(body).toContain('<h3>Your tests</h3>');
    expect(body).toContain('<h3>Provided clues</h3>');
    expect(body).toContain(
      'Given by the game after your candles ran out. Calculated from the same hidden rule.',
    );
    expect(count(body, '<table')).toBe(2);
    expect(body.indexOf('Your tests')).toBeLessThan(body.indexOf('Provided clues'));
    const plain = buildEvidenceBody(play(1, 0, TEST));
    expect(count(plain, '<table')).toBe(1);
    expect(plain).toContain('<h3>Your tests</h3>');
    expect(plain).not.toContain('Provided clues');
  });

  it('shouldConfirmExit is true once a clue exists', () => {
    const g = reduce(play(1, 0, ...AMBIGUOUS_ZERO), { type: 'REVEAL_CLUE' });
    expect(shouldConfirmExit(g)).toBe(true);
  });
});

describe('guided and unguided wins', () => {
  function guidedWin(): GateState {
    const g = reduce(play(1, 0, ...AMBIGUOUS_ZERO), { type: 'REVEAL_CLUE' });
    return reduce(reduce(g, select('AND')), DIAGNOSE);
  }

  it('shows Solved with guidance and the clue line after a clue', () => {
    const g = guidedWin();
    expect(g.status).toBe('won');
    expect(g.guided).toBe(true);
    const h = html(g);
    expect(h).toContain('<h2 id="pg-result-title">Solved with guidance</h2>');
    expect(h).toContain('You used provided clues to finish this level.');
    expect(h).not.toContain('Rule identified');
    expect(buttonTag(h, 'next-level')).toContain('pg-btn-primary');
    expect(h.indexOf('data-act="next-level"')).toBeLessThan(h.indexOf('data-act="replay"'));
  });

  it('shows Rule identified for an unguided win', () => {
    const h = html(identified(1, 'AND'));
    expect(h).toContain('<h2 id="pg-result-title">Rule identified</h2>');
    expect(h).not.toContain('Solved with guidance');
  });

  it('shows Campaign complete. for an unguided level 7 win without a next level', () => {
    const h = html(identified(7, 'NOR'));
    expect(h).toContain('Campaign complete.');
    expect(h).not.toContain('data-act="next-level"');
  });
});

describe('bindHandlers for sound and clues', () => {
  function fakeNode(attrs: Record<string, string>): {
    node: HTMLElement;
    fire: (type: string) => void;
  } {
    const listeners: Record<string, (ev: Event) => void> = {};
    const node = {
      getAttribute: (n: string) => attrs[n] ?? null,
      addEventListener: (t: string, f: (ev: Event) => void) => {
        listeners[t] = f;
      },
    } as unknown as HTMLElement;
    return { node, fire: (type) => listeners[type]?.({} as unknown as Event) };
  }

  it('sends simple kinds for sound and clue actions', () => {
    const a = fakeNode({ 'data-act': 'toggle-sound' });
    const b = fakeNode({ 'data-act': 'open-sound' });
    const c = fakeNode({ 'data-act': 'reveal-clue' });
    const sent: UiEvent[] = [];
    bindHandlers({ querySelectorAll: () => [a.node, b.node, c.node] } as unknown as HTMLElement, (e) =>
      sent.push(e),
    );
    a.fire('click');
    b.fire('click');
    c.fire('click');
    expect(sent).toEqual([{ kind: 'toggle-sound' }, { kind: 'open-sound' }, { kind: 'reveal-clue' }]);
  });

  it('sends set-volume on input and change with a 0..1 value', () => {
    const v = fakeNode({ 'data-act': 'set-volume', value: '35' });
    const sent: UiEvent[] = [];
    bindHandlers({ querySelectorAll: () => [v.node] } as unknown as HTMLElement, (e) => sent.push(e));
    v.fire('input');
    v.fire('change');
    expect(sent).toEqual([
      { kind: 'set-volume', value: 0.35 },
      { kind: 'set-volume', value: 0.35 },
    ]);
  });
});
