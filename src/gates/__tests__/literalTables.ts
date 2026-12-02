// Independent, hand-written truth tables used by tests (not computed).
// Each string lists outputs for the input vectors in ascending binary order,
// first input most significant (n=2: 00,01,10,11).
import type { GateId } from '../logic.js';

export const LITERAL: Record<GateId, { 1?: string; 2?: string; 3?: string }> = {
  AND: { 2: '0001', 3: '00000001' },
  OR: { 2: '0111', 3: '01111111' },
  NAND: { 2: '1110', 3: '11111110' },
  NOR: { 2: '1000', 3: '10000000' },
  XOR: { 2: '0110', 3: '01101001' },
  XNOR: { 2: '1001', 3: '10010110' },
  NOT: { 1: '10' },
  BUFFER: { 1: '01' },
  STUCK_ON: { 1: '11', 2: '1111', 3: '11111111' },
  STUCK_OFF: { 1: '00', 2: '0000', 3: '00000000' },
};

/** Expected output for a key like '010' under a gate at that arity. */
export function literalOut(g: GateId, key: string): 0 | 1 {
  const n = key.length as 1 | 2 | 3;
  const table = LITERAL[g][n];
  if (table === undefined) throw new Error(`no literal table for ${g}/${n}`);
  const ch = table[parseInt(key, 2)];
  return ch === '1' ? 1 : 0;
}
