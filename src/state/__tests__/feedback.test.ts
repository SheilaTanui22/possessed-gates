import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { measure } from '../../simulation/engine.js';
import { TEST_POINTS } from '../../simulation/types.js';
import type { FaultId, TestPoint } from '../../simulation/types.js';
import { FAULT_LABELS, SCENARIOS } from '../../scenarios/library.js';
import type { EvidenceEntry } from '../gameState.js';
import {
  consistentCandidates,
  explainScenario,
  explainWrongDiagnosis,
  formatReading,
  progressiveHint,
  suggestNextMeasurement,
} from '../feedback.js';

function logFor(
  scenario: { fault: FaultId },
  pairs: [TestPoint, TestPoint][],
): EvidenceEntry[] {
  return pairs.map(([red, black], i) => ({
    index: i + 1,
    red,
    black,
    result: measure(scenario.fault, red, black),
  }));
}

function scenarioFor(fault: FaultId) {
  return SCENARIOS.find(s => s.fault === fault)!;
}

const pairsArb = fc.array(
  fc.tuple(fc.constantFrom(...TEST_POINTS), fc.constantFrom(...TEST_POINTS)),
  { maxLength: 10 },
);

describe('formatReading', () => {
  it('formats voltage and floating readings', () => {
    expect(formatReading({ kind: 'voltage', value: 9 })).toBe('9.00 V');
    expect(formatReading({ kind: 'floating' })).toContain('floating');
  });
});

describe('consistentCandidates', () => {
  it('returns all candidates for an empty log', () => {
    const s = scenarioFor('F2');
    expect(consistentCandidates(s, [])).toEqual([...s.candidates]);
  });

  it('filters by readings', () => {
    const f2 = scenarioFor('F2');
    expect(consistentCandidates(f2, logFor(f2, [['TP2', 'TP6']]))).toEqual(['F2', 'F3']);
    expect(
      consistentCandidates(f2, logFor(f2, [['TP2', 'TP6'], ['TP3', 'TP6']])),
    ).toEqual(['F2']);
    const h2 = scenarioFor('H2');
    expect(consistentCandidates(h2, logFor(h2, [['TP3', 'TP6']]))).toEqual(['H1', 'H2']);
  });

  it('always includes the true fault', () => {
    fc.assert(
      fc.property(pairsArb, pairs => {
        for (const s of SCENARIOS) {
          expect(consistentCandidates(s, logFor(s, pairs))).toContain(s.fault);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('suggestNextMeasurement', () => {
  it('splits easy and hard candidate sets', () => {
    const f1 = suggestNextMeasurement(scenarioFor('F1'), []);
    expect(f1).not.toBeNull();
    expect(f1!.largestGroup).toBe(2);
    expect(f1!.outcomes).toBe(2);
    const h1 = suggestNextMeasurement(scenarioFor('H1'), []);
    expect(h1).not.toBeNull();
    expect(h1!.largestGroup).toBe(2);
    expect(h1!.outcomes).toBe(2);
  });

  it('returns null when one candidate remains', () => {
    const s = scenarioFor('F2');
    expect(suggestNextMeasurement(s, logFor(s, [['TP2', 'TP6'], ['TP3', 'TP6']]))).toBeNull();
  });

  it('suggests a pair that really splits the remaining candidates', () => {
    const s = scenarioFor('F1');
    const log = logFor(s, []);
    const next = suggestNextMeasurement(s, log)!;
    const remaining = consistentCandidates(s, log);
    const distinct = new Set(
      remaining.map(c => JSON.stringify(measure(c, next.red, next.black))),
    );
    expect(distinct.size).toBe(next.outcomes);
    expect(distinct.size).toBeGreaterThan(1);
  });

  it('skips pairs already measured in the same orientation', () => {
    const s = scenarioFor('F3');
    const next = suggestNextMeasurement(s, logFor(s, [['TP1', 'TP2']]));
    expect(next).not.toBeNull();
    expect(`${next!.red}>${next!.black}`).not.toBe('TP1>TP2');
  });
});

describe('progressiveHint', () => {
  it('level 1 depends on difficulty', () => {
    expect(progressiveHint(1, scenarioFor('F1'), [])).toMatch(/open break/);
    expect(progressiveHint(1, scenarioFor('H1'), [])).toMatch(/degraded/);
  });

  it('asks for a measurement when the log is empty', () => {
    const s = scenarioFor('F1');
    expect(progressiveHint(2, s, []).endsWith('Take a measurement first so the next hint can use your readings.')).toBe(true);
    expect(progressiveHint(3, s, [])).toContain('Take a measurement first');
  });

  it('uses the readings at levels 2 and 3', () => {
    const s = scenarioFor('F2');
    const log = logFor(s, [['TP2', 'TP6']]);
    const l2 = progressiveHint(2, s, log);
    expect(l2).toContain('TP2 \u2192 TP6');
    expect(l2).toContain('9.00 V');
    expect(l2).toContain('consistent with 2 of 3');
    expect(progressiveHint(3, s, log)).toContain('Next, try');
    const full = logFor(s, [['TP2', 'TP6'], ['TP3', 'TP6']]);
    const l3 = progressiveHint(3, s, full);
    expect(l3).toContain(FAULT_LABELS.F2);
    expect(l3).toContain('only one candidate');
  });

  it('clamps levels', () => {
    const s = scenarioFor('F2');
    const log = logFor(s, [['TP2', 'TP6']]);
    expect(progressiveHint(0, s, log)).toBe(progressiveHint(1, s, log));
    expect(progressiveHint(9, s, log)).toBe(progressiveHint(3, s, log));
  });

  it('levels 1 and 2 never name the true fault', () => {
    fc.assert(
      fc.property(pairsArb, fc.constantFrom(1, 2), (pairs, level) => {
        for (const s of SCENARIOS) {
          const text = progressiveHint(level, s, logFor(s, pairs));
          expect(text).not.toContain(FAULT_LABELS[s.fault]);
        }
      }),
      { numRuns: 200 },
    );
  });
});

describe('explainWrongDiagnosis', () => {
  it('cites the contradicting measurement', () => {
    const s = scenarioFor('F1');
    const r = explainWrongDiagnosis(s, logFor(s, [['TP2', 'TP6']]), 'F2');
    expect(r.summary).toContain('measurement #1');
    expect(r.detail).toContain('TP2 \u2192 TP6');
    expect(r.detail).toContain('0.00 V');
    expect(r.detail).toContain('9.00 V');
    expect(r.summary).not.toContain(FAULT_LABELS.F1);
    expect(r.detail).not.toContain(FAULT_LABELS.F1);
  });

  it('flags a guess with no measurements', () => {
    const r = explainWrongDiagnosis(scenarioFor('F1'), [], 'F2');
    expect(r.summary).toContain('guess');
  });

  it('handles a consistent but wrong choice', () => {
    const s = scenarioFor('F2');
    const r = explainWrongDiagnosis(s, logFor(s, [['TP2', 'TP6']]), 'F3');
    expect(r.summary).toContain('do not yet rule out');
    expect(r.detail).toContain('Try');
    expect(r.summary).not.toContain(FAULT_LABELS.F2);
    expect(r.detail).not.toContain(FAULT_LABELS.F2);
  });
});

describe('explainScenario', () => {
  it('explains an open wire', () => {
    const s = scenarioFor('F1');
    const e = explainScenario(s);
    const text = e.lines.join('\n');
    expect(text).toContain('W1 (TP1\u2013TP2)');
    expect(text).toContain('0.0 mA');
    expect(text).toContain('0.00 V');
    expect(text).toContain('9.00 V');
    expect(e.title).toBe(s.title);
    expect(e.faultLabel).toBe(FAULT_LABELS.F1);
  });

  it('explains a high-resistance wire', () => {
    const text = explainScenario(scenarioFor('H1')).lines.join('\n');
    expect(text).toContain('47 \u03A9');
    expect(text).toContain('61.2 mA');
    expect(text).toContain('6.12 V');
    expect(text).toContain('2.88 V');
  });

  it('explains the return wire fault', () => {
    const text = explainScenario(scenarioFor('H4')).lines.join('\n');
    expect(text).toContain('W3 (TP5\u2013TP6)');
    expect(text).toContain('2.88 V');
  });
});
