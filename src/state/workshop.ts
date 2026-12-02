// src/state/workshop.ts
//
// Pure rules for which dialog panels exist for a screen.
import type { GameMode, GameState } from './gameState.js';

export type DialogId = 'evidence' | 'rules' | 'hints' | 'explanation';
export const DIALOG_IDS: readonly DialogId[] = ['evidence', 'rules', 'hints', 'explanation'];

export function isDialogId(value: string | undefined): value is DialogId {
  return value !== undefined && (DIALOG_IDS as readonly string[]).includes(value);
}

/** Dialog buttons shown for a screen. Hints exist only in Learning mode; Explanation only after a round ends. */
export function availableDialogs(state: GameState): DialogId[] {
  switch (state.screen) {
    case 'splash':
      return ['rules'];
    case 'playing':
    case 'failure':
      return state.playing.mode === 'learning' ? ['evidence', 'rules', 'hints'] : ['evidence', 'rules'];
    case 'success':
    case 'ended':
      return ['evidence', 'rules', 'explanation'];
  }
}

export function evidenceCount(state: GameState): number {
  return state.screen === 'splash' ? 0 : state.playing.evidenceLog.length;
}

/** Mode whose rules apply: the round's mode, or the splash choice before a round starts. */
export function activeMode(state: GameState, splashMode: GameMode): GameMode {
  return state.screen === 'splash' ? splashMode : state.playing.mode;
}

export function dialogButtonLabel(id: DialogId, state: GameState): string {
  switch (id) {
    case 'evidence': return `Evidence (${evidenceCount(state)})`;
    case 'rules': return 'Rules';
    case 'hints': return 'Hints';
    case 'explanation': return 'Explanation';
  }
}
