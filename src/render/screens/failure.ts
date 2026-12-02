// src/render/screens/failure.ts
import type { GameState } from '../../state/gameState.js';
import { CHALLENGE_CANDLES } from '../../state/gameState.js';
import { failureActions } from '../../state/flow.js';
import { escapeHtml } from '../html.js';
import type { Dispatch } from '../app.js';

export function renderFailure(
  stage: HTMLElement,
  state: Extract<GameState, { screen: 'failure' }>,
  dispatch: Dispatch
): void {
  const { feedback, playing } = state;
  const actions = failureActions(playing.mode);
  const challenge = playing.mode === 'challenge';
  const retryLabel = challenge ? 'Try again' : 'Retry';

  let body: string;
  if (challenge) {
    const attemptsLeft = feedback.attemptsLeft ?? 0;
    const noun = attemptsLeft === 1 ? 'attempt' : 'attempts';
    body = `
      <p class="result-line">${escapeHtml(feedback.detail)}</p>
      <p class="result-line">${attemptsLeft} diagnosis ${noun} left \u00b7 ${playing.candleCount} of ${CHALLENGE_CANDLES} candles left</p>
      <p class="result-note">Try again continues the same case with your readings and remaining candles. You cannot start a new challenge until this round ends.</p>`;
  } else {
    const hint = feedback.hint !== null
      ? `<div class="hint-box" role="status" aria-label="Hint"><strong>Hint:</strong> ${escapeHtml(feedback.hint)}</div>`
      : '';
    body = `
      <p class="result-line">Your case and measurements are kept.</p>
      <details class="more"><summary>Why it does not fit, and a hint</summary><p>${escapeHtml(feedback.detail)}</p>${hint}</details>`;
  }

  const retryBtn = actions.retry
    ? `<button class="retry-btn" id="retry">${retryLabel}</button>`
    : '';
  const explanationBtn = actions.showExplanation
    ? '<button class="explain-btn" id="show-explanation">Show explanation</button>'
    : '';
  const newChallengeBtn = actions.newChallenge
    ? '<button class="new-challenge-btn" id="new-challenge">New challenge</button>'
    : '';

  stage.innerHTML = `
    <section class="result-card result-card--failure" aria-labelledby="result-title">
      <h2 id="result-title">Incorrect diagnosis</h2>
      <p class="result-summary">${escapeHtml(feedback.summary)}</p>
      ${body}
      <div class="result-actions">${retryBtn}${explanationBtn}${newChallengeBtn}</div>
    </section>
  `;

  stage.querySelector('#retry')?.addEventListener('click', () => dispatch({ type: 'RETRY' }));
  stage.querySelector('#show-explanation')?.addEventListener('click', () => dispatch({ type: 'SHOW_EXPLANATION' }));
  stage.querySelector('#new-challenge')?.addEventListener('click', () => dispatch({ type: 'NEW_CHALLENGE' }));
}
