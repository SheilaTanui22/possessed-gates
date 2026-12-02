// src/gates/__tests__/controller.test.ts
// Pure helpers only; the controller's DOM code is not unit-tested.
import { describe, it, expect } from 'vitest';
import {
  audioCueFor,
  introDialogs,
  liveMessageChanged,
  nextLevelOf,
  nextMenuIndex,
  shouldConfirmExit,
} from '../controller.js';
import { newRound, reduce } from '../game.js';
import type { GateAction } from '../game.js';
import type { GateId } from '../logic.js';
import { getLevel } from '../levels.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import type { CampaignProgress } from '../progress.js';

const NONE: ReadonlySet<number> = new Set<number>();

function prog(over: Partial<CampaignProgress>): CampaignProgress {
  return { ...DEFAULT_PROGRESS, seenGates: [], ...over };
}

describe('introDialogs', () => {
  it('fresh progress on level 1 shows how-to then gates', () => {
    expect(introDialogs(prog({}), getLevel(1), NONE)).toEqual(['howto', 'gates']);
  });

  it('shows nothing when intro and level-1 gates are seen', () => {
    const p = prog({ introSeen: true, seenGates: ['AND', 'OR', 'STUCK_ON'] });
    expect(introDialogs(p, getLevel(1), NONE)).toEqual([]);
  });

  it('level 3 with level-1 gates seen shows gates', () => {
    const p = prog({ introSeen: true, seenGates: ['AND', 'OR', 'STUCK_ON'] });
    expect(introDialogs(p, getLevel(3), NONE)).toEqual(['gates']);
  });

  it('level 5 shows its note once', () => {
    const p = prog({ introSeen: true });
    expect(introDialogs(p, getLevel(5), NONE)).toEqual(['gates']);
    expect(introDialogs(p, getLevel(5), new Set([5]))).toEqual([]);
  });

  it('level 7 has nothing to introduce', () => {
    expect(introDialogs(prog({ introSeen: true }), getLevel(7), NONE)).toEqual([]);
  });
});

describe('nextLevelOf', () => {
  it('returns n+1 for 1..6 and null for 7', () => {
    for (let n = 1; n <= 6; n++) expect(nextLevelOf(n)).toBe(n + 1);
    expect(nextLevelOf(7)).toBeNull();
  });
});

describe('shouldConfirmExit', () => {
  const rng = () => 0;
  it('is false for a fresh round', () => {
    expect(shouldConfirmExit(newRound(1, rng))).toBe(false);
  });

  it('is true after a test', () => {
    const s = reduce(newRound(1, rng), { type: 'TEST' });
    expect(shouldConfirmExit(s)).toBe(true);
  });

  // Level 1 with rng 0: the hidden rule is AND.
  const TEST: GateAction = { type: 'TEST' };
  const TOGGLE_A: GateAction = { type: 'TOGGLE', index: 0 };
  const DIAGNOSE: GateAction = { type: 'DIAGNOSE' };
  const select = (behavior: GateId): GateAction => ({ type: 'SELECT', behavior });
  const run = (...actions: GateAction[]) =>
    actions.reduce((s, a) => reduce(s, a), newRound(1, rng));

  it('is true after a wrong guess', () => {
    // TEST at 00 gives 0, which contradicts STUCK_ON.
    const s = run(TEST, select('STUCK_ON'), DIAGNOSE);
    expect(s.status).toBe('active');
    expect(s.attemptsLeft).toBe(1);
    expect(shouldConfirmExit(s)).toBe(true);
  });

  it('is true once a clue has been revealed', () => {
    // Three tests at 00 leave AND and OR matching with no candles left.
    const spent = run(TEST, TEST, { type: 'CONFIRM_REPEAT' }, TEST, { type: 'CONFIRM_REPEAT' });
    expect(spent.candles).toBe(0);
    const withClue = reduce(spent, { type: 'REVEAL_CLUE' });
    expect(withClue.clues).toHaveLength(1);
    expect(shouldConfirmExit(withClue)).toBe(true);
  });

  it('is false after a win', () => {
    const s = run(TEST, TOGGLE_A, TEST, select('AND'), DIAGNOSE);
    expect(s.status).toBe('won');
    expect(shouldConfirmExit(s)).toBe(false);
  });

  it('is false after a loss', () => {
    // 00 gives 0 (rules out STUCK_ON); 10 gives 0 (rules out OR).
    const s = run(TEST, TOGGLE_A, TEST, select('STUCK_ON'), DIAGNOSE, select('OR'), DIAGNOSE);
    expect(s.status).toBe('lost');
    expect(shouldConfirmExit(s)).toBe(false);
  });
});

describe('audioCueFor', () => {
  it('returns only candles, status and reducedScares', () => {
    const g = reduce(newRound(1, () => 0), { type: 'TEST' });
    const cue = audioCueFor(g, true);
    expect(Object.keys(cue).sort()).toEqual(['candles', 'reducedScares', 'status']);
    expect(cue).toEqual({ candles: 2, status: 'active', reducedScares: true });
  });

  it('is identical for different hidden behaviors with the same candles and status', () => {
    const a = newRound(1, () => 0);
    const b = newRound(1, () => 0.99);
    expect(a.behavior).not.toBe(b.behavior);
    expect(audioCueFor(a, false)).toEqual(audioCueFor(b, false));
    const a1 = reduce(a, { type: 'TEST' });
    const b1 = reduce(b, { type: 'TEST' });
    expect(audioCueFor(a1, false)).toEqual(audioCueFor(b1, false));
  });

  it('returns the calm title cue when there is no game', () => {
    expect(audioCueFor(null, false)).toEqual({ candles: 3, status: 'active', reducedScares: false });
    expect(audioCueFor(null, true)).toEqual({ candles: 3, status: 'active', reducedScares: true });
  });
});

describe('liveMessageChanged', () => {
  it('announces only new, non-null ids', () => {
    expect(liveMessageChanged(null, 'test-1')).toBe(true);
    expect(liveMessageChanged('test-1', 'test-1')).toBe(false);
    expect(liveMessageChanged('test-1', 'test-2')).toBe(true);
    expect(liveMessageChanged('test-1', null)).toBe(false);
    expect(liveMessageChanged(null, null)).toBe(false);
  });
});

describe('nextMenuIndex', () => {
  it('wraps with arrows', () => {
    expect(nextMenuIndex(4, 'ArrowDown', 5)).toBe(0);
    expect(nextMenuIndex(0, 'ArrowUp', 5)).toBe(4);
    expect(nextMenuIndex(1, 'ArrowDown', 5)).toBe(2);
    expect(nextMenuIndex(3, 'ArrowUp', 5)).toBe(2);
  });

  it('jumps with Home and End', () => {
    expect(nextMenuIndex(2, 'Home', 5)).toBe(0);
    expect(nextMenuIndex(2, 'End', 5)).toBe(4);
  });

  it('starts at the ends from -1', () => {
    expect(nextMenuIndex(-1, 'ArrowDown', 5)).toBe(0);
    expect(nextMenuIndex(-1, 'ArrowUp', 5)).toBe(4);
  });

  it('returns null for other keys and empty menus', () => {
    expect(nextMenuIndex(1, 'a', 5)).toBeNull();
    expect(nextMenuIndex(0, 'ArrowDown', 0)).toBeNull();
  });
});
