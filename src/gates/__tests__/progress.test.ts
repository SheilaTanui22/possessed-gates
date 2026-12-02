// src/gates/__tests__/progress.test.ts
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_PROGRESS,
  PROGRESS_KEY,
  isUnlocked,
  loadProgress,
  markGatesSeen,
  recordWin,
  saveProgress,
  setLastLevel,
  setReducedScares,
  setSound,
  setVolume,
  unseenGates,
  validateProgress,
} from '../progress.js';
import type { CampaignProgress, StorageLike } from '../progress.js';
import { getLevel } from '../levels.js';

function memoryStorage(initial?: string): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(PROGRESS_KEY, initial);
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

const throwing: StorageLike = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

describe('defaults', () => {
  it('has the documented values', () => {
    expect(DEFAULT_PROGRESS).toEqual({
      unlocked: 1,
      lastLevel: 1,
      reducedScares: false,
      introSeen: false,
      seenGates: [],
      soundOn: false,
      volume: 0.5,
    });
    expect(PROGRESS_KEY).toBe('hb:possessed-gates:v1');
  });
});

describe('validateProgress', () => {
  it('falls back to defaults for non-objects', () => {
    for (const bad of [null, undefined, [], [1, 2], 'x', 5, true]) {
      expect(validateProgress(bad)).toEqual(DEFAULT_PROGRESS);
    }
  });

  it('validates unlocked field by field', () => {
    for (const bad of [0, 8, -1, 1.5, '3', null, Number.NaN]) {
      expect(validateProgress({ unlocked: bad }).unlocked).toBe(1);
    }
    expect(validateProgress({ unlocked: 4 }).unlocked).toBe(4);
    expect(validateProgress({ unlocked: 7 }).unlocked).toBe(7);
  });

  it('clamps lastLevel to 1..unlocked', () => {
    expect(validateProgress({ unlocked: 3, lastLevel: 9 }).lastLevel).toBe(3);
    expect(validateProgress({ unlocked: 3, lastLevel: 0 }).lastLevel).toBe(1);
    expect(validateProgress({ unlocked: 3, lastLevel: 2 }).lastLevel).toBe(2);
    expect(validateProgress({ unlocked: 3, lastLevel: 1.5 }).lastLevel).toBe(1);
    expect(validateProgress({ unlocked: 3, lastLevel: 'a' }).lastLevel).toBe(1);
  });

  it('accepts only booleans for flags', () => {
    expect(validateProgress({ reducedScares: 1, introSeen: 'yes' })).toMatchObject({
      reducedScares: false,
      introSeen: false,
    });
    expect(validateProgress({ reducedScares: true, introSeen: true })).toMatchObject({
      reducedScares: true,
      introSeen: true,
    });
  });

  it('filters and dedupes seenGates', () => {
    const p = validateProgress({ seenGates: ['AND', 'BOGUS', 3, 'AND', 'XOR', null] });
    expect(p.seenGates).toEqual(['AND', 'XOR']);
    expect(validateProgress({ seenGates: 'AND' }).seenGates).toEqual([]);
  });

  it('keeps valid fields when others are invalid', () => {
    const p = validateProgress({ unlocked: 99, introSeen: true, seenGates: ['OR'] });
    expect(p).toEqual({
      unlocked: 1,
      lastLevel: 1,
      reducedScares: false,
      introSeen: true,
      seenGates: ['OR'],
      soundOn: false,
      volume: 0.5,
    });
  });

  it('validates soundOn as a strict boolean', () => {
    for (const bad of [1, 'true', null, undefined, {}, []]) {
      expect(validateProgress({ soundOn: bad }).soundOn).toBe(false);
    }
    expect(validateProgress({ soundOn: true }).soundOn).toBe(true);
  });

  it('validates and clamps volume', () => {
    for (const bad of ['0.2', null, undefined, Number.NaN, Infinity, -Infinity, {}, true]) {
      expect(validateProgress({ volume: bad }).volume).toBe(0.5);
    }
    expect(validateProgress({ volume: 5 }).volume).toBe(1);
    expect(validateProgress({ volume: -3 }).volume).toBe(0);
    expect(validateProgress({ volume: 0.25 }).volume).toBe(0.25);
    expect(validateProgress({ volume: 0 }).volume).toBe(0);
  });
});

describe('loadProgress / saveProgress', () => {
  it('returns defaults for null/undefined/throwing storage', () => {
    expect(loadProgress(null)).toEqual(DEFAULT_PROGRESS);
    expect(loadProgress(undefined)).toEqual(DEFAULT_PROGRESS);
    expect(loadProgress(throwing)).toEqual(DEFAULT_PROGRESS);
  });

  it('returns a copy of the defaults', () => {
    const a = loadProgress(null);
    a.seenGates.push('AND');
    expect(DEFAULT_PROGRESS.seenGates).toEqual([]);
    expect(loadProgress(null).seenGates).toEqual([]);
  });

  it('returns defaults for invalid JSON or missing key', () => {
    expect(loadProgress(memoryStorage('{not json'))).toEqual(DEFAULT_PROGRESS);
    expect(loadProgress(memoryStorage())).toEqual(DEFAULT_PROGRESS);
    expect(loadProgress(memoryStorage('null'))).toEqual(DEFAULT_PROGRESS);
  });

  it('round trips saved progress', () => {
    const st = memoryStorage();
    const p: CampaignProgress = {
      unlocked: 5,
      lastLevel: 4,
      reducedScares: true,
      introSeen: true,
      seenGates: ['AND', 'NOT'],
      soundOn: true,
      volume: 0.8,
    };
    expect(saveProgress(st, p)).toBe(true);
    expect(loadProgress(st)).toEqual(p);
  });

  it('save returns false and never throws on failure or missing storage', () => {
    expect(saveProgress(throwing, DEFAULT_PROGRESS)).toBe(false);
    expect(saveProgress(null, DEFAULT_PROGRESS)).toBe(false);
    expect(saveProgress(undefined, DEFAULT_PROGRESS)).toBe(false);
  });

  it('saved JSON contains no behavior key', () => {
    const st = memoryStorage();
    saveProgress(st, { ...DEFAULT_PROGRESS, seenGates: ['AND'] });
    const text = st.data.get(PROGRESS_KEY) ?? '';
    expect(text).not.toContain('behavior');
    expect(Object.keys(JSON.parse(text) as object).sort()).toEqual(
      ['introSeen', 'lastLevel', 'reducedScares', 'seenGates', 'soundOn', 'unlocked', 'volume'].sort(),
    );
  });
});

describe('transitions', () => {
  it('recordWin unlocks the next level up to 7', () => {
    let p = DEFAULT_PROGRESS;
    p = recordWin(p, 1);
    expect(p.unlocked).toBe(2);
    expect(p.lastLevel).toBe(2);
    p = recordWin(p, 2);
    expect(p.unlocked).toBe(3);
    p = recordWin(recordWin(recordWin(recordWin(p, 3), 4), 5), 6);
    expect(p.unlocked).toBe(7);
    p = recordWin(p, 7);
    expect(p.unlocked).toBe(7);
    expect(p.lastLevel).toBe(7);
  });

  it('recordWin never lowers unlocked and is pure', () => {
    const p: CampaignProgress = { ...DEFAULT_PROGRESS, unlocked: 5, lastLevel: 5 };
    const q = recordWin(p, 1);
    expect(q.unlocked).toBe(5);
    expect(q.lastLevel).toBe(2);
    expect(p.unlocked).toBe(5);
    expect(p.lastLevel).toBe(5);
    expect(DEFAULT_PROGRESS.unlocked).toBe(1);
  });

  it('isUnlocked', () => {
    const p: CampaignProgress = { ...DEFAULT_PROGRESS, unlocked: 3 };
    expect(isUnlocked(p, 1)).toBe(true);
    expect(isUnlocked(p, 3)).toBe(true);
    expect(isUnlocked(p, 4)).toBe(false);
    expect(isUnlocked(p, 0)).toBe(false);
    expect(isUnlocked(p, 1.5)).toBe(false);
  });

  it('setLastLevel clamps to 1..unlocked', () => {
    const p: CampaignProgress = { ...DEFAULT_PROGRESS, unlocked: 3 };
    expect(setLastLevel(p, 2).lastLevel).toBe(2);
    expect(setLastLevel(p, 9).lastLevel).toBe(3);
    expect(setLastLevel(p, 0).lastLevel).toBe(1);
    expect(setLastLevel(p, -4).lastLevel).toBe(1);
  });

  it('setReducedScares toggles only that flag', () => {
    const p = setReducedScares(DEFAULT_PROGRESS, true);
    expect(p.reducedScares).toBe(true);
    expect(DEFAULT_PROGRESS.reducedScares).toBe(false);
  });

  it('setSound and setVolume are pure and clamp', () => {
    const on = setSound(DEFAULT_PROGRESS, true);
    expect(on.soundOn).toBe(true);
    expect(DEFAULT_PROGRESS.soundOn).toBe(false);
    expect(setVolume(DEFAULT_PROGRESS, 0.3).volume).toBe(0.3);
    expect(setVolume(DEFAULT_PROGRESS, 9).volume).toBe(1);
    expect(setVolume(DEFAULT_PROGRESS, -1).volume).toBe(0);
    expect(setVolume(DEFAULT_PROGRESS, Number.NaN).volume).toBe(0.5);
    expect(DEFAULT_PROGRESS.volume).toBe(0.5);
  });

  it('markGatesSeen and unseenGates', () => {
    const lv3 = getLevel(3);
    expect(unseenGates(DEFAULT_PROGRESS, lv3)).toEqual(['NAND', 'NOR']);
    const p = markGatesSeen(DEFAULT_PROGRESS, ['NAND']);
    expect(p.seenGates).toEqual(['NAND']);
    expect(unseenGates(p, lv3)).toEqual(['NOR']);
    const again = markGatesSeen(p, ['NAND', 'NOR']);
    expect(again.seenGates).toEqual(['NAND', 'NOR']);
    expect(unseenGates(again, lv3)).toEqual([]);
    expect(unseenGates(DEFAULT_PROGRESS, getLevel(5))).toEqual([]);
    expect(DEFAULT_PROGRESS.seenGates).toEqual([]);
  });
});
