# Design Document

## Overview

Haunted Bench is a browser-based electrical troubleshooting horror game. The player uses a virtual multimeter to locate a single fault (an open circuit or a high-resistance connection) in a DC series circuit inside a haunted lighthouse workshop. Correctly diagnosing the fault restores the lighthouse beam and clears the haunting.

The first playable version uses one fixed circuit: a 9 V battery, switch SW1, lamp LAMP1 (100 Ω), and three wire segments with six labeled test points (TP1–TP6). Each round plays one scenario drawn from a local scenario library: 3 Easy open-circuit scenarios (F1 wire W1, F2 switch SW1, F3 wire W2) and 4 Hard high-resistance scenarios (H1 W1, H2 SW1, H3 W2, H4 W3, each 47 Ω instead of about 0 Ω). Difficulty (Easy or Hard) is chosen independently of mode (Challenge or Learning), so all four combinations are valid. The game runs as a TypeScript + Vite static web application with no backend.

**Design priorities:**
1. Simulation correctness — the `Simulation_Engine` is the game's invariant core; every other module defers to it.
2. Separation of concerns — simulation has zero imports from the presentation layer; data flows in one direction: state → render.
3. Property-based testing — several game-state invariants are covered by PBT using [fast-check](https://fast-check.io/); the simulation engine uses exhaustive enumeration instead (144 Easy cases plus 144 Hard cases).
4. Atmospheric layering — the darkness overlay is a separate DOM layer that sits exclusively over the scene background, never over the UI panel.
5. Web Audio API — a single `AudioContext` created on first user gesture, with a `GainNode` tree for master/ambient/sfx buses.

---

## Architecture

### Layer separation

```
┌─────────────────────────────────────────────────────────────┐
│  src/                                                       │
│                                                             │
│  simulation/          ← pure, no presentation imports      │
│    engine.ts          ← measure(), solveCircuit(), series-  │
│                         chain solver (extended)             │
│    types.ts           ← FaultId, TestPoint, MeasurementResult│
│                         FaultEffect, CircuitSolution (ext.) │
│                                                             │
│  scenarios/                                                 │
│    library.ts         ← Scenario, SCENARIOS, selectScenario │
│    __tests__/library.test.ts                                │
│                                                             │
│  state/                                                     │
│    gameState.ts       ← GameState discriminated union       │
│    transitions.ts     ← pure applyEvent(), retryRound()     │
│    flow.ts            ← pure app-level screen flow:         │
│                         AppEvent, FlowContext, reduceApp,   │
│                         failureActions, canStartNewChallenge│
│    roundInit.ts       ← initRound(), scenario selection     │
│    feedback.ts        ← hints, wrong-diagnosis explanations │
│    repair.ts          ← computeRepair() before/after readings│
│    lighting.ts        ← overlayOpacityFor,                  │
│                         overlayOpacityForState              │
│    __tests__/flow.test.ts                                   │
│    __tests__/lighting.test.ts                               │
│    __tests__/roundInit.test.ts                              │
│    __tests__/feedback.test.ts                               │
│    __tests__/repair.test.ts                                 │
│                                                             │
│  audio/                                                     │
│    audioContext.ts    ← singleton AudioContext              │
│    buses.ts           ← GainNode hierarchy                  │
│    cues.ts            ← named synthesis cue functions       │
│                                                             │
│  persistence/                                               │
│    settings.ts        ← localStorage read/write             │
│                                                             │
│  render/                                                     │
│    app.ts             ← root render loop                    │
│    circuitSvg.ts      ← SVG circuit diagram + test points   │
│    multimeter.ts      ← display rendering                   │
│    evidenceLog.ts     ← scrollable log panel                │
│    candleIndicator.ts ← candleStates, candleAriaLabel,      │
│                         renderCandleIndicator               │
│    modeRules.ts       ← modeRules, renderModeRules          │
│    __tests__/candles.test.ts                                │
│    diagnosisPanel.ts  ← selector + submit control           │
│    controlPanel.ts    ← mute, volume, reduced-scare/-motion │
│    screens/           ← Splash, Success, Failure screens    │
│      splash.ts                                              │
│      success.ts                                             │
│      failure.ts                                             │
│                                                             │
│  lighting.css         ← darkness overlay styles             │
│                                                             │
│  main.ts              ← entry point, mounts app             │
└─────────────────────────────────────────────────────────────┘
```

### Dependency rule

```
simulation/ ──(no deps)──▶ (pure types only)
scenarios/  ──imports──▶ simulation/types.ts (types only)
state/      ──imports──▶ simulation/, scenarios/
audio/      ──imports──▶ state/ (reads events, never writes)
render/     ──imports──▶ state/, scenarios/, simulation/types.ts
render/     ──MUST NOT import──▶ simulation/engine.ts directly
              (all measure() calls go through state/transitions.ts)
persistence/──imports──▶ (no game modules)
main.ts     ──imports──▶ all layers, wires event loop
```

Data flows in one direction:

```
User input → dispatch(Event) → transitions.ts → new GameState
                                                       │
                              render/(all modules) ◀──┘
                              audio/cues.ts ◀──────────┘
                              persistence/ ◀────────────┘
```

---

## Components and Interfaces

### simulation/types.ts

```typescript
export type FaultId = 'fault-free' | 'F1' | 'F2' | 'F3' | 'H1' | 'H2' | 'H3' | 'H4';

export const TEST_POINTS = ['TP1', 'TP2', 'TP3', 'TP4', 'TP5', 'TP6'] as const;
export type TestPoint = typeof TEST_POINTS[number];

export type ElementId = 'W1' | 'SW1' | 'W2' | 'LAMP1' | 'W3';

// Exactly one effect on exactly one element
export type FaultEffect =
  | { kind: 'open'; element: ElementId }
  | { kind: 'resistance'; element: ElementId; ohms: number };

export interface CircuitSolution {
  currentA: number;                                 // loop current in amperes
  nodes: Record<TestPoint, number | 'floating'>;    // unrounded node voltages
}

export type MeasurementResult =
  | { kind: 'voltage'; value: number }   // rounded to 2 dp, range -9999.99..+9999.99
  | { kind: 'floating' };

export class SimulationError extends Error {
  constructor(
    public readonly code: 'INVALID_FAULT' | 'INVALID_TEST_POINT',
    message: string
  ) { super(message); this.name = 'SimulationError'; }
}
```

### scenarios/library.ts

Imports types from `simulation/types` only.

```typescript
export type Difficulty = 'easy' | 'hard';
export type Rng = () => number;            // returns a value in [0, 1)

export interface Scenario {
  id: string;
  difficulty: Difficulty;
  title: string;          // names the fault; shown only after the round
  symptom: string;        // shown during the round; never names the fault
  fault: FaultId;
  candidates: FaultId[];  // 3 for easy, 4 for hard
}

export const FAULT_LABELS: Readonly<Record<FaultId, string>>;

// easy-w1-open (F1), easy-sw1-open (F2), easy-w2-open (F3),
// hard-w1-resistive (H1), hard-sw1-resistive (H2), hard-w2-resistive (H3), hard-w3-resistive (H4)
export const SCENARIOS: readonly Scenario[];

export function scenariosFor(difficulty: Difficulty): Scenario[];
export function getScenario(id: string): Scenario;   // throws for an unknown id

// Filters by difficulty; excludes excludeId only when the pool has more than one scenario;
// clamps the index to pool.length - 1 so rng() === 1 cannot overrun.
export function selectScenario(
  difficulty: Difficulty,
  rng: Rng = Math.random,
  excludeId?: string
): Scenario;
```

### state/gameState.ts

```typescript
import type { FaultId, TestPoint, MeasurementResult } from '../simulation/types';
import type { Difficulty, Scenario } from '../scenarios/library';

export type GameMode = 'challenge' | 'learning';

export interface EvidenceEntry {
  index: number;           // 1-based sequential
  red: TestPoint;
  black: TestPoint;
  result: MeasurementResult;
}

export type ProbeState = { red: TestPoint | null; black: TestPoint | null };

// Discriminated union of all top-level screens
export const CHALLENGE_CANDLES = 5;
export const CHALLENGE_MAX_ATTEMPTS = 2;
export const MAX_HINT_LEVEL = 3;

export type GameState =
  | { screen: 'splash' }
  | { screen: 'playing'; playing: PlayingState }
  | { screen: 'success'; playing: PlayingState; repair: RepairSummary }
  | { screen: 'failure'; playing: PlayingState; feedback: WrongDiagnosisFeedback }
  | {
      screen: 'ended';
      playing: PlayingState;
      reason: 'attempts-exhausted' | 'explained';
      explanation: RoundExplanation;
    };

export interface PlayingState {
  mode: GameMode;
  difficulty: Difficulty;
  scenario: Scenario;          // the fault is scenario.fault (no separate activeFault field)
  candleCount: number;         // 0–5; always 5 in learning mode (unused)
  attemptsUsed: number;        // Diagnosis_Attempts that were incorrect
  hintLevel: number;           // 0–MAX_HINT_LEVEL
  probes: ProbeState;
  evidenceLog: EvidenceEntry[];
  diagnosisSelection: FaultId | null;
  multimeterDisplay: MultimeterDisplay;
  hintText: string | null;     // null = hint panel not shown
}

export interface CircuitReading {
  lamp: MeasurementResult;     // TP4 → TP5
  currentMilliamps: number;
}

export interface RepairSummary {
  repairedFault: FaultId;
  circuitAfter: 'fault-free';
  before: CircuitReading;
  after: CircuitReading;       // lamp 9.00 V, 90.0 mA
  restoredNodes: Record<'TP1' | 'TP2' | 'TP3' | 'TP4' | 'TP5', MeasurementResult>; // relative to TP6
}

export interface WrongDiagnosisFeedback {
  chosen: FaultId;
  summary: string;
  detail: string;
  hint: string | null;         // Learning only
  attemptsLeft: number | null; // Challenge only
  candlePenalty: number;       // 1 in Challenge (0 if already at zero), 0 in Learning
}

export interface RoundExplanation {
  title: string;               // scenario title; revealed only after the round
  faultLabel: string;
  lines: string[];             // element, effect, loop current, lamp reading, reading across element
}

export type MultimeterDisplay =
  | { kind: 'blank' }
  | { kind: 'voltage'; value: number }
  | { kind: 'floating' }
  | { kind: 'error' };
```

### state/transitions.ts

All transitions are pure functions. Audio side-effects and persistence writes are triggered by `main.ts` by diffing old and new state after each transition.

```typescript
export type GameEvent =
  | { type: 'TEST_POINT_CLICKED'; tp: TestPoint }
  | { type: 'MEASURE' }
  | { type: 'DIAGNOSIS_SELECTED'; fault: FaultId }
  | { type: 'DIAGNOSIS_SUBMITTED' }
  | { type: 'HINT_REQUESTED' };         // Learning_Mode only; hintLevel + 1, max 3

export type TransitionResult =
  | { kind: 'playing'; state: PlayingState }
  | { kind: 'diagnosis'; outcome: 'correct'; state: PlayingState; repair: RepairSummary }
  | {
      kind: 'diagnosis';
      outcome: 'incorrect';
      state: PlayingState;
      feedback: WrongDiagnosisFeedback;
      roundOver: boolean;           // true when Challenge attemptsUsed reaches 2
    };

export function applyEvent(state: PlayingState, event: GameEvent): TransitionResult;

// Retry: returns the same state with only diagnosisSelection cleared.
// Scenario, fault, evidence, probes, candles, attempts and hint level are untouched; no RNG is used.
export function retryRound(state: PlayingState): PlayingState;
```

`GameEvent` holds only the in-round events. `AppEvent` in `render/app.ts` extends it with `MODE_SELECTED`, `DIFFICULTY_SELECTED`, `ENTER_WORKSHOP`, `RETRY`, `NEW_CHALLENGE` and `SHOW_EXPLANATION` (`SHOW_EXPLANATION` is Learning_Mode only). In Challenge mode, New challenge uses the mode and difficulty chosen on the splash screen.

`HINT_REQUESTED` has effect only in Learning_Mode and raises `hintLevel` by one up to `MAX_HINT_LEVEL` (3). In Challenge_Mode it returns the state unchanged.

### state/feedback.ts (pure)

All numbers in hints and explanations come from the simulator (`measure`, `solveCircuit`); nothing is stored as a canned answer.

```typescript
// Candidates whose simulated readings match every logged reading
export function consistentCandidates(scenario: Scenario, log: EvidenceEntry[]): FaultId[];

// Picks the probe pair minimising the largest group of remaining candidates sharing a reading,
// then maximising the number of distinct outcomes; the first pair in enumeration order wins ties.
// Returns null when fewer than 2 candidates remain or no pair splits them.
export function suggestNextMeasurement(
  scenario: Scenario, log: EvidenceEntry[]
): { red: TestPoint; black: TestPoint } | null;

// Levels 1-3; level 1 and 2 never name the true fault
export function progressiveHint(level: number, scenario: Scenario, log: EvidenceEntry[]): string;

export function explainWrongDiagnosis(
  scenario: Scenario, log: EvidenceEntry[], chosen: FaultId
): { summary: string; detail: string };   // quotes simulated vs recorded reading

export function explainScenario(scenario: Scenario): RoundExplanation;
```

### state/repair.ts

```typescript
// Evaluates measure() / solveCircuit() for the given fault and for 'fault-free'
export function computeRepair(fault: FaultId): RepairSummary;
```

### state/roundInit.ts

```typescript
export function initRoundFromScenario(mode: GameMode, scenario: Scenario): PlayingState;

export function initRound(
  mode: GameMode,
  difficulty: Difficulty,
  rng: Rng = Math.random,
  previousScenarioId?: string
): PlayingState;
```

### render/ interfaces

Each render module exports a single `render(state: GameState, dispatch: (e: GameEvent) => void): void` function. They are stateless — called on every state change, diffed by the DOM (or by keyed reconciliation in a lightweight virtual-DOM approach using vanilla DOM APIs with dataset keys).

### persistence/settings.ts

```typescript
export interface Settings {
  muted: boolean;
  volume: number;      // 0–100
  reducedScare: boolean;
  reducedMotion: boolean;
}

export function loadSettings(): Settings;    // reads localStorage, returns defaults if absent/corrupt
export function saveSettings(s: Settings): void;  // writes; swallows and warns on failure
export function isLocalStorageAvailable(): boolean;
```

---

## Data Models

### Circuit topology (authoritative reference — also embedded verbatim in simulation/engine.ts)

```
BAT+ (9 V)
 │
TP1 ──[W1]── TP2 ──[SW1]── TP3 ──[W2]── TP4 ──[LAMP1 100Ω]── TP5 ──[W3]── TP6
                                                                              │
                                                                           BAT− (0 V)
```

TP6 is the reference (ground) for all voltage measurements. All voltages are V(TPn) − V(TP6).

**Node connection table:**

| Node / Test Point | Connected to (via component or wire) |
|---|---|
| TP1 | Battery positive terminal (+9 V) |
| TP1 → TP2 | Wire segment W1 (candidate fault F1) |
| TP2 → TP3 | Switch SW1 (candidate fault F2) |
| TP3 → TP4 | Wire segment W2 (candidate fault F3) |
| TP4 → TP5 | Lamp LAMP1 (100 Ω resistor, NOT a candidate fault in v1) |
| TP5 → TP6 | Wire segment W3 |
| TP6 | Battery negative terminal (0 V, circuit reference / ground) |

**Fault voltage table (hand-calculated reference):**

| Fault | TP1 | TP2 | TP3 | TP4 | TP5 | TP6 |
|---|---|---|---|---|---|---|
| Fault-free | 9 V | 9 V | 9 V | 9 V | 0 V | 0 V |
| F1 (W1 open) | 9 V | 0 V | 0 V | 0 V | 0 V | 0 V |
| F2 (SW1 open) | 9 V | 9 V | 0 V | 0 V | 0 V | 0 V |
| F3 (W2 open) | 9 V | 9 V | 9 V | 0 V | 0 V | 0 V |

None of the three candidate faults in v1 produce a floating node. The simulation engine must still handle the floating-node case correctly for future extensibility — any node isolated from both rails returns `{ kind: 'floating' }`.

### Simulation engine — scoped series-chain solver

The simulation engine is a solver scoped to this one fixed series chain. It is not a general circuit solver and makes no claim to handle branched or arbitrary topologies. Because the loop is a single series chain, Ohm's law for the loop current plus connectivity analysis for open elements is enough.

**Chain (in order):**

| Element | Between | Nominal resistance |
|---|---|---|
| W1 | TP1–TP2 | 0 Ω |
| SW1 | TP2–TP3 | 0 Ω |
| W2 | TP3–TP4 | 0 Ω |
| LAMP1 | TP4–TP5 | 100 Ω |
| W3 | TP5–TP6 | 0 Ω |

TP1 is fixed at 9 V (battery positive) and TP6 at 0 V (battery negative).

**Fault effects:**

`FAULT_EFFECTS` maps each `FaultId` to `null` (no effect) or exactly one `FaultEffect`:

```typescript
const FAULT_EFFECTS: Record<FaultId, FaultEffect | null> = {
  'fault-free': null,
  F1: { kind: 'open', element: 'W1' },
  F2: { kind: 'open', element: 'SW1' },
  F3: { kind: 'open', element: 'W2' },
  H1: { kind: 'resistance', element: 'W1',  ohms: 47 },
  H2: { kind: 'resistance', element: 'SW1', ohms: 47 },
  H3: { kind: 'resistance', element: 'W2',  ohms: 47 },
  H4: { kind: 'resistance', element: 'W3',  ohms: 47 },
};
```

**`solveWithEffects(effects)`:**

The solver builds, per element, an open flag and a resistance (nominal value, overridden by a `resistance` effect), then:

- If any element is open, the loop current is 0. Each interior node (TP2–TP5) is 9 V if it is connected to TP1 through intact elements, otherwise 0 V if it is connected to TP6 through intact elements, otherwise `'floating'`.
- Otherwise `I = 9 / total ohms` and `V(TPk) = 9 − I × (ohms between TP1 and TPk)`.

`solveCircuit(fault)` wraps it: `solveWithEffects` applied to the effect list for that fault (empty for `fault-free`). It returns a `CircuitSolution` (`currentA` and unrounded node voltages), which is how the repair summary and explanations read loop current.

```typescript
export function solveWithEffects(effects: readonly FaultEffect[]): CircuitSolution;
export function solveCircuit(fault: FaultId): CircuitSolution;   // throws SimulationError('INVALID_FAULT')

export function measure(fault: FaultId, red: TestPoint, black: TestPoint): MeasurementResult {
  const sol = solveCircuit(fault);                       // throws INVALID_FAULT for an unknown fault
  if (!TEST_POINTS.includes(red))   throw new SimulationError('INVALID_TEST_POINT', red);
  if (!TEST_POINTS.includes(black)) throw new SimulationError('INVALID_TEST_POINT', black);

  const vRed = sol.nodes[red];
  const vBlack = sol.nodes[black];
  if (vRed === 'floating' || vBlack === 'floating') return { kind: 'floating' };

  const rounded = Math.round((vRed - vBlack) * 100) / 100;
  return { kind: 'voltage', value: rounded === 0 ? 0 : rounded };   // normalise negative zero
}
```

`measure` rounds `V(red) − V(black)` to 2 dp, normalises negative zero to 0, returns `{ kind: 'floating' }` when either node floats, and throws `SimulationError` for an unknown fault or test point.

**Hand-calculated reference (V(TPk) relative to TP6, loop current):**

| State | TP1 | TP2 | TP3 | TP4 | TP5 | TP6 | Loop current |
|---|---|---|---|---|---|---|---|
| fault-free | 9.00 | 9.00 | 9.00 | 9.00 | 0.00 | 0.00 | 90.0 mA |
| F1 (W1 open) | 9.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0 |
| F2 (SW1 open) | 9.00 | 9.00 | 0.00 | 0.00 | 0.00 | 0.00 | 0 |
| F3 (W2 open) | 9.00 | 9.00 | 9.00 | 0.00 | 0.00 | 0.00 | 0 |
| H1 (W1 47 Ω) | 9.00 | 6.12 | 6.12 | 6.12 | 0.00 | 0.00 | 61.22 mA |
| H2 (SW1 47 Ω) | 9.00 | 9.00 | 6.12 | 6.12 | 0.00 | 0.00 | 61.22 mA |
| H3 (W2 47 Ω) | 9.00 | 9.00 | 9.00 | 6.12 | 0.00 | 0.00 | 61.22 mA |
| H4 (W3 47 Ω) | 9.00 | 9.00 | 9.00 | 9.00 | 2.88 | 0.00 | 61.22 mA |

The healthy current is 9 V / 100 Ω = 0.09 A. For H1–H4, `I = 9 / (100 + 47) = 61.22 mA`; the drop across the faulty element is `47 × I = 2.88 V` and the lamp (TP4 to TP5) reads `100 × I = 6.12 V`. For the open faults, no current flows, so each node is pinned to the rail it is still connected to.

**Floating nodes:**

A floating node cannot occur for any single v1 fault: one open element always leaves each side of the break connected to one rail. The floating path is exercised only through `solveWithEffects` with two open elements. For example, W1 and W2 open together leaves TP2 and TP3 connected to neither rail, so both are `'floating'` (TP1 stays 9 V, and TP4–TP6 stay 0 V).

**Repair state:**

A correct Diagnosis moves the game to `success`. The repaired circuit is `solveCircuit('fault-free')`, so the before/after readings in the repair summary come from the simulator, not from artwork state.

### Darkness overlay mapping (pure function)

```
candleCount → overlayOpacity
5 → 0%
4 → 20%
3 → 40%
2 → 60%
1 → 80%
0 → 100%
```

Formula: `opacity = (5 - candleCount) * 20`

### Fault labels (human-readable, used in Diagnosis selector and success message)

| FaultId | Label |
|---|---|
| F1 | "Open wire between battery (+) and switch (TP1–TP2)" |
| F2 | "Open switch SW1 (TP2–TP3)" |
| F3 | "Open wire between switch and lamp (TP3–TP4)" |
| H1 | "High-resistance wire W1 (TP1–TP2)" |
| H2 | "High-resistance switch SW1 contacts (TP2–TP3)" |
| H3 | "High-resistance wire W2 (TP3–TP4)" |
| H4 | "High-resistance return wire W3 (TP5–TP6)" |

`FAULT_LABELS` also has a `fault-free` entry ("No fault (healthy circuit)").

### localStorage schema

| Key | Type | Default |
|---|---|---|
| `hb:muted` | `"true"` \| `"false"` | `"false"` |
| `hb:volume` | string of integer 0–100 | `"80"` |
| `hb:reducedScare` | `"true"` \| `"false"` | `"false"` |
| `hb:reducedMotion` | `"true"` \| `"false"` | `"false"` |

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

PBT applies here because several game-state functions are pure functions with large or infinite input spaces — probe-state transitions, voltage display formatting, and settings persistence all have universal invariants that hold across all valid inputs. The input space is large enough that randomization finds edge cases exhaustive enumeration misses. The simulation engine itself uses exhaustive enumeration (144 cases) rather than PBT, because its input space is fully finite. PBT library: **[fast-check](https://fast-check.io/)** (TypeScript-native). Each test runs a minimum of 100 iterations.

**Redundancy reflection:** The probe-state, candle-count, display-formatting, and settings-round-trip properties concern distinct components (state machine, render formatting, persistence) with no overlap. No redundancy identified; all properties are retained.

---

### Property 1: Probe state invariant under arbitrary click sequences

*For any* sequence of `TEST_POINT_CLICKED` events applied to the probe placement state machine starting from `{ red: null, black: null }`, the resulting state always satisfies: `red` and `black` are each either `null` or a valid `TestPoint`, and `red !== black` (the same test point is never held by both probes simultaneously).

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

---

### Property 2: Candle count decrements exactly on successful measurements

*For any* sequence of `n` successful `MEASURE` events in `challenge` mode (starting from `candleCount = 5`), the resulting `candleCount` equals `max(0, 5 − n)`, and no non-measurement event changes `candleCount`.

**Validates: Requirements 6.1, 6.2, 6.9**

---

### Property 3: Voltage display formatting

*For any* number `v` in `[−9999.99, +9999.99]` that is a valid `MeasurementResult` voltage value, the formatted display string matches the pattern `^[+\-]?\d+\.\d{2} V DC$` and round-trips: `parseFloat(formatted) ≈ v` to within ±0.005.

**Validates: Requirements 4.4**

---

### Property 4: Settings round-trip through localStorage

*For any* valid combination of `(muted: boolean, volume: integer 0–100, reducedScare: boolean, reducedMotion: boolean)`, calling `saveSettings(s)` followed by `loadSettings()` returns a value equal to `s`.

**Validates: Requirements 14.7**

---

### Property 5: Retry preserves scenario, fault and evidence

*For any* scenario, any sequence of measurements, and any wrong diagnosis, activating Retry returns a state with the same scenario, the same fault, and the same evidence log as before Retry (and a cleared diagnosis selection).

**Validates: Requirements 10.4**

---

### Property 6: The true fault stays in the consistent candidates

*For any* scenario and any sequence of measurements taken against it, the scenario's true fault is always a member of `consistentCandidates(scenario, evidenceLog)`.

**Validates: Requirements 7.6**

---

## Error Handling

| Failure scenario | Handler | User-visible effect |
|---|---|---|
| `measure()` called with invalid fault/testpoint | `SimulationError` thrown, caught in `state/transitions.ts` | Multimeter shows error indicator; Candle count unchanged; Evidence_Log not appended |
| `measure()` called with valid inputs | Returns `MeasurementResult` normally | No error |
| localStorage write fails | `saveSettings` swallows error, returns `false` | Non-blocking toast: "Settings won't persist across sessions" |
| localStorage unavailable on load | `loadSettings` returns default `Settings` | Settings defaults apply; same non-blocking toast |
| `AudioContext` creation fails (browser policy) | Caught in `audioContext.ts`, audio disabled flag set | Audio cues silently skipped; no crash |
| Page visibility hidden mid-cue | `visibilitychange` handler suspends `AudioContext` | Audio pauses; resumes on visibility restored |
| Fault-free state reached during gameplay | Should not occur (fault is always set at round start); defensive `SimulationError` if reached | Error logged to console; game continues with last known state |

---

## Testing Strategy

### Unit tests (Vitest)

Unit tests cover specific examples and integration points:

**Simulation engine — exhaustive unit tests (not PBT):**

The simulation has a finite, fully enumerable input space: 4 fault states × 36 ordered `(red, black)` test-point pairs = 144 test cases. All 144 cases are tested exhaustively against independently derived reference values. This is more thorough than random sampling and directly validates the analytical model.

Reference values are derived independently in the test file — they are not imported from `NODE_VOLTAGES` in the engine. This ensures the test catches errors in the lookup table itself.

Each test case asserts:
- For a numeric result: `result.kind === 'voltage'` and `Math.abs(result.value − expected) < 0.005`.
- For the healthy circuit under any fault, `measure('fault-free', 'TP1', 'TP6').value === 9.00` and `measure('fault-free', 'TP5', 'TP6').value === 0.00`.

**Fault distinguishability — signature comparison:**

The test for fault distinguishability compares each fault's complete 36-reading signature (all ordered probe pairs). The assertion is:

```
For every pair (faultA, faultB) where faultA ≠ faultB:
  the 36-element result arrays for faultA and faultB are not identical.
```

This correctly captures that it is the full measurement signature that distinguishes faults — not any individual probe pair in isolation.

**Decision tree verification:**

A separate test verifies the documented two-measurement decision tree:

```
measure(fault, 'TP2', 'TP6') = 0 V  →  fault is F1
measure(fault, 'TP2', 'TP6') = 9 V AND measure(fault, 'TP3', 'TP6') = 0 V  →  fault is F2
measure(fault, 'TP2', 'TP6') = 9 V AND measure(fault, 'TP3', 'TP6') = 9 V  →  fault is F3 (confirmed by TP4→TP6 = 0 V in 3 measurements)
```

For each of F1, F2, F3, the test follows the decision tree and asserts it reaches the correct fault identification.

Additional unit tests:
- Probe state machine transitions: each of the four click-event cases (Requirement 3.1–3.4) with concrete examples.
- Candle decrement path: specific examples for 5→4, 1→0, and attempt at 0 (Requirement 6.2, 6.6, 6.7).
- Multimeter display formatting: `kind: 'floating'` shows exact string "Undefined — floating node" (Requirement 4.5).
- Evidence log entry rendering: sequential number, probe pair label, and result all present (Requirement 5.2).
- Settings persistence happy path and localStorage-unavailable path (Requirements 14.7, 14.8).
- Invalid inputs to `measure()` throw `SimulationError` with the correct code (Requirement 1.7).

**Hard fault and solver tests:**

- Exhaustive 144 cases for the Hard faults (4 faults × 36 ordered probe pairs), checked against closed-form references written in the test file: `I = 9/147`, drop across the faulty element = `47 × I`, lamp voltage = `100 × I`. The existing 144 Easy cases are kept.
- For each difficulty, no single probe pair separates all candidates: the number of distinct outcomes for every pair is below the candidate count.
- Hard decision tree: TP3→TP6 (6.12 V or 9.00 V), then TP2→TP6 (H1 or H2) or TP4→TP6 (H3 or H4), identifies every Hard fault.
- Floating nodes are tested through `solveWithEffects` with two open elements (W1 and W2 open leaves TP2 and TP3 floating, and `measure`-style rounding returns `{ kind: 'floating' }` for them). No single v1 fault is expected to float.

**Scenario library, round init, feedback and repair tests:**

- Library: unique scenario ids, difficulty filtering (3 Easy, 4 Hard), deterministic selection with an injected RNG (including `rng() === 1` clamping), exclusion of the previous scenario id (and no exclusion when the pool has one scenario), and candidates distinguishable by their 36-reading signatures.
- Round init: `initRound` clears evidence, probes, hint level, hint text, attempts and selection; resets candles to 5 in Challenge; honours the injected RNG and previous-scenario exclusion.
- Feedback: hints at levels 1 and 2 never name the true fault; `consistentCandidates` always contains the true fault; wrong-diagnosis feedback quotes simulator readings (both the simulated and the recorded value); `suggestNextMeasurement` returns `null` when fewer than 2 candidates remain.
- Repair: after repair the lamp reads 9.00 V and the loop current is 90.0 mA for every scenario.
- Transitions: Retry preserves scenario, fault and evidence (example tests plus a fast-check property); Challenge wrong diagnosis decrements candles (floor 0) and caps attempts at 2; Learning wrong diagnosis advances the hint level up to 3; `HINT_REQUESTED` does nothing in Challenge.

### Property-based tests (fast-check, minimum 100 iterations each)

Each property test is tagged with a comment in the following format:
`// Feature: haunted-bench, Property N: <property_text>`

| Property | fast-check arbitraries | Iterations |
|---|---|---|
| P1: Probe state invariant | `fc.array(fc.constantFrom(...testPoints), {maxLength:20})` | 200 |
| P2: Candle count decrements | `fc.integer({min:0, max:5})` for n measurements | 100 |
| P3: Voltage display formatting | `fc.float({min:-9999.99, max:9999.99, noNaN:true, noDefaultInfinity:true})` | 500 |
| P4: Settings round-trip | `fc.record({ muted: fc.boolean(), volume: fc.integer({min:0,max:100}), reducedScare: fc.boolean(), reducedMotion: fc.boolean() })` | 100 |
| P5: Retry preserves scenario, fault and evidence | `fc.constantFrom(...SCENARIOS)`, `fc.array(probePair, {maxLength:10})`, `fc.constantFrom(...candidates)` for a wrong diagnosis | 100 |
| P6: True fault stays consistent | `fc.constantFrom(...SCENARIOS)`, `fc.array(probePair, {maxLength:10})` | 100 |

### Integration / smoke tests

- `npm run build` produces `dist/index.html` with no TypeScript errors (CI check).
- Lighthouse animation completes within 5 seconds (Playwright end-to-end, single example).
- Full round: splash → mode select → play → measure 3 times → submit correct diagnosis → success screen (Playwright, one example per fault).
- Audio not started before "Enter the workshop" click (Playwright, check `AudioContext.state`).

### Test file locations

```
src/
  simulation/__tests__/engine.test.ts     ← unit + PBT for simulation
  state/__tests__/transitions.test.ts     ← unit + PBT for state machine
  render/__tests__/formatting.test.ts     ← unit + PBT for display formatting
  persistence/__tests__/settings.test.ts  ← unit + PBT for localStorage
  scenarios/__tests__/library.test.ts     ← unit tests for scenario library and selection
  state/__tests__/roundInit.test.ts       ← unit tests for round initialization
  state/__tests__/feedback.test.ts        ← unit + PBT (P6) for hints and feedback
  state/__tests__/repair.test.ts          ← unit tests for repair summary
e2e/
  full-round.spec.ts                      ← Playwright end-to-end
```

---

## Game State Machine

### States

| Screen | Description |
|---|---|
| `splash` | Mode selection screen. No audio. Player picks Challenge or Learning then clicks "Enter the workshop." |
| `playing` | Main gameplay. Contains full `PlayingState`. |
| `success` | Lighthouse animation + success message + "New challenge." |
| `failure` | Failure message + "Retry" + "New challenge." In Learning, also "Show explanation." |
| `ended` | Explanation of the fault after a Challenge attempt limit or a Learning Show_Explanation; offers New challenge only. |

### State transitions

| Current state | Event | Next state | Side effects |
|---|---|---|---|
| `splash` | `MODE_SELECTED` + `DIFFICULTY_SELECTED` + `ENTER_WORKSHOP` | `playing` (new round via `initRound`) | Start ambient audio (audio bus created) |
| `playing` | `TEST_POINT_CLICKED(tp)` | `playing` (probe state updated) | None |
| `playing` | `MEASURE` (probes set, candles > 0 or learning) | `playing` (log appended, candles−1 in challenge) | Play probe-click + meter-beep cue; play candle-extinguish if candles hit 0; play tension-rise if candles hit 1 |
| `playing` | `MEASURE` (candles = 0, challenge) | `playing` (unchanged) | Display "no measurements remain" message |
| `playing` | `MEASURE` (probes incomplete) | `playing` (unchanged) | None (control is disabled) |
| `playing` | `DIAGNOSIS_SELECTED(fault)` | `playing` (diagnosisSelection updated) | None |
| `playing` | `DIAGNOSIS_SUBMITTED` (selection = `scenario.fault`) | `success` (with `RepairSummary`) | Play electrical-startup cue; begin Lighthouse_Animation |
| `playing` | `DIAGNOSIS_SUBMITTED` (wrong, Challenge): `attemptsUsed` + 1, `candleCount` − 1 (floor 0); `attemptsUsed` < 2 | `failure` (feedback states attempts left, no hints, no fault) | Play discordant-tone cue |
| `playing` | `DIAGNOSIS_SUBMITTED` (wrong, Challenge): `attemptsUsed` reaches 2 | `ended` (`'attempts-exhausted'`, `RoundExplanation`); Retry disabled | Play discordant-tone cue |
| `playing` | `DIAGNOSIS_SUBMITTED` (wrong, Learning): `attemptsUsed` + 1, `hintLevel` + 1 (max 3) | `failure` (grounded feedback from `explainWrongDiagnosis` plus the new hint) | Play discordant-tone cue |
| `playing` | `HINT_REQUESTED` (Learning only) | `playing` (`hintLevel` + 1 up to 3, `hintText` updated) | None |
| `failure` | `RETRY` | `playing` (same state via `retryRound`; only `diagnosisSelection` cleared; no RNG) | None |
| `failure` | `NEW_CHALLENGE` | `playing` (new scenario via `initRound`, excluding the previous scenario id) | Reset audio ambient to base level |
| `failure` (Learning) | `SHOW_EXPLANATION` | `ended` (`'explained'`, `RoundExplanation`) | None |
| `success` | `NEW_CHALLENGE` | `playing` (new scenario via `initRound`, excluding the previous scenario id) | Reset audio ambient to base level |
| `ended` | `NEW_CHALLENGE` | `playing` (new scenario via `initRound`, excluding the previous scenario id) | Reset audio ambient to base level |

Screen changes go through `reduceApp(state, event, ctx)` in `state/flow.ts`; `render/app.ts` only holds the splash choices (mode, difficulty) and the DOM. Events that are not allowed return the same state object unchanged. In Challenge mode a failure screen allows only RETRY; NEW_CHALLENGE and SHOW_EXPLANATION are refused there. The second wrong answer moves directly to the `ended` screen with the simulator-computed explanation. Learning failure screens allow RETRY, SHOW_EXPLANATION and NEW_CHALLENGE.

**New round initialization (triggered by `ENTER_WORKSHOP` and `NEW_CHALLENGE`; `RETRY` never re-initializes):**
1. Choose a scenario uniformly at random from the library entries of the selected difficulty.
2. On `NEW_CHALLENGE`, exclude the scenario of the immediately preceding round when the selected difficulty has more than one scenario.
3. Scenario selection is a pure function (`selectScenario`) that takes an injectable random source so tests are deterministic.
4. Clear `evidenceLog`, `probes`, `hintLevel`, `hintText`, `attemptsUsed` and `diagnosisSelection`; set `multimeterDisplay` to `{ kind: 'blank' }`.
5. Challenge mode: set `candleCount` to 5 and overlay opacity to 0%. Learning mode: no candle count or overlay applies (steady illumination).
6. While the round is in progress, only `scenario.symptom` is shown; the fault and `scenario.title` are never disclosed through any channel.
7. Every measurement is evaluated against `scenario.fault`.
8. Difficulty and mode are independent; all four combinations are valid.

---

## Rendering Architecture

`src/screens.css` holds the styles for the briefing, difficulty selector, failure, ended and success screens. Phase 3 will replace the plain-text candle and attempt status line on the playing screen with the candle indicator.

### DOM layer stack

`index.html` contains `.scene-background > .darkness-overlay` followed by `#app.ui-panel` as its sibling. `render/app.ts` sets the CSS variable `--overlay-opacity` on every render from `overlayOpacityForState`: 0 on the splash and success screens, the Challenge candle count on the playing, failure and ended screens, and always 0 in Learning mode. Opacity steps are 0, 0.2, 0.4, 0.6, 0.8, 1. The overlay transition is 1 s and is disabled under `prefers-reduced-motion`.

The candle display is shown only in Challenge mode. The attempts-left text lives in the diagnosis panel.

```
<body>
  ├── .scene-background          ← atmospheric SVG/CSS artwork (lighthouse room)
  │     └── .darkness-overlay    ← position:absolute, inset:0, pointer-events:none
  │                                 opacity controlled by CSS variable --overlay-opacity
  │
  ├── .ui-panel                  ← position:relative, z-index above overlay
  │     ├── .circuit-svg-panel   ← SVG circuit diagram + test point hit targets
  │     ├── .multimeter-display  ← voltage/floating/error readout
  │     ├── .evidence-log        ← scrollable list
  │     ├── .candle-indicator    ← five SVG candle icons (hidden in learning mode)
  │     ├── .diagnosis-panel     ← selector + submit button
  │     └── .hint-panel          ← hint text (learning mode only)
  │
  └── .control-panel             ← position:fixed, top-right corner, always visible
        ├── mute toggle
        ├── volume slider
        ├── reduced-scare toggle
        └── reduced-motion toggle
```

The `.darkness-overlay` sits inside `.scene-background` and is a sibling of the background artwork, not an ancestor of `.ui-panel`. Its CSS is:

```css
.scene-background {
  position: relative;
}
.darkness-overlay {
  position: absolute;
  inset: 0;
  background: #000;
  opacity: var(--overlay-opacity, 0);
  pointer-events: none;
  transition: opacity 1s ease;
}
```

`--overlay-opacity` is set on the `<html>` element (or `.scene-background`) from JavaScript as a CSS custom property whenever `candleCount` changes. At zero candles, overlay reaches 1.0 (100%) — the scene background is fully dark, but `.ui-panel` is unaffected because it is a sibling, not a descendant.

**Reduced-motion:** When reduced-motion is active, the `transition` property on `.darkness-overlay` and all animation keyframes are overridden to `transition: none; animation: none` via:

```css
@media (prefers-reduced-motion: reduce) {
  *, ::before, ::after {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
```

The in-game reduced-motion toggle applies a `.reduced-motion` class to `<html>` that mirrors this rule.

### Circuit SVG panel

The circuit is rendered as a single inline SVG element. Test-point hit targets are `<circle>` elements with:
- `role="button"`, `aria-label="Test Point TPn"`, `tabindex="0"`.
- `data-tp="TPn"` attribute for event delegation.
- Visual state classes: `.tp--unoccupied`, `.tp--red`, `.tp--black`.

The SVG uses `viewBox="0 0 800 200"` and `width="100%" height="auto"` for responsive scaling. At 375 px viewport, the SVG shrinks to fit without horizontal overflow.

### Placeholder asset strategy

Any SVG or CSS artwork that is not final must include a `<text>` child element positioned inside the asset bounds:

```svg
<text x="10" y="20" font-size="12" fill="#fff" aria-hidden="true">(placeholder)</text>
```

This satisfies Requirement 12.8 without cluttering the ARIA tree.

### Responsive layout

```css
.ui-panel {
  display: grid;
  grid-template-columns: 1fr;           /* mobile: single column */
  gap: 1rem;
  max-width: 1440px;
  margin: 0 auto;
  padding: 0 1rem;
}

@media (min-width: 700px) {
  .ui-panel {
    grid-template-columns: 1fr 320px;   /* tablet+: circuit + sidebar */
  }
}
```

The control panel is `position: fixed; top: 1rem; right: 1rem` and does not participate in the grid flow, so it remains accessible at all viewport widths.

---

## Compact workshop layout and dialogs

This section satisfies Requirement 17. It changes presentation only. Transitions, Candle accounting, Scenario selection and the Simulation_Engine are untouched.

### Persistent shell

The render layer builds three regions:

- **Top bar:** title, mode and difficulty, symptom, candle display and attempts-left text, and the buttons "Evidence (N)", "Rules", "Hints" (Learning_Mode only) and "Explanation" (after a Round ends).
- **Stage area:** the current screen (splash, playing, failure, ended or success).
- **Dialog:** a single native `<dialog id="hb-dialog">` placed in `index.html` outside `#app`. Game re-renders replace the contents of `#app` only, so the dialog element and its open state are never destroyed.

### Modules

- `state/workshop.ts` (pure): `DialogId` (`'evidence' | 'rules' | 'hints' | 'explanation'`), `availableDialogs(state, mode)`, `evidenceCount(state)` and `dialogButtonLabel(id, state)`. The label for evidence is "Evidence (N)" with N from `evidenceCount`.
- `render/html.ts`: `escapeHtml` for every interpolated string.
- `render/dialogs.ts` (pure HTML builders): one builder per `DialogId` that returns the title and body markup from the current `GameState`.
- `render/dialogController.ts` (DOM wiring): keeps the open dialog id and does the following after every render.
  - Refreshes the dialog content from the current state.
  - Preserves `scrollTop` of the dialog body.
  - Preserves the focused control, matched by `data-focus-key`, when that control still exists.
  - Returns focus to the opening button, matched by `data-open-dialog`, on close.
  - Closes the dialog only when `availableDialogs` no longer includes the open id.

Native `showModal()` provides the focus trap, the inert background and Escape handling. Each dialog has a labelled title (`aria-labelledby`), a visible "Close" button, and a body with `overflow: auto` and a `max-height`, so tall content scrolls inside the dialog.

### Playing screen layout

- The playing screen is a grid with two columns at 900 px and wider (circuit and multimeter on the left, diagnosis on the right) and one column below 900 px.
- Page height uses `min-height` and never `overflow: hidden` on the page, so smaller viewports and higher zoom scroll and every control stays reachable.
- All text is 0.875 rem or larger. The circuit SVG is limited with `max-height` instead of shrinking text.
- The layout styles live in a new `src/workshop.css`.

### Compact screens

- **Splash:** fits one viewport, shows a one-line summary of the selected mode and a "Rules" button that opens the rules dialog.
- **Failure:** a compact summary with the key message, the attempts or Candles consequence and the permitted actions. The evidence-grounded detail and the Learning hint sit inside a `<details>` element.
- **Success:** a compact before-and-after line for lamp voltage and loop current, with the restored node voltages in a `<details>` element. The full explanation opens in the Explanation dialog.
- **Ended:** a compact summary with the full explanation available in the Explanation dialog.

### State consistency

Evidence, hints, rules and explanations are derived from game state on every render and are never stored in the DOM. They therefore persist across state updates and are consistent whenever a dialog is reopened.

---

## Audio System Design

### AudioContext lifecycle

```
User clicks "Enter the workshop"
  → new AudioContext()  (creation on user gesture satisfies browser autoplay policy)
  → stored as singleton in audioContext.ts
  → state: 'running'

Page hidden (visibilitychange)
  → audioContext.suspend()
  → all synthesis and scheduled cues pause

Page visible again
  → audioContext.resume()
  → ambient oscillators restart; interrupted cues are NOT replayed

Page unload
  → audioContext.close()
```

### GainNode hierarchy

```
AudioContext.destination
    │
    └── masterGain  (volume slider controls this; range 0–1; default 0.8)
          │
          ├── ambientBus  (ambient wind/creak; ceiling 0.4 of master)
          │
          └── sfxBus      (all one-shot cues)
```

**Mute:** `masterGain.gain.setValueAtTime(0, ctx.currentTime)`. Unmute: restore previous value. The audio graph stays connected — no nodes are created or destroyed.

**Volume slider (0–100 → 0–1):** `masterGain.gain.linearRampToValueAtTime(value / 100, ctx.currentTime + 0.05)`. The 50 ms ramp satisfies Requirement 14.3 and prevents clicks.

**Anti-pop / gain-ramping rule:** No gain node may exceed 2× its value from 500 ms prior. Enforced by scheduling ramps rather than instant `setValueAtTime` for any step > 10%.

### Named audio cues

| Cue name | Trigger event | Bus | Synthesis parameters |
|---|---|---|---|
| `ambient-loop` | `ENTER_WORKSHOP` | ambientBus | Two detuned oscillators (type: `sine`), frequencies 60 Hz + 63 Hz, gain 0.3 max; amplitude LFO at 0.1 Hz ±10%. Pink-noise filtered (BiquadFilter `lowpass` 300 Hz) for wind effect. |
| `probe-click` | `MEASURE` | sfxBus | Short `click`: BufferSourceNode with 2 ms white-noise burst, gain 0.6, no decay. |
| `meter-beep` | `MEASURE` (after probe-click) | sfxBus | `sine` oscillator 880 Hz, 0.3 s duration, exponential gain decay 0.5→0. Total cue ≤ 1.5 s. |
| `candle-extinguish` | Candle count decrements | sfxBus | `sine` 220 Hz glide to 110 Hz over 0.4 s, gain 0.4→0. |
| `tension-rise` | Candle count hits 1 | ambientBus | `ambientBus.gain` ramped from current to current+0.15 over 0.5 s. |
| `electrical-startup` | Correct diagnosis submitted | sfxBus | `sawtooth` oscillator 55 Hz → 110 Hz over 0.8 s, filtered through `bandpass` 400–1200 Hz, gain 0→0.7→0 over 1.5 s. Followed by `calm-release`. |
| `calm-release` | After `electrical-startup` | sfxBus | `sine` 528 Hz, gain 0.3, 2 s fade out. |
| `discordant-tone` | Incorrect diagnosis submitted | sfxBus | Two `sawtooth` oscillators at 220 Hz and 233 Hz (minor second), gain 0.5, 0.6 s, exponential decay. |
| `reduced-scare-suppressed` | Any `sudden environmental` cue when `reducedScare` is on | — | Cue is skipped entirely. Sudden environmental cues are any cues not in `{probe-click, meter-beep, electrical-startup, calm-release}`. |

### Reduced-scare mode

When `reducedScare` is enabled, the `candle-extinguish` and `discordant-tone` cues are suppressed. The ambient tension-rise is also suppressed. Gameplay audio (`probe-click`, `meter-beep`, `electrical-startup`, `calm-release`) is unaffected.

---

## Accessibility Design

### ARIA roles and labels

| Element | Role | aria-label |
|---|---|---|
| Test point `TP1` | `button` | "Test Point TP1 — Battery positive" |
| Test point `TP2` | `button` | "Test Point TP2" |
| Test point `TP3` | `button` | "Test Point TP3" |
| Test point `TP4` | `button` | "Test Point TP4" |
| Test point `TP5` | `button` | "Test Point TP5" |
| Test point `TP6` | `button` | "Test Point TP6 — Circuit ground" |
| Measure button | `button` | "Measure voltage" |
| Diagnosis selector | `listbox` | "Select fault diagnosis" |
| Each diagnosis option | `option` | Fault label string |
| Submit button | `button` | "Submit diagnosis" |
| Candle indicator | `status` | "Candles remaining: N" (live region) |
| Evidence log | `log` | "Measurement evidence log" (live region, `aria-live="polite"`) |
| Hint panel | `status` | "Hint" |
| Mute toggle | `checkbox` | "Mute audio" |
| Volume slider | `slider` | "Volume" |
| Reduced-scare toggle | `checkbox` | "Reduced scare mode" |
| Reduced-motion toggle | `checkbox` | "Reduced motion" |

### Keyboard navigation order

1. Mode selection buttons (splash screen)
2. "Enter the workshop" button
3. Test points TP1–TP6 (in order)
4. Measure button
5. Hint button (learning mode only)
6. Diagnosis selector options F1, F2, F3
7. Submit button
8. Candle indicator (read-only, `tabindex="-1"`)
9. Control panel: mute, volume, reduced-scare, reduced-motion

The control panel uses `position: fixed` and appears at the end of the tab order, ensuring it does not interrupt the main gameplay flow.

### Contrast under darkness overlay

The darkness overlay sits in `.scene-background`, which is behind `.ui-panel`. All interactive controls and text in `.ui-panel` are unaffected by the overlay. Their contrast ratios do not change regardless of `candleCount`. Background colors within `.ui-panel` are drawn from warm wood tones at lightness 20–55% — all well below the 65% lightness ceiling. Text uses amber candlelight at lightness 40–65% against dark backgrounds, achieving ≥4.5:1 by design.

Specific contrast budget:
- Primary text (`hsl(35, 80%, 60%)` amber on `hsl(25, 30%, 15%)` dark wood): contrast ratio ≈ 7.1:1.
- Control labels (`hsl(30, 60%, 55%)` on `hsl(220, 20%, 12%)` shadow): contrast ratio ≈ 5.8:1.
- Both exceed WCAG AA (4.5:1). Verified with the [APCA contrast algorithm](https://www.myndex.com/APCA/) in addition to WCAG ratio.

---

## Persistence Design

### localStorage keys and types

| Key | Value type | Default | Written on |
|---|---|---|---|
| `hb:muted` | `"true"` or `"false"` | `"false"` | Mute toggle change |
| `hb:volume` | Integer string `"0"`–`"100"` | `"80"` | Volume slider change |
| `hb:reducedScare` | `"true"` or `"false"` | `"false"` | Reduced-scare toggle change |
| `hb:reducedMotion` | `"true"` or `"false"` | `"false"` | Reduced-motion toggle change |

No game-round state (active fault, evidence log, candle count) is persisted. Each page load always starts at the splash screen.

### Read-on-load strategy

`persistence/settings.ts` is called once at application startup in `main.ts`, before any render. If any key is missing or unparseable, the default value is substituted and the full defaults are written back to localStorage (to repair a partial corruption).

### Graceful degradation

```typescript
export function saveSettings(s: Settings): boolean {
  try {
    localStorage.setItem('hb:muted', String(s.muted));
    localStorage.setItem('hb:volume', String(s.volume));
    localStorage.setItem('hb:reducedScare', String(s.reducedScare));
    localStorage.setItem('hb:reducedMotion', String(s.reducedMotion));
    return true;
  } catch {
    // localStorage unavailable (private browsing, storage quota, SecurityError)
    return false;
  }
}
```

`main.ts` checks the return value and, if `false`, shows a non-blocking toast notification once per session. The toast uses `role="status"` and `aria-live="polite"` so screen readers announce it without interrupting the current focus.

---

## Build and Deployment

### Vite configuration

```typescript
// vite.config.ts
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    target: 'es2020',
    sourcemap: false,     // omit in production; enable for dev
  },
});
```

TypeScript configuration:

```json
// tsconfig.json (relevant fields)
{
  "compilerOptions": {
    "strict": true,
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true
  }
}
```

No additional Vite plugins are needed for this application. The Web Audio API, SVG, and CSS are all native browser APIs.

### Build command

```
npm run build
```

Produces `dist/index.html` and hashed asset bundles. No server-side code, no API keys, no runtime dependencies beyond the browser.

### Static hosting

Recommended: **GitHub Pages** (free, HTTPS, no build server needed — push `dist/` to `gh-pages` branch via `gh-pages` npm package, or configure Pages to build from the `main` branch using the Vite build action).

Alternative: **Netlify** (drag-and-drop `dist/` folder, automatic HTTPS, preview deployments for PRs).

### Repository structure

```
haunted-bench/
├── .kiro/                  ← tracked in Git (NOT in .gitignore)
│   └── specs/haunted-bench/
│       ├── requirements.md
│       ├── design.md
│       └── tasks.md
├── src/                    ← game source
├── dist/                   ← build output (in .gitignore)
├── e2e/                    ← Playwright tests
├── index.html              ← Vite entry point
├── vite.config.ts
├── tsconfig.json
├── package.json
├── LICENSE                 ← open-source license (MIT recommended)
└── README.md               ← project description, build instructions,
                               deployed URL, demo video link, license info
```

`.gitignore` must include `dist/` and `node_modules/` and must NOT include `.kiro/`.

---

## Feasibility Risk Register

| Risk | Likelihood | Severity | Mitigation |
|---|---|---|---|
| **Floating-node NaN propagation** — a future circuit extension might leave a node unclassified, causing `voltageOf()` to return `undefined` and silently produce `NaN` in arithmetic | Low (v1 BFS guarantees classification) | High | The `NODE_VOLTAGES` lookup table values are typed as `number | 'floating'`. The `measure` function checks for `'floating'` explicitly before performing arithmetic. TypeScript's type narrowing prevents `'floating'` from reaching subtraction. The exhaustive 144-case unit test validates every table entry. No NaN can propagate through the implemented path. |
| **Web Audio autoplay policy** — browsers block `AudioContext` creation until a user gesture | High (all modern browsers) | Medium | `AudioContext` is created inside the `ENTER_WORKSHOP` event handler (a direct user click), satisfying the gesture requirement. No audio is attempted before that event. |
| **CSS overlay hiding interactive elements** — an ancestor overlay with `pointer-events: auto` could block clicks on `.ui-panel` even though it is visually separate | Medium (easy to introduce by accident) | High | The `.darkness-overlay` is positioned inside `.scene-background` as a sibling of the background artwork, not as an ancestor of `.ui-panel`. It carries `pointer-events: none`. A Playwright smoke test verifies that test-point clicks still register at candleCount = 0. |
| **Fault F4 (LAMP1 open) indistinguishability** — adding LAMP1 as a candidate fault produces readings identical to fault-free at all accessible test points | Confirmed (see requirements analysis) | Resolved | F4 is explicitly excluded from v1. The design's `FaultId` type does not include F4. The simulation's `REFERENCE_TABLE` satisfies `Record<FaultId, ...>`, so F4 cannot be introduced without a TypeScript type change and reference-table update. |
| **Exhaustive test coverage** — the simulation's finite input space (4 faults × 36 probe pairs) is fully enumerated | Resolved | Resolved | All 144 simulation cases are tested exhaustively with independently derived reference values. PBT is applied only to components with large input spaces (probe state machine, display formatting, localStorage). |
| **SVG responsive layout at narrow viewports** — the circuit SVG with six labeled test points may overflow or overlap at 375 px | Medium | Medium | The SVG uses `viewBox` and `width="100%"` with no fixed pixel dimensions. Test-point labels use `font-size` relative to the SVG coordinate system, scaling proportionally. Playwright viewport tests at 375 px catch regressions. The layout grid switches to single-column below 700 px, giving the SVG maximum width. |
