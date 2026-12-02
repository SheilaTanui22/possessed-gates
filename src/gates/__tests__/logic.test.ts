// src/gates/__tests__/logic.test.ts
import { describe, it, expect } from 'vitest';
import {
  GATE_IDS,
  allInputVectors,
  evaluate,
  gateKind,
  inputKey,
  parseInputKey,
  supportsArity,
} from '../logic.js';
import type { Bit, GateId } from '../logic.js';
import { LITERAL } from './literalTables.js';

describe('truth tables', () => {
  for (const g of GATE_IDS) {
    for (const n of [1, 2, 3] as const) {
      const table = LITERAL[g][n];
      if (table === undefined) continue;
      it(`${g} with ${n} input(s) matches the literal table`, () => {
        const vectors = allInputVectors(n);
        expect(vectors).toHaveLength(table.length);
        const actual = vectors.map((v) => String(evaluate(g, v))).join('');
        expect(actual).toBe(table);
      });
    }
  }

  it('supportsArity agrees with the literal tables for every gate and arity', () => {
    for (const g of GATE_IDS) {
      for (const n of [1, 2, 3]) {
        expect(supportsArity(g, n)).toBe(LITERAL[g][n as 1 | 2 | 3] !== undefined);
      }
      expect(supportsArity(g, 0)).toBe(false);
      expect(supportsArity(g, 4)).toBe(false);
    }
  });
});

describe('three-input parity', () => {
  it('XOR is ON for an odd count of ones', () => {
    expect(evaluate('XOR', [1, 1, 1])).toBe(1);
    expect(evaluate('XOR', [1, 1, 0])).toBe(0);
    expect(evaluate('XOR', [1, 0, 0])).toBe(1);
    expect(evaluate('XOR', [0, 0, 0])).toBe(0);
  });

  it('XNOR is ON for an even count of ones', () => {
    expect(evaluate('XNOR', [0, 0, 0])).toBe(1);
    expect(evaluate('XNOR', [1, 1, 0])).toBe(1);
    expect(evaluate('XNOR', [1, 1, 1])).toBe(0);
    expect(evaluate('XNOR', [1, 0, 0])).toBe(0);
  });

  it('XNOR(1,1,1) differs from the naive chained XNOR', () => {
    // Literal 2-input XNOR table for inputs 00, 01, 10, 11.
    const xnor2 = [1, 0, 0, 1];
    const pair = (a: number, b: number): number => xnor2[a * 2 + b] ?? -1;
    const naive = pair(pair(1, 1), 1);
    expect(naive).toBe(1);
    expect(evaluate('XNOR', [1, 1, 1])).toBe(0);
    expect(evaluate('XNOR', [1, 1, 1])).not.toBe(naive);
  });
});

describe('unsupported input', () => {
  it('throws RangeError for unsupported arities', () => {
    expect(() => evaluate('NOT', [0, 1])).toThrow(RangeError);
    expect(() => evaluate('AND', [1])).toThrow(RangeError);
    expect(() => evaluate('AND', [1, 1, 1, 1] as unknown as Bit[])).toThrow(RangeError);
    expect(() => evaluate('BUFFER', [])).toThrow(RangeError);
  });

  it('throws RangeError for non-bit values', () => {
    expect(() => evaluate('AND', [2, 1] as unknown as Bit[])).toThrow(RangeError);
  });
});

describe('gateKind', () => {
  it('classifies gates', () => {
    const standard: GateId[] = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR'];
    for (const g of standard) expect(gateKind(g)).toBe('standard');
    expect(gateKind('BUFFER')).toBe('comparison');
    expect(gateKind('STUCK_ON')).toBe('fault');
    expect(gateKind('STUCK_OFF')).toBe('fault');
  });

  it('GATE_IDS lists all ten gates in order', () => {
    expect([...GATE_IDS]).toEqual([
      'AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR', 'BUFFER', 'STUCK_ON', 'STUCK_OFF',
    ]);
  });
});

describe('allInputVectors, inputKey, parseInputKey', () => {
  it('orders vectors in ascending binary order', () => {
    expect(allInputVectors(1)).toEqual([[0], [1]]);
    expect(allInputVectors(2)).toEqual([[0, 0], [0, 1], [1, 0], [1, 1]]);
    expect(allInputVectors(3).map(inputKey)).toEqual([
      '000', '001', '010', '011', '100', '101', '110', '111',
    ]);
  });

  it('has the right lengths', () => {
    for (const n of [1, 2, 3] as const) {
      const vs = allInputVectors(n);
      expect(vs).toHaveLength(2 ** n);
      for (const v of vs) expect(v).toHaveLength(n);
    }
  });

  it('round-trips keys', () => {
    for (const n of [1, 2, 3] as const) {
      for (const v of allInputVectors(n)) {
        expect(parseInputKey(inputKey(v))).toEqual(v);
      }
    }
    expect(inputKey([0, 1, 0])).toBe('010');
  });

  it('throws on invalid keys', () => {
    expect(() => parseInputKey('0x1')).toThrow();
    expect(() => parseInputKey('2')).toThrow();
  });
});
