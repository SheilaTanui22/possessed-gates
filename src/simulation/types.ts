// src/simulation/types.ts

export type FaultId =
  | 'fault-free'
  | 'F1' | 'F2' | 'F3'
  | 'H1' | 'H2' | 'H3' | 'H4';

export type TestPoint = 'TP1' | 'TP2' | 'TP3' | 'TP4' | 'TP5' | 'TP6';

export const TEST_POINTS: readonly TestPoint[] = ['TP1', 'TP2', 'TP3', 'TP4', 'TP5', 'TP6'];

export type ElementId = 'W1' | 'SW1' | 'W2' | 'LAMP1' | 'W3';

/** Exactly one effect on exactly one element. */
export type FaultEffect =
  | { readonly kind: 'open'; readonly element: ElementId }
  | { readonly kind: 'resistance'; readonly element: ElementId; readonly ohms: number };

export type MeasurementResult =
  | { kind: 'voltage'; value: number }
  | { kind: 'floating' };

export interface CircuitSolution {
  /** Loop current in amperes. */
  readonly currentA: number;
  /** Unrounded node voltages relative to TP6, or 'floating'. */
  readonly nodes: Readonly<Record<TestPoint, number | 'floating'>>;
}

export class SimulationError extends Error {
  constructor(
    public readonly code: 'INVALID_FAULT' | 'INVALID_TEST_POINT',
    message: string
  ) {
    super(message);
    this.name = 'SimulationError';
  }
}
