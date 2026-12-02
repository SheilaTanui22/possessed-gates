// src/gates/levels.ts
// The seven-level campaign.

import { evaluate, parseInputKey } from './logic.js';
import type { GateId } from './logic.js';

export interface Level {
  id: number;
  title: string;
  inputs: 1 | 2 | 3;
  candidates: readonly GateId[];
  introduces: readonly GateId[];
  verification: readonly string[];
  note?: string;
}

export const LEVELS: readonly Level[] = [
  {
    id: 1,
    title: 'First haunting',
    inputs: 2,
    candidates: ['AND', 'OR', 'STUCK_ON'],
    introduces: ['AND', 'OR', 'STUCK_ON'],
    verification: ['00', '10'],
  },
  {
    id: 2,
    title: 'The mirror',
    inputs: 1,
    candidates: ['BUFFER', 'NOT', 'STUCK_OFF'],
    introduces: ['BUFFER', 'NOT', 'STUCK_OFF'],
    verification: ['0', '1'],
  },
  {
    id: 3,
    title: 'Reversed rules',
    inputs: 2,
    candidates: ['AND', 'NAND', 'OR', 'NOR'],
    introduces: ['NAND', 'NOR'],
    verification: ['00', '10'],
  },
  {
    id: 4,
    title: 'The twins',
    inputs: 2,
    candidates: ['AND', 'OR', 'XOR', 'XNOR'],
    introduces: ['XOR', 'XNOR'],
    verification: ['00', '10', '11'],
  },
  {
    id: 5,
    title: 'The third visitor',
    inputs: 3,
    candidates: ['AND', 'OR', 'NAND', 'NOR'],
    introduces: [],
    verification: ['000', '100'],
    note: 'Gates can take three inputs. AND needs all three ON; OR needs at least one.',
  },
  {
    id: 6,
    title: 'The parity chamber',
    inputs: 3,
    candidates: ['AND', 'OR', 'XOR', 'XNOR'],
    introduces: [],
    verification: ['000', '100', '110'],
    note: 'With three inputs, XOR is ON when an odd number of pumpkins are ON (one or three). XNOR is ON when an even number are ON (zero or two).',
  },
  {
    id: 7,
    title: 'Final haunting',
    inputs: 3,
    candidates: ['AND', 'OR', 'NAND', 'NOR', 'XOR', 'XNOR'],
    introduces: [],
    verification: ['000', '100', '110'],
  },
];

export const LEVEL_COUNT = 7;

export function getLevel(id: number): Level {
  const n = Number.isFinite(id) ? Math.trunc(id) : 1;
  const clamped = Math.min(LEVEL_COUNT, Math.max(1, n));
  return LEVELS[clamped - 1] as Level;
}

export function signature(g: GateId, keys: readonly string[]): string {
  return keys.map((k) => String(evaluate(g, parseInputKey(k)))).join('');
}
