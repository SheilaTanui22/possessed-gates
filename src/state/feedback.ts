// src/state/feedback.ts
//
// Pure feedback helpers. Every number comes from the simulation engine; no canned answers.
import { ELEMENTS, faultEffect, measure, solveCircuit } from '../simulation/engine.js';
import { TEST_POINTS } from '../simulation/types.js';
import type { FaultId, MeasurementResult, TestPoint } from '../simulation/types.js';
import { FAULT_LABELS } from '../scenarios/library.js';
import type { Difficulty, Scenario } from '../scenarios/library.js';
import type { EvidenceEntry, RoundExplanation } from './gameState.js';

const TOLERANCE_V = 0.005;
const SUPPLY_V = 9;
const MAX_LEVEL = 3;

export function formatReading(result: MeasurementResult): string {
  return result.kind === 'voltage' ? `${result.value.toFixed(2)} V` : 'undefined (floating node)';
}

export function formatMilliamps(currentA: number): string {
  return `${(currentA * 1000).toFixed(1)} mA`;
}

export function resultsMatch(a: MeasurementResult, b: MeasurementResult): boolean {
  if (a.kind === 'floating' || b.kind === 'floating') return a.kind === b.kind;
  return Math.abs(a.value - b.value) < TOLERANCE_V;
}

function readingKey(r: MeasurementResult): string {
  return r.kind === 'voltage' ? r.value.toFixed(2) : 'floating';
}

/** Candidates whose simulated readings match every logged reading. */
export function consistentCandidates(scenario: Scenario, log: readonly EvidenceEntry[]): FaultId[] {
  return scenario.candidates.filter(c =>
    log.every(e => resultsMatch(measure(c, e.red, e.black), e.result)),
  );
}

export interface MeasurementSuggestion {
  readonly red: TestPoint;
  readonly black: TestPoint;
  /** Number of distinct readings the remaining candidates would produce. */
  readonly outcomes: number;
  /** Size of the biggest group of remaining candidates that share one reading. */
  readonly largestGroup: number;
}

/**
 * Probe pair (red is the lower-numbered test point) that splits the remaining candidates best:
 * minimise the largest group sharing a reading, then maximise distinct outcomes; the first pair
 * in enumeration order wins ties. Pairs already measured in that orientation are skipped.
 * Returns null when fewer than two candidates remain or no pair separates them at all.
 */
export function suggestNextMeasurement(
  scenario: Scenario,
  log: readonly EvidenceEntry[],
): MeasurementSuggestion | null {
  const remaining = consistentCandidates(scenario, log);
  if (remaining.length < 2) return null;
  const used = new Set(log.map(e => `${e.red}>${e.black}`));
  let best: MeasurementSuggestion | null = null;
  for (let i = 0; i < TEST_POINTS.length; i++) {
    for (let j = i + 1; j < TEST_POINTS.length; j++) {
      const red = TEST_POINTS[i]!;
      const black = TEST_POINTS[j]!;
      if (used.has(`${red}>${black}`)) continue;
      const groups = new Map<string, number>();
      for (const c of remaining) {
        const key = readingKey(measure(c, red, black));
        groups.set(key, (groups.get(key) ?? 0) + 1);
      }
      const largestGroup = Math.max(...groups.values());
      const better =
        best === null ||
        largestGroup < best.largestGroup ||
        (largestGroup === best.largestGroup && groups.size > best.outcomes);
      if (better) best = { red, black, outcomes: groups.size, largestGroup };
    }
  }
  return best !== null && best.largestGroup < remaining.length ? best : null;
}

const LEVEL_1: Record<Difficulty, string> = {
  easy:
    'In a series loop an open break stops all current. Every point still connected to the battery ' +
    'positive reads 9 V against TP6, and every point past the break reads 0 V. Work along the loop ' +
    'and find where the reading changes.',
  hard:
    'A degraded joint still passes some current, but part of the 9 V is lost across it, so the lamp ' +
    'receives less than 9 V. A good wire drops almost nothing; the faulty section drops several volts. ' +
    'Compare readings along the loop to see where the voltage disappears.',
};

function interpret(entry: EvidenceEntry): string {
  const r = entry.result;
  if (r.kind === 'floating') {
    return 'One of those points is connected to neither battery terminal, so the model gives no voltage.';
  }
  if (Math.abs(r.value) < TOLERANCE_V) {
    return 'No voltage difference, so those two points are at the same potential.';
  }
  if (Math.abs(Math.abs(r.value) - SUPPLY_V) < TOLERANCE_V) {
    return 'That is the full supply voltage across those two points.';
  }
  return 'That is part of the supply, so some voltage is being dropped along the loop between your probe points and the battery terminals.';
}

/**
 * Progressive hint, level 1 to 3 (values outside are clamped).
 * Levels 1 and 2 never name the true fault: level 2 only names candidates the readings rule out,
 * and the true fault is never ruled out by readings taken from the true circuit.
 */
export function progressiveHint(
  level: number,
  scenario: Scenario,
  log: readonly EvidenceEntry[],
): string {
  const clamped = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)));
  const base = LEVEL_1[scenario.difficulty];
  if (log.length === 0) {
    return clamped === 1
      ? base
      : `${base} Take a measurement first so the next hint can use your readings.`;
  }
  if (clamped === 1) return base;

  const remaining = consistentCandidates(scenario, log);
  const ruledOut = scenario.candidates.filter(c => !remaining.includes(c));
  const last = log[log.length - 1]!;
  const n = log.length;
  const parts: string[] = [
    `Your last reading, ${last.red} \u2192 ${last.black}, was ${formatReading(last.result)}. ${interpret(last)}`,
    `Your ${n} reading${n === 1 ? ' is' : 's are'} consistent with ${remaining.length} of ${scenario.candidates.length} candidate faults.`,
  ];
  if (ruledOut.length > 0) {
    parts.push(`Ruled out: ${ruledOut.map(c => FAULT_LABELS[c]).join('; ')}.`);
  } else {
    parts.push('None of the candidates is ruled out yet.');
  }
  if (clamped >= 3) {
    if (remaining.length === 1) {
      parts.push(
        `Your readings now match only one candidate: ${FAULT_LABELS[remaining[0]!]}. ` +
          'Check that it follows from your readings before you submit.',
      );
    } else {
      const next = suggestNextMeasurement(scenario, log);
      if (next !== null) {
        parts.push(
          `Next, try ${next.red} \u2192 ${next.black}: the remaining candidates predict different readings there.`,
        );
      }
    }
  }
  return parts.join(' ');
}

/** Why a wrong diagnosis does not fit the evidence. Never names the true fault. */
export function explainWrongDiagnosis(
  scenario: Scenario,
  log: readonly EvidenceEntry[],
  chosen: FaultId,
): { summary: string; detail: string } {
  const label = FAULT_LABELS[chosen];
  if (log.length === 0) {
    return {
      summary: `"${label}" was a guess: you have not taken any measurements yet.`,
      detail: 'Place both probes and press Measure, then compare each reading with what that fault would produce.',
    };
  }
  for (const e of log) {
    const predicted = measure(chosen, e.red, e.black);
    if (!resultsMatch(predicted, e.result)) {
      return {
        summary: `"${label}" does not fit your measurement #${e.index}.`,
        detail: `You measured ${e.red} \u2192 ${e.black} = ${formatReading(e.result)}, but that fault would read ${formatReading(predicted)} there.`,
      };
    }
  }
  const next = suggestNextMeasurement(scenario, log);
  const tail =
    next !== null
      ? ` Try ${next.red} \u2192 ${next.black}: the remaining candidates predict different readings there.`
      : '';
  return {
    summary: `Your measurements do not yet rule out "${label}", but it is not the fault.`,
    detail: `Other candidates also fit your readings, so take a measurement that tells them apart.${tail}`,
  };
}

/** Post-round explanation of the fault, computed from the simulator. */
export function explainScenario(scenario: Scenario): RoundExplanation {
  const effect = faultEffect(scenario.fault);
  const lines: string[] = [];
  const current = formatMilliamps(solveCircuit(scenario.fault).currentA);
  const lamp = measure(scenario.fault, 'TP4', 'TP5');
  if (effect === null) {
    lines.push('The circuit had no fault.');
  } else {
    const element = ELEMENTS.find(e => e.id === effect.element)!;
    const across = measure(scenario.fault, element.from, element.to);
    const span = `${element.id} (${element.from}\u2013${element.to})`;
    if (effect.kind === 'open') {
      lines.push(`${span} was open, so the loop current was ${current}.`);
      lines.push(`With no current the lamp dropped nothing: TP4 \u2192 TP5 read ${formatReading(lamp)}.`);
      lines.push(`The full supply appeared across the break: ${element.from} \u2192 ${element.to} read ${formatReading(across)}.`);
    } else {
      lines.push(`${span} had ${effect.ohms} \u03A9 of resistance where a wire or contact should have almost none.`);
      lines.push(`The loop current fell to ${current}, so the lamp only received ${formatReading(lamp)}.`);
      lines.push(`The lost voltage appeared across the faulty section: ${element.from} \u2192 ${element.to} read ${formatReading(across)}.`);
    }
  }
  return { title: scenario.title, faultLabel: FAULT_LABELS[scenario.fault], lines };
}
