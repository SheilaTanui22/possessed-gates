// src/render/app.ts
import type { GameMode, GameState, PlayingState } from '../state/gameState.js';
import { CHALLENGE_MAX_ATTEMPTS } from '../state/gameState.js';
import { overlayOpacityForState } from '../state/lighting.js';
import { availableDialogs, dialogButtonLabel } from '../state/workshop.js';
import { renderCandleIndicator } from './candleIndicator.js';
import { bindDialogTriggers, initDialogs, refreshDialog } from './dialogController.js';
import { escapeHtml } from './html.js';
import { reduceApp } from '../state/flow.js';
import type { AppEvent } from '../state/flow.js';
import type { Difficulty } from '../scenarios/library.js';
import { renderSplash } from './screens/splash.js';
import { renderSuccess } from './screens/success.js';
import { renderFailure } from './screens/failure.js';
import { renderEnded } from './screens/ended.js';
import { renderCircuitSvg } from './circuitSvg.js';
import { renderMultimeter } from './multimeter.js';
import { renderDiagnosisPanel } from './diagnosisPanel.js';
import { mountGates } from '../gates/controller.js';

export type { AppEvent } from '../state/flow.js';
export type Dispatch = (event: AppEvent) => void;

type RoundState = Exclude<GameState, { screen: 'splash' }>;

let state: GameState = { screen: 'splash' };
let currentMode: GameMode = 'challenge';
let currentDifficulty: Difficulty = 'easy';
let view: 'workshop' | 'gates' = 'gates';

const dispatch: Dispatch = (event: AppEvent): void => {
  if (event.type === 'MODE_SELECTED') { currentMode = event.mode; render(); return; }
  if (event.type === 'DIFFICULTY_SELECTED') { currentDifficulty = event.difficulty; render(); return; }
  state = reduceApp(state, event, { mode: currentMode, difficulty: currentDifficulty, rng: Math.random });
  render();
};

function applyLighting(): void {
  document.documentElement.style.setProperty('--overlay-opacity', String(overlayOpacityForState(state)));
}

function render(): void {
  const app = document.getElementById('app');
  if (!app) return;
  if (view === 'gates') return;
  initDialogs();
  renderScreen(app);
  bindDialogTriggers(app);
  applyLighting();
  refreshDialog(state, currentMode, dispatch);
}

function openGates(): void {
  const app = document.getElementById('app');
  if (!app) return;
  view = 'gates';
  document.documentElement.style.setProperty('--overlay-opacity', '0');
  mountGates(app);
}

function renderScreen(app: HTMLElement): void {
  if (state.screen === 'splash') {
    renderSplash(app, currentMode, currentDifficulty, dispatch, openGates);
    return;
  }
  const stage = renderShell(app, state);
  switch (state.screen) {
    case 'playing':
      renderPlayingStage(stage, state.playing, dispatch);
      return;
    case 'failure':
      renderFailure(stage, state, dispatch);
      return;
    case 'success':
      renderSuccess(stage, state, dispatch);
      return;
    case 'ended':
      renderEnded(stage, state, dispatch);
      return;
  }
}

function renderShell(app: HTMLElement, round: RoundState): HTMLElement {
  const playing = round.playing;
  const modeLabel = playing.mode === 'challenge' ? 'Challenge' : 'Learning';
  const difficultyLabel = playing.difficulty === 'easy' ? 'Easy' : 'Hard';

  const status = playing.mode === 'challenge'
    ? `<div id="candle-panel"></div><p class="attempts-status">Diagnosis attempts left: ${Math.max(0, CHALLENGE_MAX_ATTEMPTS - playing.attemptsUsed)}</p>`
    : '<p class="status-note">Learning: unlimited measurements, no candles</p>';

  const buttons = availableDialogs(round)
    .map(id => `<button type="button" class="panel-btn" data-open-dialog="${id}" aria-haspopup="dialog">${escapeHtml(dialogButtonLabel(id, round))}</button>`)
    .join('');

  const symptom = round.screen === 'playing' || round.screen === 'failure'
    ? `<p class="symptom">${escapeHtml(playing.scenario.symptom)}</p>`
    : '';

  app.innerHTML = `
    <div class="workshop">
      <header class="topbar">
        <div class="topbar__id"><h1 class="topbar__title">Haunted Bench</h1><span class="topbar__meta">${modeLabel} \u00b7 ${difficultyLabel}</span></div>
        <div class="topbar__status">${status}</div>
        <nav class="topbar__actions" aria-label="Panels">${buttons}</nav>
      </header>
      ${symptom}
      <main class="stage" id="stage"></main>
    </div>
  `;

  const candleEl = app.querySelector<HTMLElement>('#candle-panel');
  if (candleEl) renderCandleIndicator(candleEl, playing);

  const stage = app.querySelector<HTMLElement>('#stage');
  if (!stage) throw new Error('Stage element missing');
  return stage;
}

function renderPlayingStage(stage: HTMLElement, playing: PlayingState, dispatch: Dispatch): void {
  stage.innerHTML = `
    <div class="playing-grid">
      <div class="col-left"><div id="circuit-panel"></div><div id="multimeter"></div></div>
      <div class="col-right"><div id="diagnosis-area"></div></div>
    </div>
  `;

  const circuitEl = stage.querySelector<HTMLElement>('#circuit-panel');
  const meterEl = stage.querySelector<HTMLElement>('#multimeter');
  const diagEl = stage.querySelector<HTMLElement>('#diagnosis-area');

  if (circuitEl) renderCircuitSvg(circuitEl, playing, dispatch);
  if (meterEl) renderMultimeter(meterEl, playing, dispatch);
  if (diagEl) renderDiagnosisPanel(diagEl, playing, dispatch);
}

export function initApp(): void {
  if (view === 'gates') openGates();
  else render();
}
