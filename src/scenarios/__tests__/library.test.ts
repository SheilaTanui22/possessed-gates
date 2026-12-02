import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { measure } from '../../simulation/engine.js';
import { TEST_POINTS } from '../../simulation/types.js';
import type { FaultId } from '../../simulation/types.js';
import {
  DIFFICULTIES,
  FAULT_LABELS,
  SCENARIOS,
  getScenario,
  scenariosFor,
  selectScenario,
} from '../library.js';
import type { Difficulty } from '../library.js';

function signature(f: FaultId): string {
  const parts: string[] = [];
  for (const r of TEST_POINTS) {
    for (const b of TEST_POINTS) {
      if (r === b) continue;
      const m = measure(f, r, b);
      parts.push(m.kind === 'voltage' ? m.value.toFixed(2) : 'floating');
    }
  }
  return parts.join(',');
}

const fromInt = (n: number): number => n / 1000000;

describe('scenario library', () => {
  it('has unique scenario ids', () => {
    const ids = SCENARIOS.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('has the expected faults per difficulty', () => {
    const easy = scenariosFor('easy');
    const hard = scenariosFor('hard');
    expect(easy).toHaveLength(3);
    expect(easy.map(s => s.fault).sort()).toEqual(['F1', 'F2', 'F3']);
    expect(hard).toHaveLength(4);
    expect(hard.map(s => s.fault).sort()).toEqual(['H1', 'H2', 'H3', 'H4']);
  });

  it('filters by difficulty without overlap', () => {
    for (const d of DIFFICULTIES) {
      for (const s of scenariosFor(d)) expect(s.difficulty).toBe(d);
    }
    const easyIds = scenariosFor('easy').map(s => s.id);
    const hardIds = scenariosFor('hard').map(s => s.id);
    expect(easyIds.filter(id => hardIds.includes(id))).toEqual([]);
    expect(easyIds.length + hardIds.length).toBe(SCENARIOS.length);
  });

  it('has candidates that include the fault and have labels', () => {
    for (const s of SCENARIOS) {
      expect(s.candidates).toContain(s.fault);
      for (const c of s.candidates) {
        expect(FAULT_LABELS[c].length).toBeGreaterThan(0);
      }
      expect(s.candidates).toEqual(
        s.difficulty === 'easy' ? ['F1', 'F2', 'F3'] : ['H1', 'H2', 'H3', 'H4'],
      );
    }
  });

  it('has pairwise distinct candidate signatures', () => {
    for (const s of SCENARIOS) {
      const sigs = s.candidates.map(signature);
      expect(new Set(sigs).size).toBe(sigs.length);
    }
  });

  it('keeps symptoms free of fault and element names', () => {
    for (const s of SCENARIOS) {
      expect(s.symptom).not.toContain(s.title);
      expect(s.symptom).not.toContain(FAULT_LABELS[s.fault]);
      expect(s.symptom).not.toMatch(/\b(W1|W2|W3|SW1|LAMP1|TP[1-6]|open|resistance)\b/i);
    }
  });

  it('getScenario returns known ids and throws for unknown ids', () => {
    const first = SCENARIOS[0]!;
    expect(getScenario(first.id)).toBe(first);
    expect(() => getScenario('nope')).toThrow();
  });

  it('selects deterministically with clamping', () => {
    const easy = scenariosFor('easy');
    expect(selectScenario('easy', () => 0)).toBe(easy[0]);
    expect(selectScenario('easy', () => 0.999999)).toBe(easy[easy.length - 1]);
    expect(selectScenario('easy', () => 1)).toBe(easy[easy.length - 1]);
    expect(selectScenario('easy', () => -0.5)).toBe(easy[0]);
    expect(selectScenario('easy', () => 0.4).id).toBe(selectScenario('easy', () => 0.4).id);
  });

  it('covers every scenario exactly once with evenly spaced rng values', () => {
    for (const d of DIFFICULTIES) {
      const pool = scenariosFor(d);
      const n = pool.length;
      const ids: string[] = [];
      for (let i = 0; i < n; i++) ids.push(selectScenario(d, () => (i + 0.5) / n).id);
      expect([...ids].sort()).toEqual(pool.map(s => s.id).sort());
    }
  });

  it('always selects a scenario of the requested difficulty', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 999999 }).map(fromInt), (r) => {
        for (const d of DIFFICULTIES) {
          expect(selectScenario(d, () => r).difficulty).toBe(d);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('honours the exclusion id', () => {
    for (const s of SCENARIOS) {
      fc.assert(
        fc.property(fc.integer({ min: 0, max: 999999 }).map(fromInt), (r) => {
          const picked = selectScenario(s.difficulty, () => r, s.id);
          expect(picked.id).not.toBe(s.id);
          expect(picked.difficulty).toBe(s.difficulty);
        }),
        { numRuns: 200 },
      );

      const n = scenariosFor(s.difficulty).length;
      const ids: string[] = [];
      for (let i = 0; i < n - 1; i++) {
        ids.push(selectScenario(s.difficulty, () => (i + 0.5) / (n - 1), s.id).id);
      }
      const expected = scenariosFor(s.difficulty).filter(x => x.id !== s.id).map(x => x.id);
      expect([...ids].sort()).toEqual([...expected].sort());
    }
  });

  it('ignores an exclusion id that is not in the pool', () => {
    const d: Difficulty = 'easy';
    expect(selectScenario(d, () => 0, 'no-such-id')).toBe(scenariosFor(d)[0]);
  });
});
