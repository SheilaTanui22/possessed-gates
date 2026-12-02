// src/simulation/engine.ts
//
// Haunted Bench -- DC Series Circuit Simulation Engine
//
// CIRCUIT TOPOLOGY
// ================
// BAT+ (9 V)
//  |
// TP1 --[W1]-- TP2 --[SW1]-- TP3 --[W2]-- TP4 --[LAMP1 100 Ohm]-- TP5 --[W3]-- TP6
//                                                                                  |
//                                                                               BAT- (0 V)
//
// Node connection table:
//   TP1          : Battery positive terminal (+9 V)
//   TP1 -> TP2   : Wire segment W1  (F1 open, H1 47 Ohm)
//   TP2 -> TP3   : Switch SW1       (F2 open, H2 47 Ohm)
//   TP3 -> TP4   : Wire segment W2  (F3 open, H3 47 Ohm)
//   TP4 -> TP5   : Lamp LAMP1 100 Ohm (never faulted)
//   TP5 -> TP6   : Wire segment W3  (H4 47 Ohm)
//   TP6          : Battery negative terminal (0 V, circuit reference)
//
// ANALYTICAL MODEL
// ================
// NOTE: this is a solver scoped to this fixed series chain. It is NOT a
// general circuit solver.
//
// Open faults (F1-F3): one element is open, loop current is 0 A. Nodes
// connected to TP1 through intact elements sit at 9 V; nodes connected to TP6
// through intact elements sit at 0 V; any node reachable from neither is
// floating (only possible with two or more opens).
//
// High-resistance faults (H1-H4): one element has 47 Ohm instead of ~0 Ohm.
//   I = 9 / (100 + 47) = 61.22 mA
//   drop across the faulty element = 47 * I = 2.88 V
//   lamp voltage = 100 * I = 6.12 V
// Each node voltage is 9 V minus I times the resistance between TP1 and it.
//
// REFERENCE TABLE (voltages relative to TP6, then loop current)
// ==============================================================
//   State          | TP1  | TP2  | TP3  | TP4  | TP5  | TP6  | Current
//   ---------------|------|------|------|------|------|------|----------
//   fault-free     | 9.00 | 9.00 | 9.00 | 9.00 | 0.00 | 0.00 | 90.0 mA
//   F1 (W1 open)   | 9.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0 mA
//   F2 (SW1 open)  | 9.00 | 9.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0 mA
//   F3 (W2 open)   | 9.00 | 9.00 | 9.00 | 0.00 | 0.00 | 0.00 | 0 mA
//   H1 (W1 47 Ohm) | 9.00 | 6.12 | 6.12 | 6.12 | 0.00 | 0.00 | 61.22 mA
//   H2 (SW1 47 Ohm)| 9.00 | 9.00 | 6.12 | 6.12 | 0.00 | 0.00 | 61.22 mA
//   H3 (W2 47 Ohm) | 9.00 | 9.00 | 9.00 | 6.12 | 0.00 | 0.00 | 61.22 mA
//   H4 (W3 47 Ohm) | 9.00 | 9.00 | 9.00 | 9.00 | 2.88 | 0.00 | 61.22 mA

import type {
  CircuitSolution, ElementId, FaultEffect, FaultId, MeasurementResult, TestPoint,
} from './types.js';
import { SimulationError, TEST_POINTS } from './types.js';

const SUPPLY_V = 9;

export interface CircuitElement {
  readonly id: ElementId;
  readonly from: TestPoint;
  readonly to: TestPoint;
  readonly ohms: number;
}

/** The series chain, in order from battery positive to battery negative. */
export const ELEMENTS: readonly CircuitElement[] = [
  { id: 'W1',    from: 'TP1', to: 'TP2', ohms: 0 },
  { id: 'SW1',   from: 'TP2', to: 'TP3', ohms: 0 },
  { id: 'W2',    from: 'TP3', to: 'TP4', ohms: 0 },
  { id: 'LAMP1', from: 'TP4', to: 'TP5', ohms: 100 },
  { id: 'W3',    from: 'TP5', to: 'TP6', ohms: 0 },
];

const FAULT_EFFECTS: Record<FaultId, FaultEffect | null> = {
  'fault-free': null,
  F1: { kind: 'open', element: 'W1' },
  F2: { kind: 'open', element: 'SW1' },
  F3: { kind: 'open', element: 'W2' },
  H1: { kind: 'resistance', element: 'W1', ohms: 47 },
  H2: { kind: 'resistance', element: 'SW1', ohms: 47 },
  H3: { kind: 'resistance', element: 'W2', ohms: 47 },
  H4: { kind: 'resistance', element: 'W3', ohms: 47 },
};

const VALID_FAULTS = new Set<string>(Object.keys(FAULT_EFFECTS));
const VALID_TEST_POINTS = new Set<string>(TEST_POINTS);

export function faultEffect(fault: FaultId): FaultEffect | null {
  if (!VALID_FAULTS.has(fault)) {
    throw new SimulationError('INVALID_FAULT', `Unknown fault identifier: "${fault}"`);
  }
  return FAULT_EFFECTS[fault];
}

export function solveWithEffects(effects: readonly FaultEffect[]): CircuitSolution {
  const last = ELEMENTS.length; // node indices 0..last map to TP1..TP6
  const open = ELEMENTS.map(e => effects.some(f => f.kind === 'open' && f.element === e.id));
  const ohms = ELEMENTS.map(e => {
    let value = e.ohms;
    for (const f of effects) {
      if (f.kind === 'resistance' && f.element === e.id) value = f.ohms;
    }
    return value;
  });
  const anyOpen = open.some(o => o);
  const totalOhms = ohms.reduce((sum, r) => sum + r, 0);
  const currentA = anyOpen ? 0 : SUPPLY_V / totalOhms;

  // fromBattery[k]: node k reaches TP1 through intact elements.
  const fromBattery: boolean[] = [true];
  for (let k = 1; k <= last; k++) fromBattery.push(fromBattery[k - 1]! && !open[k - 1]!);
  // toGround[k]: node k reaches TP6 through intact elements.
  const toGround: boolean[] = new Array<boolean>(last + 1).fill(false);
  toGround[last] = true;
  for (let k = last - 1; k >= 0; k--) toGround[k] = toGround[k + 1]! && !open[k]!;

  const nodes = {} as Record<TestPoint, number | 'floating'>;
  let ohmsFromBattery = 0;
  TEST_POINTS.forEach((tp, k) => {
    if (k > 0) ohmsFromBattery += ohms[k - 1]!;
    if (k === 0) nodes[tp] = SUPPLY_V;
    else if (k === last) nodes[tp] = 0;
    else if (anyOpen) nodes[tp] = fromBattery[k]! ? SUPPLY_V : toGround[k]! ? 0 : 'floating';
    else nodes[tp] = SUPPLY_V - currentA * ohmsFromBattery;
  });
  return { currentA, nodes };
}

export function solveCircuit(fault: FaultId): CircuitSolution {
  const effect = faultEffect(fault);
  return solveWithEffects(effect === null ? [] : [effect]);
}

export function loopCurrentA(fault: FaultId): number {
  return solveCircuit(fault).currentA;
}

export function measure(fault: FaultId, red: TestPoint, black: TestPoint): MeasurementResult {
  if (!VALID_FAULTS.has(fault)) {
    throw new SimulationError('INVALID_FAULT', `Unknown fault identifier: "${fault}"`);
  }
  if (!VALID_TEST_POINTS.has(red)) {
    throw new SimulationError('INVALID_TEST_POINT', `Unknown test point: "${red}"`);
  }
  if (!VALID_TEST_POINTS.has(black)) {
    throw new SimulationError('INVALID_TEST_POINT', `Unknown test point: "${black}"`);
  }
  const { nodes } = solveCircuit(fault);
  const vRed = nodes[red];
  const vBlack = nodes[black];
  if (vRed === 'floating' || vBlack === 'floating') return { kind: 'floating' };
  const rounded = Math.round((vRed - vBlack) * 100) / 100;
  return { kind: 'voltage', value: Object.is(rounded, -0) ? 0 : rounded };
}
