// src/render/multimeter.ts
import type { PlayingState } from '../state/gameState.js';

export function formatVoltage(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const abs = Math.abs(rounded);
  const sign = rounded < 0 ? '-' : '';
  return `${sign}${abs.toFixed(2)} V DC`;
}

export function renderMultimeter(
  el: HTMLElement,
  playing: PlayingState,
  dispatch: (e: any) => void
): void {
  const { multimeterDisplay, probes, candleCount, mode } = playing;

  let displayText: string;
  let displayClass: string;
  switch (multimeterDisplay.kind) {
    case 'blank':    displayText = '\u2014'; displayClass = 'meter-blank'; break;
    case 'voltage':  displayText = formatVoltage(multimeterDisplay.value); displayClass = 'meter-voltage'; break;
    case 'floating': displayText = 'Undefined — floating node'; displayClass = 'meter-floating'; break;
    case 'error':    displayText = 'ERR'; displayClass = 'meter-error'; break;
  }

  const bothPlaced = probes.red !== null && probes.black !== null;
  const candlesExhausted = mode === 'challenge' && candleCount <= 0;
  const measureDisabled = !bothPlaced || candlesExhausted;

  el.innerHTML = `
    <div class="multimeter">
      <div class="meter-display ${displayClass}" aria-live="polite" aria-label="Multimeter reading">${displayText}</div>
      <div class="probe-status">
        <span class="probe-red">Red: ${probes.red ?? '—'}</span>
        <span class="probe-black">Black: ${probes.black ?? '—'}</span>
      </div>
      <button
        class="measure-btn"
        id="measure-btn"
        aria-label="Measure voltage"
        ${measureDisabled ? 'disabled' : ''}
      >Measure</button>
      ${candlesExhausted ? '<p class="no-measures-msg" role="status">No measurements remaining — submit your diagnosis.</p>' : ''}
    </div>
  `;

  if (!measureDisabled) {
    el.querySelector('#measure-btn')?.addEventListener('click', () => {
      dispatch({ type: 'MEASURE' });
    });
  }
}
