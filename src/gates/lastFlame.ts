// src/gates/lastFlame.ts
// Pure timing helpers for the zero-candle sequence. Presentation only: nothing
// here reads the hidden rule or changes game state.

/** Phase boundaries of the sequence, in milliseconds from the consuming render. */
export const LAST_FLAME_MS = { flameEnd: 1200, unseenEnd: 2600, total: 4200 } as const;

export type LastFlamePhase = 'flame' | 'unseen' | 'see' | 'final';

/** Phase at a given elapsed time. Negative or non-finite values count as 0. */
export function lastFlamePhase(elapsedMs: number): LastFlamePhase {
  const t = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  if (t < LAST_FLAME_MS.flameEnd) return 'flame';
  if (t < LAST_FLAME_MS.unseenEnd) return 'unseen';
  if (t < LAST_FLAME_MS.total) return 'see';
  return 'final';
}

interface CandleStatus {
  candles: number;
  status: string;
}

/** True exactly on the step where candles first reach 0 while the round stays active. */
export function lastFlameTriggers(prev: CandleStatus, next: CandleStatus): boolean {
  return (
    prev.candles > 0 && next.candles === 0 && prev.status === 'active' && next.status === 'active'
  );
}
