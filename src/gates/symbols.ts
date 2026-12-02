// src/gates/symbols.ts
// Pure builder for the IEEE/ANSI distinctive-shape gate symbols. No DOM.
// Reused by the Unveiling and, later, the Practice room.

import type { GateId } from './logic.js';

const AND_BODY = 'M14 4 H30 A12 12 0 0 1 30 28 H14 Z';
const OR_BODY = 'M12 4 H24 Q40 4 46 16 Q40 28 24 28 H12 Q20 16 12 4 Z';
const XOR_BACK = 'M6 4 Q14 16 6 28';
const TRIANGLE = 'M14 4 L44 16 L14 28 Z';

const IN2 = (x2: number, x1 = 2): string =>
  `<path d="M${x1} 10 H${x2} M${x1} 22 H${x2}"/>`;
const IN1 = '<path d="M2 16 H14"/>';
const OUT = (x1: number, x2: number): string => `<path d="M${x1} 16 H${x2}"/>`;
const BUBBLE = (cx: number): string => `<circle cx="${cx}" cy="16" r="3"/>`;

/** The inner SVG shapes for a gate, or null when it has no standard symbol. */
function shapes(gate: GateId): string | null {
  switch (gate) {
    case 'AND':
      return `${IN2(14)}<path d="${AND_BODY}"/>${OUT(42, 62)}`;
    case 'NAND':
      return `${IN2(14)}<path d="${AND_BODY}"/>${BUBBLE(45)}${OUT(48, 62)}`;
    case 'OR':
      return `${IN2(16)}<path d="${OR_BODY}"/>${OUT(46, 62)}`;
    case 'NOR':
      return `${IN2(16)}<path d="${OR_BODY}"/>${BUBBLE(49)}${OUT(52, 62)}`;
    case 'XOR':
      return `${IN2(16)}<path d="${XOR_BACK}"/><path d="${OR_BODY}"/>${OUT(46, 62)}`;
    case 'XNOR':
      return `${IN2(16)}<path d="${XOR_BACK}"/><path d="${OR_BODY}"/>${BUBBLE(49)}${OUT(52, 62)}`;
    case 'NOT':
      return `${IN1}<path d="${TRIANGLE}"/>${BUBBLE(47)}${OUT(50, 62)}`;
    case 'BUFFER':
      return `${IN1}<path d="${TRIANGLE}"/>${OUT(44, 62)}`;
    default:
      return null;
  }
}

/** True when the gate has a standard distinctive-shape symbol. */
export function hasStandardSymbol(gate: GateId): boolean {
  return shapes(gate) !== null;
}

/**
 * Small inline SVG of the distinctive-shape symbol, decorative (aria-hidden).
 * Returns '' for STUCK_ON and STUCK_OFF, which are faults, not standard gates.
 * Callers show the gate name as text next to it.
 */
export function gateSymbolSvg(gate: GateId): string {
  const inner = shapes(gate);
  if (inner === null) return '';
  return (
    `<svg class="pg-symbol" viewBox="0 0 64 32" width="64" height="32" aria-hidden="true" focusable="false" ` +
    `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ` +
    `data-symbol="${gate}">${inner}</svg>`
  );
}
