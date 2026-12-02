// src/render/__tests__/formatting.test.ts
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { formatVoltage } from '../multimeter.js';

// Feature: haunted-bench, Property 3: Voltage display formatting
describe('P3: Voltage display formatting round-trips correctly', () => {
  it('formatted string matches pattern and round-trips to within +/-0.005', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -9999.99, max: 9999.99, noNaN: true }),
        (v) => {
          const clamped = Math.max(-9999.99, Math.min(9999.99, v));
          const rounded = Math.round(clamped * 100) / 100;
          const formatted = formatVoltage(rounded);
          expect(formatted).toMatch(/^-?\d+\.\d{2} V DC$/);
          const parsed = parseFloat(formatted);
          expect(Math.abs(parsed - rounded)).toBeLessThan(0.005);
        }
      ),
      { numRuns: 500 }
    );
  });
});

describe('formatVoltage', () => {
  it('shows 2 decimal places and V DC suffix', () => {
    expect(formatVoltage(9)).toBe('9.00 V DC');
    expect(formatVoltage(0)).toBe('0.00 V DC');
    expect(formatVoltage(-9)).toBe('-9.00 V DC');
  });
  it('rounds to 2 decimal places', () => {
    expect(formatVoltage(1.005)).toMatch(/^1\.\d{2} V DC$/);
  });
});
