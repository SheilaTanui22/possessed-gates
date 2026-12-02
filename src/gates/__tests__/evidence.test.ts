// src/gates/__tests__/evidence.test.ts
import { describe, it, expect } from 'vitest';
import {
  GATE_DISPLAY,
  AMBIGUOUS_SUBMIT,
  MATCH_SUMMARY,
  WRONG_NOT_ESTABLISHED,
  ZERO_CANDLE_CLUE_HINT,
  chooseClueInput,
  classify,
  matchingCandidates,
  explainLost,
  explainRight,
  explainWrong,
  possibleBehaviors,
  rowText,
  uniquelySupported,
} from '../evidence.js';
import type { EvidenceRow } from '../evidence.js';
import { LEVELS } from '../levels.js';
import { allInputVectors, inputKey } from '../logic.js';
import type { Bit } from '../logic.js';
import { literalOut } from './literalTables.js';

function subsets<T>(items: readonly T[], maxSize: number): T[][] {
  const out: T[][] = [];
  const walk = (start: number, current: T[]): void => {
    out.push([...current]);
    if (current.length === maxSize) return;
    for (let i = start; i < items.length; i++) {
      current.push(items[i] as T);
      walk(i + 1, current);
      current.pop();
    }
  };
  walk(0, []);
  return out;
}

const row = (key: string, out: Bit): EvidenceRow => ({
  inputs: key.split('').map((c) => (c === '1' ? 1 : 0)) as Bit[],
  out,
});

describe('classify over every subset of rows, per level', () => {
  for (const level of LEVELS) {
    for (const hidden of level.candidates) {
      it(`level ${level.id}, hidden ${hidden}`, () => {
        const vectors = allInputVectors(level.inputs);
        const maxSize = level.inputs === 3 ? 3 : vectors.length;
        for (const subset of subsets(vectors, maxSize)) {
          const ev: EvidenceRow[] = subset.map((v) => ({
            inputs: v,
            out: literalOut(hidden, inputKey(v)),
          }));
          const result = classify(level.candidates, ev);
          expect(Object.keys(result).sort()).toEqual([...level.candidates].sort());
          expect(result[hidden]?.status).toBe('possible');
          for (const other of level.candidates) {
            const disagreeing = ev.filter((r) => literalOut(other, inputKey(r.inputs)) !== r.out);
            const c = result[other];
            if (disagreeing.length === 0) {
              expect(c?.status).toBe('possible');
            } else {
              expect(c?.status).toBe('ruled-out');
              if (c?.status === 'ruled-out') {
                expect(c.contradiction).toBe(disagreeing[0]);
                expect(ev).toContain(c.contradiction);
              }
            }
          }
        }
      });
    }
  }
});

describe('verification rows identify the hidden rule', () => {
  for (const level of LEVELS) {
    for (const hidden of level.candidates) {
      it(`level ${level.id}, hidden ${hidden}`, () => {
        const ev: EvidenceRow[] = level.verification.map((k) => row(k, literalOut(hidden, k)));
        expect(possibleBehaviors(level.candidates, ev)).toEqual([hidden]);
        expect(uniquelySupported(level.candidates, ev)).toBe(hidden);
      });
    }
  }

  it('empty evidence leaves every candidate possible', () => {
    for (const level of LEVELS) {
      expect(possibleBehaviors(level.candidates, [])).toEqual([...level.candidates]);
      expect(uniquelySupported(level.candidates, [])).toBeNull();
      for (const g of level.candidates) {
        expect(classify(level.candidates, [])[g]).toEqual({ status: 'possible' });
      }
    }
  });
});

describe('strings', () => {
  it('has exact constants', () => {
    expect(MATCH_SUMMARY(1)).toBe(
      'Your evidence identifies one rule. Select it to unlock the next level.',
    );
    expect(MATCH_SUMMARY(3)).toBe('3 rules match your evidence. Test another input combination.');
    expect(AMBIGUOUS_SUBMIT).toBe('This rule fits, but your tests have not distinguished it yet.');
    expect(ZERO_CANDLE_CLUE_HINT).toBe(
      'Your candles are spent and more than one rule still matches. Reveal a distinguishing clue to continue.',
    );
    expect(WRONG_NOT_ESTABLISHED).toBe(
      'That rule still fits your evidence, but it is not the hidden one. Your tests had not ruled it out.',
    );
  });

  it('GATE_DISPLAY names', () => {
    expect(GATE_DISPLAY).toEqual({
      AND: 'AND',
      OR: 'OR',
      NOT: 'NOT',
      NAND: 'NAND',
      NOR: 'NOR',
      XOR: 'XOR',
      XNOR: 'XNOR',
      BUFFER: 'Buffer',
      STUCK_ON: 'Always on',
      STUCK_OFF: 'Always off',
    });
  });

  it('rowText uses input names for the arity', () => {
    expect(rowText(row('10', 0))).toBe('A=1, B=0 left the lantern off');
    expect(rowText(row('1', 1))).toBe('A=1 lit the lantern');
    expect(rowText(row('011', 1))).toBe('A=0, B=1, C=1 lit the lantern');
  });
});

describe('explainWrong', () => {
  it('names the contradicting row (two inputs)', () => {
    expect(explainWrong('AND', [row('00', 1)])).toBe(
      'AND predicts OFF for this input (A=0, B=0), but your test recorded ON.',
    );
  });

  it('names the contradicting row (one input)', () => {
    expect(explainWrong('STUCK_OFF', [row('1', 1)])).toBe(
      'STUCK_OFF predicts OFF for this input (A=1), but your test recorded ON.',
    );
    expect(explainWrong('NOT', [row('0', 0)])).toBe(
      'NOT predicts ON for this input (A=0), but your test recorded OFF.',
    );
  });

  it('names the contradicting row (three inputs)', () => {
    expect(explainWrong('NOR', [row('110', 1)])).toBe(
      'NOR predicts OFF for this input (A=1, B=1, C=0), but your test recorded ON.',
    );
  });

  it('uses the first contradicting recorded row', () => {
    expect(explainWrong('AND', [row('11', 1), row('01', 1), row('10', 1)])).toBe(
      'AND predicts OFF for this input (A=0, B=1), but your test recorded ON.',
    );
  });

  it('falls back defensively when the guess is not contradicted', () => {
    expect(explainWrong('OR', [row('00', 0)])).toBe(WRONG_NOT_ESTABLISHED);
    expect(explainWrong('OR', [])).toBe(WRONG_NOT_ESTABLISHED);
  });

  it('words clue contradictions as a provided clue', () => {
    expect(explainWrong('AND', [], [row('10', 1)])).toBe(
      'AND predicts OFF for this input (A=1, B=0), but the provided clue shows ON.',
    );
  });

  it('checks measured rows before clues', () => {
    expect(explainWrong('AND', [row('00', 1)], [row('10', 1)])).toBe(
      'AND predicts OFF for this input (A=0, B=0), but your test recorded ON.',
    );
  });
});

describe('matchingCandidates and chooseClueInput', () => {
  const l1 = LEVELS[0]!;

  it('matchingCandidates equals possibleBehaviors', () => {
    expect(matchingCandidates(l1.candidates, [row('00', 0)])).toEqual(
      possibleBehaviors(l1.candidates, [row('00', 0)]),
    );
    expect(matchingCandidates(l1.candidates, [row('00', 0)])).toEqual(['AND', 'OR']);
  });

  it('returns null when at most one candidate matches', () => {
    expect(chooseClueInput(l1.candidates, [row('00', 0), row('10', 0)], 2)).toBeNull();
    expect(chooseClueInput(l1.candidates, [row('00', 1), row('10', 1)], 2)).toBeNull();
  });

  it('picks the first unseen vector with the best split', () => {
    // AND, OR, STUCK_ON: 00 gives 0,0,1 (2 groups, largest 2); 01 gives 0,1,1 (largest 2).
    expect(chooseClueInput(l1.candidates, [], 2)).toEqual([0, 0]);
    // After 00->0, AND/OR match; only 01, 10, 11? 11 gives 1,1 so no; 01 splits.
    expect(chooseClueInput(l1.candidates, [row('00', 0)], 2)).toEqual([0, 1]);
  });

  it('never returns a vector already in the rows', () => {
    const v = chooseClueInput(l1.candidates, [row('11', 1), row('00', 0)], 2);
    expect(v).toEqual([0, 1]);
  });
});

describe('explainRight', () => {
  it('labels clue rows as provided clues', () => {
    const level = LEVELS[0];
    if (!level) throw new Error('missing level');
    const text = explainRight('AND', level.candidates, [row('00', 0)], [row('10', 0)]);
    expect(text).toContain('Row A=0, B=0 left the lantern off, which rules out Always on.');
    expect(text).toContain('Provided clue A=1, B=0 left the lantern off, which rules out OR.');
  });

  it('lists recorded contradictions for other candidates', () => {
    const level = LEVELS[0];
    if (!level) throw new Error('missing level');
    const ev = [row('00', 0), row('10', 0)];
    const text = explainRight('AND', level.candidates, ev);
    expect(text).toContain('Row A=1, B=0 left the lantern off, which rules out OR.');
    expect(text).toContain('Row A=0, B=0 left the lantern off, which rules out Always on.');
  });

  it('groups candidates sharing a contradicting row', () => {
    const level = LEVELS[2];
    if (!level) throw new Error('missing level');
    // Hidden AND: 00 -> 0 rules out NAND and NOR; 10 -> 0 rules out OR.
    const text = explainRight('AND', level.candidates, [row('00', 0), row('10', 0)]);
    expect(text).toContain('Row A=0, B=0 left the lantern off, which rules out NAND and NOR.');
    expect(text).toContain('Row A=1, B=0 left the lantern off, which rules out OR.');
  });
});

describe('explainLost', () => {
  for (const level of LEVELS) {
    for (const hidden of level.candidates) {
      it(`level ${level.id}, hidden ${hidden}`, () => {
        const text = explainLost(hidden, level);
        expect(text).toContain(GATE_DISPLAY[hidden]);
        for (const k of level.verification) expect(text).toContain(k);
        expect(text).toContain('separates every rule in this level');
        expect(text).not.toContain('only');
        expect(text).not.toContain('optimal');
      });
    }
  }
});
