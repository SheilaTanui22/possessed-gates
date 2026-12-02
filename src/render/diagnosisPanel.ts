// src/render/diagnosisPanel.ts
import type { PlayingState } from '../state/gameState.js';
import { CHALLENGE_MAX_ATTEMPTS } from '../state/gameState.js';
import type { FaultId } from '../simulation/types.js';
import { FAULT_LABELS } from '../scenarios/library.js';
import type { Dispatch } from './app.js';

export function renderDiagnosisPanel(
  el: HTMLElement,
  playing: PlayingState,
  dispatch: Dispatch
): void {
  const { diagnosisSelection, candleCount, mode } = playing;
  const submitDisabled = diagnosisSelection === null;
  const attemptsLeft = Math.max(0, CHALLENGE_MAX_ATTEMPTS - playing.attemptsUsed);
  const attemptsNote = mode === 'challenge'
    ? `<p class="attempts-note" role="status">Diagnosis attempts left: ${attemptsLeft}</p>`
    : '';

  const options = playing.scenario.candidates.map(id => ({ id, label: FAULT_LABELS[id] })).map(opt => `
    <label class="diagnosis-option">
      <input
        type="radio"
        name="diagnosis"
        value="${opt.id}"
        ${diagnosisSelection === opt.id ? 'checked' : ''}
        aria-label="${opt.label}"
      />
      ${opt.label}
    </label>
  `).join('');

  const candleNote = mode === 'challenge' && candleCount === 0
    ? '<p class="candle-zero-note" role="status">All measurements spent. Submit your best diagnosis.</p>'
    : '';

  el.innerHTML = `
    <div class="diagnosis-panel">
      <h3>Diagnose the fault</h3>
      ${attemptsNote}
      ${candleNote}
      <fieldset class="diagnosis-fieldset" role="listbox" aria-label="Select fault diagnosis">
        <legend>Select the faulty component:</legend>
        ${options}
      </fieldset>
      <button
        class="submit-btn"
        id="submit-diagnosis"
        aria-label="Submit diagnosis"
        ${submitDisabled ? 'disabled' : ''}
      >Submit Diagnosis</button>
    </div>
  `;

  el.querySelectorAll<HTMLInputElement>('input[name="diagnosis"]').forEach(radio => {
    radio.addEventListener('change', () => {
      dispatch({ type: 'DIAGNOSIS_SELECTED', fault: radio.value as FaultId });
    });
  });

  if (!submitDisabled) {
    el.querySelector('#submit-diagnosis')?.addEventListener('click', () => {
      dispatch({ type: 'DIAGNOSIS_SUBMITTED' });
    });
  }
}
