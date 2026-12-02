import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { initRound, initRoundFromScenario } from '../roundInit.js';
import type { Difficulty, Rng } from '../../scenarios/library.js';
import { FAULT_LABELS, SCENARIOS, scenariosFor } from '../../scenarios/library.js';
import type { GameMode } from '../gameState.js';

function sequence(values: number[]): Rng {
  let i = 0;
  return () => {
    const v = values[Math.min(i, values.length - 1)] ?? 0;
    i += 1;
    return v;
  };
}

const rngValue = fc.integer({ min: 0, max: 999999 }).map(n => n / 1000000);

describe('initRound', () => {
  it('builds a fresh challenge round from the first easy scenario', () => {
    const state = initRound('challenge', 'easy', () => 0);
    expect(state.scenario).toBe(scenariosFor('easy')[0]);
    expect(state.mode).toBe('challenge');
    expect(state.difficulty).toBe('easy');
    expect(state.candleCount).toBe(5);
    expect(state.attemptsUsed).toBe(0);
    expect(state.hintLevel).toBe(0);
    expect(state.probes).toEqual({ red: null, black: null });
    expect(state.evidenceLog).toEqual([]);
    expect(state.diagnosisSelection).toBeNull();
    expect(state.multimeterDisplay).toEqual({ kind: 'blank' });
    expect(state.hintText).toBeNull();
  });

  it('keeps difficulty independent of mode', () => {
    const modes: GameMode[] = ['challenge', 'learning'];
    const difficulties: Difficulty[] = ['easy', 'hard'];
    for (const mode of modes) {
      for (const difficulty of difficulties) {
        for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
          const state = initRound(mode, difficulty, () => r);
          expect(state.mode).toBe(mode);
          expect(state.difficulty).toBe(difficulty);
          expect(state.scenario.difficulty).toBe(difficulty);
        }
      }
    }
  });

  it('is deterministic for the same rng', () => {
    const a = initRound('challenge', 'hard', () => 0.4);
    const b = initRound('challenge', 'hard', () => 0.4);
    expect(a.scenario.id).toBe(b.scenario.id);

    const s1 = initRound('learning', 'easy', sequence([0.7, 0.1]));
    const s2 = initRound('learning', 'easy', sequence([0.7, 0.1]));
    expect(s1.scenario).toBe(s2.scenario);
  });

  it('only produces scenarios of the chosen difficulty', () => {
    fc.assert(
      fc.property(rngValue, fc.constantFrom<Difficulty>('easy', 'hard'), (r, difficulty) => {
        const state = initRound('challenge', difficulty, () => r);
        return state.scenario.difficulty === difficulty && state.difficulty === difficulty;
      }),
      { numRuns: 200 },
    );
  });

  it('never repeats the previous scenario', () => {
    for (const s of SCENARIOS) {
      fc.assert(
        fc.property(rngValue, r => initRound('learning', s.difficulty, () => r, s.id).scenario.id !== s.id),
        { numRuns: 200 },
      );
    }
  });

  it('does not expose the fault through the symptom', () => {
    for (const s of SCENARIOS) {
      const state = initRound('learning', s.difficulty, () => 0, undefined);
      expect(state.scenario.symptom).not.toContain(FAULT_LABELS[state.scenario.fault]);
      const direct = initRoundFromScenario('challenge', s);
      expect(direct.scenario.symptom).not.toContain(FAULT_LABELS[direct.scenario.fault]);
    }
  });
});

describe('initRoundFromScenario', () => {
  it('keeps the scenario object and starts with fresh counters and arrays', () => {
    const scenario = scenariosFor('hard')[0]!;
    const a = initRoundFromScenario('learning', scenario);
    const b = initRoundFromScenario('learning', scenario);
    expect(a.scenario).toBe(scenario);
    expect(a.difficulty).toBe(scenario.difficulty);
    expect(a.candleCount).toBe(5);
    expect(a.attemptsUsed).toBe(0);
    expect(a.hintLevel).toBe(0);
    expect(a.evidenceLog).not.toBe(b.evidenceLog);
    expect(a.probes).not.toBe(b.probes);
  });
});
