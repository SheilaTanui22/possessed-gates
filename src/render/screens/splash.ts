// src/render/screens/splash.ts
import type { GameMode } from '../../state/gameState.js';
import type { Difficulty } from '../../scenarios/library.js';
import type { Dispatch } from '../app.js';
import { modeSummary } from '../modeRules.js';

export function renderSplash(
  app: HTMLElement,
  mode: GameMode,
  difficulty: Difficulty,
  dispatch: Dispatch,
  onOpenGates?: () => void
): void {
  const gatesSection = onOpenGates
    ? `
      <section class="hb-exp hb-exp--gates" aria-labelledby="hb-gates-title">
        <h2 id="hb-gates-title">Possessed Gates \u2014 logic mysteries</h2>
        <p class="hb-exp__line">Test two pumpkin switches and find the rule hiding in the lantern. Three candles, two guesses.</p>
        <div class="splash-actions">
          <button type="button" class="enter-btn" id="enter-gates" data-pg-entry>Enter Possessed Gates</button>
        </div>
      </section>`
    : '';

  app.innerHTML = `
    <main class="splash-screen hb-start">
      <h1>Haunted Bench</h1>
      <p class="splash-subtitle">Two haunted puzzles. Pick one.</p>
      <div class="hb-exp-grid">${gatesSection}
      <section class="hb-exp hb-exp--workshop" aria-labelledby="hb-workshop-title">
      <h2 id="hb-workshop-title">Electrical Workshop \u2014 circuit troubleshooting</h2>
      <p class="hb-exp__line">Find the fault in a dark lighthouse circuit using a multimeter.</p>
      <p class="hb-group-label" id="hb-mode-label">Workshop mode</p>
      <div class="mode-select" role="group" aria-label="Workshop mode">
        <button
          class="mode-btn ${mode === 'challenge' ? 'mode-btn--active' : ''}"
          data-mode="challenge"
          aria-pressed="${mode === 'challenge'}"
        >Challenge Mode<br><small>5 candles \u00b7 limited measurements</small></button>
        <button
          class="mode-btn ${mode === 'learning' ? 'mode-btn--active' : ''}"
          data-mode="learning"
          aria-pressed="${mode === 'learning'}"
        >Learning Mode<br><small>Unlimited \u00b7 hints available</small></button>
      </div>
      <p class="hb-group-label" id="hb-difficulty-label">Workshop difficulty</p>
      <div class="difficulty-select" role="group" aria-label="Workshop difficulty">
        <button
          class="difficulty-btn ${difficulty === 'easy' ? 'difficulty-btn--active' : ''}"
          data-difficulty="easy"
          aria-pressed="${difficulty === 'easy'}"
        >Easy<br><small>Open-circuit faults</small></button>
        <button
          class="difficulty-btn ${difficulty === 'hard' ? 'difficulty-btn--active' : ''}"
          data-difficulty="hard"
          aria-pressed="${difficulty === 'hard'}"
        >Hard<br><small>Degraded connections and voltage drops</small></button>
      </div>
      <p class="mode-summary" role="status">${modeSummary(mode)}</p>
      <div class="splash-actions">
        <button type="button" class="panel-btn" data-open-dialog="rules" aria-haspopup="dialog">Workshop rules</button>
        <button class="enter-btn" id="enter-workshop">Enter the workshop</button>
      </div>
      </section>
      </div>
    </main>
  `;

  app.querySelectorAll<HTMLElement>('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      dispatch({ type: 'MODE_SELECTED', mode: btn.dataset['mode'] as GameMode });
    });
  });

  app.querySelectorAll<HTMLElement>('.difficulty-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      dispatch({ type: 'DIFFICULTY_SELECTED', difficulty: btn.dataset['difficulty'] as Difficulty });
    });
  });

  app.querySelector('#enter-workshop')?.addEventListener('click', () => {
    dispatch({ type: 'ENTER_WORKSHOP' });
  });

  app.querySelector('#enter-gates')?.addEventListener('click', () => onOpenGates?.());
}
