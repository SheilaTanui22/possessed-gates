// src/render/dialogController.ts
//
// DOM wiring for the single native <dialog id="hb-dialog"> that lives outside #app, so game
// re-renders never destroy it. Native showModal() supplies the focus trap, inert background and Escape.
import type { GameMode, GameState } from '../state/gameState.js';
import type { DialogId } from '../state/workshop.js';
import { availableDialogs, isDialogId } from '../state/workshop.js';
import { dialogView } from './dialogs.js';
import { renderEvidenceLog } from './evidenceLog.js';
import type { Dispatch } from './app.js';

interface DialogContext {
  state: GameState;
  splashMode: GameMode;
  dispatch: Dispatch;
}

interface DialogParts {
  dialog: HTMLDialogElement;
  title: HTMLElement;
  body: HTMLElement;
  closeBtn: HTMLElement;
}

let openId: DialogId | null = null;
let returnTarget: DialogId | null = null;
let context: DialogContext | null = null;
let initialised = false;

function parts(): DialogParts | null {
  const dialog = document.getElementById('hb-dialog');
  const title = document.getElementById('hb-dialog-title');
  const body = document.getElementById('hb-dialog-body');
  const closeBtn = document.getElementById('hb-dialog-close');
  if (
    !(dialog instanceof HTMLDialogElement) ||
    !(title instanceof HTMLElement) ||
    !(body instanceof HTMLElement) ||
    !(closeBtn instanceof HTMLElement)
  ) {
    return null;
  }
  return { dialog, title, body, closeBtn };
}

function fill(fresh: boolean): boolean {
  if (openId === null || context === null) return false;
  const p = parts();
  if (p === null) return false;
  const view = dialogView(openId, context.state, context.splashMode);
  if (view === null) return false;

  const { title, body, closeBtn } = p;
  const ctx = context;
  const savedScroll = body.scrollTop;
  const active = document.activeElement;
  const focusWasInBody = active instanceof HTMLElement && body.contains(active);
  const focusKey = focusWasInBody && active instanceof HTMLElement ? active.dataset['focusKey'] : undefined;

  title.textContent = view.title;
  body.innerHTML = view.bodyHtml;

  const slot = body.querySelector('[data-slot="evidence"]');
  if (slot instanceof HTMLElement && ctx.state.screen !== 'splash') {
    renderEvidenceLog(slot, ctx.state.playing);
  }

  body.querySelectorAll('[data-dispatch]').forEach(el => {
    if (!(el instanceof HTMLElement)) return;
    el.addEventListener('click', () => {
      if (el.dataset['dispatch'] === 'HINT_REQUESTED') {
        ctx.dispatch({ type: 'HINT_REQUESTED' });
      }
    });
  });

  body.scrollTop = fresh && openId === 'evidence' ? body.scrollHeight : savedScroll;

  if (focusKey !== undefined) {
    const target = Array.from(body.querySelectorAll('[data-focus-key]')).find(
      el => el instanceof HTMLElement && el.dataset['focusKey'] === focusKey,
    );
    if (target instanceof HTMLButtonElement && !target.disabled) {
      target.focus();
    } else if (target instanceof HTMLElement && !(target instanceof HTMLButtonElement)) {
      target.focus();
    } else {
      closeBtn.focus();
    }
  } else if (focusWasInBody) {
    closeBtn.focus();
  }
  return true;
}

export function closeDialog(): void {
  openId = null;
  const p = parts();
  if (p !== null && p.dialog.open) p.dialog.close();
}

export function initDialogs(): void {
  if (initialised) return;
  const p = parts();
  if (p === null) return;
  initialised = true;

  p.closeBtn.addEventListener('click', () => closeDialog());
  p.dialog.addEventListener('click', event => {
    if (event.target === p.dialog) closeDialog();
  });
  p.dialog.addEventListener('close', () => {
    openId = null;
    if (returnTarget !== null) {
      const trigger = document.querySelector(`[data-open-dialog="${returnTarget}"]`);
      if (trigger instanceof HTMLElement) trigger.focus();
      returnTarget = null;
    }
  });
}

export function openDialog(id: DialogId): void {
  const p = parts();
  if (p === null || context === null) return;
  if (!availableDialogs(context.state).includes(id)) return;
  openId = id;
  returnTarget = id;
  fill(true);
  if (!p.dialog.open) p.dialog.showModal();
  p.closeBtn.focus();
}

export function refreshDialog(state: GameState, splashMode: GameMode, dispatch: Dispatch): void {
  context = { state, splashMode, dispatch };
  if (openId === null) return;
  if (!fill(false)) closeDialog();
}

export function bindDialogTriggers(root: HTMLElement): void {
  root.querySelectorAll('[data-open-dialog]').forEach(el => {
    if (!(el instanceof HTMLElement)) return;
    el.addEventListener('click', () => {
      const id = el.dataset['openDialog'];
      if (isDialogId(id)) openDialog(id);
    });
  });
}
