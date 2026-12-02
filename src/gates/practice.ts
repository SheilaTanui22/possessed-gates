// src/gates/practice.ts
// Pure, immutable state for the Practice room. No DOM, no progress imports.

import { evaluate, inputKey, INPUT_NAMES, supportsArity } from './logic.js';
import type { Bit, GateId } from './logic.js';

export type PracticeGate = 'AND' | 'OR' | 'NOT' | 'NAND' | 'NOR' | 'XOR' | 'XNOR';

export const PRACTICE_GATES: readonly PracticeGate[] = [
  'AND',
  'OR',
  'NOT',
  'NAND',
  'NOR',
  'XOR',
  'XNOR',
];

export interface PracticeState {
  readonly gate: PracticeGate;
  readonly inputs: readonly Bit[];
  readonly prediction: Bit | null;
  readonly checked: boolean;
  readonly explore: boolean;
}

export type PracticeAction =
  | { type: 'SET_GATE'; gate: PracticeGate; arity?: 2 | 3 }
  | { type: 'TOGGLE'; index: number }
  | { type: 'PREDICT'; bit: Bit }
  | { type: 'CHECK' }
  | { type: 'SET_EXPLORE'; on: boolean };

export interface PracticeResult {
  readonly output: Bit;
  readonly correct: boolean;
  readonly explanation: string;
  /** Key of the matching truth-table row, for example "01". */
  readonly row: string;
}

/** Default arity: one input for NOT, two for the others. */
export function defaultArity(gate: PracticeGate): 1 | 2 {
  return gate === 'NOT' ? 1 : 2;
}

function zeros(n: number): Bit[] {
  return Array.from({ length: n }, () => 0 as Bit);
}

export function initialPractice(gate: PracticeGate = 'AND'): PracticeState {
  return {
    gate,
    inputs: zeros(defaultArity(gate)),
    prediction: null,
    checked: false,
    explore: false,
  };
}

export function practiceReduce(s: PracticeState, a: PracticeAction): PracticeState {
  switch (a.type) {
    case 'SET_GATE': {
      if (!PRACTICE_GATES.includes(a.gate)) return s;
      const n = a.arity !== undefined && supportsArity(a.gate, a.arity) ? a.arity : defaultArity(a.gate);
      return { ...s, gate: a.gate, inputs: zeros(n), prediction: null, checked: false };
    }
    case 'TOGGLE': {
      if (!Number.isInteger(a.index) || a.index < 0 || a.index >= s.inputs.length) return s;
      const inputs = s.inputs.map((v, i) => (i === a.index ? ((v === 1 ? 0 : 1) as Bit) : v));
      return { ...s, inputs, prediction: null, checked: false };
    }
    case 'PREDICT':
      if (s.explore || (a.bit !== 0 && a.bit !== 1)) return s;
      return { ...s, prediction: a.bit, checked: false };
    case 'CHECK':
      if (s.prediction === null || s.explore) return s;
      return { ...s, checked: true };
    case 'SET_EXPLORE':
      return { ...s, explore: a.on, prediction: null, checked: false };
  }
}

/** The output to show on the lantern, or null while it must stay hidden. */
export function shownOutput(s: PracticeState): Bit | null {
  if (s.explore) return evaluate(s.gate as GateId, s.inputs);
  if (s.checked && s.prediction !== null) return evaluate(s.gate as GateId, s.inputs);
  return null;
}

export function practiceResult(s: PracticeState): PracticeResult | null {
  if (!s.checked || s.prediction === null) return null;
  const output = evaluate(s.gate as GateId, s.inputs);
  return {
    output,
    correct: s.prediction === output,
    explanation: explainOutput(s.gate, s.inputs),
    row: inputKey(s.inputs),
  };
}

function onOff(b: Bit): string {
  return b === 1 ? 'ON' : 'OFF';
}

function name(i: number): string {
  return INPUT_NAMES[i] ?? String(i + 1);
}

/** Short plain-language reason for the output of `gate` with `inputs`. */
export function explainOutput(gate: PracticeGate, inputs: readonly Bit[]): string {
  const out = evaluate(gate as GateId, inputs);
  const lantern = `so the lantern is ${onOff(out)}.`;
  const firstOff = inputs.findIndex((v) => v === 0);
  const firstOn = inputs.findIndex((v) => v === 1);
  const ones = inputs.reduce<number>((n, v) => n + v, 0);
  const many = inputs.length > 1;
  switch (gate) {
    case 'AND':
      return firstOff === -1
        ? `AND is ON only when every input is ON. Here every input is ON, ${lantern}`
        : `AND is ON only when every input is ON. Here ${name(firstOff)} is OFF, ${lantern}`;
    case 'OR':
      return firstOn === -1
        ? `OR is ON when at least one input is ON. Here no input is ON, ${lantern}`
        : `OR is ON when at least one input is ON. Here ${name(firstOn)} is ON, ${lantern}`;
    case 'NOT':
      return `NOT flips its input. Here ${name(0)} is ${onOff(inputs[0] as Bit)}, ${lantern}`;
    case 'NAND':
      return firstOff === -1
        ? `NAND is OFF only when every input is ON. Here every input is ON, ${lantern}`
        : `NAND is OFF only when every input is ON. Here ${name(firstOff)} is OFF, ${lantern}`;
    case 'NOR':
      return firstOn === -1
        ? `NOR is ON only when every input is OFF. Here every input is OFF, ${lantern}`
        : `NOR is ON only when every input is OFF. Here ${name(firstOn)} is ON, ${lantern}`;
    case 'XOR':
      return `XOR is ON when an odd number of inputs are ON. Here ${countText(ones, many)}, ${lantern}`;
    case 'XNOR':
      return `XNOR is ON when an even number of inputs are ON, and zero counts as even. Here ${countText(ones, many)}, ${lantern}`;
  }
}

function countText(ones: number, many: boolean): string {
  if (ones === 0) return 'no input is ON';
  if (!many) return 'the input is ON';
  return ones === 1 ? '1 input is ON' : `${ones} inputs are ON`;
}

/** Three-input parity example for XOR and XNOR. */
export interface ParityExample {
  readonly inputs: readonly Bit[];
  readonly xor: Bit;
  readonly xnor: Bit;
  readonly text: string;
}

export function parityExample(): ParityExample {
  const inputs: readonly Bit[] = [1, 1, 1];
  const xor = evaluate('XOR', inputs);
  const xnor = evaluate('XNOR', inputs);
  return {
    inputs,
    xor,
    xnor,
    text:
      'With three inputs, XOR is 1 when an odd number of inputs are 1. ' +
      `With A, B and C all 1, three inputs are 1, which is odd, so XOR is ${xor} and XNOR is ${xnor}.`,
  };
}
