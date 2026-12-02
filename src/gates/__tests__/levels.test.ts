// src/gates/__tests__/levels.test.ts
import { describe, it, expect } from 'vitest';
import { LEVELS, LEVEL_COUNT, getLevel, signature } from '../levels.js';
import { supportsArity } from '../logic.js';
import type { GateId } from '../logic.js';
import { literalOut } from './literalTables.js';

const EXPECTED: ReadonlyArray<{
  id: number;
  title: string;
  inputs: 1 | 2 | 3;
  candidates: GateId[];
  introduces: GateId[];
  verification: string[];
}> = [
  { id: 1, title: 'First haunting', inputs: 2, candidates: ['AND', 'OR', 'STUCK_ON'], introduces: ['AND', 'OR', 'STUCK_ON'], verification: ['00', '10'] },
  { id: 2, title: 'The mirror', inputs: 1, candidates: ['BUFFER', 'NOT', 'STUCK_OFF'], introduces: ['BUFFER', 'NOT', 'STUCK_OFF'], verification: ['0', '1'] },
  { id: 3, title: 'Reversed rules', inputs: 2, candidates: ['AND', 'NAND', 'OR', 'NOR'], introduces: ['NAND', 'NOR'], verification: ['00', '10'] },
  { id: 4, title: 'The twins', inputs: 2, candidates: ['AND', 'OR', 'XOR', 'XNOR'], introduces: ['XOR', 'XNOR'], verification: ['00', '10', '11'] },
  { id: 5, title: 'The third visitor', inputs: 3, candidates: ['AND', 'OR', 'NAND', 'NOR'], introduces: [], verification: ['000', '100'] },
  { id: 6, title: 'The parity chamber', inputs: 3, candidates: ['AND', 'OR', 'XOR', 'XNOR'], introduces: [], verification: ['000', '100', '110'] },
  { id: 7, title: 'Final haunting', inputs: 3, candidates: ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'], introduces: [], verification: ['000', '100', '110'] },
];

describe('LEVELS', () => {
  it('has seven levels', () => {
    expect(LEVEL_COUNT).toBe(7);
    expect(LEVELS).toHaveLength(7);
  });

  for (const exp of EXPECTED) {
    describe(`level ${exp.id}`, () => {
      const level = LEVELS[exp.id - 1];

      it('matches the specification', () => {
        expect(level).toBeDefined();
        if (!level) return;
        expect(level.id).toBe(exp.id);
        expect(level.title).toBe(exp.title);
        expect(level.inputs).toBe(exp.inputs);
        expect([...level.candidates]).toEqual(exp.candidates);
        expect([...level.introduces]).toEqual(exp.introduces);
        expect([...level.verification]).toEqual(exp.verification);
      });

      it('has candidates supporting the level arity', () => {
        for (const g of exp.candidates) expect(supportsArity(g, exp.inputs)).toBe(true);
      });

      it('has a short verification sequence of correct arity', () => {
        expect(exp.verification.length).toBeLessThanOrEqual(3);
        for (const k of exp.verification) expect(k).toHaveLength(exp.inputs);
      });

      it('gives every candidate a unique signature', () => {
        const sigs = exp.candidates.map((g) =>
          exp.verification.map((k) => String(literalOut(g, k))).join(''),
        );
        expect(new Set(sigs).size).toBe(sigs.length);
        exp.candidates.forEach((g, i) => {
          expect(signature(g, exp.verification)).toBe(sigs[i]);
        });
      });
    });
  }

  it('has notes only for levels 5 and 6', () => {
    expect('note' in (LEVELS[0] ?? {})).toBe(false);
    expect(LEVELS[4]?.note).toBe(
      'Gates can take three inputs. AND needs all three ON; OR needs at least one.',
    );
    expect(LEVELS[5]?.note).toContain('odd number');
    expect('note' in (LEVELS[6] ?? {})).toBe(false);
  });
});

describe('getLevel', () => {
  it('returns levels by id', () => {
    expect(getLevel(1).title).toBe('First haunting');
    expect(getLevel(7).title).toBe('Final haunting');
  });

  it('clamps out-of-range and non-integer ids', () => {
    expect(getLevel(0).id).toBe(1);
    expect(getLevel(-5).id).toBe(1);
    expect(getLevel(8).id).toBe(7);
    expect(getLevel(100).id).toBe(7);
    expect(getLevel(2.7).id).toBe(2);
    expect(getLevel(Number.NaN).id).toBe(1);
  });
});

describe('signature', () => {
  it('joins outputs', () => {
    expect(signature('OR', ['00', '10', '11'])).toBe('011');
    expect(signature('NOT', ['0', '1'])).toBe('10');
  });
});
