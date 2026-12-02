// src/render/screens/ended.ts
import type { GameState } from '../../state/gameState.js';
import { escapeHtml } from '../html.js';
import type { Dispatch } from '../app.js';

export function renderEnded(
  stage: HTMLElement,
  state: Extract<GameState, { screen: 'ended' }>,
  dispatch: Dispatch
): void {
  const exhausted = state.reason === 'attempts-exhausted';
  const heading = exhausted ? 'Out of attempts' : 'Explanation';
  const intro = exhausted
    ? 'You used both diagnosis attempts. The lighthouse stays dark.'
    : 'Here is what was wrong.';
  const { explanation } = state;

  stage.innerHTML = `
    <section class="result-card" aria-labelledby="result-title">
      <h2 id="result-title">${heading}</h2>
      <p class="result-summary">${intro}</p>
      <p class="result-line"><strong>Fault:</strong> ${escapeHtml(explanation.faultLabel)}</p>
      <div class="result-actions">
        <button type="button" class="panel-btn" data-open-dialog="explanation" aria-haspopup="dialog">Explanation</button>
        <button class="new-challenge-btn" id="new-challenge">New challenge</button>
      </div>
    </section>
  `;

  stage.querySelector('#new-challenge')?.addEventListener('click', () => dispatch({ type: 'NEW_CHALLENGE' }));
}
