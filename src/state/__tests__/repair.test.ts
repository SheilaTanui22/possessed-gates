import { describe, expect, it } from 'vitest';
import { SCENARIOS } from '../../scenarios/library.js';
import { computeRepair } from '../repair.js';

describe('computeRepair', () => {
  for (const s of SCENARIOS) {
    it(`repairs ${s.id}`, () => {
      const r = computeRepair(s.fault);
      expect(r.repairedFault).toBe(s.fault);
      expect(r.circuitAfter).toBe('fault-free');
      expect(r.after.lamp).toEqual({ kind: 'voltage', value: 9 });
      expect(r.after.currentMilliamps).toBeCloseTo(90, 2);
      expect(r.restoredNodes.TP1).toEqual({ kind: 'voltage', value: 9 });
      expect(r.restoredNodes.TP2).toEqual({ kind: 'voltage', value: 9 });
      expect(r.restoredNodes.TP3).toEqual({ kind: 'voltage', value: 9 });
      expect(r.restoredNodes.TP4).toEqual({ kind: 'voltage', value: 9 });
      expect(r.restoredNodes.TP5).toEqual({ kind: 'voltage', value: 0 });
      if (s.difficulty === 'easy') {
        expect(r.before.lamp).toEqual({ kind: 'voltage', value: 0 });
        expect(r.before.currentMilliamps).toBeCloseTo(0, 2);
      } else {
        expect(r.before.lamp).toEqual({ kind: 'voltage', value: 6.12 });
        expect(r.before.currentMilliamps).toBeCloseTo(61.22, 2);
      }
      expect(r.before.lamp).not.toEqual(r.after.lamp);
    });
  }

  it('has identical before and after for the fault-free circuit', () => {
    const r = computeRepair('fault-free');
    expect(r.before).toEqual(r.after);
  });
});
