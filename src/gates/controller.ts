// src/gates/controller.ts
// The only gates module that touches the DOM. Owns a persistent shell inside
// #app: a re-rendered content child, two live regions and its own dialog.
// Screens: 'title' (campaign entry) and 'room' (one round).

import { atmosphereFor } from './atmosphere.js';
import { candleEffect, endingFor, lossThunder } from './effects.js';
import { GhostAudio, defaultAudioDeps, soundStatusText } from './audio.js';
import type { AudioCue, SoundStatus } from './audio.js';
import { DIALOG_TITLES, MSG } from './content.js';
import type { DialogKind } from './content.js';
import { newRound, reduce } from './game.js';
import { LAST_FLAME_MS, lastFlameTriggers } from './lastFlame.js';
import type { GateAction, GateState } from './game.js';
import { LEVEL_COUNT, getLevel } from './levels.js';
import type { Level } from './levels.js';
import {
  defaultStorage,
  isUnlocked,
  loadProgress,
  markGatesSeen,
  recordWin,
  saveProgress,
  setLastLevel,
  setReducedScares,
  setSound,
  setVolume,
  unseenGates,
} from './progress.js';
import type { CampaignProgress, StorageLike } from './progress.js';
import { initialPractice, practiceReduce, practiceResult } from './practice.js';
import type { PracticeState } from './practice.js';
import {
  bindHandlers,
  buildEvidenceBody,
  buildPracticeHtml,
  buildPracticeTruthBody,
  buildGateIntroBody,
  buildHowToBody,
  buildHtml,
  buildLevelsBody,
  buildRulesBody,
  buildSoundBody,
  buildTitleHtml,
  buildTruthTableBody,
} from './view.js';
import type { UiEvent } from './view.js';

export interface MountOptions {
  rng?: () => number;
  /** undefined: use localStorage when available. null: no persistence. */
  storage?: StorageLike | null;
  /** undefined: new GhostAudio with the default deps. null: no sound at all. */
  audio?: GhostAudio | null;
}

// ------------------------------------------------------------- pure helpers

/** Leaving needs confirmation only for an active round with progress. */
export function shouldConfirmExit(game: GateState): boolean {
  return (
    game.status === 'active' &&
    (game.evidence.length > 0 ||
      game.clues.length > 0 ||
      game.candles < 3 ||
      game.attemptsLeft < 2)
  );
}

/**
 * The only data sound may depend on. Carries no hidden behavior. The title
 * screen (no game) uses the calm cue.
 */
export function audioCueFor(game: GateState | null, reducedScares: boolean): AudioCue {
  if (game === null) return { candles: 3, status: 'active', reducedScares };
  return { candles: game.candles, status: game.status, reducedScares };
}

/** A live region announces only when a new message id arrives. */
export function liveMessageChanged(prev: string | null, id: string | null): boolean {
  return id !== null && id !== prev;
}

/**
 * Roving index for the More menu. ArrowDown/ArrowUp wrap, Home and End jump,
 * any other key (or an empty menu) returns null. A current index below zero
 * means no item is focused yet.
 */
export function nextMenuIndex(current: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowDown':
      return current < 0 ? 0 : (current + 1) % count;
    case 'ArrowUp':
      return current < 0 ? count - 1 : (current - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** Dialogs to show, in order, when a level starts. */
export function introDialogs(
  p: CampaignProgress,
  level: Level,
  notesShown: ReadonlySet<number>,
): DialogKind[] {
  const out: DialogKind[] = [];
  if (!p.introSeen) out.push('howto');
  if (unseenGates(p, level).length > 0 || (level.note !== undefined && !notesShown.has(level.id))) {
    out.push('gates');
  }
  return out;
}

/** The level after this one, or null after the last. */
export function nextLevelOf(level: number): number | null {
  return level >= LEVEL_COUNT ? null : level + 1;
}

// ------------------------------------------------------------ module state

let rootEl: HTMLElement | null = null;
let contentEl: HTMLElement | null = null;
let outcomeEl: HTMLElement | null = null;
let feedbackEl: HTMLElement | null = null;
let dialogEl: HTMLDialogElement | null = null;
let dialogTitleEl: HTMLElement | null = null;
let dialogBodyEl: HTMLElement | null = null;

let screen: 'title' | 'room' | 'practice' = 'title';
/** Practice room state. Never persisted and never touches progress. */
let practice: PracticeState = initialPractice();
let progress: CampaignProgress = loadProgress(null);
let storage: StorageLike | null = null;
let game: GateState | null = null;
let confirmingExit = false;
let pendingLevel: number | null = null;
let menuOpen = false;
let dialogKind: DialogKind | null = null;
let dialogReturnKey = 'title';
let dialogQueue: DialogKind[] = [];
let animate = false;
let rng: () => number = Math.random;
let seenOutcome: string | null = null;
let seenFeedback: string | null = null;
let shownNotes = new Set<number>();
let audio: GhostAudio | null = null;
let gestureArmed = false;
let soundTestResult: 'ok' | 'silent' | null = null;
let thunderPreviewResult: 'played' | 'off' | 'reduced' | 'failed' | null = null;
let visibilityBound = false;
/** Incrementing id of the last smoke one-shot, and the one waiting for the next render (0 = none). */
let smokeCounter = 0;
let pendingSmoke = 0;
/** True while the Unveiling row animation runs. Presentation only, never in GateState. */
let unveilAnimating = false;
let unveilToken = 0;
const UNVEIL_MS = 2200;

/** Round identity, incremented in startLevel. Presentation only, never in GateState. */
let roundSeq = 0;
/** The zero-candle sequence of one round: set once, on the step candles first reach 0. */
let lastFlame: { round: number; startedAt: number } | null = null;
let lastFlameTimer: ReturnType<typeof setTimeout> | null = null;
/** The ending of one round: recorded once, on the step the round is won or lost. Presentation only. */
let ending: { round: number; kind: 'win' | 'loss' } | null = null;
/** True until the render that follows the step reaching the ending consumes it. */
let pendingEnding = false;

function clearEnding(): void {
  ending = null;
  pendingEnding = false;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/** Cancels the sequence timer and forgets the sequence. Stops a pending breath swell. */
function clearLastFlame(): void {
  const pending = lastFlameTimer !== null || lastFlame !== null;
  if (lastFlameTimer !== null) {
    clearTimeout(lastFlameTimer);
    lastFlameTimer = null;
  }
  lastFlame = null;
  if (pending) audio?.stopCues();
}

function prefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches === true
    );
  } catch {
    return false;
  }
}

/** Stops the animation and invalidates any pending end-of-animation timer. */
function clearUnveil(): void {
  unveilAnimating = false;
  unveilToken++;
}

function startUnveil(): void {
  clearUnveil();
  if (prefersReducedMotion()) return;
  unveilAnimating = true;
  const token = unveilToken;
  const round = game;
  setTimeout(() => {
    if (token !== unveilToken || !unveilAnimating || game !== round || !contentEl) return;
    unveilAnimating = false;
    rerenderUi();
  }, UNVEIL_MS);
}

// ------------------------------------------------------------------- audio

/** Playback status. Separate from the saved preference; 'off' without audio. */
function soundStatus(): SoundStatus {
  return audio ? audio.status : 'off';
}

function soundBodyHtml(): string {
  return buildSoundBody(progress, soundStatus(), soundTestResult, thunderPreviewResult);
}

/**
 * Re-renders the status line and the Sound dialog without moving focus
 * away from the control that had it. Safe to call after async changes.
 */
function refreshSoundStatus(): void {
  if (!contentEl) return;
  const text = soundStatusText(soundStatus(), progress.soundOn);
  for (const n of Array.from(contentEl.querySelectorAll<HTMLElement>('[data-sound-status]'))) {
    n.textContent = text;
    n.setAttribute('data-status', soundStatus());
  }
  if (dialogKind === 'sound' && dialogBodyEl) {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const id = active && dialogBodyEl.contains(active) ? (active as HTMLElement).id : '';
    setDialogBody(soundBodyHtml());
    if (id) {
      const again = dialogBodyEl.querySelector<HTMLElement>(`#${id}`);
      (again ?? dialogBodyEl.querySelector<HTMLElement>('#pg-sound-toggle'))?.focus();
    }
  }
}

function onVisibilityChange(): void {
  // GhostAudio updates its own status from the same event, and resume is
  // async, so look again shortly after.
  setTimeout(refreshSoundStatus, 0);
  setTimeout(refreshSoundStatus, 300);
}

function currentCue(): AudioCue {
  // Practice room: calm library bed (restrained breath, rare quiet creaks). No hidden-rule data.
  if (screen === 'practice') {
    return { candles: 3, status: 'active', reducedScares: progress.reducedScares, mode: 'library' };
  }
  // Title: same mild steady level as Practice, with no creak scheduler.
  if (screen === 'title') return { ...audioCueFor(null, progress.reducedScares), mode: 'practice' };
  return audioCueFor(screen === 'room' ? game : null, progress.reducedScares);
}

function updateAudio(): void {
  audio?.update(currentCue());
}

function disarmGesture(): void {
  if (!gestureArmed) return;
  gestureArmed = false;
  if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    document.removeEventListener('pointerdown', onFirstGesture, true);
    document.removeEventListener('keydown', onFirstGesture, true);
  }
}

/** First user interaction after load: start audio that was left on last session. */
function onFirstGesture(): void {
  disarmGesture();
  if (audio && progress.soundOn) void audio.enable(progress.volume, currentCue());
}

function armGesture(): void {
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
  document.addEventListener('pointerdown', onFirstGesture, true);
  document.addEventListener('keydown', onFirstGesture, true);
  gestureArmed = true;
}

// ------------------------------------------------------------------- shell

function shellHtml(): string {
  return (
    `<div class="pg-root">` +
    `<div data-pg-content></div>` +
    `<div class="pg-sr" role="status" aria-live="polite" data-live="outcome"></div>` +
    `<div class="pg-sr" role="status" aria-live="polite" data-live="feedback"></div>` +
    `<dialog class="pg-dialog" aria-labelledby="pg-dialog-title">` +
    `<h2 id="pg-dialog-title"></h2>` +
    `<div data-pg-dialog-body></div>` +
    `<button type="button" class="pg-btn" data-pg-dialog-close>${MSG.close}</button>` +
    `</dialog>` +
    `</div>`
  );
}

function save(): void {
  saveProgress(storage, progress);
}

// ------------------------------------------------------------------ dialogs

function dialogBodyHtml(kind: DialogKind, gatesBody: string): string {
  switch (kind) {
    case 'rules':
      return buildRulesBody();
    case 'howto':
      return buildHowToBody();
    case 'evidence':
      return game ? buildEvidenceBody(game) : '';
    case 'truth':
      return game ? buildTruthTableBody(game) : '';
    case 'levels':
      return buildLevelsBody(progress, game?.level ?? null);
    case 'gates':
      return gatesBody;
    case 'sound':
      return soundBodyHtml();
    case 'practice-truth':
      return buildPracticeTruthBody(practice);
  }
}

function setDialogBody(html: string): void {
  if (!dialogBodyEl) return;
  dialogBodyEl.innerHTML = html;
  bindHandlers(dialogBodyEl, send);
}

function openDialog(kind: DialogKind, returnKey: string): void {
  const d = dialogEl;
  if (!d) return;
  let gatesBody = '';
  if (kind === 'gates' && game) {
    const level = getLevel(game.level);
    gatesBody = buildGateIntroBody(level, unseenGates(progress, level));
    progress = markGatesSeen(progress, level.introduces);
    shownNotes.add(level.id);
    save();
  }
  dialogKind = kind;
  dialogReturnKey = returnKey;
  if (kind === 'sound') {
    soundTestResult = null;
    thunderPreviewResult = null;
  }
  if (dialogTitleEl) dialogTitleEl.textContent = DIALOG_TITLES[kind];
  setDialogBody(dialogBodyHtml(kind, gatesBody));
  if (typeof d.showModal === 'function') {
    try {
      d.showModal();
      return;
    } catch {
      // fall through to the attribute fallback
    }
  }
  d.setAttribute('open', '');
}

function openNextQueued(): boolean {
  const next = dialogQueue.shift();
  if (next === undefined) return false;
  openDialog(next, 'sw-a');
  return true;
}

/** Runs once per dialog session, whichever way it was closed. */
function finishClose(): void {
  const kind = dialogKind;
  if (kind === null) return;
  dialogKind = null;
  if (kind === 'howto' && !progress.introSeen) {
    progress = { ...progress, seenGates: progress.seenGates.slice(), introSeen: true };
    save();
  }
  if (openNextQueued()) return;
  if (screen === 'room') {
    if (kind === 'gates' || dialogReturnKey === 'sw-a') {
      if (focusKey('sw-a')) return;
    }
  }
  if (!focusKey(dialogReturnKey) && !focusKey('title') && screen === 'practice') {
    if (!focusKey('practice-truth')) focusKey('practice-title');
  }
}

function closeDialog(): void {
  const d = dialogEl;
  if (!d) return;
  if (typeof d.close === 'function' && d.hasAttribute('open')) {
    d.close();
  } else {
    d.removeAttribute('open');
  }
  finishClose();
}

/** Closes any dialog and drops the queue without moving focus. */
function closeDialogSilently(): void {
  dialogQueue = [];
  const kind = dialogKind;
  dialogKind = null;
  if (kind === 'howto' && !progress.introSeen) {
    progress = { ...progress, seenGates: progress.seenGates.slice(), introSeen: true };
    save();
  }
  const d = dialogEl;
  if (d && d.hasAttribute('open')) {
    try {
      if (typeof d.close === 'function') d.close();
    } catch {
      // ignore
    }
    d.removeAttribute('open');
  }
}

function wireDialog(): void {
  const d = dialogEl;
  if (!d) return;
  d.querySelector('[data-pg-dialog-close]')?.addEventListener('click', () => closeDialog());
  d.addEventListener('click', (ev: Event) => {
    if (ev.target === d) closeDialog();
  });
  d.addEventListener('keydown', (ev: Event) => {
    if ((ev as KeyboardEvent).key === 'Escape') {
      ev.preventDefault();
      closeDialog();
    }
  });
  // Native close (Escape through showModal) also returns focus. The event is
  // asynchronous, so ignore it when another dialog has already been opened.
  d.addEventListener('close', () => {
    if (d.hasAttribute('open')) return;
    finishClose();
  });
}

// ------------------------------------------------------------------- focus

function findKey(key: string): HTMLElement | null {
  if (!contentEl) return null;
  const nodes = Array.from(contentEl.querySelectorAll<HTMLElement>('[data-focus-key]'));
  for (const n of nodes) {
    if (n.getAttribute('data-focus-key') === key) return n;
  }
  return null;
}

function isUsable(n: HTMLElement | null): n is HTMLElement {
  return n !== null && !n.hasAttribute('disabled');
}

function focusKey(key: string): boolean {
  const n = findKey(key);
  if (isUsable(n)) {
    n.focus();
    return true;
  }
  return false;
}

function firstEnabledHypothesis(): HTMLElement | null {
  for (const b of game?.candidates ?? []) {
    const n = findKey(`hyp-${b}`);
    if (isUsable(n)) return n;
  }
  return null;
}

function restoreFocus(prevKey: string | null, endedNow: boolean): void {
  if (!game) return;
  if (endedNow) {
    for (const k of ['next-level', 'retry', 'replay', 'res-levels', 'truth']) {
      if (focusKey(k)) return;
    }
  }
  if (confirmingExit && focusKey('stay')) return;
  if (prevKey !== null && focusKey(prevKey)) return;

  const candidates: (string | HTMLElement | null)[] = [];
  if (prevKey === 'test') candidates.push('sw-a');
  else if (prevKey === 'diagnose') {
    candidates.push(game.selected ? `hyp-${game.selected}` : null, firstEnabledHypothesis());
  } else if (prevKey === 'clue' || (prevKey !== null && prevKey.startsWith('hyp-'))) {
    candidates.push(firstEnabledHypothesis());
  } else if (prevKey === 'skip-unveil') candidates.push('next-level', 'replay', 'truth');
  else if (prevKey !== null && prevKey.startsWith('mi-')) candidates.push('menu');
  else if (prevKey === 'evidence' || prevKey === 'truth') candidates.push('menu');
  else if (prevKey === 'confirm-repeat' || prevKey === 'cancel-repeat') candidates.push('test', 'sw-a');
  else if (prevKey === 'leave' || prevKey === 'stay') candidates.push('back', 'menu');
  if (game.status !== 'active') candidates.push('retry', 'replay', 'truth');

  for (const c of candidates) {
    if (c === null) continue;
    if (typeof c === 'string') {
      if (focusKey(c)) return;
    } else if (isUsable(c)) {
      c.focus();
      return;
    }
  }
  const title = findKey('title');
  if (title) title.focus();
}

function activeKey(): string | null {
  const el = typeof document !== 'undefined' ? document.activeElement : null;
  if (!el || !contentEl || !contentEl.contains(el)) return null;
  return (el as HTMLElement).getAttribute('data-focus-key');
}

// ------------------------------------------------------------- live regions

function updateLive(): void {
  const fb = game?.lastFeedback ?? null;
  if (!fb) return;
  const isOutcome =
    fb.id.startsWith('test-') || fb.id.startsWith('won-') || fb.id.startsWith('lost-');
  if (isOutcome) {
    if (liveMessageChanged(seenOutcome, fb.id)) {
      seenOutcome = fb.id;
      if (outcomeEl) outcomeEl.textContent = fb.text;
    }
  } else if (liveMessageChanged(seenFeedback, fb.id)) {
    seenFeedback = fb.id;
    if (feedbackEl) feedbackEl.textContent = fb.text;
  }
}

// ------------------------------------------------------------------ render

function setStage(): void {
  if (!rootEl) return;
  if (screen === 'room' && game) {
    const a = atmosphereFor({
      candles: game.candles,
      status: game.status,
      reducedScares: progress.reducedScares,
    });
    rootEl.setAttribute('data-stage', a.stage);
  } else {
    rootEl.removeAttribute('data-stage');
  }
}

function renderContent(): void {
  if (!contentEl) return;
  if (screen === 'room' && game) {
    // The smoke token is consumed by this render only; later renders omit it.
    const smoke = pendingSmoke;
    pendingSmoke = 0;
    const endingNow =
      ending !== null &&
      ending.round === roundSeq &&
      ((ending.kind === 'win' && game.status === 'won') ||
        (ending.kind === 'loss' && game.status === 'lost'))
        ? ending.kind
        : null;
    const endingFresh = endingNow !== null && pendingEnding;
    pendingEnding = false;
    // Elapsed time of the zero-candle sequence, so re-renders resume it in place.
    const lfElapsed =
      lastFlame !== null &&
      lastFlame.round === roundSeq &&
      game.status === 'active' &&
      game.candles === 0
        ? Math.max(0, nowMs() - lastFlame.startedAt)
        : null;
    contentEl.innerHTML = buildHtml({
      game,
      progress,
      menuOpen,
      confirmingExit,
      animate,
      unveilAnimating,
      ...(smoke > 0 ? { smoke } : {}),
      ...(endingNow !== null ? { ending: endingNow } : {}),
      ...(endingFresh ? { endingFresh: true } : {}),
      ...(lfElapsed !== null ? { lastFlameElapsed: lfElapsed } : {}),
    });
  } else if (screen === 'practice') {
    contentEl.innerHTML = buildPracticeHtml(practice, {
      reducedScares: progress.reducedScares,
      soundOn: progress.soundOn,
      menuOpen,
    });
  } else {
    contentEl.innerHTML = buildTitleHtml({ progress, soundStatus: soundStatus() });
  }
  bindHandlers(contentEl, send);
  setStage();
  // The Evidence dialog stays in step with the round while it is open.
  if (dialogKind === 'evidence' && game) setDialogBody(buildEvidenceBody(game));
  updateAudio();
}

function renderTitle(focus: string): void {
  animate = false;
  renderContent();
  if (!focusKey(focus)) focusKey('title');
}

function goTitle(): void {
  audio?.stopCues();
  clearLastFlame();
  clearEnding();
  closeDialogSilently();
  screen = 'title';
  game = null;
  menuOpen = false;
  confirmingExit = false;
  pendingLevel = null;
  clearUnveil();
  renderTitle('title');
}

function openPractice(): void {
  audio?.stopCues();
  clearLastFlame();
  clearEnding();
  closeDialogSilently();
  screen = 'practice';
  practice = initialPractice();
  game = null;
  menuOpen = false;
  confirmingExit = false;
  pendingLevel = null;
  animate = false;
  clearUnveil();
  renderContent();
  if (!focusKey('practice-title')) focusKey('practice-enter');
}

function leavePractice(): void {
  audio?.stopCues();
  practice = initialPractice();
  closeDialogSilently();
  screen = 'title';
  renderTitle('practice');
}

/** Re-renders the practice view and keeps focus on the same control. */
function applyPractice(action: Parameters<typeof practiceReduce>[1]): void {
  const prevKey = activeKey();
  const next = practiceReduce(practice, action);
  if (next === practice) return;
  practice = next;
  animate = false;
  renderContent();
  if (prevKey !== null && focusKey(prevKey)) return;
  focusKey('practice-title');
}

/** Same path for the title's Continue campaign and the practice "Enter the challenge". */
function continueCampaign(): void {
  startLevel(Math.max(1, Math.min(progress.lastLevel, progress.unlocked)));
}

/** Any practice action other than the menu itself closes an open menu, keeping focus on the active control. */
function closePracticeMenuQuietly(): void {
  if (!menuOpen) return;
  const prevKey = activeKey();
  menuOpen = false;
  animate = false;
  renderContent();
  if (prevKey !== null) focusKey(prevKey);
}

function sendPractice(e: UiEvent): void {
  if (e.kind !== 'practice-menu' && e.kind !== 'menu-key') closePracticeMenuQuietly();
  switch (e.kind) {
    case 'practice-menu':
      if (menuOpen) closeMenu(true);
      else openMenu();
      return;
    case 'menu-key':
      handleMenuKey(e.key);
      return;
    case 'practice-truth':
      openDialog('practice-truth', 'practice-truth');
      return;
    case 'open-guide':
      openDialog('howto', 'guide');
      return;
    case 'enter':
      continueCampaign();
      return;
    case 'practice-gate':
      applyPractice({ type: 'SET_GATE', gate: e.gate });
      return;
    case 'practice-example':
      applyPractice({ type: 'SET_GATE', gate: e.gate, arity: 3 });
      return;
    case 'practice-toggle': {
      const before = practice;
      applyPractice({ type: 'TOGGLE', index: e.index });
      // Neutral click: the same sound whatever the inputs or the gate.
      if (practice !== before) audio?.practiceClick();
      return;
    }
    case 'practice-predict':
      applyPractice({ type: 'PREDICT', bit: e.bit });
      return;
    case 'practice-check': {
      applyPractice({ type: 'CHECK' });
      const result = practiceResult(practice);
      if (result) audio?.practiceCheck(result.correct, result.output === 1);
      return;
    }
    case 'practice-explore':
      applyPractice({ type: 'SET_EXPLORE', on: !practice.explore });
      return;
    case 'practice-back':
      leavePractice();
      return;
    case 'toggle-scares':
      toggleScares();
      return;
    default:
      return;
  }
}

function startLevel(n: number): void {
  if (!isUnlocked(progress, n)) return;
  audio?.stopCues();
  roundSeq++;
  clearLastFlame();
  clearEnding();
  closeDialogSilently();
  game = newRound(n, rng);
  progress = setLastLevel(progress, n);
  save();
  practice = initialPractice();
  screen = 'room';
  menuOpen = false;
  confirmingExit = false;
  pendingLevel = null;
  animate = false;
  clearUnveil();
  seenOutcome = null;
  seenFeedback = null;
  if (outcomeEl) outcomeEl.textContent = '';
  if (feedbackEl) feedbackEl.textContent = '';
  renderContent();
  focusKey('title');
  dialogQueue = introDialogs(progress, getLevel(n), shownNotes);
  openNextQueued();
}

/**
 * After the consuming render: one re-render when the sequence ends (so the final
 * state shows without animation classes) and a restrained breath swell. Neither
 * runs under reduced scares; the timer is also skipped under reduced motion.
 */
function startLastFlameEffects(): void {
  if (progress.reducedScares) return;
  audio?.distantRumble();
  audio?.lastFlameBreath(LAST_FLAME_MS.unseenEnd / 1000);
  if (prefersReducedMotion()) return;
  const round = roundSeq;
  const flame = lastFlame;
  if (lastFlameTimer !== null) clearTimeout(lastFlameTimer);
  lastFlameTimer = setTimeout(() => {
    lastFlameTimer = null;
    if (round !== roundSeq || lastFlame !== flame || !game || game.status !== 'active') return;
    if (screen !== 'room' || !contentEl) return;
    rerenderUi();
  }, LAST_FLAME_MS.total + 50);
}

function apply(action: GateAction, withAnimation: boolean): void {
  if (!game) return;
  const prev = game;
  const next = reduce(prev, action);
  if (next === prev) return;
  const prevKey = activeKey();
  game = next;
  confirmingExit = false;
  pendingLevel = null;
  menuOpen = false;
  animate = withAnimation;
  const spent = candleEffect(prev.candles, next.candles).spent;
  if (spent) pendingSmoke = ++smokeCounter;
  // Zero-candle sequence: once per round, keyed by the round id (not the smoke flag).
  let beganLastFlame = false;
  if (next.status !== 'active') clearLastFlame();
  else if (lastFlameTriggers(prev, next) && lastFlame?.round !== roundSeq) {
    lastFlame = { round: roundSeq, startedAt: nowMs() };
    beganLastFlame = true;
  }
  const end = endingFor(prev, next);
  if (end !== null && ending?.round !== roundSeq) {
    ending = { round: roundSeq, kind: end };
    pendingEnding = true;
  }
  if (prev.status === 'active' && next.status === 'won') {
    progress = recordWin(progress, next.level);
    save();
    startUnveil();
  }
  renderContent();
  updateLive();
  restoreFocus(prevKey, prev.status === 'active' && next.status !== 'active');
  if (beganLastFlame) startLastFlameEffects();
  if (spent) audio?.candleSpent(next.candles, progress.reducedScares);
  if (prev.status === 'active' && next.status === 'won') audio?.success();
  if (lossThunder(prev, next, progress.reducedScares)) audio?.thunder();
}

function rerenderUi(): void {
  const prevKey = activeKey();
  animate = false;
  renderContent();
  restoreFocus(prevKey, false);
}

function closeMenu(returnFocus: boolean): void {
  if (!menuOpen) return;
  menuOpen = false;
  if (returnFocus) {
    animate = false;
    renderContent();
    focusKey(screen === 'practice' ? 'practice-menu' : 'menu');
  } else if (screen === 'practice') {
    animate = false;
    renderContent();
  } else {
    rerenderUi();
  }
}

function openMenu(): void {
  menuOpen = true;
  animate = false;
  renderContent();
  const first = contentEl?.querySelector<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]');
  first?.focus();
}

function handleMenuKey(key: string): void {
  if (!menuOpen) return;
  if (key === 'Escape' || key === 'Tab') {
    closeMenu(true);
    return;
  }
  if (!contentEl) return;
  const items = Array.from(
    contentEl.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]'),
  );
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const current = items.findIndex((n) => n === active);
  const next = nextMenuIndex(current, key, items.length);
  if (next !== null) items[next]?.focus();
}

/** Selecting a menu item closes the menu first, then opens the dialog. */
function openFromMenu(kind: DialogKind): void {
  menuOpen = false;
  animate = false;
  renderContent();
  openDialog(kind, 'menu');
}

function toggleScares(): void {
  progress = setReducedScares(progress, !progress.reducedScares);
  save();
  if (screen === 'title') {
    renderTitle('scares');
    return;
  }
  if (screen === 'practice') {
    menuOpen = false;
    animate = false;
    renderContent();
    focusKey('practice-menu');
    return;
  }
  menuOpen = false;
  animate = false;
  renderContent();
  focusKey('menu');
}

/** Re-renders whatever shows the sound state, keeping focus where the user was. */
function refreshSoundUi(): void {
  const prevKey = activeKey();
  if (dialogKind === 'sound') {
    animate = false;
    renderContent();
    setDialogBody(soundBodyHtml());
    dialogBodyEl?.querySelector<HTMLElement>('#pg-sound-toggle')?.focus();
    return;
  }
  if (screen === 'title') {
    renderTitle('sound');
    return;
  }
  if (screen === 'practice') {
    menuOpen = false;
    animate = false;
    renderContent();
    focusKey('practice-sound');
    return;
  }
  menuOpen = false;
  animate = false;
  renderContent();
  if (prevKey === 'hdr-sound' && focusKey('hdr-sound')) return;
  focusKey('menu');
}

/** Runs inside the click handler, so the AudioContext is created in a user gesture. */
function toggleSound(): void {
  const turningOn = !progress.soundOn;
  progress = setSound(progress, turningOn);
  save();
  disarmGesture();
  if (turningOn) {
    const pending = audio ? audio.enable(progress.volume, currentCue()) : Promise.resolve(false);
    refreshSoundUi();
    const owner = audio;
    void pending.then((ok) => {
      if (owner !== audio || !contentEl) return;
      if (!ok && progress.soundOn && feedbackEl) {
        // No context at all gets the plain message; other failures show Retry.
        if (owner === null || owner.status === 'failed') feedbackEl.textContent = MSG.soundFailed;
      }
      refreshSoundStatus();
    });
    return;
  }
  audio?.disable();
  soundTestResult = null;
  thunderPreviewResult = null;
  refreshSoundUi();
}

/** Click handler: enable() must start inside the user gesture. */
function retrySound(): void {
  if (!audio) return;
  if (!progress.soundOn) {
    progress = setSound(progress, true);
    save();
  }
  disarmGesture();
  const owner = audio;
  const pending = owner.enable(progress.volume, currentCue());
  soundTestResult = null;
  thunderPreviewResult = null;
  refreshSoundStatus();
  void pending.then((ok) => {
    if (owner !== audio || !contentEl) return;
    if (!ok && feedbackEl) feedbackEl.textContent = MSG.soundFailed;
    refreshSoundStatus();
  });
}

/** Click handler: plays one quiet cue and reports whether the context was running. */
function testSound(): void {
  const ok = audio ? audio.testSound() : false;
  soundTestResult = ok ? 'ok' : 'silent';
  refreshSoundStatus();
}

/**
 * Click handler: plays the loss effect once at the current volume. Touches only the
 * audio and the Sound dialog body, never the round, practice or saved progress.
 */
function previewThunder(): void {
  if (!progress.soundOn) thunderPreviewResult = 'off';
  else if (progress.reducedScares) thunderPreviewResult = 'reduced';
  else thunderPreviewResult = audio && audio.previewThunder() ? 'played' : 'failed';
  refreshSoundStatus();
}

function changeVolume(v: number): void {
  progress = setVolume(progress, v);
  save();
  audio?.setVolume(progress.volume);
  const text = `${Math.round(progress.volume * 100)}%`;
  const out = dialogBodyEl?.querySelector<HTMLElement>('[data-volume-out]') ?? null;
  if (out) {
    out.textContent = text;
    return;
  }
  if (dialogKind === 'sound') {
    setDialogBody(soundBodyHtml());
    dialogBodyEl?.querySelector<HTMLElement>('#pg-volume')?.focus();
  }
}

function chooseLevel(n: number): void {
  if (!isUnlocked(progress, n)) return;
  closeDialogSilently();
  // Current level, active round, nothing to lose: restarting would only redraw the
  // hidden rule, so just close the picker and keep the round untouched.
  if (screen === 'room' && game && game.status === 'active' && game.level === n && !shouldConfirmExit(game)) {
    focusKey('menu');
    return;
  }
  if (screen === 'room' && game && shouldConfirmExit(game)) {
    pendingLevel = n;
    menuOpen = false;
    confirmingExit = true;
    rerenderUi();
    return;
  }
  startLevel(n);
}

function sendTitle(e: UiEvent): void {
  switch (e.kind) {
    case 'enter':
      continueCampaign();
      return;
    case 'open-practice':
      openPractice();
      return;
    case 'choose-level':
      chooseLevel(e.level);
      return;
    case 'open-howto':
      openDialog('howto', 'howto');
      return;
    case 'toggle-scares':
      toggleScares();
      return;
    default:
      return;
  }
}

function sendRoom(e: UiEvent, g: GateState): void {
  switch (e.kind) {
    case 'toggle':
      apply({ type: 'TOGGLE', index: e.index }, false);
      return;
    case 'test':
      if (e.ignore) return;
      apply({ type: 'TEST' }, true);
      return;
    case 'confirm-repeat':
      apply({ type: 'CONFIRM_REPEAT' }, true);
      return;
    case 'cancel-repeat':
      apply({ type: 'CANCEL_REPEAT' }, false);
      return;
    case 'select':
      apply({ type: 'SELECT', behavior: e.behavior }, false);
      return;
    case 'diagnose':
      apply({ type: 'DIAGNOSE' }, false);
      return;
    case 'reveal-clue':
      apply({ type: 'REVEAL_CLUE' }, false);
      return;
    case 'skip-unveil':
      // Final state only. No audio: the chime already played once on the win.
      if (g.status === 'won' && unveilAnimating) {
        clearUnveil();
        rerenderUi();
      }
      return;
    case 'next-level': {
      const n = nextLevelOf(g.level);
      if (g.status === 'won' && n !== null) startLevel(n);
      return;
    }
    case 'replay':
      if (g.status === 'won') startLevel(g.level);
      return;
    case 'retry':
      if (g.status === 'lost') startLevel(g.level);
      return;
    case 'menu':
      if (menuOpen) closeMenu(true);
      else openMenu();
      return;
    case 'menu-key':
      handleMenuKey(e.key);
      return;
    case 'open-rules':
      openFromMenu('rules');
      return;
    case 'open-howto':
      openFromMenu('howto');
      return;
    case 'open-guide':
      // Dialog field only: no render, no game or audio call, so nothing replays.
      // Focus returns to the opener: the result button or the header Guide button.
      openDialog('howto', activeKey() === 'res-guide' ? 'res-guide' : 'guide');
      return;
    case 'open-levels':
      if (g.status !== 'active' && activeKey() === 'res-levels') {
        // Result screen: open in place, no re-render, so the ending does not replay.
        openDialog('levels', 'res-levels');
        return;
      }
      openFromMenu('levels');
      return;
    case 'open-evidence':
      openDialog('evidence', 'evidence');
      return;
    case 'open-truth':
      openDialog('truth', 'truth');
      return;
    case 'toggle-scares':
      toggleScares();
      return;
    case 'prev-level':
      // Same guarded path as Choose level. Never offered on Level 1.
      if (g.level > 1) chooseLevel(g.level - 1);
      return;
    case 'choose-level':
      chooseLevel(e.level);
      return;
    case 'back':
      menuOpen = false;
      if (shouldConfirmExit(g)) {
        pendingLevel = null;
        confirmingExit = true;
        rerenderUi();
      } else {
        goTitle();
      }
      return;
    case 'leave': {
      const target = pendingLevel;
      pendingLevel = null;
      confirmingExit = false;
      if (target !== null) startLevel(target);
      else goTitle();
      return;
    }
    case 'stay':
      confirmingExit = false;
      pendingLevel = null;
      rerenderUi();
      return;
    default:
      return;
  }
}

function send(e: UiEvent): void {
  if (!contentEl) return;
  switch (e.kind) {
    case 'toggle-sound':
      toggleSound();
      return;
    case 'test-sound':
      testSound();
      return;
    case 'preview-thunder':
      previewThunder();
      return;
    case 'retry-sound':
      retrySound();
      return;
    case 'set-volume':
      changeVolume(e.value);
      return;
    case 'open-sound':
      if (screen === 'practice') closePracticeMenuQuietly();
      if (screen === 'title' || !game) openDialog('sound', screen === 'practice' ? 'practice-menu' : 'soundset');
      else openFromMenu('sound');
      return;
    default:
      break;
  }
  if (screen === 'practice') {
    sendPractice(e);
    return;
  }
  if (screen === 'title' || !game) {
    sendTitle(e);
    return;
  }
  sendRoom(e, game);
}

/** Clicking anywhere outside the menu button and the menu closes the menu. */
function onDocumentClick(ev: Event): void {
  if (!menuOpen) return;
  const target = ev.target as Element | null;
  if (
    target &&
    typeof target.closest === 'function' &&
    target.closest('[data-act="menu"], #pg-menu, [data-act="practice-menu"], #pg-practice-menu') !== null
  ) {
    return;
  }
  closeMenu(false);
}

// ------------------------------------------------------------ public API

export function mountGates(app: HTMLElement, opts?: MountOptions): void {
  if (!app) return;
  rng = opts?.rng ?? Math.random;
  storage = opts?.storage === undefined ? defaultStorage() : opts.storage;
  progress = loadProgress(storage);
  screen = 'title';
  practice = initialPractice();
  game = null;
  confirmingExit = false;
  pendingLevel = null;
  menuOpen = false;
  dialogKind = null;
  dialogQueue = [];
  animate = false;
  clearUnveil();
  seenOutcome = null;
  seenFeedback = null;
  shownNotes = new Set<number>();

  disarmGesture();
  audio?.dispose();
  const audioOpt = opts?.audio;
  audio = audioOpt === undefined ? new GhostAudio(defaultAudioDeps()) : audioOpt;

  app.innerHTML = shellHtml();
  rootEl = app.querySelector<HTMLElement>('.pg-root');
  contentEl = app.querySelector<HTMLElement>('[data-pg-content]');
  outcomeEl = app.querySelector<HTMLElement>('[data-live="outcome"]');
  feedbackEl = app.querySelector<HTMLElement>('[data-live="feedback"]');
  dialogEl = app.querySelector<HTMLDialogElement>('dialog.pg-dialog');
  dialogTitleEl = app.querySelector<HTMLElement>('#pg-dialog-title');
  dialogBodyEl = app.querySelector<HTMLElement>('[data-pg-dialog-body]');

  wireDialog();
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.removeEventListener('click', onDocumentClick);
    document.addEventListener('click', onDocumentClick);
    if (!visibilityBound) {
      document.addEventListener('visibilitychange', onVisibilityChange);
      visibilityBound = true;
    }
  }
  soundTestResult = null;
  thunderPreviewResult = null;
  renderContent();
  findKey('title')?.focus();
  // Saved "sound on" never starts audio by itself; wait for the first gesture.
  if (progress.soundOn && audio) armGesture();
}

export function unmountGates(): void {
  if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
    document.removeEventListener('click', onDocumentClick);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    visibilityBound = false;
  }
  closeDialogSilently();
  clearLastFlame();
  clearEnding();
  disarmGesture();
  audio?.dispose();
  audio = null;
  rootEl = null;
  contentEl = null;
  outcomeEl = null;
  feedbackEl = null;
  dialogEl = null;
  dialogTitleEl = null;
  dialogBodyEl = null;
  game = null;
  screen = 'title';
  practice = initialPractice();
  confirmingExit = false;
  pendingLevel = null;
  menuOpen = false;
  animate = false;
  clearUnveil();
  storage = null;
}
