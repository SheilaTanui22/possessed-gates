// src/gates/__tests__/feedbackPlacement.test.ts
import { describe, it, expect } from 'vitest';
import { newRound, reduce } from '../game.js';
import type { GateState } from '../game.js';
import { buildHtml } from '../view.js';
import { DEFAULT_PROGRESS } from '../progress.js';

function wrongOnLevel7(): GateState {
  const tested = reduce(newRound(7, () => 0), { type: 'TEST' });
  for (const behavior of tested.candidates) {
    if (behavior === tested.behavior) continue;
    const after = reduce(reduce(tested, { type: 'SELECT', behavior }), { type: 'DIAGNOSE' });
    if (after.lastFeedback?.id.startsWith('wrong-')) return after;
  }
  throw new Error('no wrong guess found');
}

describe('diagnosis feedback placement', () => {
  it('renders before the first card on level 7 and is a labelled group, not a second live region', () => {
    const game = wrongOnLevel7();
    const h = buildHtml({
      game,
      progress: { ...DEFAULT_PROGRESS, seenGates: [] },
      menuOpen: false,
      confirmingExit: false,
      animate: false,
    });
    const fb = h.indexOf('data-region="feedback"');
    expect(fb).toBeGreaterThan(-1);
    expect(fb).toBeLessThan(h.indexOf('class="pg-card"'));
    expect(fb).toBeLessThan(h.indexOf('data-act="diagnose"'));
    expect(h).toContain('Diagnosis feedback:');
    const tag = h.slice(h.lastIndexOf('<div', fb), h.indexOf('>', fb) + 1);
    expect(tag).toContain('role="group"');
    expect(tag).not.toContain('aria-live');
  });
});
