// src/render/dialogs.ts
//
// Pure dialog content builders. Content is derived only from game state.
import type { GameMode, GameState, PlayingState } from '../state/gameState.js';
import { MAX_HINT_LEVEL } from '../state/gameState.js';
import type { DialogId } from '../state/workshop.js';
import { activeMode, availableDialogs, evidenceCount } from '../state/workshop.js';
import { explainScenario } from '../state/feedback.js';
import { modeRules } from './modeRules.js';
import { escapeHtml } from './html.js';

export interface DialogView {
  title: string;
  bodyHtml: string;
}

function playingOf(state: GameState): PlayingState | null {
  return state.screen === 'splash' ? null : state.playing;
}

/** Content for a dialog, or null when that dialog is not available for the state. */
export function dialogView(id: DialogId, state: GameState, splashMode: GameMode): DialogView | null {
  if (!availableDialogs(state).includes(id)) return null;
  const playing = playingOf(state);

  switch (id) {
    case 'evidence':
      return { title: `Evidence log (${evidenceCount(state)})`, bodyHtml: '<div data-slot="evidence"></div>' };

    case 'rules': {
      const rules = modeRules(activeMode(state, splashMode));
      const items = rules.points.map(p => `<li>${escapeHtml(p)}</li>`).join('');
      return { title: rules.title, bodyHtml: `<ul class="dialog-list">${items}</ul>` };
    }

    case 'hints': {
      if (playing === null) return null;
      const level = playing.hintLevel;
      const status = level === 0
        ? 'No hint requested yet.'
        : `Hint level ${level} of ${MAX_HINT_LEVEL}.`;
      const hint = playing.hintText !== null
        ? `<div class="hint-box" role="status" aria-label="Hint"><strong>Hint:</strong> ${escapeHtml(playing.hintText)}</div>`
        : '<p class="dialog-note">Ask for a hint when you are stuck. Hints are built from your own readings.</p>';
      const atMax = level >= MAX_HINT_LEVEL;
      const label = atMax ? 'All hint levels shown' : level === 0 ? 'Show first hint' : 'Show next hint';
      return {
        title: 'Hints',
        bodyHtml:
          `<p class="dialog-note">${status}</p>${hint}` +
          `<p><button type="button" class="hint-next-btn" data-dispatch="HINT_REQUESTED" data-focus-key="hint-next"${atMax ? ' disabled' : ''}>${label}</button></p>`,
      };
    }

    case 'explanation': {
      if (playing === null) return null;
      const explanation = explainScenario(playing.scenario);
      const lines = explanation.lines.map(l => `<li>${escapeHtml(l)}</li>`).join('');
      return {
        title: 'Explanation',
        bodyHtml:
          `<h3>${escapeHtml(explanation.title)}</h3>` +
          `<p class="fault-label"><strong>Fault:</strong> ${escapeHtml(explanation.faultLabel)}</p>` +
          `<ul class="dialog-list">${lines}</ul>`,
      };
    }
  }
}
