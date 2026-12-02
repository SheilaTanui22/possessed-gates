// src/gates/view.ts
// Pure HTML string builders for Possessed Gates, plus event binding that
// tolerates fake elements (no DOM in tests).

import { escapeHtml } from '../render/html.js';
import { ZERO_CANDLE_MESSAGE, atmosphereFor } from './atmosphere.js';
import { soundStatusText } from './audio.js';
import type { SoundStatus } from './audio.js';
import {
  ENDING,
  GATE_INFO,
  HEADING,
  HYPOTHESIS_NOTE,
  INTRO_FACTS,
  INTRO_STEPS,
  MSG,
  TITLE_SCREEN,
  TITLE_SUBTITLE,
  ZERO_CANDLE_SCENE,
} from './content.js';
import { locateContradiction, rowSources } from './effects.js';
import { LAST_FLAME_MS, lastFlamePhase } from './lastFlame.js';
import type { LastFlamePhase } from './lastFlame.js';
import type { RowSource } from './effects.js';
import { gateSymbolSvg, hasStandardSymbol } from './symbols.js';
import { ZERO_CANDLE_CLUE_HINT, classify, explainWrong } from './evidence.js';
import type { Classification, EvidenceRow } from './evidence.js';
import { canRevealClue, matchSummary } from './game.js';
import type { GateState } from './game.js';
import { LEVELS, LEVEL_COUNT, getLevel } from './levels.js';
import { LOCATIONS, locationForLevel, locationForScreen } from './locations.js';
import type { Level } from './levels.js';
import { INPUT_NAMES, allInputVectors, evaluate, inputKey, supportsArity } from './logic.js';
import type { Bit, GateId, Inputs } from './logic.js';
import { isUnlocked } from './progress.js';
import type { CampaignProgress } from './progress.js';
import { renderScene } from './scene.js';
import { PRACTICE_GATES, explainOutput, parityExample, practiceResult, shownOutput } from './practice.js';
import type { PracticeGate, PracticeState } from './practice.js';

export interface ViewState {
  game: GateState;
  progress: CampaignProgress;
  menuOpen: boolean;
  confirmingExit: boolean;
  animate: boolean;
  /** One-shot smoke token. Set only on the render that follows a consumed candle. */
  smoke?: number;
  /** True while the Unveiling row animation runs (won rounds only). */
  unveilAnimating?: boolean;
  /**
   * Milliseconds since the zero-candle sequence began, while it is running.
   * Omitted when there is no sequence (the final composition renders statically).
   */
  lastFlameElapsed?: number;
  /** The recorded ending of this round (present on every render of a won or lost round). */
  ending?: 'win' | 'loss';
  /** True only on the render that reached the ending. Drives the one-shot animation classes. */
  endingFresh?: boolean;
}

export interface TitleViewState {
  progress: CampaignProgress;
  /** Playback status from GhostAudio. Defaults to 'off' (muted). */
  soundStatus?: SoundStatus;
}

export type UiEvent =
  | { kind: 'toggle'; index: number }
  | { kind: 'test'; ignore: boolean }
  | { kind: 'confirm-repeat' }
  | { kind: 'cancel-repeat' }
  | { kind: 'select'; behavior: GateId }
  | { kind: 'diagnose' }
  | { kind: 'menu' }
  | { kind: 'menu-key'; key: string }
  | { kind: 'open-rules' }
  | { kind: 'open-howto' }
  | { kind: 'open-guide' }
  | { kind: 'open-levels' }
  | { kind: 'prev-level' }
  | { kind: 'open-evidence' }
  | { kind: 'open-truth' }
  | { kind: 'toggle-scares' }
  | { kind: 'toggle-sound' }
  | { kind: 'open-sound' }
  | { kind: 'test-sound' }
  | { kind: 'preview-thunder' }
  | { kind: 'retry-sound' }
  | { kind: 'set-volume'; value: number }
  | { kind: 'reveal-clue' }
  | { kind: 'skip-unveil' }
  | { kind: 'back' }
  | { kind: 'leave' }
  | { kind: 'stay' }
  | { kind: 'next-level' }
  | { kind: 'replay' }
  | { kind: 'retry' }
  | { kind: 'enter' }
  | { kind: 'choose-level'; level: number }
  | { kind: 'open-practice' }
  | { kind: 'practice-gate'; gate: PracticeGate }
  | { kind: 'practice-toggle'; index: number }
  | { kind: 'practice-predict'; bit: Bit }
  | { kind: 'practice-check' }
  | { kind: 'practice-explore' }
  | { kind: 'practice-example'; gate: PracticeGate }
  | { kind: 'practice-back' }
  | { kind: 'practice-menu' }
  | { kind: 'practice-truth' };

const esc = escapeHtml;

function bitText(bit: Bit): string {
  return bit === 1 ? 'ON · 1' : 'OFF · 0';
}

function litWord(bit: Bit): string {
  return bit === 1 ? 'lit' : 'dark';
}

/** "A=1, B=0" for any arity. */
function inputsText(inputs: Inputs): string {
  return inputs.map((v, i) => `${INPUT_NAMES[i] ?? '?'}=${v}`).join(', ');
}

function soundLabel(on: boolean): string {
  return `${MSG.soundLabel}: ${on ? 'On' : 'Off'}`;
}

function scaresLabel(on: boolean): string {
  return `${MSG.reducedScares}: ${on ? 'On' : 'Off'}`;
}

function inputLetters(n: number): string[] {
  return INPUT_NAMES.slice(0, n);
}

// ------------------------------------------------------------ dialog bodies

const RULE_LINES: Record<GateId, string> = {
  AND: 'The lantern is ON only when every input is ON.',
  OR: 'The lantern is ON when at least one input is ON.',
  NOT: 'Takes one input. The lantern is ON when that input is OFF.',
  NAND: 'The lantern is OFF only when every input is ON.',
  NOR: 'The lantern is ON only when every input is OFF.',
  XOR: 'The lantern is ON when an odd number of inputs are ON.',
  XNOR: 'The lantern is ON when an even number of inputs are ON, including none.',
  BUFFER: 'A comparison with one input: the lantern copies it.',
  STUCK_ON: 'A fault, not a standard gate: the lantern is ON whatever the inputs say.',
  STUCK_OFF: 'A fault, not a standard gate: the lantern is OFF whatever the inputs say.',
};

function ruleItems(ids: readonly GateId[]): string {
  return ids
    .map((g) => {
      const info = GATE_INFO[g];
      return `<li><strong>${esc(info.label)} (${esc(info.technical)}):</strong> ${esc(RULE_LINES[g])}</li>`;
    })
    .join('');
}

/** Rules dialog content (labels allowed; rendered outside buildHtml). */
export function buildRulesBody(): string {
  const facts = INTRO_FACTS.map((s) => `<li>${esc(s)}</li>`).join('');
  return (
    `<ul class="pg-facts">${facts}</ul>` +
    `<h3>Standard gates</h3>` +
    `<ul class="pg-examples">${ruleItems(['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR'])}</ul>` +
    `<h3>Comparison</h3>` +
    `<ul class="pg-examples">${ruleItems(['BUFFER'])}</ul>` +
    `<h3>Faults</h3>` +
    `<ul class="pg-examples">${ruleItems(['STUCK_ON', 'STUCK_OFF'])}</ul>` +
    `<p class="pg-fault-note">Faults are not standard logic gates.</p>`
  );
}

/** How-to-play dialog content: the three steps and the key facts. */
export function buildHowToBody(): string {
  const steps = INTRO_STEPS.map((s) => `<li>${esc(s)}</li>`).join('');
  const facts = INTRO_FACTS.map((s) => `<li>${esc(s)}</li>`).join('');
  return `<ol class="pg-steps">${steps}</ol><ul class="pg-facts">${facts}</ul>`;
}

/**
 * The recorded row that contradicts the last wrong guess, or null.
 * Derived from lastFeedback and rejected only; reveals no unrecorded output.
 */
export function contradictionFor(
  s: GateState,
): { row: EvidenceRow; source: 'tested' | 'clue' } | null {
  const fb = s.lastFeedback;
  if (fb === null || !fb.id.startsWith('wrong-')) return null;
  const guess = s.rejected[s.rejected.length - 1];
  if (guess === undefined) return null;
  return locateContradiction(guess, s.evidence, s.clues);
}

const CONTRADICTS_TEXT = 'Contradicts this rule';

function evidenceTable(
  letters: string[],
  list: readonly EvidenceRow[],
  label: string,
  emptyText: string,
  mark: EvidenceRow | null = null,
): string {
  const rows =
    list.length === 0
      ? `<tr><td colspan="${letters.length + 1}">${esc(emptyText)}</td></tr>`
      : list
          .map((r) => {
            const hit = mark !== null && r === mark;
            return (
              `<tr${hit ? ' class="pg-row-contradicts"' : ''}>${r.inputs.map((v) => `<td class="pg-bit">${v}</td>`).join('')}` +
              `<td class="pg-bit">${r.out} · ${litWord(r.out)}` +
              (hit ? ` <span class="pg-contradicts-tag">${CONTRADICTS_TEXT}</span>` : '') +
              `</td></tr>`
            );
          })
          .join('');
  const head = letters.map((l) => `<th scope="col">${l}</th>`).join('');
  return (
    `<table class="pg-table" aria-label="${esc(label)}">` +
    `<thead><tr>${head}<th scope="col">Output</th></tr></thead>` +
    `<tbody>${rows}</tbody></table>`
  );
}

/** Evidence dialog content: "Your tests", plus "Provided clues" once any exist. */
export function buildEvidenceBody(s: GateState): string {
  const letters = inputLetters(s.inputCount);
  const hit = contradictionFor(s);
  let out =
    `<h3>Your tests</h3>` +
    evidenceTable(
      letters,
      s.evidence,
      'Your tests',
      'No tests yet. Spend a candle to record one.',
      hit?.source === 'tested' ? hit.row : null,
    );
  if (s.clues.length > 0) {
    out +=
      `<h3>Provided clues</h3>` +
      `<p class="pg-note">Given by the game after your candles ran out. Calculated from the same hidden rule.</p>` +
      evidenceTable(
        letters,
        s.clues,
        'Provided clues',
        'No clues yet.',
        hit?.source === 'clue' ? hit.row : null,
      );
  }
  return out;
}

/** Sound dialog content: on/off toggle, volume slider and the muted-by-default note. */
export function buildSoundBody(
  p: CampaignProgress,
  status: SoundStatus = 'off',
  testResult: 'ok' | 'silent' | null = null,
  thunderResult: 'played' | 'off' | 'reduced' | 'failed' | null = null,
): string {
  const pct = Math.round(p.volume * 100);
  const thunderMsg =
    thunderResult === 'played'
      ? MSG.thunderPlayed
      : thunderResult === 'off'
        ? MSG.thunderOff
        : thunderResult === 'reduced'
          ? MSG.thunderReduced
          : thunderResult === 'failed'
            ? MSG.thunderFailed
            : '';
  const testMsg =
    testResult === 'ok'
      ? MSG.soundTestOk
      : testResult === 'silent'
        ? MSG.soundTestSilent
        : '';
  return (
    `<div class="pg-sound">` +
    `<button type="button" id="pg-sound-toggle" class="pg-btn pg-btn-quiet" data-act="toggle-sound" aria-pressed="${p.soundOn ? 'true' : 'false'}">${esc(soundLabel(p.soundOn))}</button>` +
    `<p class="pg-sound-status" data-sound-status data-status="${status}" role="status">${esc(soundStatusText(status, p.soundOn))}</p>` +
    `<div class="pg-sound-actions">` +
    `<button type="button" id="pg-sound-test" class="pg-btn pg-btn-quiet" data-act="test-sound">${esc(MSG.testSound)}</button>` +
    `<button type="button" id="pg-sound-thunder" class="pg-btn pg-btn-quiet" data-act="preview-thunder">${esc(MSG.previewThunder)}</button>` +
    (status === 'failed'
      ? `<button type="button" id="pg-sound-retry" class="pg-btn pg-btn-quiet" data-act="retry-sound">${esc(MSG.retrySound)}</button>`
      : '') +
    `</div>` +
    (testMsg ? `<p class="pg-note" data-sound-test>${esc(testMsg)}</p>` : '') +
    (thunderMsg ? `<p class="pg-note" data-thunder-preview role="status">${esc(thunderMsg)}</p>` : '') +
    `<div class="pg-volume-row">` +
    `<label for="pg-volume">${esc(MSG.volume)}</label>` +
    `<input type="range" min="0" max="100" step="5" value="${pct}" data-act="set-volume" aria-label="${esc(MSG.volume)}" id="pg-volume">` +
    `<span class="pg-volume-out pg-bit" data-volume-out>${pct}%</span>` +
    `</div>` +
    `<p class="pg-note">${esc(MSG.soundNote)}</p>` +
    `</div>`
  );
}

/** Full truth table for the level's candidates. Empty string while the round is active. */
export function buildTruthTableBody(s: GateState): string {
  if (s.status === 'active') return '';
  const letters = inputLetters(s.inputCount);
  const head =
    letters.map((l) => `<th scope="col">${l}</th>`).join('') +
    s.candidates
      .map((g) => {
        const hidden = g === s.behavior ? ' (hidden rule)' : '';
        return `<th scope="col">${esc(GATE_INFO[g].technical)}${hidden}</th>`;
      })
      .join('');
  const rows = allInputVectors(s.inputCount)
    .map(
      (v) =>
        `<tr>${v.map((b) => `<td class="pg-bit">${b}</td>`).join('')}` +
        s.candidates.map((g) => `<td class="pg-bit">${evaluate(g, v)}</td>`).join('') +
        `</tr>`,
    )
    .join('');
  return (
    `<table class="pg-table" aria-label="Full truth table">` +
    `<thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`
  );
}

/** Introduction for newly met gates. Never depends on the hidden rule. */
export function buildGateIntroBody(level: Level, gates: readonly GateId[]): string {
  const items = gates
    .map((g) => {
      const info = GATE_INFO[g];
      return (
        `<section class="pg-intro-gate"><h3>${esc(info.label)} <span class="pg-card-tech">${esc(info.technical)}</span></h3>` +
        `<p>${esc(info.summary)}.</p>` +
        (info.kindNote !== undefined ? `<p class="pg-note">${esc(info.kindNote)}</p>` : '') +
        `</section>`
      );
    })
    .join('');
  const shown = gates.filter((g) => supportsArity(g, level.inputs));
  let reference = '';
  if (shown.length > 0) {
    const letters = inputLetters(level.inputs);
    const head =
      letters.map((l) => `<th scope="col">${l}</th>`).join('') +
      shown.map((g) => `<th scope="col">${esc(GATE_INFO[g].technical)}</th>`).join('');
    const rows = allInputVectors(level.inputs)
      .map(
        (v) =>
          `<tr>${v.map((b) => `<td class="pg-bit">${b}</td>`).join('')}` +
          shown.map((g) => `<td class="pg-bit">${evaluate(g, v)}</td>`).join('') +
          `</tr>`,
      )
      .join('');
    reference =
      `<details class="pg-intro-ref"><summary>Truth table reference</summary>` +
      `<table class="pg-table" aria-label="Truth table reference"><thead><tr>${head}</tr></thead>` +
      `<tbody>${rows}</tbody></table></details>`;
  }
  const note = level.note !== undefined ? `<p class="pg-intro-note">${esc(level.note)}</p>` : '';
  return items + reference + note;
}

// ------------------------------------------------------------- level list

function levelListHtml(p: CampaignProgress, current: number | null): string {
  const buttons = LEVELS.map((lv) => {
    const label = `${lv.id} · ${lv.title}`;
    if (!isUnlocked(p, lv.id)) {
      return (
        `<button type="button" class="pg-btn pg-level pg-level--locked" disabled ` +
        `aria-label="Level ${lv.id}, locked" data-focus-key="lvl-${lv.id}">` +
        `<span>${esc(label)}</span> <span class="pg-locked">${esc(MSG.locked)}</span></button>`
      );
    }
    const cur = current === lv.id;
    return (
      `<button type="button" class="pg-btn pg-level" data-act="choose-level" data-level="${lv.id}" ` +
      `data-focus-key="lvl-${lv.id}"${cur ? ' aria-current="true"' : ''}>` +
      `<span>${esc(label)}</span>${cur ? ' <span class="pg-level-tag">(current)</span>' : ''}</button>`
    );
  }).join('');
  return `<div class="pg-levels">${buttons}</div>`;
}

/** Levels dialog content. */
export function buildLevelsBody(progress: CampaignProgress, currentLevel: number | null): string {
  return levelListHtml(progress, currentLevel);
}

// -------------------------------------------------------------------- title

export function buildTitleHtml(t: TitleViewState): string {
  const p = t.progress;
  const fresh = p.unlocked === 1 && p.lastLevel === 1;
  const lv = getLevel(p.lastLevel);
  const primary = fresh
    ? `<button type="button" class="pg-btn pg-btn-primary" data-act="enter" data-focus-key="enter">${esc(MSG.enter)}</button>`
    : `<button type="button" class="pg-btn pg-btn-primary" data-act="enter" data-focus-key="enter">${esc(MSG.continue)}</button>` +
      `<p class="pg-title-level">Level ${lv.id}: ${esc(lv.title)}</p>`;
  return (
    `<div class="pg-title${p.reducedScares ? ' pg-title--reduced' : ''}" data-region="title">` +
    `<div class="pg-title-art" aria-hidden="true" data-location="${locationForScreen('title')}">` +
    `<div class="pg-title-scene pg-title-backdrop"></div><div class="pg-title-ghost-img"></div></div>` +
    `<div class="pg-title-panel">` +
    `<h1 tabindex="-1" data-focus-key="title">${esc(TITLE_SCREEN)}</h1>` +
    `<p class="pg-title-sub">${esc(TITLE_SUBTITLE)}</p>` +
    primary +
    `<button type="button" class="pg-btn" data-act="open-practice" data-focus-key="practice">${esc(MSG.practice)}</button>` +
    `<div class="pg-title-row">` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="open-howto" data-focus-key="howto" aria-haspopup="dialog">${esc(MSG.howTo)}</button>` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="toggle-sound" data-focus-key="sound" aria-pressed="${p.soundOn ? 'true' : 'false'}">${esc(soundLabel(p.soundOn))}</button>` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="toggle-scares" data-focus-key="scares" aria-pressed="${p.reducedScares ? 'true' : 'false'}">${esc(scaresLabel(p.reducedScares))}</button>` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="open-sound" data-focus-key="soundset" aria-haspopup="dialog">${esc(MSG.soundSettings)}</button>` +
    `</div>` +
    `<p class="pg-sound-status" data-sound-status data-status="${t.soundStatus ?? 'off'}" role="status">${esc(soundStatusText(t.soundStatus ?? 'off', p.soundOn))}</p>` +
    `<details class="pg-title-levels"><summary class="pg-btn pg-btn-quiet">Choose level</summary>` +
    `<fieldset class="pg-level-picker"><legend>Choose a level</legend>${levelListHtml(p, null)}</fieldset></details>` +
    `</div>` +
    `</div>`
  );
}

// -------------------------------------------------------------------- header

export const MENU_ITEMS: readonly {
  act: string;
  key: string;
  label: string;
  role: 'menuitem' | 'menuitemcheckbox';
  pref?: 'sound' | 'scares';
}[] = [
  { act: 'open-rules', key: 'mi-rules', label: MSG.rules, role: 'menuitem' },
  { act: 'open-howto', key: 'mi-howto', label: MSG.howTo, role: 'menuitem' },
  { act: 'open-levels', key: 'mi-levels', label: MSG.chooseLevel, role: 'menuitem' },
  { act: 'toggle-sound', key: 'mi-sound', label: MSG.soundLabel, role: 'menuitemcheckbox', pref: 'sound' },
  { act: 'open-sound', key: 'mi-soundset', label: MSG.soundSettingsMenu, role: 'menuitem' },
  { act: 'toggle-scares', key: 'mi-scares', label: MSG.reducedScares, role: 'menuitemcheckbox', pref: 'scares' },
  { act: 'back', key: 'mi-back', label: MSG.backToTitle, role: 'menuitem' },
];

const PREV_LEVEL_ITEM = {
  act: 'prev-level',
  key: 'mi-prev',
  label: MSG.previousLevel,
  role: 'menuitem',
} as const;

/** Menu items for a level. "Previous level" is omitted (not disabled) on Level 1 and without a level. */
export function menuItemsFor(level?: number): readonly (typeof MENU_ITEMS)[number][] {
  if (level === undefined || level <= 1) return MENU_ITEMS;
  const at = MENU_ITEMS.findIndex((m) => m.act === 'open-levels');
  return [...MENU_ITEMS.slice(0, at), PREV_LEVEL_ITEM, ...MENU_ITEMS.slice(at)];
}

export function menuHtml(open: boolean, reducedScares: boolean, soundOn = false, level?: number): string {
  const button =
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="menu" data-focus-key="menu" ` +
    `aria-haspopup="menu" aria-expanded="${open ? 'true' : 'false'}" aria-controls="pg-menu">${esc(MSG.more)}</button>`;
  const list = open
    ? `<ul id="pg-menu" class="pg-menu" role="menu" aria-label="${esc(MSG.menuLabel)}">` +
      menuItemsFor(level).map((m) => {
        const checkbox = m.role === 'menuitemcheckbox';
        const on = m.pref === 'sound' ? soundOn : reducedScares;
        const state = checkbox ? ` aria-checked="${on ? 'true' : 'false'}"` : '';
        const mark = checkbox ? `<span class="pg-menu-check">${on ? '✓' : ''}</span> ` : '';
        const label =
          m.pref === 'sound' ? soundLabel(on) : m.pref === 'scares' ? scaresLabel(on) : m.label;
        return (
          `<li role="none"><button type="button" class="pg-menu-item" role="${m.role}"${state} tabindex="-1" ` +
          `data-act="${m.act}" data-focus-key="${m.key}">${mark}${esc(label)}</button></li>`
        );
      }).join('') +
      `</ul>`
    : '';
  return `<div class="pg-menu-wrap">${button}${list}</div>`;
}

function candleIcons(candles: number): string {
  let out = '';
  for (let i = 0; i < 3; i++) {
    out += `<span class="pg-flame-icon ${i < candles ? 'pg-flame-icon--lit' : 'pg-flame-icon--out'}"></span>`;
  }
  return `<span class="pg-candle-icons" aria-hidden="true">${out}</span>`;
}

/** Visible Guide button (opens the How to play dialog) shown beside More in both headers. */
export function guideButtonHtml(): string {
  return `<button type="button" class="pg-btn pg-btn-quiet pg-hdr-guide" data-act="open-guide" data-focus-key="guide" aria-haspopup="dialog">${esc(MSG.guide)}</button>`;
}

export function headerHtml(
  s: GateState,
  menuOpen: boolean,
  reducedScares: boolean,
  soundOn = false,
): string {
  const lv = getLevel(s.level);
  return (
    `<header class="pg-header" data-region="header">` +
    `<span class="pg-wordmark" aria-hidden="true">Possessed Gates</span>` +
    `<h1 tabindex="-1" data-focus-key="title">Level ${lv.id} of ${LEVEL_COUNT} · ${esc(lv.title)}</h1>` +
    `<p class="pg-status pg-candles" aria-label="Candles: ${s.candles} of 3">${candleIcons(s.candles)}` +
    `<span>Candles: ${s.candles} of 3</span></p>` +
    `<p class="pg-status">Guesses left: ${s.attemptsLeft} of 2</p>` +
    `<button type="button" class="pg-btn pg-btn-quiet pg-hdr-sound" data-act="header-sound" data-focus-key="hdr-sound" aria-pressed="${soundOn ? 'true' : 'false'}">${esc(soundLabel(soundOn))}</button>` +
    guideButtonHtml() +
    menuHtml(menuOpen, reducedScares, soundOn, s.level) +
    `</header>`
  );
}

// --------------------------------------------------------------------- scene

/**
 * Zero-candle atmospheric text, inside the aria-hidden scene (decorative). The
 * accessible message is the strip warning. Constant text. While `elapsed` is
 * below the sequence length the playing class and a negative animation delay
 * resume the CSS timeline in place; otherwise the final state renders statically.
 * Reduced scares never plays a sequence.
 */
function lastFlameHtml(reduced: boolean, elapsed: number | undefined): string {
  const T = ZERO_CANDLE_SCENE;
  if (reduced) {
    return (
      `<div class="pg-lastflame pg-lastflame--reduced" data-lastflame data-phase="final">` +
      `<p class="pg-lf-msg pg-lf-reduced">${esc(T.reduced)}</p></div>`
    );
  }
  const playing = elapsed !== undefined && Number.isFinite(elapsed) && elapsed < LAST_FLAME_MS.total;
  const t = playing ? Math.max(0, Math.round(elapsed as number)) : 0;
  const phase: LastFlamePhase = playing ? lastFlamePhase(t) : 'final';
  const cls = 'pg-lastflame' + (playing ? ' pg-lastflame--playing' : '');
  const style = playing ? ` style="--pg-lf-t:-${t}ms"` : '';
  return (
    `<div class="${cls}" data-lastflame data-phase="${phase}"${style}>` +
    `<p class="pg-lf-msg pg-lf-flame"><span>${esc(T.flame[0])}</span><span>${esc(T.flame[1])}</span></p>` +
    `<p class="pg-lf-msg pg-lf-unseen">${esc(T.unseen)}</p>` +
    `<p class="pg-lf-msg pg-lf-see">${esc(T.see)}</p>` +
    `<p class="pg-lf-hint">${esc(T.hint)}</p>` +
    `</div>`
  );
}

export function sceneHtml(vs: ViewState): string {
  const s = vs.game;
  const a = atmosphereFor({
    candles: s.candles,
    status: s.status,
    reducedScares: vs.progress.reducedScares,
  });
  const extra = (a.stage === 'dark' || a.stage === 'haunted') && !a.reducedScares;
  const loc = LOCATIONS[locationForLevel(s.level)];
  const grew = vs.smoke !== undefined && vs.smoke > 0;
  const zero = s.status === 'active' && s.candles === 0;
  const lfElapsed = vs.lastFlameElapsed;
  const lfPlaying =
    zero &&
    !a.reducedScares &&
    lfElapsed !== undefined &&
    Number.isFinite(lfElapsed) &&
    lfElapsed < LAST_FLAME_MS.total;
  const endKind: 'win' | 'loss' | null =
    s.status === 'won' && vs.ending !== 'loss'
      ? 'win'
      : s.status === 'lost' && vs.ending !== 'win'
        ? 'loss'
        : null;
  const stageCls =
    'pg-stage' +
    (endKind !== null ? ` pg-stage--ending-${endKind}` : '') +
    (endKind !== null && vs.endingFresh === true ? ' pg-stage--ending-enter' : '') +
    (zero ? ' pg-stage--lastflame' : '') +
    (lfPlaying ? ' pg-stage--lf-playing' : '') +
    (s.status === 'won' ? ' pg-stage--won' : '') +
    (s.status === 'lost' ? ' pg-stage--lost' : '') +
    (a.reducedScares ? ' pg-stage--reduced' : '') +
    (vs.animate ? ' pg-anim' : '') +
    (grew ? ' pg-stage--grew' : '') +
    ` pg-loc-${loc.id}`;
  let vars =
    `--pg-dark:${a.darkness};--pg-ghost-o:${a.ghostOpacity};--pg-ghost-s:${a.ghostScale};` +
    `--pg-skel-o:${a.skeletonOpacity};--pg-mist-o:${a.mistOpacity};--pg-moon-o:${a.moonOpacity}`;
  if (lfPlaying && lfElapsed !== undefined) vars += `;--pg-lf-t:-${Math.max(0, Math.round(lfElapsed))}ms`;
  if (grew) {
    // Previous stage values for the one-shot growth keyframes.
    const prev = atmosphereFor({
      candles: s.candles + 1,
      status: 'active',
      reducedScares: vs.progress.reducedScares,
    });
    vars +=
      `;--pg-from-dark:${prev.darkness};--pg-from-ghost-o:${prev.ghostOpacity};` +
      `--pg-from-ghost-s:${prev.ghostScale};--pg-from-skel-o:${prev.skeletonOpacity}`;
  }
  return (
    `<div class="pg-scene-wrap" data-region="scene" aria-hidden="true">` +
    `<div class="${stageCls}" data-stage="${a.stage}" data-candles="${s.candles}" data-location="${loc.id}"${loc.artFile === null ? ' data-art="missing"' : ''} style="${vars}">` +
    `<div class="pg-art pg-art-room"></div>` +
    `<div class="pg-art pg-art-dark"></div>` +
    `<div class="pg-art pg-art-mist"></div>` +
    `<div class="pg-art pg-art-skel pg-art-skel-left"></div>` +
    `<div class="pg-art pg-art-skel pg-art-skel-right"></div>` +
    (extra ? `<div class="pg-art pg-art-skel pg-art-skel-extra"></div>` : '') +
    `<div class="pg-art pg-art-ghost"></div>` +
    (vs.smoke !== undefined && vs.smoke > 0
      ? `<div class="pg-smoke pg-smoke-wisp" aria-hidden="true" data-smoke="${vs.smoke}"></div>`
      : '') +
    renderScene({
      inputs: s.inputs,
      displayed: s.displayed,
      candles: s.candles,
      revision: s.revision,
      atmosphere: a,
      animate: vs.animate,
      art: 'image',
      ...(s.status === 'active' ? {} : { ended: s.status }),
    }) +
    (zero ? lastFlameHtml(a.reducedScares, lfElapsed) : '') +
    `</div></div>`
  );
}

// ------------------------------------------------------------- control strip

function switchButton(index: number, value: Bit, active: boolean): string {
  const letter = INPUT_NAMES[index] ?? '?';
  const name = `Switch ${letter}`;
  return (
    `<button type="button" class="pg-switch" aria-pressed="${value === 1 ? 'true' : 'false'}" ` +
    `data-act="toggle" data-index="${index}" data-focus-key="sw-${letter.toLowerCase()}" aria-label="${name}"${active ? '' : ' disabled'}>` +
    `<span class="pg-bit">${letter}: ${bitText(value)}</span></button>`
  );
}

function latestText(s: GateState): string {
  const last = s.evidence[s.evidence.length - 1];
  if (last === undefined) return 'Latest: no tests yet';
  return `Latest: ${inputsText(last.inputs)} → ${bitText(last.out)}`;
}

export function stripHtml(s: GateState): string {
  const active = s.status === 'active';
  const out =
    s.displayed === 'untested'
      ? `Lantern: ${esc(MSG.untested)}`
      : `Lantern: ${bitText(s.displayed)}`;
  const testDisabled = !active || s.candles <= 0 || s.pendingRepeat;
  let extra = '';
  if (active && s.pendingRepeat) {
    extra =
      `<div class="pg-repeat" data-repeat-warning>` +
      `<p class="pg-warning">${esc(MSG.repeatWarning)}</p>` +
      `<button type="button" class="pg-btn" data-act="confirm-repeat" data-focus-key="confirm-repeat">${esc(MSG.repeatConfirm)}</button>` +
      `<button type="button" class="pg-btn pg-btn-quiet" data-act="cancel-repeat" data-focus-key="cancel-repeat">${esc(MSG.repeatCancel)}</button>` +
      `</div>`;
  } else if (active && s.candles === 0) {
    extra = `<p class="pg-warning" data-no-candles>${esc(ZERO_CANDLE_MESSAGE)}</p>`;
    if (canRevealClue(s)) {
      extra +=
        `<p class="pg-clue-hint">${esc(ZERO_CANDLE_CLUE_HINT)}</p>` +
        `<button type="button" class="pg-btn" data-act="reveal-clue" data-focus-key="clue">${esc(MSG.revealClue)}</button>`;
    }
  }
  const hit = contradictionFor(s);
  const clueList =
    s.clues.length > 0
      ? `<div class="pg-clues" data-region="clues">` +
        `<p class="pg-clues-title">Provided clues (not your tests)</p>` +
        `<ul>${s.clues
          .map((c) =>
            c === hit?.row && hit.source === 'clue'
              ? `<li class="pg-bit pg-row-contradicts">Clue: ${esc(inputsText(c.inputs))} → ${bitText(c.out)} <span class="pg-contradicts-tag">${CONTRADICTS_TEXT}</span></li>`
              : `<li class="pg-bit">Clue: ${esc(inputsText(c.inputs))} → ${bitText(c.out)}</li>`,
          )
          .join('')}</ul></div>`
      : '';
  const switches = s.inputs.map((v, i) => switchButton(i, v, active)).join('');
  return (
    `<section class="pg-panel pg-strip" data-region="switches" aria-label="Controls">` +
    `<div class="pg-strip-row">` +
    switches +
    `<p class="pg-output pg-bit" data-lantern-text>${out}</p>` +
    `</div>` +
    `<div class="pg-strip-row">` +
    `<button type="button" class="pg-btn pg-btn-primary" data-act="test" data-focus-key="test"${testDisabled ? ' disabled' : ''}>${esc(MSG.testButton)}</button>` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="open-evidence" data-focus-key="evidence" aria-haspopup="dialog">${esc(MSG.evidence)} (${s.evidence.length})</button>` +
    `<p class="pg-latest pg-bit">${esc(latestText(s))}</p>` +
    `</div>` +
    extra +
    clueList +
    `</section>`
  );
}

// --------------------------------------------------------------- hypotheses

function hypothesisCard(
  s: GateState,
  b: GateId,
  cls: Partial<Record<GateId, Classification>>,
): string {
  const info = GATE_INFO[b];
  const c = cls[b];
  const contradiction = c !== undefined && c.status === 'ruled-out' ? c.contradiction : null;
  const rejected = s.rejected.includes(b);
  const checked = s.selected === b;
  let statusLine: string;
  if (rejected) {
    statusLine = 'Already guessed — not it';
  } else if (contradiction !== null) {
    const provided = s.clues.includes(contradiction) ? ' — provided clue' : '';
    statusLine = `✕ Ruled out by ${inputsText(contradiction.inputs)} (${litWord(contradiction.out)})${provided}`;
  } else {
    statusLine = '✓ Matches tests so far';
  }
  const state = contradiction !== null ? 'ruled-out' : 'possible';
  const why =
    contradiction !== null ? `<p class="pg-card-why">${esc(explainWrong(b, s.evidence, s.clues))}</p>` : '';
  const kind = info.kindNote !== undefined ? `<p class="pg-card-kind">${esc(info.kindNote)}</p>` : '';
  return (
    `<div class="pg-card" data-state="${state}"${rejected ? ' data-rejected="true"' : ''}>` +
    `<label class="pg-card-main">` +
    `<input type="radio" name="pg-hyp" data-act="select" data-focus-key="hyp-${b}" value="${b}"${checked ? ' checked' : ''}${rejected ? ' disabled' : ''}>` +
    `<span class="pg-card-label">${esc(info.label)}</span> ` +
    `<span class="pg-card-tech">${esc(info.technical)}</span> ` +
    `<span class="pg-card-desc">${esc(info.summary)}</span> ` +
    `<span class="pg-card-status">${esc(statusLine)}</span>` +
    `</label>` +
    `<details class="pg-card-more"><summary>Why?</summary>` +
    `<p class="pg-card-long">${esc(info.description)}</p>${kind}${why}</details>` +
    `</div>`
  );
}

export function hypothesesHtml(s: GateState): string {
  const identifyDisabled = s.status !== 'active' || s.selected === null;
  const cls = classify(s.candidates, [...s.evidence, ...s.clues]);
  const many = s.candidates.length > 4 ? ' pg-cards--many' : '';
  const summary = matchSummary(s);
  return (
    `<section class="pg-panel pg-hypotheses" data-region="hypotheses" data-allow-labels>` +
    `<h2>${esc(HEADING)}</h2>` +
    `<p class="pg-match-summary" data-match-count="${summary.count}">${esc(summary.text)}</p>` +
    `<p class="pg-note">${esc(HYPOTHESIS_NOTE)}</p>` +
    `<fieldset><legend class="pg-sr">Candidate rules for this level</legend>` +
    `<div class="pg-cards${many}">` +
    s.candidates.map((b) => hypothesisCard(s, b, cls)).join('') +
    `</div></fieldset>` +
    `<button type="button" class="pg-btn pg-btn-primary" data-act="diagnose" data-focus-key="diagnose"${identifyDisabled ? ' disabled' : ''}>${esc(MSG.identify)}</button>` +
    `</section>`
  );
}

// ------------------------------------------------------------------ feedback

export function feedbackHtml(s: GateState): string {
  const fb = s.lastFeedback;
  let inner = '';
  if (fb !== null) {
    if (fb.id.startsWith('wrong-')) {
      inner = `<p><strong>Diagnosis feedback:</strong> ${esc(fb.text)}</p>`;
      const hit = contradictionFor(s);
      if (hit !== null) {
        const who = hit.source === 'clue' ? 'provided clue' : 'your test';
        inner +=
          `<p class="pg-contradict-line pg-bit" data-contradiction>` +
          `Contradicting row: ${esc(inputsText(hit.row.inputs))} → ${hit.row.out === 1 ? 'ON' : 'OFF'} (${who})</p>`;
      }
    } else if (fb.id.startsWith('ambiguous-')) {
      inner = `<p class="pg-feedback-ambiguous"><strong>Diagnosis feedback:</strong> ${esc(fb.text)}</p>`;
    } else if (fb.id.startsWith('won-') || fb.id.startsWith('lost-')) {
      inner = `<p>${esc(fb.text)}</p>`;
    }
  }
  // A labelled group, not a live region: the controller's sr-only
  // data-live="feedback" element is the single announcer. This container is
  // rebuilt on every render, and text inserted with a new live region is
  // often not announced, so making it live too would also double-announce.
  return `<div class="pg-feedback" data-region="feedback" data-allow-labels role="group" aria-label="Diagnosis feedback">${inner}</div>`;
}

// -------------------------------------------------------------------- result

const SOURCE_TEXT: Record<RowSource, string> = {
  tested: 'Tested',
  clue: 'Clue',
  unseen: 'Unseen',
};

/** Total row-reveal time of the Unveiling animation, in seconds. */
const UNVEIL_SECONDS = 1.6;

/**
 * The Unveiling for a won round: gate name and standard symbol, the full
 * truth table with a visible source for each row, and a separate
 * "Truth-table demonstration" indicator. Outputs come from evaluate() and
 * nothing here reads or changes displayed, evidence or clues.
 * Returns '' unless the round is won.
 */
export function buildUnveilingBody(s: GateState, animating: boolean): string {
  if (s.status !== 'won') return '';
  const info = GATE_INFO[s.behavior];
  const symbol = gateSymbolSvg(s.behavior);
  const standard = hasStandardSymbol(s.behavior);
  const symbolNote = standard
    ? `Standard symbol: ${info.label}`
    : `${info.label}: a fault, not a standard gate, so it has no standard symbol`;
  const rows = rowSources(s.inputCount, s.evidence, s.clues).map((r) => ({
    ...r,
    out: evaluate(s.behavior, r.inputs),
  }));
  const step = `${(UNVEIL_SECONDS / rows.length).toFixed(2)}s`;
  const letters = inputLetters(s.inputCount);
  const body = rows
    .map(
      (r, i) =>
        `<tr class="pg-urow pg-row--${r.source}" style="--pg-i:${i}">` +
        `<td class="pg-bit">${esc(letters.map((l, k) => `${l}=${r.inputs[k]}`).join(' '))}</td>` +
        `<td class="pg-bit">${bitText(r.out)}</td>` +
        `<td class="pg-usrc">${SOURCE_TEXT[r.source]}</td></tr>`,
    )
    .join('');
  const demo =
    `<div class="pg-demo" data-region="demonstration">` +
    `<p class="pg-demo-label">Truth-table demonstration</p>` +
    (animating
      ? `<p class="pg-demo-live pg-bit" aria-hidden="true">` +
        rows
          .map(
            (r, i) =>
              `<span class="pg-demo-step" style="--pg-i:${i};--pg-step:${step}">` +
              `${esc(inputsText(r.inputs))} → ${bitText(r.out)}</span>`,
          )
          .join('') +
        `</p>`
      : '') +
    `<p class="pg-demo-final pg-bit">${animating ? 'Showing every input combination.' : 'Every input combination shown.'}</p>` +
    `</div>`;
  return (
    `<div class="pg-unveil${animating ? ' pg-unveil--animating' : ''}" data-region="unveiling">` +
    `<div class="pg-unveil-head">${symbol}` +
    `<p class="pg-unveil-name"><strong>${esc(info.label)}</strong> <span class="pg-card-tech">${esc(info.technical)}</span></p></div>` +
    `<p class="pg-note pg-unveil-symbol">${esc(symbolNote)}</p>` +
    `<table class="pg-utable" aria-label="Truth table of the hidden gate" style="--pg-step:${step}">` +
    `<thead><tr><th scope="col">Inputs</th><th scope="col">Output</th><th scope="col">Source</th></tr></thead>` +
    `<tbody>${body}</tbody></table>` +
    demo +
    (animating
      ? `<button type="button" class="pg-btn pg-btn-quiet pg-skip" data-act="skip-unveil" data-focus-key="skip-unveil">Skip animation</button>`
      : '') +
    `</div>`
  );
}

/** Player-facing gate name, as in the Rules dialog: "Odd count (XOR)", "Always on (STUCK_ON)". */
function gateFullName(g: GateId): string {
  const info = GATE_INFO[g];
  return `${info.label} (${info.technical.replace(' (fault)', '')})`;
}

export function endingBannerHtml(s: GateState, fresh = false): string {
  if (s.status === 'active') return '';
  const kind = s.status === 'won' ? 'win' : 'loss';
  const e = ENDING[kind];
  const title = kind === 'win' && s.level === LEVEL_COUNT ? ENDING.win.finalTitle : e.title;
  // The hidden rule is named only here, and only once the round is lost.
  const line =
    kind === 'loss'
      ? `${ENDING.loss.line} ${ENDING.loss.rulePrefix} ${gateFullName(s.behavior)}.`
      : e.line;
  return (
    `<div class="pg-ending pg-ending--${kind}${fresh ? ' pg-ending--enter' : ''}" data-ending="${kind}">` +
    `<p class="pg-ending-title">${esc(title)}</p>` +
    `<p class="pg-ending-line">${esc(line)}</p>` +
    `</div>`
  );
}

export function resultHtml(s: GateState, animating = false, endingFresh = false): string {
  if (s.status === 'active') return '';
  const won = s.status === 'won';
  const title = won ? (s.guided ? 'Solved with guidance' : 'Rule identified') : 'Rule not found';
  const intro = won ? `<p>${esc(MSG.won)}</p>` : '';
  const explanation = s.lastFeedback ? s.lastFeedback.text : '';
  const out = evaluate(s.behavior, s.inputs);
  const truthBtn =
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="open-truth" data-focus-key="truth" aria-haspopup="dialog">${esc(MSG.fullTruth)}</button>`;
  const levelsBtn =
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="open-levels" data-focus-key="res-levels" aria-haspopup="dialog">${esc(MSG.chooseLevel)}</button>`;
  let actions = '';
  let complete = '';
  if (won) {
    if (s.level < LEVEL_COUNT) {
      actions += `<button type="button" class="pg-btn pg-btn-primary pg-btn-next" data-act="next-level" data-focus-key="next-level">${esc(MSG.nextLevel)}</button>`;
    } else {
      complete = `<p class="pg-campaign-complete">Campaign complete.</p>`;
    }
    actions += `<button type="button" class="pg-btn pg-btn-quiet" data-act="replay" data-focus-key="replay">${esc(MSG.replay)}</button>`;
    actions += levelsBtn;
    actions += truthBtn;
  } else {
    actions += `<button type="button" class="pg-btn pg-btn-primary" data-act="retry" data-focus-key="retry">${esc(MSG.retry)}</button>`;
    actions += levelsBtn;
    actions += `<button type="button" class="pg-btn pg-btn-quiet" data-act="open-guide" data-focus-key="res-guide" aria-haspopup="dialog">${esc(MSG.guide)}</button>`;
    actions += truthBtn;
  }
  actions += `<button type="button" class="pg-btn pg-btn-quiet" data-act="back" data-focus-key="back">${esc(MSG.backToTitle)}</button>`;
  return (
    `<section class="pg-panel pg-result" data-region="result" data-allow-labels aria-labelledby="pg-result-title">` +
    endingBannerHtml(s, endingFresh) +
    `<h2 id="pg-result-title">${esc(title)}</h2>` +
    intro +
    (won && s.guided
      ? `<p class="pg-guided">You used provided clues to finish this level.</p>`
      : '') +
    `<p class="pg-explanation">${esc(explanation)}</p>` +
    `<p class="pg-bit pg-diagnostic">Diagnostic output for ${esc(inputsText(s.inputs))}: Lantern ${bitText(out)}</p>` +
    complete +
    `<div class="pg-result-actions">${actions}</div>` +
    (won ? buildUnveilingBody(s, animating) : '') +
    `</section>`
  );
}

export function exitConfirmHtml(): string {
  return (
    `<section class="pg-panel pg-exit" data-region="exit-confirm" role="group" aria-labelledby="pg-exit-title">` +
    `<p id="pg-exit-title">${esc(MSG.leavePrompt)}</p>` +
    `<button type="button" class="pg-btn" data-act="leave" data-focus-key="leave">${esc(MSG.leave)}</button>` +
    `<button type="button" class="pg-btn pg-btn-primary" data-act="stay" data-focus-key="stay">${esc(MSG.stay)}</button>` +
    `</section>`
  );
}

// ------------------------------------------------------------------- compose

export function buildHtml(vs: ViewState): string {
  const s = vs.game;
  return (
    `<div class="pg-room">` +
    headerHtml(s, vs.menuOpen, vs.progress.reducedScares, vs.progress.soundOn) +
    (vs.confirmingExit ? exitConfirmHtml() : '') +
    `<div class="pg-grid">` +
    `<div class="pg-col pg-col-left">` +
    sceneHtml(vs) +
    stripHtml(s) +
    `</div>` +
    `<div class="pg-col pg-col-right">` +
    (s.status === 'active'
      ? feedbackHtml(s) + hypothesesHtml(s)
      : resultHtml(s, vs.unveilAnimating === true, vs.endingFresh === true)) +
    `</div>` +
    `</div>` +
    `</div>`
  );
}

export function renderGates(el: HTMLElement, vs: ViewState): void {
  el.innerHTML = buildHtml(vs);
}

// ------------------------------------------------------------------ handlers

function isGateId(v: string | null | undefined): v is GateId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(GATE_INFO, v);
}

const SIMPLE_ACTS = [
  'confirm-repeat',
  'cancel-repeat',
  'diagnose',
  'menu',
  'open-rules',
  'open-howto',
  'open-guide',
  'open-levels',
  'prev-level',
  'open-evidence',
  'open-truth',
  'toggle-scares',
  'toggle-sound',
  'open-sound',
  'test-sound',
  'preview-thunder',
  'retry-sound',
  'reveal-clue',
  'skip-unveil',
  'back',
  'leave',
  'stay',
  'next-level',
  'replay',
  'retry',
  'enter',
  'open-practice',
  'practice-check',
  'practice-explore',
  'practice-back',
  'practice-menu',
  'practice-truth',
] as const;

type SimpleKind = (typeof SIMPLE_ACTS)[number];

const SIMPLE_EVENTS: { readonly [K in SimpleKind]: Extract<UiEvent, { kind: K }> } = {
  'confirm-repeat': { kind: 'confirm-repeat' },
  'cancel-repeat': { kind: 'cancel-repeat' },
  diagnose: { kind: 'diagnose' },
  menu: { kind: 'menu' },
  'open-rules': { kind: 'open-rules' },
  'open-howto': { kind: 'open-howto' },
  'open-guide': { kind: 'open-guide' },
  'open-levels': { kind: 'open-levels' },
  'prev-level': { kind: 'prev-level' },
  'open-evidence': { kind: 'open-evidence' },
  'open-truth': { kind: 'open-truth' },
  'toggle-scares': { kind: 'toggle-scares' },
  'toggle-sound': { kind: 'toggle-sound' },
  'open-sound': { kind: 'open-sound' },
  'test-sound': { kind: 'test-sound' },
  'preview-thunder': { kind: 'preview-thunder' },
  'retry-sound': { kind: 'retry-sound' },
  'reveal-clue': { kind: 'reveal-clue' },
  'skip-unveil': { kind: 'skip-unveil' },
  back: { kind: 'back' },
  leave: { kind: 'leave' },
  stay: { kind: 'stay' },
  'next-level': { kind: 'next-level' },
  replay: { kind: 'replay' },
  retry: { kind: 'retry' },
  enter: { kind: 'enter' },
  'open-practice': { kind: 'open-practice' },
  'practice-check': { kind: 'practice-check' },
  'practice-explore': { kind: 'practice-explore' },
  'practice-back': { kind: 'practice-back' },
  'practice-menu': { kind: 'practice-menu' },
  'practice-truth': { kind: 'practice-truth' },
};

function isSimple(a: string | null | undefined): a is SimpleKind {
  return a !== null && a !== undefined && (SIMPLE_ACTS as readonly string[]).includes(a);
}

const MENU_NAV_KEYS: readonly string[] = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Escape'];

export function bindHandlers(el: HTMLElement, send: (e: UiEvent) => void): void {
  if (!el || typeof el.querySelectorAll !== 'function') return;
  const nodes = Array.from(el.querySelectorAll<HTMLElement>('[data-act]'));
  for (const node of nodes) {
    const act = node.getAttribute?.('data-act');
    const role = node.getAttribute?.('role');
    if (role === 'menuitem' || role === 'menuitemcheckbox') {
      node.addEventListener?.('keydown', (ev: Event) => {
        const key = (ev as KeyboardEvent).key;
        if (key === 'Tab') {
          send({ kind: 'menu-key', key });
        } else if (MENU_NAV_KEYS.includes(key)) {
          ev.preventDefault();
          send({ kind: 'menu-key', key });
        }
      });
    }
    if (act === 'leave' || act === 'stay') {
      // Escape on the leave prompt acts as "Stay here".
      node.addEventListener?.('keydown', (ev: Event) => {
        if ((ev as KeyboardEvent).key === 'Escape') {
          ev.preventDefault();
          send({ kind: 'stay' });
        }
      });
    }
    if (act === 'toggle') {
      node.addEventListener?.('click', () => {
        const index = Number.parseInt(node.getAttribute('data-index') ?? '', 10);
        if (Number.isInteger(index) && index >= 0) send({ kind: 'toggle', index });
      });
    } else if (act === 'test') {
      let heldRepeat = false;
      node.addEventListener?.('keydown', (ev: Event) => {
        heldRepeat = (ev as KeyboardEvent).repeat === true;
      });
      node.addEventListener?.('click', (ev: Event) => {
        const detail = (ev as MouseEvent).detail;
        const ignore = (typeof detail === 'number' && detail > 1) || heldRepeat;
        heldRepeat = false;
        send({ kind: 'test', ignore });
      });
    } else if (act === 'select') {
      node.addEventListener?.('change', () => {
        const v = node.getAttribute('value');
        if (isGateId(v)) send({ kind: 'select', behavior: v });
      });
    } else if (act === 'set-volume') {
      const emit = (): void => {
        const live = (node as Partial<HTMLInputElement>).value;
        const raw = typeof live === 'string' ? live : (node.getAttribute('value') ?? '');
        const n = Number.parseInt(raw, 10);
        if (Number.isFinite(n)) send({ kind: 'set-volume', value: Math.min(100, Math.max(0, n)) / 100 });
      };
      node.addEventListener?.('input', emit);
      node.addEventListener?.('change', emit);
    } else if (act === 'choose-level') {
      node.addEventListener?.('click', () => {
        const level = Number.parseInt(node.getAttribute('data-level') ?? '', 10);
        if (Number.isInteger(level) && level >= 1) send({ kind: 'choose-level', level });
      });
    } else if (act === 'practice-gate' || act === 'practice-example') {
      node.addEventListener?.('click', () => {
        const g = node.getAttribute('data-gate');
        const gate = PRACTICE_GATES.find((x) => x === g);
        if (gate !== undefined) {
          send(act === 'practice-gate' ? { kind: 'practice-gate', gate } : { kind: 'practice-example', gate });
        }
      });
    } else if (act === 'practice-toggle') {
      node.addEventListener?.('click', () => {
        const index = Number.parseInt(node.getAttribute('data-index') ?? '', 10);
        if (Number.isInteger(index) && index >= 0) send({ kind: 'practice-toggle', index });
      });
    } else if (act === 'practice-predict') {
      node.addEventListener?.('click', () => {
        const raw = node.getAttribute('data-bit');
        if (raw === '0' || raw === '1') send({ kind: 'practice-predict', bit: raw === '1' ? 1 : 0 });
      });
    } else if (act === 'header-sound') {
      node.addEventListener?.('click', () => send({ kind: 'toggle-sound' }));
    } else if (isSimple(act)) {
      const event = SIMPLE_EVENTS[act];
      node.addEventListener?.('click', () => send(event));
    }
  }
}

// ----------------------------------------------------------------- practice

/** The practice state's input count, narrowed for allInputVectors. Practice only ever builds 1, 2 or 3 inputs. */
function practiceArity(ps: PracticeState): 1 | 2 | 3 {
  const n = ps.inputs.length;
  if (n === 1 || n === 2 || n === 3) return n;
  throw new RangeError(`Practice state has an unsupported input count: ${n}`);
}

/**
 * Body of the Practice truth-table dialog. Lists every row's output as general
 * reference. The current row is highlighted only when the output is already
 * shown (explore mode, or after Check), so nothing is revealed early.
 */
export function buildPracticeTruthBody(ps: PracticeState): string {
  return (
    `<p class="pg-note">Reference table for this gate.</p>` + practiceTable(ps, shownOutput(ps) !== null)
  );
}

function practiceTable(ps: PracticeState, highlight: boolean): string {
  const arity = practiceArity(ps);
  const letters = inputLetters(arity);
  const current = inputKey(ps.inputs);
  const head = letters.map((l) => `<th scope="col">${l}</th>`).join('');
  const rows = allInputVectors(arity)
    .map((v) => {
      const hit = highlight && inputKey(v) === current;
      return (
        `<tr${hit ? ' class="pg-prow--current"' : ''}>` +
        v.map((b) => `<td class="pg-bit">${b}</td>`).join('') +
        `<td class="pg-bit">${evaluate(ps.gate as GateId, v)}` +
        (hit ? ` <span class="pg-contradicts-tag">Current inputs</span>` : '') +
        `</td></tr>`
      );
    })
    .join('');
  return (
    `<table class="pg-table" aria-label="${esc(GATE_INFO[ps.gate].technical)} truth table">` +
    `<thead><tr>${head}<th scope="col">Output</th></tr></thead><tbody>${rows}</tbody></table>`
  );
}

/** Pumpkin centre y positions for 1, 2 or 3 inputs in the 400x200 practice mechanism. */
const PRAC_PUMPKIN_Y: Record<1 | 2 | 3, readonly number[]> = {
  1: [100],
  2: [60, 140],
  3: [40, 100, 160],
};
/** Where each input wire meets the gate symbol (symbol drawn at x 150, y 68, scale 2). */
const PRAC_GATE_IN_Y: Record<1 | 2 | 3, readonly number[]> = {
  1: [100],
  2: [88, 112],
  3: [88, 100, 112],
};

/**
 * Decorative practice scene: mild fixed-level room art with a pumpkins, gate and
 * lantern mechanism. aria-hidden: the real controls and text live in the panels.
 * It never changes with right or wrong answers, only with the switches and lantern.
 */
function practiceSceneHtml(ps: PracticeState, shown: Bit | null): string {
  const n = practiceArity(ps);
  const ys = PRAC_PUMPKIN_Y[n];
  const ins = PRAC_GATE_IN_Y[n];
  let wires = '';
  let pumpkins = '';
  ps.inputs.forEach((v, i) => {
    const y = ys[i] ?? 100;
    const ey = ins[i] ?? 100;
    const on = v === 1;
    const letter = INPUT_NAMES[i] ?? '?';
    wires += `<path class="pg-pwire${on ? ' pg-pwire--on' : ''}" d="M62 ${y} H104 L134 ${ey} H154"/>`;
    pumpkins +=
      `<g class="pg-ppump ${on ? 'pg-ppump--on' : 'pg-ppump--off'}" data-pumpkin="${i}">` +
      `<ellipse class="pg-ppump-glow" cx="40" cy="${y}" rx="34" ry="28"/>` +
      `<ellipse class="pg-ppump-body" cx="40" cy="${y}" rx="22" ry="17"/>` +
      `<path class="pg-ppump-stem" d="M40 ${y - 17} v-6 h5"/>` +
      `<path class="pg-ppump-face" d="M31 ${y - 5} l5 -2 l0 6 z M44 ${y - 5} l5 2 l0 4 z M32 ${y + 5} q8 6 16 0"/>` +
      `<text class="pg-ppump-label" x="40" y="${y + 33}" text-anchor="middle">${letter} ${on ? 'ON' : 'OFF'}</text>` +
      `</g>`;
  });
  const lanternState = shown === null ? 'untested' : shown === 1 ? 'on' : 'off';
  const lanternText = shown === null ? 'UNTESTED' : shown === 1 ? 'ON' : 'OFF';
  const outWire = `<path class="pg-pwire${shown === 1 ? ' pg-pwire--on' : ''}" d="M278 100 H324"/>`;
  const lantern =
    `<g class="pg-plantern pg-plantern--${lanternState}" data-practice-lantern="${lanternState}">` +
    `<path class="pg-plantern-chain" d="M350 0 V46 M346 8 h8 M346 18 h8 M346 28 h8 M346 38 h8"/>` +
    `<ellipse class="pg-plantern-glow" cx="350" cy="100" rx="42" ry="52"/>` +
    `<path class="pg-plantern-cap" d="M332 56 H368 L360 46 H340 Z"/>` +
    `<rect class="pg-plantern-body" x="332" y="56" width="36" height="88" rx="8"/>` +
    `<text class="pg-plantern-label" x="350" y="105" text-anchor="middle">${lanternText}</text>` +
    `<path class="pg-plantern-base" d="M334 144 H366 V152 H334 Z"/>` +
    `</g>`;
  return (
    `<div class="pg-prac-wrap"><div class="pg-prac-scene" aria-hidden="true" data-practice-scene data-location="${locationForScreen('practice')}" data-art="missing">` +
    `<div class="pg-prac-art pg-prac-art-room"></div>` +
    `<div class="pg-prac-art pg-prac-dim"></div>` +
    `<div class="pg-prac-art pg-prac-ghost"></div>` +
    `<div class="pg-prac-art pg-prac-skel-left"></div>` +
    `<div class="pg-prac-art pg-prac-skel-right"></div>` +
    `<div class="pg-prac-art pg-prac-mist"></div>` +
    `<svg class="pg-prac-mech" viewBox="0 0 400 200" preserveAspectRatio="xMidYMid meet" focusable="false">` +
    wires +
    outWire +
    pumpkins +
    `<g class="pg-pgate-sym" transform="translate(150 68) scale(2)">${gateSymbolSvg(ps.gate)}</g>` +
    lantern +
    `</svg></div></div>`
  );
}

/**
 * The Practice room: a calm space to learn the seven standard gates.
 * No candles, guesses or darkness. Faint, fixed-level room art sits behind the
 * mechanism. The lantern output stays hidden until the learner checks a
 * prediction, or explores freely.
 */
export function buildPracticeHtml(
  ps: PracticeState,
  opts: { reducedScares: boolean; soundOn?: boolean; menuOpen?: boolean },
): string {
  const soundOn = opts.soundOn ?? false;
  const menuOpen = opts.menuOpen ?? false;
  const info = GATE_INFO[ps.gate];
  const shown = shownOutput(ps);
  const result = practiceResult(ps);
  const arity = ps.inputs.length;

  const selector = PRACTICE_GATES.map((g) => {
    const on = g === ps.gate;
    return (
      `<button type="button" class="pg-btn pg-pgate${on ? ' pg-pgate--on' : ''}" data-act="practice-gate" ` +
      `data-gate="${g}" data-focus-key="practice-gate-${g}" aria-pressed="${on ? 'true' : 'false'}">${esc(GATE_INFO[g].technical)}</button>`
    );
  }).join('');

  const switches = ps.inputs
    .map((v, i) => {
      const letter = INPUT_NAMES[i] ?? '?';
      return (
        `<button type="button" class="pg-switch" data-act="practice-toggle" data-index="${i}" ` +
        `data-focus-key="practice-sw-${i}" aria-pressed="${v === 1 ? 'true' : 'false'}" aria-label="Switch ${letter}">` +
        `<span class="pg-bit">${letter}: ${bitText(v)}</span></button>`
      );
    })
    .join('');

  const lantern =
    shown === null
      ? 'Lantern: hidden until you check your prediction'
      : `Lantern: ${bitText(shown)}`;

  const predictions = ps.explore
    ? ''
    : `<div class="pg-ppredict" role="group" aria-label="Your prediction">` +
      ([1, 0] as const)
        .map(
          (b) =>
            `<button type="button" class="pg-btn pg-btn-quiet" data-act="practice-predict" data-bit="${b}" ` +
            `data-focus-key="practice-pred-${b}" aria-pressed="${ps.prediction === b ? 'true' : 'false'}">` +
            `${b === 1 ? 'Lantern ON' : 'Lantern OFF'}</button>`,
        )
        .join('') +
      `<button type="button" class="pg-btn pg-btn-primary" data-act="practice-check" data-focus-key="practice-check"` +
      `${ps.prediction === null ? ' disabled' : ''}>Check prediction</button></div>`;

  let resultBody = '';
  if (result !== null) {
    const verdict = result.correct
      ? 'Correct. Your prediction matched the lantern.'
      : 'Not quite. That is fine, you can change a switch and try again.';
    resultBody =
      `<p class="pg-presult-verdict"><strong>${esc(verdict)}</strong></p>` +
      `<p class="pg-bit">Actual output: ${bitText(result.output)}</p>` +
      `<p>${esc(result.explanation)}</p>`;
  } else if (ps.explore) {
    resultBody = `<p>${esc(explainOutput(ps.gate, ps.inputs))}</p>`;
  }

  const example = parityExample();
  const exampleBlock =
    `<details class="pg-pexample"><summary>Three-input XOR and XNOR</summary>` +
    `<p>${esc(example.text)}</p>` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="practice-example" data-gate="XOR" data-focus-key="practice-example">Try XOR with three inputs</button>` +
    `</details>`;

  const menuButton =
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="practice-menu" data-focus-key="practice-menu" ` +
    `aria-haspopup="menu" aria-expanded="${menuOpen ? 'true' : 'false'}" aria-controls="pg-practice-menu">${esc(MSG.more)}</button>`;
  const menuItem = (act: string, key: string, role: string, label: string, checked?: boolean): string => {
    const state = checked === undefined ? '' : ` aria-checked="${checked ? 'true' : 'false'}"`;
    const mark = checked === undefined ? '' : `<span class="pg-menu-check">${checked ? '✓' : ''}</span> `;
    return (
      `<li role="none"><button type="button" class="pg-menu-item" role="${role}"${state} tabindex="-1" ` +
      `data-act="${act}" data-focus-key="${key}">${mark}${esc(label)}</button></li>`
    );
  };
  const menuList = menuOpen
    ? `<ul id="pg-practice-menu" class="pg-menu" role="menu" aria-label="${esc(MSG.menuLabel)}">` +
      menuItem('open-sound', 'pm-soundset', 'menuitem', MSG.soundSettingsMenu) +
      menuItem('toggle-scares', 'pm-scares', 'menuitemcheckbox', scaresLabel(opts.reducedScares), opts.reducedScares) +
      menuItem('practice-back', 'pm-back', 'menuitem', MSG.backToTitle) +
      `</ul>`
    : '';

  return (
    `<div class="pg-practice${opts.reducedScares ? ' pg-practice--reduced' : ''}" data-region="practice" data-allow-labels>` +
    `<header class="pg-practice-head">` +
    `<h1 tabindex="-1" data-focus-key="practice-title">Practice room</h1>` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="toggle-sound" data-focus-key="practice-sound" aria-pressed="${soundOn ? 'true' : 'false'}">${esc(soundLabel(soundOn))}</button>` +
    `<button type="button" class="pg-btn pg-btn-primary" data-act="enter" data-focus-key="practice-enter">${esc(MSG.enterChallenge)}</button>` +
    guideButtonHtml() +
    `<div class="pg-menu-wrap">${menuButton}${menuList}</div>` +
    `</header>` +
    `<div class="pg-practice-body">` +
    `<div class="pg-practice-scenecol">${practiceSceneHtml(ps, shown)}</div>` +
    `<div class="pg-practice-side">` +
    `<section class="pg-panel pg-practice-gates" aria-label="Choose a gate">` +
    `<h2>Choose a gate</h2><div class="pg-pgates" role="group" aria-label="Gate">${selector}</div></section>` +
    `<section class="pg-panel pg-practice-info" aria-label="About this gate">` +
    `<h2>${esc(info.label)} <span class="pg-card-tech">${esc(info.technical)}</span></h2>` +
    `<div class="pg-pinfo"><div class="pg-psymbol">${gateSymbolSvg(ps.gate)}</div>` +
    `<p>${esc(RULE_LINES[ps.gate])}</p></div>` +
    `</section>` +
    `<section class="pg-panel pg-practice-bench" aria-label="Try it">` +
    `<button type="button" class="pg-btn pg-btn-quiet pg-pmode" data-act="practice-explore" data-practice-mode ` +
    `data-focus-key="practice-explore" aria-pressed="${ps.explore ? 'true' : 'false'}">` +
    `${ps.explore ? 'Mode: Explore freely' : 'Mode: Predict then check'} ` +
    `<span class="pg-pmode-alt">(switch to ${ps.explore ? 'Predict then check' : 'Explore freely'})</span></button>` +
    `<div class="pg-strip-row">${switches}` +
    `<p class="pg-output pg-bit" data-lantern-text>${esc(lantern)}</p></div>` +
    predictions +
    `<div class="pg-presult" role="status" data-practice-result>${resultBody}</div>` +
    `<button type="button" class="pg-btn pg-btn-quiet" data-act="practice-truth" data-focus-key="practice-truth" aria-haspopup="dialog">Show truth table</button>` +
    `</section>` +
    ((ps.gate === 'XOR' || ps.gate === 'XNOR') && arity >= 2 ? exampleBlock : '') +
    `</div></div>` +
    `</div>`
  );
}
