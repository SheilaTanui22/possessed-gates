// src/render/candleIndicator.ts
import type { PlayingState } from '../state/gameState.js';
import { CHALLENGE_CANDLES } from '../state/gameState.js';

function litCount(count: number): number {
  return Math.min(CHALLENGE_CANDLES, Math.max(0, Math.floor(count)));
}

/** One boolean per candle slot: true = lit. */
export function candleStates(count: number): boolean[] {
  const lit = litCount(count);
  return Array.from({ length: CHALLENGE_CANDLES }, (_, i) => i < lit);
}

export function candleAriaLabel(count: number): string {
  return `Candles remaining: ${litCount(count)} of ${CHALLENGE_CANDLES}`;
}

function candleSvg(lit: boolean): string {
  const top = lit
    ? '<ellipse cx="20" cy="14" rx="5" ry="9"></ellipse>'
    : '<path d="M20 20 q-5 -6 0 -12"></path>';
  return `<svg class="candle ${lit ? 'candle--lit' : 'candle--out'}" viewBox="0 0 40 80" width="40" height="80" aria-hidden="true">
      <rect x="12" y="28" width="16" height="44" rx="2"></rect>
      <line x1="20" y1="22" x2="20" y2="28"></line>
      ${top}
    </svg>`;
}

export function renderCandleIndicator(el: HTMLElement, playing: PlayingState): void {
  if (playing.mode !== 'challenge') {
    el.innerHTML = '';
    return;
  }
  const lit = litCount(playing.candleCount);
  const candles = candleStates(playing.candleCount).map(candleSvg).join('');
  el.innerHTML = `
    <div class="candle-panel" role="status" aria-live="polite" aria-label="${candleAriaLabel(playing.candleCount)}">
      <div class="candle-row">${candles}</div>
      <span class="candle-count">${lit} of ${CHALLENGE_CANDLES} candles left</span>
      <span class="candle-placeholder">(placeholder art)</span>
    </div>
  `;
}
