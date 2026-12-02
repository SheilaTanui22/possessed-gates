// src/render/screens/success.ts
import type { GameState } from '../../state/gameState.js';
import type { MeasurementResult } from '../../simulation/types.js';
import { FAULT_LABELS } from '../../scenarios/library.js';
import { escapeHtml } from '../html.js';
import { formatVoltage } from '../multimeter.js';
import type { Dispatch } from '../app.js';

function lampText(result: MeasurementResult): string {
  return result.kind === 'voltage' ? formatVoltage(result.value) : 'floating';
}

const NODE_ROWS = ['TP1', 'TP2', 'TP3', 'TP4', 'TP5'] as const;

export function renderSuccess(
  stage: HTMLElement,
  state: Extract<GameState, { screen: 'success' }>,
  dispatch: Dispatch
): void {
  const { repair } = state;
  const mA = (v: number): string => `${v.toFixed(1)} mA`;

  const nodeRows = NODE_ROWS.map(
    tp => `<tr><th scope="row">${tp}</th><td>${lampText(repair.restoredNodes[tp])}</td></tr>`
  ).join('');

  stage.innerHTML = `
    <section class="result-card result-card--success" aria-labelledby="result-title">
      <div class="beam" aria-hidden="true">
        <svg viewBox="0 0 96 96" width="96" height="96">
          <text x="4" y="14" font-size="14" fill="#c8b48a" font-family="monospace">(placeholder)</text>
          <circle cx="48" cy="56" r="28" fill="none" stroke="#f0c040" stroke-width="3" opacity="0.8"/>
          <line x1="48" y1="28" x2="48" y2="18" stroke="#f0c040" stroke-width="3"/>
        </svg>
      </div>
      <h2 id="result-title">Lighthouse restored</h2>
      <p class="result-summary">You repaired: <strong>${escapeHtml(FAULT_LABELS[repair.repairedFault])}</strong></p>
      <p class="result-line">Lamp ${lampText(repair.before.lamp)} \u2192 ${lampText(repair.after.lamp)} \u00b7 Loop current ${mA(repair.before.currentMilliamps)} \u2192 ${mA(repair.after.currentMilliamps)}</p>
      <details class="more">
        <summary>Restored circuit voltages</summary>
        <table class="repair-table">
          <caption>Restored circuit (TPn relative to TP6)</caption>
          <tbody>${nodeRows}</tbody>
        </table>
      </details>
      <div class="result-actions">
        <button class="new-challenge-btn" id="new-challenge">New challenge</button>
        <button type="button" class="panel-btn" data-open-dialog="explanation" aria-haspopup="dialog">Explanation</button>
      </div>
    </section>
  `;

  stage.querySelector('#new-challenge')?.addEventListener('click', () => dispatch({ type: 'NEW_CHALLENGE' }));
}
