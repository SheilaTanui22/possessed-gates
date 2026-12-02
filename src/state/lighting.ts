// src/state/lighting.ts
import type { GameMode, GameState } from './gameState.js';
import { CHALLENGE_CANDLES } from './gameState.js';

/** Scene darkness: 0 = fully lit, 1 = fully dark. One fifth darker per candle lost; Learning never darkens. */
export function overlayOpacityFor(mode: GameMode, candleCount: number): number {
  if (mode === 'learning') return 0;
  const clamped = Math.min(CHALLENGE_CANDLES, Math.max(0, candleCount));
  return (CHALLENGE_CANDLES - clamped) / CHALLENGE_CANDLES;
}

/** Darkness for whichever screen is showing. Splash and success are fully lit. */
export function overlayOpacityForState(state: GameState): number {
  switch (state.screen) {
    case 'splash':
    case 'success':
      return 0;
    case 'playing':
    case 'failure':
    case 'ended':
      return overlayOpacityFor(state.playing.mode, state.playing.candleCount);
  }
}
