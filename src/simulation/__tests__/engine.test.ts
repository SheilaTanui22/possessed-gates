// src/simulation/__tests__/engine.test.ts
// Reference values are INDEPENDENTLY derived -- NOT imported from engine.ts
import { describe, it, expect } from 'vitest';
import { measure, solveWithEffects, solveCircuit, loopCurrentA } from '../engine.js';
import { SimulationError, TEST_POINTS } from '../types.js';
import type { FaultId, TestPoint } from '../types.js';

type EasyState = 'fault-free' | 'F1' | 'F2' | 'F3';

const REF: Record<EasyState, Record<TestPoint, number>> = {
  'fault-free': { TP1: 9, TP2: 9, TP3: 9, TP4: 9, TP5: 0, TP6: 0 },
  'F1':         { TP1: 9, TP2: 0, TP3: 0, TP4: 0, TP5: 0, TP6: 0 },
  'F2':         { TP1: 9, TP2: 9, TP3: 0, TP4: 0, TP5: 0, TP6: 0 },
  'F3':         { TP1: 9, TP2: 9, TP3: 9, TP4: 0, TP5: 0, TP6: 0 },
};

const ALL_FAULTS: EasyState[] = ['fault-free', 'F1', 'F2', 'F3'];
const ALL_TPS: TestPoint[] = ['TP1', 'TP2', 'TP3', 'TP4', 'TP5', 'TP6'];

describe('measure() -- exhaustive 144-case reference table', () => {
  for (const fault of ALL_FAULTS) {
    for (const red of ALL_TPS) {
      for (const black of ALL_TPS) {
        it(`measure(${fault}, ${red}, ${black})`, () => {
          const result = measure(fault, red, black);
          const expected = REF[fault]![red]! - REF[fault]![black]!;
          expect(result.kind).toBe('voltage');
          if (result.kind === 'voltage') {
            expect(Math.abs(result.value - expected)).toBeLessThan(0.005);
          }
        });
      }
    }
  }
});

describe('measure() -- healthy circuit anchors', () => {
  it('TP1->TP6 is 9.00 V in fault-free', () => {
    const r = measure('fault-free', 'TP1', 'TP6');
    expect(r.kind).toBe('voltage');
    if (r.kind === 'voltage') expect(r.value).toBeCloseTo(9.00, 2);
  });
  it('TP5->TP6 is 0.00 V in fault-free', () => {
    const r = measure('fault-free', 'TP5', 'TP6');
    expect(r.kind).toBe('voltage');
    if (r.kind === 'voltage') expect(r.value).toBeCloseTo(0.00, 2);
  });
  it('LAMP1 voltage drop TP4->TP5 is 9.00 V in fault-free', () => {
    const r = measure('fault-free', 'TP4', 'TP5');
    expect(r.kind).toBe('voltage');
    if (r.kind === 'voltage') expect(r.value).toBeCloseTo(9.00, 2);
  });
});

describe('measure() -- fault distinguishability', () => {
  function signature(fault: FaultId): string {
    return ALL_TPS.flatMap(red =>
      ALL_TPS.map(black => {
        const r = measure(fault, red, black);
        return r.kind === 'voltage' ? r.value.toFixed(2) : 'floating';
      })
    ).join(',');
  }
  it('all four fault-state signatures are pairwise distinct', () => {
    const sigs = ALL_FAULTS.map(f => signature(f));
    for (let i = 0; i < sigs.length; i++) {
      for (let j = i + 1; j < sigs.length; j++) {
        expect(sigs[i]).not.toBe(sigs[j]);
      }
    }
  });
});

describe('measure() -- decision tree', () => {
  function diagnoseByTree(fault: FaultId): string {
    const s1 = measure(fault, 'TP2', 'TP6');
    if (s1.kind === 'voltage' && Math.abs(s1.value - 0) < 0.005) return 'F1';
    const s2 = measure(fault, 'TP3', 'TP6');
    if (s2.kind === 'voltage' && Math.abs(s2.value - 0) < 0.005) return 'F2';
    const s3 = measure(fault, 'TP4', 'TP6');
    if (s3.kind === 'voltage' && Math.abs(s3.value - 0) < 0.005) return 'F3';
    return 'fault-free';
  }
  it('F1 identified in 1 measurement', () => expect(diagnoseByTree('F1')).toBe('F1'));
  it('F2 identified in 2 measurements', () => expect(diagnoseByTree('F2')).toBe('F2'));
  it('F3 identified in 3 measurements', () => expect(diagnoseByTree('F3')).toBe('F3'));
  it('fault-free identified correctly', () => expect(diagnoseByTree('fault-free')).toBe('fault-free'));
});

describe('measure() -- invalid inputs', () => {
  it('throws SimulationError INVALID_FAULT for unknown fault', () => {
    let caught: unknown;
    try { measure('F99' as FaultId, 'TP1', 'TP6'); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(SimulationError);
    if (caught instanceof SimulationError) expect(caught.code).toBe('INVALID_FAULT');
  });
  it('throws SimulationError INVALID_TEST_POINT for unknown red probe', () => {
    let caught: unknown;
    try { measure('F1', 'TP99' as TestPoint, 'TP6'); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(SimulationError);
    if (caught instanceof SimulationError) expect(caught.code).toBe('INVALID_TEST_POINT');
  });
  it('throws SimulationError INVALID_TEST_POINT for unknown black probe', () => {
    let caught: unknown;
    try { measure('F1', 'TP1', 'TP99' as TestPoint); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(SimulationError);
    if (caught instanceof SimulationError) expect(caught.code).toBe('INVALID_TEST_POINT');
  });
  it('never returns NaN or Infinity for valid inputs', () => {
    for (const fault of ALL_FAULTS) {
      for (const red of ALL_TPS) {
        for (const black of ALL_TPS) {
          const r = measure(fault, red, black);
          if (r.kind === 'voltage') {
            expect(Number.isNaN(r.value)).toBe(false);
            expect(Number.isFinite(r.value)).toBe(true);
          }
        }
      }
    }
  });
});

// ---- Hard faults: closed-form references (hand calculation) ----
// I = 9 / (100 + 47) = 9 / 147 A = 61.22 mA
// drop across the faulty 47 ohm element = 47 * I = 2.8776 V; lamp voltage = 100 * I = 6.1224 V
const I_HARD = 9 / 147;
const DROP = 47 * I_HARD;
type HardState = 'H1' | 'H2' | 'H3' | 'H4';
const HARD_REF: Record<HardState, Record<TestPoint, number>> = {
  H1: { TP1: 9, TP2: 9 - DROP, TP3: 9 - DROP, TP4: 9 - DROP, TP5: 0, TP6: 0 },
  H2: { TP1: 9, TP2: 9, TP3: 9 - DROP, TP4: 9 - DROP, TP5: 0, TP6: 0 },
  H3: { TP1: 9, TP2: 9, TP3: 9, TP4: 9 - DROP, TP5: 0, TP6: 0 },
  H4: { TP1: 9, TP2: 9, TP3: 9, TP4: 9, TP5: 9 - 100 * I_HARD, TP6: 0 },
};
const HARD_FAULTS: HardState[] = ['H1', 'H2', 'H3', 'H4'];

const EIGHT_STATES: FaultId[] = ['fault-free', 'F1', 'F2', 'F3', 'H1', 'H2', 'H3', 'H4'];

function readingKey(fault: FaultId, red: TestPoint, black: TestPoint): string {
  const r = measure(fault, red, black);
  return r.kind === 'voltage' ? r.value.toFixed(2) : 'floating';
}

describe('measure() -- exhaustive Hard cases (144)', () => {
  for (const fault of HARD_FAULTS) {
    for (const red of ALL_TPS) {
      for (const black of ALL_TPS) {
        it(`measure(${fault}, ${red}, ${black})`, () => {
          const result = measure(fault, red, black);
          const expected = HARD_REF[fault][red] - HARD_REF[fault][black];
          expect(result.kind).toBe('voltage');
          if (result.kind === 'voltage') {
            expect(Math.abs(result.value - expected)).toBeLessThanOrEqual(0.005 + 1e-9);
          }
        });
      }
    }
  }
});

describe('measure() -- Hard fault anchors', () => {
  function value(fault: FaultId, red: TestPoint, black: TestPoint): number | 'floating' {
    const r = measure(fault, red, black);
    return r.kind === 'voltage' ? r.value : 'floating';
  }
  it('H1 TP2->TP6 is 6.12', () => expect(value('H1', 'TP2', 'TP6')).toBe(6.12));
  it('H2 TP1->TP3 is 2.88', () => expect(value('H2', 'TP1', 'TP3')).toBe(2.88));
  it('H3 TP3->TP4 is 2.88', () => expect(value('H3', 'TP3', 'TP4')).toBe(2.88));
  it('H4 TP5->TP6 is 2.88', () => expect(value('H4', 'TP5', 'TP6')).toBe(2.88));
  it('lamp reads 6.12 V in every Hard fault and 9 V fault-free', () => {
    for (const f of HARD_FAULTS) expect(value(f, 'TP4', 'TP5')).toBe(6.12);
    expect(value('fault-free', 'TP4', 'TP5')).toBe(9);
  });
});

describe('loopCurrentA()', () => {
  it('fault-free is 0.09 A', () => expect(loopCurrentA('fault-free')).toBeCloseTo(0.09, 6));
  it('open faults carry exactly 0 A', () => {
    expect(loopCurrentA('F1')).toBe(0);
    expect(loopCurrentA('F2')).toBe(0);
    expect(loopCurrentA('F3')).toBe(0);
  });
  it('Hard faults carry 9/147 A', () => {
    for (const f of HARD_FAULTS) expect(loopCurrentA(f)).toBeCloseTo(9 / 147, 8);
  });
});

describe('measure() -- eight-state distinguishability', () => {
  function signature(fault: FaultId): string {
    return ALL_TPS.flatMap(red => ALL_TPS.map(black => readingKey(fault, red, black))).join(',');
  }
  it('all eight state signatures are pairwise distinct', () => {
    const sigs = EIGHT_STATES.map(f => signature(f));
    expect(new Set(sigs).size).toBe(EIGHT_STATES.length);
  });
});

describe('measure() -- single-probe-pair limits', () => {
  function maxOutcomes(candidates: FaultId[]): number {
    let max = 0;
    for (const red of ALL_TPS) {
      for (const black of ALL_TPS) {
        const keys = new Set(candidates.map(f => readingKey(f, red, black)));
        if (keys.size > max) max = keys.size;
      }
    }
    return max;
  }
  it('no single probe pair separates F1, F2 and F3', () => {
    expect(maxOutcomes(['F1', 'F2', 'F3'])).toBeLessThan(3);
  });
  it('no single probe pair separates H1, H2, H3 and H4', () => {
    expect(maxOutcomes(['H1', 'H2', 'H3', 'H4'])).toBeLessThan(4);
  });
});

describe('measure() -- Hard decision tree', () => {
  function diagnoseHard(fault: FaultId): { result: string; count: number } {
    let count = 0;
    const near = (red: TestPoint, black: TestPoint, target: number): boolean => {
      count++;
      const r = measure(fault, red, black);
      return r.kind === 'voltage' && Math.abs(r.value - target) < 0.005;
    };
    let result: string;
    if (near('TP3', 'TP6', 6.12)) {
      result = near('TP2', 'TP6', 6.12) ? 'H1' : 'H2';
    } else {
      result = near('TP4', 'TP6', 6.12) ? 'H3' : 'H4';
    }
    return { result, count };
  }
  for (const f of HARD_FAULTS) {
    it(`${f} identified in exactly 2 measurements`, () => {
      const { result, count } = diagnoseHard(f);
      expect(result).toBe(f);
      expect(count).toBe(2);
    });
  }
});

describe('solver -- floating nodes and finite states', () => {
  it('two opens leave the middle nodes floating', () => {
    const s = solveWithEffects([
      { kind: 'open', element: 'W1' },
      { kind: 'open', element: 'W2' },
    ]);
    expect(s.nodes.TP1).toBe(9);
    expect(s.nodes.TP2).toBe('floating');
    expect(s.nodes.TP3).toBe('floating');
    expect(s.nodes.TP4).toBe(0);
    expect(s.nodes.TP5).toBe(0);
    expect(s.nodes.TP6).toBe(0);
    expect(s.currentA).toBe(0);
  });
  it('single-fault states have no floating or NaN nodes', () => {
    for (const f of EIGHT_STATES) {
      for (const tp of TEST_POINTS) {
        const v = solveCircuit(f).nodes[tp];
        expect(v).not.toBe('floating');
        expect(Number.isNaN(v)).toBe(false);
      }
    }
  });
});

describe('solveCircuit() -- invalid input', () => {
  it('throws SimulationError INVALID_FAULT for unknown fault', () => {
    let caught: unknown;
    try { solveCircuit('F99' as FaultId); } catch (e) { caught = e; }
    expect(caught).toBeInstanceOf(SimulationError);
    if (caught instanceof SimulationError) expect(caught.code).toBe('INVALID_FAULT');
  });
});

describe('measure() -- no negative zero', () => {
  it('never returns -0', () => {
    for (const f of EIGHT_STATES) {
      for (const red of ALL_TPS) {
        for (const black of ALL_TPS) {
          const r = measure(f, red, black);
          if (r.kind === 'voltage') expect(Object.is(r.value, -0)).toBe(false);
        }
      }
    }
  });
});
