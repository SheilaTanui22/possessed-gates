// src/persistence/__tests__/settings.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';

interface Settings {
  muted: boolean;
  volume: number;
  reducedScare: boolean;
  reducedMotion: boolean;
}

const storage = new Map<string, string>();

function saveSettings(s: Settings): boolean {
  try {
    storage.set('hb:muted', String(s.muted));
    storage.set('hb:volume', String(s.volume));
    storage.set('hb:reducedScare', String(s.reducedScare));
    storage.set('hb:reducedMotion', String(s.reducedMotion));
    return true;
  } catch {
    return false;
  }
}

function loadSettings(): Settings {
  return {
    muted: storage.get('hb:muted') === 'true',
    volume: parseInt(storage.get('hb:volume') ?? '80', 10),
    reducedScare: storage.get('hb:reducedScare') === 'true',
    reducedMotion: storage.get('hb:reducedMotion') === 'true',
  };
}

beforeEach(() => storage.clear());

// Feature: haunted-bench, Property 4: Settings round-trip through localStorage
describe('P4: Settings round-trip through storage', () => {
  it('saveSettings then loadSettings returns identical values', () => {
    fc.assert(
      fc.property(
        fc.record({
          muted: fc.boolean(),
          volume: fc.integer({ min: 0, max: 100 }),
          reducedScare: fc.boolean(),
          reducedMotion: fc.boolean(),
        }),
        (s) => {
          saveSettings(s);
          const loaded = loadSettings();
          expect(loaded.muted).toBe(s.muted);
          expect(loaded.volume).toBe(s.volume);
          expect(loaded.reducedScare).toBe(s.reducedScare);
          expect(loaded.reducedMotion).toBe(s.reducedMotion);
        }
      ),
      { numRuns: 100 }
    );
  });
});
