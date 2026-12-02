// src/gates/logic.ts
// Pure gate logic for Possessed Gates (1 to 3 inputs).

export type Bit = 0 | 1;
export type Inputs = readonly Bit[];

export type GateId =
  | 'AND'
  | 'OR'
  | 'NOT'
  | 'NAND'
  | 'NOR'
  | 'XOR'
  | 'XNOR'
  | 'BUFFER'
  | 'STUCK_ON'
  | 'STUCK_OFF';

/** Compatibility alias. */
export type Behavior = GateId;

export const GATE_IDS: readonly GateId[] = [
  'AND',
  'OR',
  'NOT',
  'NAND',
  'NOR',
  'XOR',
  'XNOR',
  'BUFFER',
  'STUCK_ON',
  'STUCK_OFF',
];

export type GateKind = 'standard' | 'comparison' | 'fault';

export const INPUT_NAMES = ['A', 'B', 'C'] as const;

export function gateKind(g: GateId): GateKind {
  if (g === 'BUFFER') return 'comparison';
  if (g === 'STUCK_ON' || g === 'STUCK_OFF') return 'fault';
  return 'standard';
}

export function supportsArity(g: GateId, n: number): boolean {
  if (!Number.isInteger(n)) return false;
  switch (g) {
    case 'NOT':
    case 'BUFFER':
      return n === 1;
    case 'STUCK_ON':
    case 'STUCK_OFF':
      return n >= 1 && n <= 3;
    default:
      return n === 2 || n === 3;
  }
}

export function evaluate(g: GateId, inputs: Inputs): Bit {
  if (!supportsArity(g, inputs.length)) {
    throw new RangeError(`${g} does not support ${inputs.length} inputs`);
  }
  let ones = 0;
  for (const v of inputs) {
    if (v !== 0 && v !== 1) throw new RangeError(`Invalid input value: ${String(v)}`);
    ones += v;
  }
  const n = inputs.length;
  switch (g) {
    case 'AND':
      return ones === n ? 1 : 0;
    case 'OR':
      return ones > 0 ? 1 : 0;
    case 'NAND':
      return ones === n ? 0 : 1;
    case 'NOR':
      return ones > 0 ? 0 : 1;
    case 'XOR':
      return ones % 2 === 1 ? 1 : 0;
    case 'XNOR':
      return ones % 2 === 0 ? 1 : 0;
    case 'NOT':
      return ones === 1 ? 0 : 1;
    case 'BUFFER':
      return ones === 1 ? 1 : 0;
    case 'STUCK_ON':
      return 1;
    case 'STUCK_OFF':
      return 0;
  }
}

/** Ascending binary order, first input most significant. */
export function allInputVectors(n: 1 | 2 | 3): Bit[][] {
  const out: Bit[][] = [];
  const total = 1 << n;
  for (let i = 0; i < total; i++) {
    const v: Bit[] = [];
    for (let k = n - 1; k >= 0; k--) v.push(((i >> k) & 1) as Bit);
    out.push(v);
  }
  return out;
}

export function inputKey(inputs: Inputs): string {
  return inputs.join('');
}

export function parseInputKey(key: string): Bit[] {
  const out: Bit[] = [];
  for (const ch of key) {
    if (ch === '0') out.push(0);
    else if (ch === '1') out.push(1);
    else throw new RangeError(`Invalid input key: ${key}`);
  }
  return out;
}
