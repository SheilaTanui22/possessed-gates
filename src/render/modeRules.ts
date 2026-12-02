// src/render/modeRules.ts
import type { GameMode } from '../state/gameState.js';
import { CHALLENGE_CANDLES, CHALLENGE_MAX_ATTEMPTS } from '../state/gameState.js';

export interface ModeRules {
  title: string;
  points: string[];
}

export function modeRules(mode: GameMode): ModeRules {
  if (mode === 'challenge') {
    return {
      title: 'Challenge mode rules',
      points: [
        `You start with ${CHALLENGE_CANDLES} candles. Each time you press Measure, one candle burns out and the room grows darker.`,
        'Placing or moving probes is free. Only pressing Measure costs a candle.',
        'Each wrong diagnosis also burns one candle (never below zero).',
        `You get ${CHALLENGE_MAX_ATTEMPTS} diagnosis attempts on the same case. After a wrong answer you can only try again; you cannot start a new challenge until the round ends. Retry keeps your case, readings and candles; it does not refill them.`,
        'At zero candles you cannot measure, but you can still submit a diagnosis while attempts remain.',
        'No hints. The fault is explained when the round ends.',
      ],
    };
  }
  return {
    title: 'Learning mode',
    points: [
      'Unlimited measurements and steady lighting. There are no candles.',
      'Press Hint for a clue built from your own readings. Each press gives a stronger hint, up to level 3.',
      'A wrong diagnosis keeps your measurements, shows which reading contradicts your choice, and lets you Retry the same case.',
      'Show explanation ends the round and reveals the fault.',
    ],
  };
}

/** One-line summary of a mode for the splash screen. */
export function modeSummary(mode: GameMode): string {
  return mode === 'challenge'
    ? `${CHALLENGE_CANDLES} candles, ${CHALLENGE_MAX_ATTEMPTS} diagnosis attempts, no hints. Each measurement burns a candle.`
    : 'Unlimited measurements, steady light and progressive hints.';
}

export function renderModeRules(el: HTMLElement, mode: GameMode): void {
  const rules = modeRules(mode);
  const items = rules.points.map(p => `<li>${p}</li>`).join('');
  el.innerHTML = `
    <section class="mode-rules" aria-label="${rules.title}">
      <h3>${rules.title}</h3>
      <ul>${items}</ul>
    </section>
  `;
}
