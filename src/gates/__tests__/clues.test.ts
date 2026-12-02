// src/gates/__tests__/clues.test.ts
import { describe, it, expect } from 'vitest';
import { chooseClueInput, matchingCandidates } from '../evidence.js';
import type { EvidenceRow } from '../evidence.js';
import { LEVELS } from '../levels.js';
import { allInputVectors, inputKey } from '../logic.js';
import type { Bit } from '../logic.js';
import { literalOut } from './literalTables.js';

function subsets<T>(items: readonly T[], maxSize: number): T[][] {
  const out: T[][] = [];
  const walk = (start: number, current: T[]): void => {
    out.push([...current]);
    if (current.length === maxSize) return;
    for (let i = start; i < items.length; i++) {
      current.push(items[i] as T);
      walk(i + 1, current);
      current.pop();
    }
  };
  walk(0, []);
  return out;
}

describe('chooseClueInput over every level, hidden rule and measured evidence set', () => {
  for (const level of LEVELS) {
    for (const hidden of level.candidates) {
      it(`level ${level.id}, hidden ${hidden}`, () => {
        const vectors = allInputVectors(level.inputs);
        for (const subset of subsets(vectors, 3)) {
          const rows: EvidenceRow[] = subset.map((v) => ({
            inputs: v,
            out: literalOut(hidden, inputKey(v)),
          }));
          let matching = matchingCandidates(level.candidates, rows);
          expect(matching).toContain(hidden);
          let steps = 0;
          while (matching.length > 1) {
            const chosen: Bit[] | null = chooseClueInput(level.candidates, rows, level.inputs);
            expect(chosen).not.toBeNull();
            if (chosen === null) return;
            const key = inputKey(chosen);
            expect(rows.map((r) => inputKey(r.inputs))).not.toContain(key);
            // The chosen vector must make the matching candidates disagree.
            const outs = new Set(matching.map((g) => literalOut(g, key)));
            expect(outs.size).toBe(2);
            rows.push({ inputs: chosen, out: literalOut(hidden, key) });
            const next = matchingCandidates(level.candidates, rows);
            expect(next.length).toBeLessThan(matching.length);
            expect(next).toContain(hidden);
            matching = next;
            steps++;
            expect(steps).toBeLessThanOrEqual(1 << level.inputs);
          }
          expect(matching).toEqual([hidden]);
          expect(chooseClueInput(level.candidates, rows, level.inputs)).toBeNull();
        }
      });
    }
  }
});

describe('chooseClueInput edge cases', () => {
  it('returns null when no candidate or one candidate matches', () => {
    const level = LEVELS[0]!;
    expect(
      chooseClueInput(level.candidates, [
        { inputs: [0, 0], out: 0 },
        { inputs: [1, 0], out: 0 },
      ], 2),
    ).toBeNull();
    expect(chooseClueInput([], [], 2)).toBeNull();
    expect(chooseClueInput(['AND'], [], 2)).toBeNull();
  });

  it('returns null when matching candidates agree on every unseen vector', () => {
    // Level 1 candidates AND and OR differ on 01, 10; with those seen as
    // identical outputs neither can match both, so use identical candidates.
    expect(chooseClueInput(['AND', 'AND'], [], 2)).toBeNull();
  });

  it('is pure: same input gives the same vector and rows are not mutated', () => {
    const level = LEVELS[3]!;
    const rows: EvidenceRow[] = [{ inputs: [1, 1], out: 1 }];
    const a = chooseClueInput(level.candidates, rows, 2);
    const b = chooseClueInput(level.candidates, rows, 2);
    expect(a).toEqual(b);
    expect(rows).toEqual([{ inputs: [1, 1], out: 1 }]);
  });
});
