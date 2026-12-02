// src/render/evidenceLog.ts
import type { PlayingState } from '../state/gameState.js';
import { formatVoltage } from './multimeter.js';

export function renderEvidenceLog(el: HTMLElement, playing: PlayingState): void {
  const { evidenceLog } = playing;

  if (evidenceLog.length === 0) {
    el.innerHTML = `
      <div class="evidence-log" role="log" aria-label="Measurement evidence log" aria-live="polite">
        <p class="log-empty">No measurements recorded yet.</p>
      </div>
    `;
    return;
  }

  const rows = evidenceLog.map(entry => {
    const resultText = entry.result.kind === 'voltage'
      ? formatVoltage(entry.result.value)
      : 'floating';
    return `<li class="log-entry">${entry.index}. ${entry.red} \u2192 ${entry.black}: <strong>${resultText}</strong></li>`;
  }).join('');

  el.innerHTML = `
    <div class="evidence-log" role="log" aria-label="Measurement evidence log" aria-live="polite">
      <ul class="log-list">${rows}</ul>
    </div>
  `;

  // Scroll to bottom
  const log = el.querySelector('.evidence-log');
  if (log) log.scrollTop = log.scrollHeight;
}
