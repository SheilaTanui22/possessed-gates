import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { evaluate, inputKey, supportsArity } from '../logic.js';
import type { Bit, GateId } from '../logic.js';
import {
  PRACTICE_GATES,
  initialPractice,
  practiceReduce,
  practiceResult,
  shownOutput,
} from '../practice.js';
import type { PracticeAction, PracticeState } from '../practice.js';
import { buildPracticeHtml } from '../view.js';

const bitArb = fc.constantFrom<Bit>(0, 1);
const gateArb = fc.constantFrom(...PRACTICE_GATES);

type SetGateAction = Extract<PracticeAction, { type: 'SET_GATE' }>;
const setGateArb: fc.Arbitrary<SetGateAction> = gateArb.chain((gate) => {
  const arities = ([2, 3] as const).filter((n) => supportsArity(gate, n));
  return fc.constantFrom<2 | 3 | null>(null, ...arities).map((arity): SetGateAction =>
    arity === null ? { type: 'SET_GATE', gate } : { type: 'SET_GATE', gate, arity },
  );
});

const actionArb: fc.Arbitrary<PracticeAction> = fc.oneof(
  setGateArb,
  fc.record({ type: fc.constant('TOGGLE' as const), index: fc.integer({ min: -1, max: 3 }) }),
  fc.record({ type: fc.constant('PREDICT' as const), bit: bitArb }),
  fc.constant<PracticeAction>({ type: 'CHECK' }),
  fc.record({ type: fc.constant('SET_EXPLORE' as const), on: fc.boolean() }),
);

function checkInvariants(s: PracticeState, lastArity3Ok: boolean): void {
  const shown = shownOutput(s);
  if (!(s.explore || (s.checked && s.prediction !== null))) expect(shown).toBeNull();
  if (shown !== null) expect(shown).toBe(evaluate(s.gate as GateId, s.inputs));
  const r = practiceResult(s);
  if (r !== null) {
    const out = evaluate(s.gate as GateId, s.inputs);
    expect(r.output).toBe(out);
    expect(r.correct).toBe(s.prediction === out);
    expect(r.row).toBe(inputKey(s.inputs));
  }
  if (s.gate === 'NOT') expect(s.inputs.length).toBe(1);
  else if (s.inputs.length === 3) expect(lastArity3Ok).toBe(true);
  else expect(s.inputs.length).toBe(2);
}

describe('practice (Property 13: output equals evaluate)', () => {
  // **Validates: Requirements 18.5, 18.9**
  it('holds across random action sequences', () => {
    fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 40 }), (actions) => {
        let s = initialPractice();
        let arity3 = false;
        for (const a of actions) {
          s = practiceReduce(s, a);
          if (a.type === 'SET_GATE') arity3 = a.arity === 3 && supportsArity(a.gate, 3);
          checkInvariants(s, arity3);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('matches evaluate for all gates and all input vectors', () => {
    for (const gate of PRACTICE_GATES) {
      const arities: (2 | 3)[] = gate === 'NOT' ? [2] : [2, 3];
      for (const arity of arities) {
        const base = practiceReduce(initialPractice(), { type: 'SET_GATE', gate, arity });
        if (gate !== 'NOT' && !supportsArity(gate, arity)) continue;
        const n = base.inputs.length;
        for (let mask = 0; mask < 1 << n; mask++) {
          let s = base;
          for (let i = 0; i < n; i++) {
            if ((mask >> i) & 1) s = practiceReduce(s, { type: 'TOGGLE', index: i });
          }
          const expected = evaluate(gate as GateId, s.inputs);
          expect(shownOutput(s)).toBeNull();
          for (const bit of [0, 1] as Bit[]) {
            const c = practiceReduce(practiceReduce(s, { type: 'PREDICT', bit }), { type: 'CHECK' });
            const r = practiceResult(c);
            expect(r).not.toBeNull();
            expect(r!.output).toBe(expected);
            expect(r!.correct).toBe(bit === expected);
            expect(r!.row).toBe(inputKey(s.inputs));
            expect(shownOutput(c)).toBe(expected);
          }
          const ex = practiceReduce(s, { type: 'SET_EXPLORE', on: true });
          expect(shownOutput(ex)).toBe(expected);
        }
      }
    }
  });
});

// Feature: possessed-gates, Property 14: Practice feedback clears on any change
describe('practice (Property 14: feedback clears on any change)', () => {
  // **Validates: Requirements 18.4, 18.6, 18.7, 18.10**
  type ChangeSpec =
    | SetGateAction
    | { type: 'TOGGLE'; pick: number }
    | { type: 'SET_EXPLORE'; on: boolean };

  const changeArb: fc.Arbitrary<ChangeSpec> = fc.oneof(
    setGateArb,
    fc.record({ type: fc.constant('TOGGLE' as const), pick: fc.nat({ max: 2 }) }),
    fc.record({ type: fc.constant('SET_EXPLORE' as const), on: fc.boolean() }),
  );

  function reach(actions: PracticeAction[]): PracticeState {
    return actions.reduce(practiceReduce, initialPractice());
  }

  function toAction(s: PracticeState, c: ChangeSpec): PracticeAction {
    if (c.type === 'TOGGLE') return { type: 'TOGGLE', index: c.pick % s.inputs.length };
    return c;
  }

  it('clears prediction, checked and hidden output after a change', () => {
    fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 40 }), changeArb, (actions, change) => {
        const s = reach(actions);
        const next = practiceReduce(s, toAction(s, change));
        expect(next.prediction).toBeNull();
        expect(next.checked).toBe(false);
        expect(practiceResult(next)).toBeNull();
        if (next.explore) expect(shownOutput(next)).not.toBeNull();
        else expect(shownOutput(next)).toBeNull();
      }),
      { numRuns: 100 },
    );
  });

  it('CHECK without a prediction returns the same state', () => {
    fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 40 }), changeArb, (actions, change) => {
        const s0 = reach(actions);
        const s = practiceReduce(s0, toAction(s0, change));
        expect(practiceReduce(s, { type: 'CHECK' })).toBe(s);
      }),
      { numRuns: 100 },
    );
  });

  it('view shows no result panel body or "Current inputs" in prediction mode after a change', () => {
    fc.assert(
      fc.property(fc.array(actionArb, { maxLength: 40 }), changeArb, (actions, change) => {
        const s = reach(actions);
        const next = practiceReduce(s, toAction(s, change));
        fc.pre(!next.explore);
        const html = buildPracticeHtml(next, { reducedScares: false });
        expect(html).not.toContain('Current inputs');
        expect(html).not.toContain('pg-prow--current');
        expect(html).not.toContain('Actual output');
        expect(html).toContain('data-practice-result></div>');
        expect(html).toContain('Lantern: hidden until you check your prediction');
      }),
      { numRuns: 100 },
    );
  });
});

// ---------------------------------------------------------------------------
// Task 12.6: example tests (written, not run)
// ---------------------------------------------------------------------------
import { explainOutput, parityExample } from '../practice.js';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';

const count = (html: string, needle: string): number => html.split(needle).length - 1;

describe('practice examples: gates and arity', () => {
  // **Validates: Requirements 18.2**
  it('PRACTICE_GATES has exactly the seven gates', () => {
    expect([...PRACTICE_GATES]).toEqual(['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR', 'XNOR']);
  });

  it('NOT gets one input and every other gate gets two', () => {
    expect(initialPractice('NOT').inputs.length).toBe(1);
    for (const gate of PRACTICE_GATES) {
      const viaInitial = initialPractice(gate).inputs.length;
      const viaSet = practiceReduce(initialPractice(), { type: 'SET_GATE', gate }).inputs.length;
      const expected = gate === 'NOT' ? 1 : 2;
      expect(viaInitial).toBe(expected);
      expect(viaSet).toBe(expected);
    }
  });

  it('HTML renders 7 gate options and one toggle for NOT, two otherwise', () => {
    for (const gate of PRACTICE_GATES) {
      const html = buildPracticeHtml(initialPractice(gate), { reducedScares: false });
      expect(count(html, 'data-act="practice-gate"')).toBe(7);
      expect(count(html, 'data-act="practice-toggle"')).toBe(gate === 'NOT' ? 1 : 2);
    }
  });
});

describe('practice examples: parity wording', () => {
  // **Validates: Requirements 18.8**
  it('parityExample is 1,1,1 with XOR 1 and XNOR 0', () => {
    const ex = parityExample();
    expect([...ex.inputs]).toEqual([1, 1, 1]);
    expect(ex.xor).toBe(1);
    expect(ex.xnor).toBe(0);
  });

  it('never says "exactly one" in the example, the HTML or any explanation', () => {
    expect(parityExample().text).not.toMatch(/exactly one/i);
    for (const gate of ['XOR', 'XNOR'] as const) {
      const html = buildPracticeHtml(initialPractice(gate), { reducedScares: false });
      expect(html).not.toMatch(/exactly one/i);
    }
    for (const gate of PRACTICE_GATES) {
      for (const arity of gate === 'NOT' ? [1] : [2, 3]) {
        for (let mask = 0; mask < 1 << arity; mask++) {
          const inputs = Array.from({ length: arity }, (_, i) => ((mask >> i) & 1) as Bit);
          expect(explainOutput(gate, inputs)).not.toMatch(/exactly one/i);
        }
      }
    }
  });

  it('the XOR text mentions "odd"', () => {
    expect(parityExample().text).toMatch(/odd/i);
    expect(explainOutput('XOR', [1, 0])).toMatch(/odd/i);
  });
});

describe('practice examples: unlimited retries, no campaign resources', () => {
  // **Validates: Requirements 18.11, 18.12**
  it('50 PREDICT/CHECK cycles keep working', () => {
    let s = initialPractice('XOR');
    for (let i = 0; i < 50; i++) {
      s = practiceReduce(s, { type: 'TOGGLE', index: i % 2 });
      const bit = (i % 3 === 0 ? 1 : 0) as Bit;
      s = practiceReduce(practiceReduce(s, { type: 'PREDICT', bit }), { type: 'CHECK' });
      const r = practiceResult(s);
      expect(r).not.toBeNull();
      expect(r!.output).toBe(evaluate('XOR', s.inputs));
      expect(r!.correct).toBe(bit === r!.output);
    }
  });

  it('PracticeState has no candles or guesses fields', () => {
    const keys = Object.keys(initialPractice()).sort();
    expect(keys).toEqual(['checked', 'explore', 'gate', 'inputs', 'prediction']);
    expect(keys.some((k) => /candle|guess|attempt/i.test(k))).toBe(false);
  });

  it('HTML has no Candles or Guesses text and no ghost or skeleton art', () => {
    for (const gate of PRACTICE_GATES) {
      for (const explore of [false, true]) {
        const s = practiceReduce(initialPractice(gate), { type: 'SET_EXPLORE', on: explore });
        const html = buildPracticeHtml(s, { reducedScares: false });
        expect(html).not.toMatch(/candles/i);
        expect(html).not.toMatch(/guesses/i);
        expect(html).not.toContain('pg-art-ghost');
        expect(html).not.toContain('pg-art-skel');
      }
    }
  });
});

describe('practice examples: static source check', () => {
  // STATIC SOURCE TEXT CHECK: reads practice.ts as text; it does not exercise behavior.
  // **Validates: Requirements 18.14**
  const src: string = readFileSync(new URL('../practice.ts', import.meta.url), 'utf8');

  it('practice.ts imports nothing from progress', () => {
    const importLines = src.split('\n').filter((l) => /^\s*(import|export)\b.*\bfrom\b/.test(l));
    expect(importLines.length).toBeGreaterThan(0);
    for (const l of importLines) expect(l).not.toMatch(/progress/i);
  });

  it('practice.ts does not mention progress write functions', () => {
    for (const name of ['saveProgress', 'recordWin', 'setLastLevel', 'setSound', 'setReducedScares']) {
      expect(src).not.toContain(name);
    }
  });
});

describe('practice examples: mode labels', () => {
  // **Validates: Requirements 18.9**
  it('distinguishes explore from prediction mode', () => {
    const predict = buildPracticeHtml(initialPractice(), { reducedScares: false });
    const explore = buildPracticeHtml(
      practiceReduce(initialPractice(), { type: 'SET_EXPLORE', on: true }),
      { reducedScares: false },
    );
    expect(predict).toContain('Explore freely');
    expect(explore).toContain('Explore freely');
    expect(predict).toContain('Mode: Predict then check');
    expect(predict).not.toContain('Mode: Explore freely');
    expect(explore).toContain('Mode: Explore freely');
    expect(explore).not.toContain('Mode: Predict then check');
    expect(predict).toContain('data-act="practice-predict"');
    expect(explore).not.toContain('data-act="practice-predict"');
  });
});
