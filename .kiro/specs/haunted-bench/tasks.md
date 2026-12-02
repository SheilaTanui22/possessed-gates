# Implementation Plan: Haunted Bench

## Overview

Five-phase incremental build: verified simulation first, then playable game loop, then mode accounting, then atmospheric visuals and audio, then accessibility and deployment hardening. Each phase ends with a testable checkpoint before the next begins.

Stack: TypeScript + Vite, Vitest + fast-check, Playwright, Web Audio API, SVG/CSS.

---

## Tasks

- [x] 1. Phase 1 — Project setup and verified simulation

  - [x] 1.1 Scaffold the repository and install dependencies
    - Create `package.json` with scripts: `dev`, `build`, `test` (Vitest `--run`), `test:e2e` (Playwright).
    - Install: `vite`, `typescript`, `vitest`, `fast-check`, `@playwright/test`.
    - Create `vite.config.ts` with `outDir: 'dist'`, `target: 'es2020'`.
    - Create `tsconfig.json` with `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `moduleResolution: "bundler"`.
    - Create `index.html` as the Vite entry point.
    - Create `src/main.ts` with a placeholder `console.log` so the build passes.
    - Create `src/simulation/`, `src/state/`, `src/audio/`, `src/render/`, `src/persistence/`, `src/render/screens/` directories.
    - _Requirements: 15.1_

  - [x] 1.2 Implement `simulation/types.ts`
    - Export `FaultId`, `TestPoint`, `NodeVoltage`, `NodeState`, `MeasurementResult`, and `SimulationError` exactly as specified in `design.md` § "simulation/types.ts".
    - `SimulationError` extends `Error` with a typed `code` field (`'INVALID_FAULT' | 'INVALID_TEST_POINT'`).
    - _Requirements: 1.3, 1.4, 1.7_

  - [x] 1.3 Implement `simulation/engine.ts`
    - Define `NODE_VOLTAGES: Record<FaultId, Record<TestPoint, number | 'floating'>>` lookup table with all four fault states (`fault-free`, `F1`, `F2`, `F3`) × six test points (TP1–TP6), encoding the hand-calculated reference values from the requirements Circuit Topology section.
    - Include an inline comment block containing the full node connection table and fault voltage table as specified in Requirement 1.6.
    - Export `measure(fault: FaultId, red: TestPoint, black: TestPoint): MeasurementResult`.
    - `measure` throws `SimulationError('INVALID_FAULT', ...)` if `fault` is not in `NODE_VOLTAGES`.
    - `measure` throws `SimulationError('INVALID_TEST_POINT', ...)` if `red` or `black` is not in the topology.
    - `measure` returns `{ kind: 'floating' }` if either probe's node state is `'floating'`.
    - `measure` returns `{ kind: 'voltage'; value: Math.round((vRed - vBlack) * 100) / 100 }` for numeric nodes.
    - The module has zero imports from `render/`, `state/`, `audio/`, or `persistence/`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

  - [x] 1.4 Write exhaustive unit tests for the simulation engine
    - Create `src/simulation/__tests__/engine.test.ts`.
    - Derive all reference values independently in the test file — do NOT import or reference `NODE_VOLTAGES` from `engine.ts`.
    - Test all 144 ordered `(fault, red, black)` combinations (4 faults × 36 ordered test-point pairs) against independently computed expected values. For numeric results assert `result.kind === 'voltage'` and `Math.abs(result.value - expected) < 0.005`. For floating results assert `result.kind === 'floating'`.
    - Test fault distinguishability: for every pair of distinct `FaultId` values, compute the full 36-element result array and assert the two arrays are not identical.
    - Test the decision-tree sequence: for each of F1, F2, F3, follow the `TP2→TP6` / `TP3→TP6` / `TP4→TP6` chain and assert the correct fault is identified at each branch.
    - Test that `measure('fault-free', 'TP1', 'TP6').value === 9.00` and `measure('fault-free', 'TP5', 'TP6').value === 0.00`.
    - Test that `measure` throws `SimulationError` with `code === 'INVALID_FAULT'` for an unrecognised fault string.
    - Test that `measure` throws `SimulationError` with `code === 'INVALID_TEST_POINT'` for valid fault but unrecognised test-point string.
    - Test that `measure` never returns `NaN`, `Infinity`, `undefined`, or `0.00` in place of `{ kind: 'floating' }`.
    - _Requirements: 1.1, 1.3, 1.4, 1.7, 1.8, 2.4, 2.5, 2.6_

  - [x]* 1.5 Write property test P1 — probe state invariant
    - Create `src/state/__tests__/transitions.test.ts`.
    - Using `fc.array(fc.constantFrom('TP1','TP2','TP3','TP4','TP5','TP6'), { maxLength: 20 })`, generate sequences of `TEST_POINT_CLICKED` events and apply them to the probe state machine starting from `{ red: null, black: null }`.
    - Assert after every step: `red` and `black` are each `null` or a valid `TestPoint`, and `red !== black`.
    - Tag the test: `// Feature: haunted-bench, Property 1: Probe state invariant under arbitrary click sequences`.
    - Run minimum 200 iterations.
    - _Requirements: 3.1, 3.2, 3.3, 3.4_

  - [x]* 1.6 Write property test P2 — candle count decrements exactly on successful measurements
    - Add to `src/state/__tests__/transitions.test.ts`.
    - Using `fc.integer({ min: 0, max: 5 })` for `n` successful `MEASURE` events in `challenge` mode (starting from `candleCount = 5`), assert the resulting `candleCount` equals `Math.max(0, 5 - n)`.
    - Assert that applying any non-measurement event (probe click, diagnosis selection, hint request) does not change `candleCount`.
    - Tag: `// Feature: haunted-bench, Property 2: Candle count decrements exactly on successful measurements`.
    - Run minimum 100 iterations.
    - _Requirements: 6.1, 6.2, 6.9_

  - [x]* 1.7 Write property test P3 — voltage display formatting
    - Create `src/render/__tests__/formatting.test.ts`.
    - Using `fc.float({ min: -9999.99, max: 9999.99, noNaN: true, noDefaultInfinity: true })`, assert the formatted display string matches `/^[+\-]?\d+\.\d{2} V DC$/` and that `parseFloat(formatted)` rounds back to `v` within ±0.005.
    - Tag: `// Feature: haunted-bench, Property 3: Voltage display formatting`.
    - Run minimum 500 iterations.
    - _Requirements: 4.4_

  - [x]* 1.8 Write property test P4 — settings round-trip through localStorage
    - Create `src/persistence/__tests__/settings.test.ts`.
    - Using `fc.record({ muted: fc.boolean(), volume: fc.integer({ min: 0, max: 100 }), reducedScare: fc.boolean(), reducedMotion: fc.boolean() })`, call `saveSettings(s)` then `loadSettings()` and assert the returned object deeply equals `s`.
    - Tag: `// Feature: haunted-bench, Property 4: Settings round-trip through localStorage`.
    - Run minimum 100 iterations.
    - _Requirements: 14.7_

  - [x] 1.9 Phase 1 checkpoint — all simulation tests pass
    - Run `npm test -- --run` and confirm zero failures.
    - Confirm the build passes: `npm run build` produces `dist/index.html` with no TypeScript errors.
    - Ensure all tests pass, ask the user if questions arise.

---

- [ ] 2. Phase 2 — Playable measure → diagnose → repair/retry flow

  - [x] 2.1 Implement `state/gameState.ts` and `state/roundInit.ts`
    - Define and export `GameMode`, `EvidenceEntry`, `ProbeState`, `PlayingState`, `MultimeterDisplay`, and `GameState` discriminated union exactly as specified in `design.md` § "state/gameState.ts".
    - Implement `roundInit.ts`: export `initRound(mode: GameMode): PlayingState` that randomly selects `activeFault` from `{F1, F2, F3}` using `Math.random()` with equal probability (~33.3%), clears `evidenceLog`, resets `probes` to `{ red: null, black: null }`, sets `diagnosisSelection` to `null`, `candleCount` to 5 (challenge) / unused (learning), `multimeterDisplay` to `{ kind: 'blank' }`, and `hintText` to `null`.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_

  - [x] 2.2 Implement `state/transitions.ts`
    - Define and export `GameEvent` union type as specified in `design.md`.
    - Implement pure transition function `transition(state: PlayingState, event: GameEvent): PlayingState` for all events: `TEST_POINT_CLICKED`, `MEASURE`, `DIAGNOSIS_SELECTED`, `DIAGNOSIS_SUBMITTED`, `HINT_REQUESTED`.
    - `TEST_POINT_CLICKED` logic: place red probe on click when neither is placed; place black probe on second different test point; remove red probe on click of red's test point; move red probe and clear black on click when both are placed (Requirements 3.1–3.4).
    - `MEASURE` logic: if only one or no probe placed, return state unchanged (Measure control will be disabled); if challenge mode and `candleCount === 0`, return state unchanged with error display; call `simulation/engine.ts → measure()` through `transitions.ts` (never from render layer), decrement `candleCount` by 1 in challenge mode, append `EvidenceEntry` to `evidenceLog`, update `multimeterDisplay`; catch `SimulationError` and set `multimeterDisplay` to `{ kind: 'error' }` without appending to log or decrementing candles.
    - `DIAGNOSIS_SELECTED` logic: update `diagnosisSelection`.
    - `DIAGNOSIS_SUBMITTED` logic: compare `diagnosisSelection` to `activeFault`; return a signal for the calling layer to transition to `success` or `failure` screen (transitions.ts stays within `PlayingState` — emit outcome via returned extended state or handled in `main.ts` state wrapper).
    - `HINT_REQUESTED` logic: set `hintText` based on evidence log contents (introductory hint if log empty, evidence-referencing hint otherwise).
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.6, 5.1, 5.6, 6.2, 6.6, 6.7, 7.1, 7.4, 7.5, 7.6, 8.2, 8.3, 8.4_

  - [x] 2.3 Implement `render/app.ts` — root render loop and event dispatch
    - Export `initApp()` that sets up the top-level `GameState` (starting at `{ screen: 'splash' }`), wires a `dispatch(event: GameEvent)` function that runs the state machine and re-renders.
    - Handle top-level screen transitions: `ENTER_WORKSHOP` → `playing`; `DIAGNOSIS_SUBMITTED` correct → `success`; `DIAGNOSIS_SUBMITTED` incorrect → `failure`; `PLAY_AGAIN` / `RETRY` → new round via `roundInit`.
    - Call each render module's `render(state, dispatch)` on every state change.
    - _Requirements: 9.4, 10.3, 10.4, 10.5, 11.1_

  - [x] 2.4 Implement `render/screens/splash.ts`
    - Export `render(state: GameState, dispatch)`.
    - When `state.screen === 'splash'`, render a mode selection screen with two buttons: "Challenge Mode" and "Learning Mode" and an "Enter the workshop" button.
    - Clicking a mode button dispatches `MODE_SELECTED`; clicking "Enter the workshop" dispatches `ENTER_WORKSHOP`.
    - Placeholder visual styling only (no atmospheric artwork yet); label each placeholder with "(placeholder)" at ≥12 px.
    - _Requirements: 7.3, 12.8, 13.1_

  - [x] 2.5 Implement `render/circuitSvg.ts` — circuit diagram and test point hit targets
    - Export `render(state: GameState, dispatch)`.
    - Render the series circuit as an inline SVG with `viewBox="0 0 800 200"` and `width="100%" height="auto"`.
    - Each test point is a `<circle>` with `role="button"`, `aria-label="Test Point TPn"`, `tabindex="0"`, and `data-tp="TPn"`.
    - Apply visual state classes `.tp--unoccupied`, `.tp--red`, `.tp--black` based on `probes.red` and `probes.black`.
    - Dispatch `TEST_POINT_CLICKED` on click and Enter/Space keydown.
    - Label the circuit elements (BAT, SW1, LAMP1, W1, W2, W3) in the SVG.
    - Placeholder artwork with "(placeholder)" label.
    - _Requirements: 2.1, 2.2, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 12.1, 12.6, 12.8_

  - [x] 2.6 Implement `render/multimeter.ts` — voltage/floating/error display
    - Export `render(state: GameState, dispatch)`.
    - When `multimeterDisplay.kind === 'voltage'`, show the value as a signed decimal with exactly two decimal places and " V DC" unit label.
    - When `multimeterDisplay.kind === 'floating'`, show the exact string "Undefined — floating node" with no numeric value.
    - When `multimeterDisplay.kind === 'error'`, show an error indicator string.
    - When `multimeterDisplay.kind === 'blank'`, show an empty/dashes display.
    - Render the Measure button; disable it when fewer than two probes are placed or (challenge mode and `candleCount === 0`); dispatch `MEASURE` on click.
    - Placeholder styling with "(placeholder)" label.
    - _Requirements: 4.1, 4.3, 4.4, 4.5, 4.6, 6.5, 6.6, 6.7, 12.8_

  - [x] 2.7 Implement `render/evidenceLog.ts` — scrollable measurement log
    - Export `render(state: GameState, dispatch)`.
    - Render each `EvidenceEntry` as: sequential number, probe pair label (e.g. "TP1 → TP6"), and result (voltage to two decimal places + " V DC" or the text "floating").
    - When log is empty, show placeholder text "No measurements recorded yet."
    - Scroll to the most recent entry when a new one is appended (use `scrollTop = scrollHeight`).
    - Font size minimum 12 px for all entry text.
    - _Requirements: 4.2, 4.5, 5.1, 5.2, 5.4, 5.5, 5.6_

  - [x] 2.8 Implement `render/diagnosisPanel.ts` — fault selector and submit
    - Export `render(state: GameState, dispatch)`.
    - Render a selector listing the three candidate faults by human-readable label: "Open wire between battery (+) and switch (TP1–TP2)", "Open switch SW1 (TP2–TP3)", "Open wire between switch and lamp (TP3–TP4)".
    - Dispatch `DIAGNOSIS_SELECTED` on option change.
    - Dispatch `DIAGNOSIS_SUBMITTED` on submit button click.
    - Submit button is disabled until a fault is selected (`diagnosisSelection !== null`).
    - Keep selector and submit enabled when `candleCount === 0` in challenge mode.
    - _Requirements: 8.1, 8.2, 8.5, 8.6_

  - [x] 2.9 Implement `render/screens/success.ts` and `render/screens/failure.ts`
    - **success.ts:** When `state.screen === 'success'`, display a success message including the human-readable fault label. Show a "Play Again" button that dispatches `PLAY_AGAIN`. Do not show which measurements were unnecessary. Placeholder lighthouse beam animation (static SVG with "(placeholder)" label).
    - **failure.ts:** When `state.screen === 'failure'`, display a failure message without naming the correct fault. Show both "Retry" (dispatches `RETRY`) and "Play Again" (dispatches `PLAY_AGAIN`) buttons, both enabled.
    - _Requirements: 9.1, 9.2, 9.4, 9.5, 10.1, 10.3, 10.4, 10.5_

  - [ ] 2.10 Wire `main.ts` — mount app and confirm full round is playable (browser verification pending user results)
    - Call `initApp()` from `render/app.ts`.
    - Confirm a player can complete: splash → mode select → Enter workshop → place probes → measure → submit diagnosis → success or failure screen → Retry / Play Again → new round.
    - Retry and Play Again both start a fresh round: new random fault, cleared evidence log, probes reset, candles reset to 5 in challenge mode; the previous fault is never shown.
    - _Requirements: 10.4, 11.1, 11.2, 11.5_

  - [x]* 2.11 Write unit tests for state machine transitions
    - Add to `src/state/__tests__/transitions.test.ts`.
    - Test each of the four probe-click cases (3.1–3.4) with concrete `TestPoint` values.
    - Test candle decrement path: 5→4, 1→0; test attempt to measure at 0 leaves `candleCount` unchanged.
    - Test that `MEASURE` with one probe placed returns state unchanged.
    - Test that `MEASURE` catching a `SimulationError` sets `multimeterDisplay` to `{ kind: 'error' }` and does not append to `evidenceLog` or decrement candles.
    - Test that `DIAGNOSIS_SUBMITTED` with correct fault produces the success transition signal.
    - Test that `DIAGNOSIS_SUBMITTED` with wrong fault produces the failure transition signal.
    - Test that Retry / Play Again produce a new `PlayingState` with cleared log, reset probes, and fault from `{F1,F2,F3}`.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.6, 6.2, 6.6, 6.7, 8.3, 8.4, 10.4_

  - [x]* 2.12 Write unit tests for rendering modules
    - Add to `src/render/__tests__/formatting.test.ts` (may add new describe blocks).
    - Test multimeter shows exact string "Undefined — floating node" for `kind: 'floating'` (Requirement 4.5).
    - Test evidence log entry renders sequential number, probe pair label, and result (Requirement 5.2).
    - Test submit button is disabled when `diagnosisSelection` is null and enabled after selection (Requirement 8.6).
    - _Requirements: 4.5, 5.2, 8.6_

  - [x] 2.14 Extend the simulation: series-chain solver with Hard faults
    - Update `simulation/types.ts`: `FaultId` adds H1 to H4; add `TEST_POINTS`, `ElementId`, `FaultEffect`, `CircuitSolution`.
    - Update `simulation/engine.ts`: `ELEMENTS`, `FAULT_EFFECTS`, `solveWithEffects`, `solveCircuit`, `loopCurrentA`, `faultEffect`; `measure` is computed by the solver; negative zero is normalised.
    - The existing Easy 144 cases must still pass unchanged against the solver.
    - Extend `engine.test.ts`: Hard 144 cases against closed-form references written in the test; hard anchor readings (6.12 V lamp, 2.88 V drop); currents; floating nodes via `solveWithEffects` with W1 and W2 open; signatures distinct across all eight states; no single probe pair separating all candidates per difficulty; Easy and Hard decision trees.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 1.10, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [x] 2.15 Scenario library
    - Create `scenarios/library.ts`: `Difficulty`, `Rng`, `Scenario`, `FAULT_LABELS`, `SCENARIOS` (3 Easy and 4 Hard), `scenariosFor`, `getScenario`, `selectScenario` with injectable RNG and previous-scenario exclusion.
    - Create `scenarios/__tests__/library.test.ts`: unique ids, difficulty filtering, deterministic selection, rng boundary clamping, exclusion, candidate signatures distinct, symptoms never contain the fault label or title.
    - _Requirements: 11.1, 11.2, 11.3, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8_

  - [x] 2.16 State model and round init
    - Rewrite `state/gameState.ts`: new `PlayingState`, screens success/failure/ended, `RepairSummary`, `WrongDiagnosisFeedback`, `RoundExplanation`, constants.
    - Rewrite `state/roundInit.ts`: `initRoundFromScenario`, `initRound(mode, difficulty, rng, previousScenarioId)`.
    - Add `state/__tests__/roundInit.test.ts`: difficulty independent of mode, reset values, deterministic with seeded RNG, New_Challenge excludes the previous scenario.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8_

  - [x] 2.17 Feedback and repair
    - Create `state/feedback.ts`: `consistentCandidates`, `suggestNextMeasurement`, `progressiveHint`, `explainWrongDiagnosis`, `explainScenario`.
    - Create `state/repair.ts`: `computeRepair`.
    - Add tests `state/__tests__/feedback.test.ts` and `state/__tests__/repair.test.ts`, including a fast-check property that the true fault always stays in the consistent candidates, hints at levels 1 and 2 never contain the true fault label, explanations quote simulator values, and repair reads lamp 9.00 V and 90.0 mA for every scenario.
    - _Requirements: 7.4, 7.5, 7.6, 7.7, 7.8, 9.6, 9.7, 9.8, 10.6, 10.7_

  - [x] 2.18 Transitions
    - Rewrite `state/transitions.ts` for scenario-based state, `retryRound`, Challenge candle penalty and 2-attempt cap, Learning hint progression, and the repair result.
    - Update `state/__tests__/transitions.test.ts`: keep P1, P2 and the existing probe/measure/diagnosis tests, adapting fixtures to scenarios.
    - Add tests for: retry preserving scenario, fault and evidence (example and fast-check property); retry determinism; challenge penalty flooring at zero; attempt cap ending the round; diagnosis allowed at zero candles; Learning evidence preserved with hint level rising to 3; hint ignored in Challenge.
    - _Requirements: 6.9, 6.10, 6.11, 6.12, 7.4, 7.5, 7.6, 7.7, 7.8, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10_

  - [x] 2.19 UI for difficulty, retry, feedback and repair
    - Splash screen: add Easy/Hard choice, separate from mode.
    - Rewrite `render/app.ts` for events `RETRY`, `NEW_CHALLENGE`, `SHOW_EXPLANATION`, `DIFFICULTY_SELECTED`.
    - Playing screen shows the scenario symptom and difficulty, and in Challenge a plain-text status of candles and attempts left.
    - Diagnosis panel lists the scenario's candidates.
    - Failure screen shows feedback with Retry, New challenge and (Learning) Show explanation.
    - New `ended` screen with the explanation and New challenge.
    - Success screen shows the simulator-derived repair readings, restored node table and explanation with New challenge.
    - New `src/screens.css` linked from `index.html`.
    - _Requirements: 8.1, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 16.5_

  - [ ] 2.20 Manual verification of the revised flow
    - User runs `npm.cmd test` and `npm.cmd run build`, then checks in the browser: retry keeping fault and evidence, New challenge, Learning feedback and Show explanation, Challenge attempt cap, and the repair readings.
    - Mark complete only after the user reports results.
    - _Requirements: 9.1, 9.6, 10.1, 10.4, 10.6, 10.7_

  - [ ] 2.13 Phase 2 checkpoint — full playable round, including retry, new challenge, feedback and repair flows (browser verification pending user results; depends on 2.14-2.20)
    - Run `npm test -- --run` and confirm zero failures.
    - Manually verify: splash → challenge mode → Enter workshop → measure three test points → submit correct diagnosis → success screen → Play Again → new round starts with 5 candles and empty evidence log.
    - Manually verify: submit wrong diagnosis → failure screen shows no correct-fault name → Retry starts new round.
    - Ensure all tests pass, ask the user if questions arise.

---

- [ ] 3. Phase 3 — Candle accounting and both modes

  - [-] 3.1 Implement candle budget UI — `render/candleIndicator.ts`
    - Export `render(state: GameState, dispatch)`.
    - Render five SVG candle icons; each shows lit (filled) or extinguished (outline) based on `candleCount`.
    - Set `aria-label="Candles remaining: N"` as a live region (`aria-live="polite"`, `role="status"`) on the container.
    - Hidden entirely in learning mode.
    - _Requirements: 6.1, 6.3, 7.3_

  - [-] 3.2 Implement scene darkness overlay — CSS and DOM structure
    - Create `.scene-background` as the wrapper for atmospheric background artwork (placeholder for now).
    - Create `.darkness-overlay` as a direct child of `.scene-background` with `position: absolute; inset: 0; background: #000; opacity: var(--overlay-opacity, 0); pointer-events: none; transition: opacity 1.5s ease`.
    - Create `.ui-panel` as a **sibling** of `.scene-background`, not a descendant. The overlay must never cover `.ui-panel`.
    - In `render/candleIndicator.ts` (or `render/app.ts`), set `--overlay-opacity` on `document.documentElement` or `.scene-background` using the formula `(5 - candleCount) * 0.2` whenever `candleCount` changes.
    - _Requirements: 6.4, 6.8, 12.4_

  - [x] 3.3 Implement zero-candle state — disable Measure, keep UI panel accessible
    - In `render/multimeter.ts`, disable the Measure button when `candleCount === 0` in challenge mode.
    - In `transitions.ts`, when `MEASURE` is dispatched at `candleCount === 0` in challenge mode, return state with a UI message indicating no measurements remain (use `multimeterDisplay` or a dedicated field).
    - Confirm that at `candleCount === 0`, the circuit diagram, multimeter display, test points, evidence log, diagnosis selector, and submit control remain fully visible and unaffected by the overlay.
    - _Requirements: 6.5, 6.6, 6.7, 6.8_

  - [x] 3.4 Implement Learning Mode — unlimited measurements and hint panel
    - `render/controlPanel.ts` (or splash): Ensure mode selection stores `GameMode` in state.
    - In `transitions.ts`, when `mode === 'learning'`, skip candle decrement entirely.
    - Set `--overlay-opacity` to 0 always in learning mode; never apply the step-based overlay formula.
    - Implement `render/candleIndicator.ts` to suppress candle indicator in learning mode.
    - Implement hint panel in `render/app.ts` or a dedicated `render/hintPanel.ts`: show a Hint button only in learning mode; dispatch `HINT_REQUESTED` on click.
    - When `hintText` is non-null, display hint text in the hint panel.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [ ]* 3.5 Write Playwright smoke test — overlay pointer-events at zero candles
    - Create `e2e/overlay.spec.ts`.
    - Load the app, choose Challenge Mode, Enter workshop.
    - Fire five `MEASURE` events (using automation or direct state injection via `page.evaluate`) to reach `candleCount === 0`.
    - Assert that clicking a test-point element still fires the `TEST_POINT_CLICKED` handler (verify via DOM class change on the test point, not audio or candle indicator).
    - _Requirements: 6.8, 12.1_

  - [-] 3.7 Pure workshop model and dialog content
    - Create `state/workshop.ts` with `DialogId`, `availableDialogs(state, mode)`, `evidenceCount(state)` and `dialogButtonLabel`.
    - Create `render/html.ts` with `escapeHtml`, and `render/dialogs.ts` with pure content builders for the evidence, rules, hints and explanation dialogs.
    - Add tests for availability by mode and screen, the evidence count label, escaping, and content derived from state.
    - _Requirements: 17.3, 17.5, 17.6_

  - [x] 3.8 Dialog controller and shell
    - Create `render/dialogController.ts`: open dialog id, content refresh after every render, scroll and focus preservation via `data-focus-key`, focus return via `data-open-dialog`, close only when the dialog is no longer available.
    - Add a single `<dialog id="hb-dialog">` to `index.html` outside `#app`.
    - Add the top bar with the dialog buttons.
    - _Requirements: 17.3, 17.4, 17.5_

  - [-] 3.9 Compact one-viewport layout
    - Rewrite the `render/app.ts` shell.
    - Make the multimeter and candle display compact.
    - Compact the splash, failure, ended and success screens, using `<details>` for long text.
    - Add `src/workshop.css`.
    - _Requirements: 17.1, 17.2, 17.7, 17.8, 17.9, 17.10_

  - [ ] 3.10 Manual verification of layout and dialogs (complete only after the user reports results)
    - User checks the playing screen at 1366x768 and 1920x1080 without page scrolling, then checks small screens and increased zoom for scrolling and reachable controls.
    - User checks dialog open, Escape, Close, focus trap, focus return and content refresh while open.
    - _Requirements: 17.1, 17.2, 17.4_

  - [ ] 3.6 Phase 3 checkpoint — candle accounting and modes verified
    - Run `npm test -- --run` and confirm zero failures.
    - Manually verify Challenge Mode: 5 candles → each measure extinguishes one → at 0 candles Measure button disabled, diagnosis still submittable.
    - Manually verify Learning Mode: measures do not decrement any counter, Hint button appears, overlay never darkens.
    - Ensure all tests pass, ask the user if questions arise.

---

- [ ] 4. Phase 4 — Haunted visuals and reactive audio

  - [ ] 4.1 Replace placeholder scene background with atmospheric SVG/CSS artwork
    - Replace `.scene-background` placeholder with an SVG/CSS lighthouse workshop scene using the required color palette: warm wood tones (HSL 20–40, saturation 20–60%, lightness 20–55%), cold blue shadows (HSL 200–240, saturation 10–40%, lightness 10–35%), amber candlelight (HSL 30–50, saturation 60–100%, lightness 40–65%).
    - No background color may exceed 65% HSL lightness.
    - Remove all "(placeholder)" labels from the scene background.
    - Any element still using placeholder artwork must retain its "(placeholder)" label.
    - _Requirements: 12.3, 12.8_

  - [ ] 4.2 Replace placeholder circuit SVG with final artwork
    - Update `render/circuitSvg.ts` with final SVG depicting the full series circuit: battery, SW1, LAMP1, W1–W3, labeled test points TP1–TP6.
    - Test-point hit targets remain `<circle>` elements with the same ARIA and data attributes from Phase 2.
    - Remove the "(placeholder)" label from this component.
    - _Requirements: 2.1, 2.2, 12.1, 12.8_

  - [ ] 4.3 Implement `audio/audioContext.ts` — singleton AudioContext
    - Export `getAudioContext(): AudioContext` that creates the context lazily inside the `ENTER_WORKSHOP` handler (first user gesture).
    - Export `suspendAudio()` and `resumeAudio()` for page-visibility management.
    - Guard against calling `AudioContext` before ENTER_WORKSHOP: if `getAudioContext` is called before the gesture, throw or return null and log a warning; no audio is started.
    - _Requirements: 13.1, 13.9_

  - [ ] 4.4 Implement `audio/buses.ts` — GainNode hierarchy
    - Export `createBuses(ctx: AudioContext): { masterGain, ambientBus, sfxBus }`.
    - Hierarchy: `ctx.destination ← masterGain ← ambientBus` and `masterGain ← sfxBus`.
    - `masterGain` default gain: 0.8 (volume 80).
    - `ambientBus` ceiling: 0.4 of master.
    - Mute: set `masterGain.gain.setValueAtTime(0, ctx.currentTime)`. Unmute: restore previous gain.
    - Volume slider (0–100): `masterGain.gain.linearRampToValueAtTime(value / 100, ctx.currentTime + 0.05)`.
    - No gain ramp exceeds 2× the gain from 500 ms prior.
    - _Requirements: 13.8, 14.2, 14.3_

  - [ ] 4.5 Implement `audio/cues.ts` — all eight named synthesis cues
    - Implement each cue using Web Audio API synthesis only (no audio file imports):
      - `ambient-loop`: two detuned sine oscillators (60 Hz + 63 Hz), amplitude LFO at 0.1 Hz ±10%, pink-noise filtered via `BiquadFilter lowpass 300 Hz`, gain max 0.3. Loops indefinitely on `ambientBus`.
      - `probe-click`: 2 ms white-noise burst at gain 0.6 on `sfxBus`.
      - `meter-beep`: sine 880 Hz, 0.3 s, exponential gain decay 0.5→0, on `sfxBus`. Combined with probe-click ≤1.5 s total.
      - `candle-extinguish`: sine 220 Hz glide to 110 Hz over 0.4 s, gain 0.4→0, on `sfxBus`.
      - `tension-rise`: ramp `ambientBus.gain` from current to current+0.15 over 0.5 s.
      - `electrical-startup`: sawtooth 55 Hz→110 Hz over 0.8 s, `bandpass` 400–1200 Hz, gain 0→0.7→0 over 1.5 s, on `sfxBus`. Followed immediately by `calm-release`.
      - `calm-release`: sine 528 Hz, gain 0.3, 2 s fade-out, on `sfxBus`.
      - `discordant-tone`: two sawtooth oscillators at 220 Hz and 233 Hz, gain 0.5, 0.6 s exponential decay, on `sfxBus`.
    - Respect `reducedScare` flag: suppress `candle-extinguish`, `tension-rise`, and `discordant-tone` when active.
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 14.4_

  - [ ] 4.6 Wire audio cues to game events in `main.ts`
    - After each `dispatch(event)` call, diff old and new `GameState` to determine which cues to trigger:
      - `ENTER_WORKSHOP` → start `ambient-loop`.
      - Successful `MEASURE` → play `probe-click` then `meter-beep`.
      - `candleCount` decremented to > 0 → play `candle-extinguish`.
      - `candleCount` decremented to 1 → play `tension-rise`.
      - Correct `DIAGNOSIS_SUBMITTED` → play `electrical-startup` (which chains `calm-release`).
      - Incorrect `DIAGNOSIS_SUBMITTED` → play `discordant-tone`.
    - On `PLAY_AGAIN` or `RETRY` from success/failure: reset ambient bus to base level.
    - _Requirements: 9.3, 10.2, 13.3, 13.4, 13.5, 13.6, 13.7_

  - [ ] 4.7 Implement page-visibility audio suspension in `main.ts`
    - Add a `visibilitychange` event listener.
    - On `document.hidden === true`: call `audioContext.suspend()`.
    - On `document.hidden === false`: call `audioContext.resume()` only if ambient audio was playing before suspension; do not replay interrupted one-shot cues.
    - _Requirements: 13.9_

  - [ ] 4.8 Implement lighthouse beam animation in `render/screens/success.ts`
    - Replace the placeholder static SVG with a CSS/SVG lighthouse beam animation.
    - The full beam-sweep sequence must complete within 5 seconds.
    - Respect reduced-motion: when active, replace the animation with an instant static state change.
    - _Requirements: 9.1, 9.3, 12.5_

  - [ ] 4.9 Implement `render/controlPanel.ts` — mute, volume, reduced-scare controls
    - Export `render(state: GameState, dispatch)`.
    - Render: mute toggle, volume slider (0–100), reduced-scare toggle, reduced-motion toggle.
    - Position as `position: fixed; top: 1rem; right: 1rem` so it is visible at all times regardless of game state.
    - Mute toggle sets `masterGain.gain = 0` without disconnecting the audio graph; unmute restores gain.
    - Volume slider applies within 50 ms via linear ramp.
    - Reduced-scare toggle suppresses sudden environmental cues in `cues.ts`.
    - Reduced-motion toggle applies `.reduced-motion` class to `<html>` which mirrors the `prefers-reduced-motion` CSS rule (all transitions and animations set to 0.01 ms).
    - _Requirements: 14.1, 14.2, 14.3, 14.4, 14.5, 14.6_

  - [ ] 4.10 Implement `persistence/settings.ts` — localStorage read/write
    - Export `loadSettings(): Settings`, `saveSettings(s: Settings): boolean`, `isLocalStorageAvailable(): boolean` as specified in `design.md`.
    - `loadSettings` reads keys `hb:muted`, `hb:volume`, `hb:reducedScare`, `hb:reducedMotion`; on any missing or corrupt key, substitute defaults and write defaults back.
    - `saveSettings` returns `false` and swallows the error if localStorage is unavailable or throws.
    - In `main.ts`, call `loadSettings()` before first render and apply settings to the audio bus and DOM.
    - If `saveSettings` returns `false`, display a non-blocking toast (`role="status"`, `aria-live="polite"`) once per session: "Settings won't persist across sessions."
    - _Requirements: 14.7, 14.8_

  - [ ] 4.11 Phase 4 checkpoint — atmospheric audio and visuals working
    - Run `npm test -- --run` and confirm zero failures.
    - Manually verify: no audio plays before "Enter the workshop" click; ambient audio starts on click; probe-click and meter-beep fire on each measure; candle-extinguish plays on decrement; discordant-tone on wrong diagnosis; electrical-startup + calm-release on correct diagnosis.
    - Manually verify: lighthouse beam animation completes within 5 seconds.
    - Ensure all tests pass, ask the user if questions arise.

---

- [ ] 5. Phase 5 — Accessibility, browser verification, and documentation

  - [ ] 5.1 Add ARIA roles and labels to all interactive elements
    - In `render/circuitSvg.ts`, apply the exact `aria-label` values from the design's ARIA table:
      - TP1: "Test Point TP1 — Battery positive"
      - TP2–TP5: "Test Point TPn"
      - TP6: "Test Point TP6 — Circuit ground"
    - Measure button: `aria-label="Measure voltage"`.
    - Diagnosis selector: `role="listbox"`, `aria-label="Select fault diagnosis"`; each option: `role="option"` with fault label string.
    - Submit button: `aria-label="Submit diagnosis"`.
    - Candle indicator container: `role="status"`, `aria-live="polite"`, `aria-label="Candles remaining: N"` (updated on change).
    - Evidence log container: `role="log"`, `aria-label="Measurement evidence log"`, `aria-live="polite"`.
    - Hint panel: `role="status"`, `aria-label="Hint"`.
    - Control panel: mute `role="checkbox"` `aria-label="Mute audio"`, volume `role="slider"` `aria-label="Volume"`, reduced-scare `role="checkbox"` `aria-label="Reduced scare mode"`, reduced-motion `role="checkbox"` `aria-label="Reduced motion"`.
    - _Requirements: 12.6_

  - [ ] 5.2 Implement keyboard navigation order
    - Tab order must follow the sequence in `design.md`: mode selection buttons (splash) → "Enter the workshop" → test points TP1–TP6 → Measure button → Hint button (learning only) → diagnosis options F1/F2/F3 → Submit button → candle indicator (`tabindex="-1"`) → control panel (mute, volume, reduced-scare, reduced-motion).
    - Test-point `<circle>` elements must respond to Enter and Space keydown events (dispatch `TEST_POINT_CLICKED`).
    - Control panel uses `position: fixed` and appears at end of tab order without interrupting gameplay flow.
    - _Requirements: 12.6_

  - [ ] 5.3 Implement reduced-motion support
    - Add CSS rule: `@media (prefers-reduced-motion: reduce) { *, ::before, ::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }`.
    - In-game reduced-motion toggle applies class `.reduced-motion` to `<html>` with the same rule.
    - Confirm all CSS transitions (darkness overlay, test-point state changes, lighthouse animation) become instant when active.
    - Save and restore reduced-motion preference via `persistence/settings.ts`.
    - _Requirements: 12.4, 12.5, 14.5, 14.6, 14.7_

  - [ ] 5.4 Conduct WCAG AA contrast audit and fix violations
    - Audit all text and control labels at every scene illumination level (0–5 candles in challenge, steady in learning).
    - Confirm primary text (`hsl(35, 80%, 60%)` amber on `hsl(25, 30%, 15%)` dark wood) achieves ≥4.5:1.
    - Confirm control labels (`hsl(30, 60%, 55%)` on `hsl(220, 20%, 12%)` shadow) achieve ≥4.5:1.
    - Fix any element that fails 4.5:1 by adjusting foreground or background within the allowed palette.
    - Confirm evidence log entries at minimum 12 px font size maintain ≥4.5:1 at every illumination level.
    - _Requirements: 5.3, 12.2_

  - [ ] 5.5 Confirm responsive layout at 375 px and 1440 px viewports
    - Verify the SVG circuit diagram scales via `width="100%" height="auto"` without horizontal overflow.
    - Verify `.ui-panel` switches to single-column grid below 700 px.
    - Verify control panel (`position: fixed`) remains accessible and does not overlap game controls at 375 px.
    - Verify no interactive element is clipped or unreachable at any viewport from 375 px to 1440 px.
    - _Requirements: 12.7_

  - [ ]* 5.6 Write Playwright end-to-end test — full round × 3 faults
    - Create `e2e/full-round.spec.ts`.
    - For each of F1, F2, F3: load app, choose challenge mode, enter workshop, follow the minimum-measurement decision tree (TP2→TP6, TP3→TP6, TP4→TP6 as needed), submit the correct diagnosis, assert success screen shows the correct human-readable fault label.
    - Each test asserts that `evidenceLog` entries increase by 1 per measure and that `candleCount` decreases by 1 per measure.
    - _Requirements: 2.4, 2.5, 8.1, 9.2_

  - [ ]* 5.7 Write Playwright end-to-end test — audio gate
    - Create `e2e/audio-gate.spec.ts`.
    - Load the app and assert `AudioContext` is not created (window property is `undefined` or the context `state` is not `'running'`) before clicking "Enter the workshop".
    - Click "Enter the workshop" and assert `AudioContext.state === 'running'`.
    - _Requirements: 13.1_

  - [ ]* 5.8 Write Playwright end-to-end test — lighthouse animation timing
    - Add to `e2e/full-round.spec.ts` or a new file.
    - Submit a correct diagnosis and assert the lighthouse animation element is present in the DOM and has completed (animation or CSS class applied) within 5 seconds.
    - _Requirements: 9.1_

  - [ ] 5.9 Add `persistence/settings.ts` save/load integration to control panel
    - Confirm that toggling mute, adjusting volume, toggling reduced-scare, and toggling reduced-motion all call `saveSettings` and that reloading the page restores each value.
    - If `saveSettings` returns `false`, confirm the non-blocking toast appears.
    - _Requirements: 14.7, 14.8_

  - [ ] 5.10 Create `README.md` and `LICENSE`
    - `README.md` must include: project description, build instructions (`npm install` + `npm run build`), the deployed HTTPS URL as a working hyperlink, a demo video link, and license information.
    - `LICENSE` must be an open-source license file (MIT recommended) in the repository root.
    - _Requirements: 15.3, 15.5_

  - [ ] 5.11 Verify `.kiro` is tracked in Git and `.gitignore` is correct
    - Confirm `.kiro/` is NOT listed in any `.gitignore` file.
    - `dist/` and `node_modules/` ARE listed in `.gitignore`.
    - Run `git status` and confirm `.kiro/specs/haunted-bench/` appears as tracked.
    - _Requirements: 15.4_

  - [ ] 5.12 Confirm static build and deployment
    - Run `npm run build` and confirm `dist/index.html` is produced with no TypeScript errors.
    - Deploy `dist/` to a publicly accessible HTTPS URL (GitHub Pages or Netlify).
    - Confirm the deployed URL is reachable without login or paywall.
    - Confirm no API keys, auth secrets, or AI-inference network requests exist in any committed file.
    - _Requirements: 15.1, 15.2, 15.6_

  - [ ] 5.13 Final checkpoint — all tests pass and game is fully shippable
    - Run `npm test -- --run` and confirm zero failures across all Vitest unit and property tests.
    - Run `npm run test:e2e` and confirm all Playwright tests pass.
    - Run `npm run build` and confirm zero TypeScript errors.
    - Ensure all tests pass, ask the user if questions arise.

---

## Notes

- Sub-tasks marked with `*` are optional and can be skipped for a faster MVP, but each maps directly to a correctness property or end-to-end scenario that catches regressions.
- Each task references specific requirements for traceability.
- The simulation engine is intentionally tested with 144 exhaustive cases rather than PBT, because its input space is fully finite and exhaustive testing is strictly more thorough.
- PBT (fast-check) is applied to components with large or effectively infinite input spaces: probe state machine (P1), candle accounting (P2), display formatting (P3), localStorage round-trip (P4).
- Render modules are stateless — called on every state change. `render/app.ts` is the only place that holds the top-level `GameState` reference.
- Audio cues are triggered by diffing `GameState` before and after dispatch in `main.ts`, not from within `transitions.ts`, preserving the purity of the state machine.
- The `.darkness-overlay` DOM placement (child of `.scene-background`, sibling of `.ui-panel`, `pointer-events: none`) is a hard constraint enforced by the Phase 3 Playwright smoke test.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4", "1.5", "1.6", "1.7", "1.8"] },
    { "id": 4, "tasks": ["2.1"] },
    { "id": 5, "tasks": ["2.2", "2.3"] },
    { "id": 6, "tasks": ["2.4", "2.5", "2.6", "2.7", "2.8", "2.9"] },
    { "id": 7, "tasks": ["2.10", "2.11", "2.12"] },
    { "id": 8, "tasks": ["2.14"] },
    { "id": 9, "tasks": ["2.15"] },
    { "id": 10, "tasks": ["2.16"] },
    { "id": 11, "tasks": ["2.17"] },
    { "id": 12, "tasks": ["2.18"] },
    { "id": 13, "tasks": ["2.19"] },
    { "id": 14, "tasks": ["2.20"] },
    { "id": 15, "tasks": ["3.1", "3.2"] },
    { "id": 16, "tasks": ["3.3", "3.4"] },
    { "id": 17, "tasks": ["3.5"] },
    { "id": 18, "tasks": ["4.1", "4.2", "4.3"] },
    { "id": 19, "tasks": ["4.4"] },
    { "id": 20, "tasks": ["4.5"] },
    { "id": 21, "tasks": ["4.6", "4.7", "4.8", "4.9", "4.10"] },
    { "id": 22, "tasks": ["5.1", "5.2", "5.3", "5.4", "5.5"] },
    { "id": 23, "tasks": ["5.6", "5.7", "5.8", "5.9", "5.10", "5.11"] },
    { "id": 24, "tasks": ["5.12"] }
  ]
}
```
