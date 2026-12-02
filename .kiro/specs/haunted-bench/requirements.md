# Requirements Document

## Introduction

Haunted Bench is a browser-based electrical troubleshooting horror game built for the Kiroween 2026 hackathon. The player is an engineer stranded inside a haunted lighthouse workshop. The lighthouse beam has gone dark. Using a virtual multimeter, the player locates a hidden open-circuit fault in a simple DC series circuit, diagnoses the faulty component, and repairs it. A correct repair restores the lighthouse beam and clears the haunting.

The first playable version is a local library of single-fault scenarios on one fixed DC series circuit (battery, switch SW1, 100 Ω lamp LAMP1, wires W1/W2/W3, and six test points). Easy scenarios are open-circuit faults. Hard scenarios are high-resistance (degraded) connections that need voltage-drop reasoning. Difficulty (Easy or Hard) is chosen independently of mode (Challenge or Learning). Challenge Mode limits measurements with candles; Learning Mode allows unlimited measurements with optional hints. The application is a TypeScript + Vite static web app with no backend, accounts, or runtime AI dependency.

---

## Glossary

- **Circuit**: The first-playable DC series circuit: a 9 V battery, a normally-closed switch SW1, a resistive lamp LAMP1 modelled as a 100 Ω resistor, and connecting wires, with six labeled test points TP1–TP6.
- **Fault**: Exactly one defect on one circuit element, either open (passes no current) or high-resistance (a stated resistance in ohms instead of about 0 Ω).
- **Test Point**: One of six labeled nodes (TP1–TP6) on the Circuit at which a probe may be placed.
- **Red_Probe**: The positive voltage probe, placed by the player on a Test Point by clicking.
- **Black_Probe**: The negative (reference) voltage probe, placed by the player on a Test Point by clicking.
- **Measurement**: A signed DC voltage value (in volts, two decimal places) computed from the Circuit model when the player explicitly triggers the Measure action. A floating node yields the simulation state "Undefined — floating node" rather than a numeric value.
- **Floating_Node**: A Test Point that has no conductive path to either the battery positive terminal or the battery negative terminal after the active Fault is applied. Under the ideal model, its voltage is indeterminate; the simulation reports this as an explicit non-numeric state, not as 0.00 V.
- **Evidence_Log**: A persistent, scrollable list of all Measurements taken in the current round, showing probe positions and reading for each entry.
- **Simulation_Engine**: The isolated TypeScript module that implements ideal DC node-voltage calculations for the Circuit, including explicit identification and reporting of floating nodes.
- **Challenge_Mode**: A game mode with five Candles; each completed Measurement and each incorrect Diagnosis extinguishes one Candle (never below zero); at most 2 Diagnosis_Attempts per Round; at zero Candles Measurements are disabled but a Diagnosis may still be submitted while attempts remain.
- **Learning_Mode**: A game mode with unlimited Measurements and steady lighting; optional hints explain diagnostic reasoning without directly naming the Fault.
- **Candle**: A unit of remaining measurement budget in Challenge_Mode. The player begins with five.
- **Diagnosis**: The player's selection of the faulty component or connection submitted for evaluation.
- **Round**: One play of one Scenario, ending on a correct Diagnosis, Show_Explanation, or Challenge attempt exhaustion. An incorrect Diagnosis alone does not end a Round.
- **Scenario**: A Scenario_Library entry with id, difficulty, title (names the Fault, shown only after the Round), symptom (shown during the Round, never names the Fault), Fault, and candidate faults.
- **Scenario_Library**: The local typed collection of all Scenarios.
- **Difficulty**: Easy (open-circuit Faults) or Hard (high-resistance Faults), chosen independently of mode.
- **Diagnosis_Attempt**: One submitted Diagnosis in a Round.
- **Retry**: Returns to the same Round with the same Scenario, Fault, Evidence_Log, probe placement, Candle count, attempt count and hint level. No randomisation.
- **New_Challenge**: Starts a new Round with a Scenario chosen from the selected Difficulty.
- **Show_Explanation**: A Learning_Mode-only action that ends the Round and reveals the Fault with an explanation computed from the Simulation_Engine.
- **Restored_Circuit**: The healthy circuit (no Fault) that the Game moves to after a correct Diagnosis, with readings computed by the Simulation_Engine.
- **Lighthouse_Animation**: A CSS/SVG animation of the lighthouse beam returning that plays on a correct Diagnosis.

---

## Circuit Topology

The circuit is a simple series loop. All component connections and test-point placements are fixed for the first playable version.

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

**Series loop (fault-free):**

```
BAT+ (9 V)
 │
TP1 ──[W1]── TP2 ──[SW1]── TP3 ──[W2]── TP4 ──[LAMP1 100Ω]── TP5 ──[W3]── TP6
                                                                              │
                                                                           BAT− (0 V)
```

TP6 is the reference (ground) for all voltage measurements. All voltages in the fault table are V(TPn) − V(TP6).

**Why LAMP1 open is not a candidate fault in v1:**
In an ideal series circuit with no load variation, an open lamp (LAMP1) produces the same node voltages as the fault-free circuit at every accessible test point: TP1–TP4 all sit at 9 V (connected to BAT+ through intact wires and SW1) and TP5 sits at 0 V (connected to BAT− through intact W3). No measurement at any test point can distinguish this state from fault-free operation. Fault F4 (LAMP1 open) is therefore excluded from v1 to maintain the requirement that every fault be uniquely identifiable. Future versions may add a parallel indicator element to make lamp state observable.

---

## Fault Voltage Table (hand-calculated)

**Method:** For each fault, determine which nodes remain connected to BAT+ (9 V), which remain connected to BAT− (0 V), and which are isolated from both rails (floating). No current flows in any fault case because every fault is an open circuit, so there is no resistive voltage drop in the remaining network. Voltages collapse to either 9 V (connected to BAT+), 0 V (connected to BAT−), or Undefined (connected to neither rail — floating).

| Fault | TP1 | TP2 | TP3 | TP4 | TP5 |
|---|---|---|---|---|---|
| Fault-free | 9 V | 9 V | 9 V | 9 V | 0 V |
| F1 (W1 open) | 9 V | 0 V | 0 V | 0 V | 0 V |
| F2 (SW1 open) | 9 V | 9 V | 0 V | 0 V | 0 V |
| F3 (W2 open) | 9 V | 9 V | 9 V | 0 V | 0 V |

**Node connectivity analysis per fault:**

*F1 (W1 open — TP1 disconnected from TP2):*
- TP1 connects only to BAT+ → 9 V.
- TP2 connects through SW1 → TP3 → W2 → TP4 → LAMP1 → TP5 → W3 → TP6 (BAT−). The entire lower chain is intact and pulls to 0 V.
- No floating nodes. TP2=TP3=TP4=TP5=0 V.

*F2 (SW1 open — TP2 disconnected from TP3):*
- TP1 connects through W1 (intact) to TP2 → both connected to BAT+. TP1=TP2=9 V.
- TP3 connects through W2 → TP4 → LAMP1 → TP5 → W3 → TP6 (BAT−). The lower chain is intact and pulls to 0 V. TP3=TP4=TP5=0 V.
- No floating nodes.

*F3 (W2 open — TP3 disconnected from TP4):*
- TP1 connects through W1 → TP2 → SW1 → TP3, all intact, all connected to BAT+. TP1=TP2=TP3=9 V.
- TP4 connects through LAMP1 → TP5 → W3 → TP6 (BAT−), all intact, pulled to 0 V. TP4=TP5=0 V.
- No floating nodes.

**Observation on floating nodes:** None of the three candidate faults in v1 produce a floating node, because every open break leaves the two resulting sub-chains each connected to one of the two rails. Floating nodes can arise in circuits with more complex topology (branches, multiple paths). The simulation must still handle them correctly for future extensibility.

### Hard fault set

Hard faults put 47 Ω in place of the nominal ~0 Ω of one element.

**Method:** Loop current I = 9 V / (100 + 47) Ω = 61.22 mA. V(TPk) = 9 V minus I times the series resistance between TP1 and TPk. TP1 = 9 V and TP6 = 0 V are the battery terminals.

| Fault | TP1 | TP2 | TP3 | TP4 | TP5 | TP6 |
|---|---|---|---|---|---|---|
| H1 (W1, 47 Ω) | 9.00 V | 6.12 V | 6.12 V | 6.12 V | 0.00 V | 0.00 V |
| H2 (SW1, 47 Ω) | 9.00 V | 9.00 V | 6.12 V | 6.12 V | 0.00 V | 0.00 V |
| H3 (W2, 47 Ω) | 9.00 V | 9.00 V | 9.00 V | 6.12 V | 0.00 V | 0.00 V |
| H4 (W3, 47 Ω) | 9.00 V | 9.00 V | 9.00 V | 9.00 V | 2.88 V | 0.00 V |

In all four Hard faults the lamp reads 6.12 V (TP4 to TP5) and the loop current is 61.22 mA. The drop across the faulty element is 2.88 V. The healthy circuit carries 90.0 mA with 9.00 V across the lamp, and nodes TP1 to TP6 read 9, 9, 9, 9, 0, 0 V.

---

## Fault Distinguishability

**Pairwise distinguishability table** (each cell shows the measurement(s) that differ between the two faults):

| | Fault-free | F1 | F2 | F3 |
|---|---|---|---|---|
| **Fault-free** | — | TP2→TP6: 9 V vs 0 V | TP3→TP6: 9 V vs 0 V | TP4→TP6: 9 V vs 0 V |
| **F1** | | — | TP2→TP6: 0 V vs 9 V | TP2→TP6: 0 V vs 9 V |
| **F2** | | | — | TP3→TP6: 0 V vs 9 V |
| **F3** | | | | — |

**Every pair of states is distinguishable.** No two states share the same reading at any test point.

**Minimum-measurement decision tree (worst case: 3 measurements, well within 5-candle budget):**

```
Measure TP2 → TP6:
  ├── 0 V  → fault is F1 (done, 1 measurement)
  └── 9 V  → Measure TP3 → TP6:
                ├── 0 V  → fault is F2 (done, 2 measurements)
                └── 9 V  → Measure TP4 → TP6:
                              ├── 0 V  → fault is F3 (done, 3 measurements)
                              └── 9 V  → no fault (fault-free — game should not reach here)
```

Maximum measurements needed to identify any fault: **3**. This leaves 2 candles unspent in Challenge Mode, providing slack for exploratory or confirmatory measurements.

**Single-measurement limits:** No single measurement separates all three Easy candidates or all four Hard candidates. The largest number of distinct outcomes for any probe pair is 2.

**Hard two-measurement decision tree:**

```
Measure TP3 → TP6:
  ├── 6.12 V → Measure TP2 → TP6:
  │              ├── 6.12 V → fault is H1
  │              └── 9.00 V → fault is H2
  └── 9.00 V → Measure TP4 → TP6:
                 ├── 6.12 V → fault is H3
                 └── 9.00 V → fault is H4
```

---

## Requirements

### Requirement 1: DC Circuit Model and Simulation Engine

**User Story:** As a game developer, I want a deterministic, documented DC simulation engine, so that all voltage readings are physically correct, reproducible, and independently verifiable.

#### Acceptance Criteria

1. THE Simulation_Engine SHALL model the Circuit as an ideal DC single-loop (series) resistive network of battery, W1, SW1, W2, LAMP1 (100 Ω), and W3, solved with Ohm's law (loop current) and connectivity analysis for open elements.
2. THE Simulation_Engine SHALL represent each Fault as one effect on exactly one element: open, or a resistance in ohms.
3. WHEN a node has no conductive path to either the battery positive terminal or the battery negative terminal after the active Fault is applied, THE Simulation_Engine SHALL classify that node as a Floating_Node and SHALL return an explicit non-numeric simulation state of "Undefined — floating node" for any measurement involving that node. THE Simulation_Engine SHALL NOT return NaN, 0.00, undefined (JavaScript), or Infinity for a Floating_Node measurement.
4. THE Simulation_Engine SHALL expose a pure function `measure(fault: FaultId, red: TestPoint, black: TestPoint): MeasurementResult` where `FaultId` is one of fault-free, F1, F2, F3, H1, H2, H3, H4, and `MeasurementResult` is a discriminated union: either `{ kind: 'voltage'; value: number }` with `value` in the range −9999.99 to +9999.99 rounded to two decimal places, or `{ kind: 'floating' }`.
5. THE Simulation_Engine SHALL be implemented in a module with no imports from the presentation layer, enforcing separation of simulation from rendering.
6. THE Simulation_Engine source file SHALL contain an inline reference table covering all eight states (fault-free, F1, F2, F3, H1, H2, H3, H4), documenting the Circuit topology (node connection table), each fault location with its component/wire identity, and the expected `MeasurementResult` for every combination of fault × (red Test Point, black Test Point) for TP1–TP6.
7. IF a fault identifier or Test Point label supplied to `measure` is not present in the pre-enumerated fault list or topology table, THEN THE Simulation_Engine SHALL throw a typed error and SHALL NOT return a `MeasurementResult`.
8. IF a fault identifier and both Test Point labels are valid, THEN the numeric `value` returned by `measure` SHALL match the hand-calculated reference values in the inline table to within ±0.005 V.
9. THE Simulation_Engine SHALL be scoped to this fixed series topology and SHALL NOT be described as a general circuit solver.
10. THE Simulation_Engine SHALL expose the loop current for each fault, and a solver accepting a list of fault effects so that floating-node classification is testable even though no v1 single fault creates a floating node.

---

### Requirement 2: First Playable Circuit — Topology and Candidate Faults

**User Story:** As a player, I want a well-defined circuit with distinguishable faults, so that every fault can be uniquely identified through voltage measurements.

#### Acceptance Criteria

1. THE Circuit SHALL contain exactly: one 9 V DC battery, one normally-closed switch SW1, one resistive lamp LAMP1 modelled as a 100 Ω resistor, wire segments W1 (TP1–TP2), W2 (TP3–TP4), and W3 (TP5–TP6), forming a single series loop.
2. THE six Test Points SHALL be positioned as follows: TP1 at the battery positive terminal, TP2 at the junction between W1 and SW1, TP3 at the junction between SW1 and W2, TP4 at the junction between W2 and LAMP1, TP5 at the junction between LAMP1 and W3, TP6 at the battery negative terminal (circuit ground, 0 V reference).
3. THE candidate faults SHALL be F1 (W1 open), F2 (SW1 open), and F3 (W2 open) for Easy, and H1 to H4 as defined in the Hard fault set for Hard.
4. THE Fault Voltage Table and the Hard fault set tables SHALL be the hand-calculated reference, and Simulation_Engine readings SHALL match them within ±0.01 V.
5. FOR EACH Difficulty, the complete 36-reading signatures of any two candidates SHALL differ.
6. WHEN the fault-free circuit is simulated, THE Simulation_Engine SHALL return 9.00 V ±0.01 V for TP1 relative to TP6 and 0.00 V ±0.01 V for TP5 relative to TP6.
7. FOR EACH Difficulty, no single probe pair SHALL separate all candidates, and the decision trees in the Fault Distinguishability section SHALL identify every candidate.

---

### Requirement 3: Test Point Probe Placement

**User Story:** As a player, I want to click two test points to position probes, so that I can set up a measurement without accidentally consuming a Candle.

#### Acceptance Criteria

1. WHEN the player clicks a Test Point while no probe is placed, THE Game SHALL place the Red_Probe on that Test Point.
2. WHEN the player clicks a Test Point after the Red_Probe is already placed on a different Test Point, THE Game SHALL place the Black_Probe on that Test Point.
3. WHEN the player clicks the Test Point that already holds the Red_Probe, THE Game SHALL remove the Red_Probe from that Test Point without placing the Black_Probe.
4. WHEN the player clicks any Test Point after both probes are placed, THE Game SHALL move the Red_Probe to the clicked Test Point and clear the Black_Probe, beginning a new probe selection cycle.
5. THE Game SHALL display each Test Point with a distinct visual state at all times: an unoccupied Test Point SHALL show a neutral indicator with the label "TPn", a Test Point holding the Red_Probe SHALL show a red indicator with the label "R", and a Test Point holding the Black_Probe SHALL show a black indicator with the label "B".
6. IF the player clicks a Test Point to place or move a probe, THEN THE Game SHALL NOT trigger a Measurement or decrement the Candle count.

---

### Requirement 4: Measurement Action

**User Story:** As a player, I want to press a "Measure" button to get a voltage reading, so that measurement is a deliberate action I control.

#### Acceptance Criteria

1. WHEN both probes are placed and the player activates the Measure control, THE Game SHALL call `Simulation_Engine.measure` with the active fault identifier and the two Test Point labels and display the result on the multimeter display.
2. WHEN both probes are placed and the player activates the Measure control, THE Game SHALL append a new entry to the Evidence_Log containing the Red_Probe Test Point label, the Black_Probe Test Point label, and the measurement result.
3. IF only one probe or no probe is placed, THEN THE Game SHALL disable the Measure control and SHALL NOT produce a Measurement.
4. WHEN the `MeasurementResult` has `kind: 'voltage'`, THE multimeter display SHALL show the value as a signed decimal number with exactly two decimal places and a "V DC" unit label.
5. WHEN the `MeasurementResult` has `kind: 'floating'`, THE multimeter display SHALL show the text "Undefined — floating node" and SHALL NOT display a numeric voltage value. The Evidence_Log entry for that measurement SHALL record "floating" rather than a numeric reading.
6. IF `Simulation_Engine.measure` throws an error, THEN THE Game SHALL display an error indicator on the multimeter display and SHALL NOT append an entry to the Evidence_Log or decrement the Candle count.
7. WHEN either probe is placed, moved or removed, THE Game SHALL clear the multimeter display to "—" until the player activates the Measure control again, and SHALL NOT call the Simulation_Engine, decrement the Candle count, or change the Evidence_Log, the Diagnosis_Attempt count, the hint level or the Diagnosis selection. This applies when the Candle count is zero, where the Diagnosis controls SHALL remain usable.

---

### Requirement 5: Evidence Log

**User Story:** As a player, I want a persistent log of all my measurements, so that I can review prior readings without retaking them.

#### Acceptance Criteria

1. THE Evidence_Log SHALL persist all Measurement entries for the duration of the current Round without truncation.
2. THE Evidence_Log SHALL display each entry as: sequential measurement number starting at 1, probe pair label (e.g., "TP1 → TP6"), and measurement result — either a voltage to two decimal places with "V DC" or the text "floating".
3. THE Evidence_Log SHALL render entry text at a minimum font size of 12 px and maintain a text-to-background contrast ratio of at least 4.5:1 at every scene illumination level in both Challenge_Mode and Learning_Mode.
4. WHEN a new Measurement is added, THE Evidence_Log SHALL scroll to show the most recent entry.
5. IF the current Round has no Measurement entries, THEN THE Evidence_Log SHALL display a placeholder message indicating no measurements have been recorded.
6. WHEN a new Round begins, THE Evidence_Log SHALL clear all entries from the previous Round.

---

### Requirement 6: Challenge Mode — Candle Budget

**User Story:** As a player seeking tension, I want a candle budget that limits my measurements, so that each probe placement feels consequential.

#### Acceptance Criteria

1. WHEN Challenge_Mode begins, THE Game SHALL initialize the Candle count to exactly five.
2. WHEN a Measurement is successfully recorded in Challenge_Mode, THE Game SHALL decrement the Candle count by exactly one.
3. WHEN the Candle count decrements, THE Game SHALL update the visible candle indicator to reflect the new count.
4. WHEN the Candle count decrements, THE Game SHALL increase the darkness overlay applied to the surrounding scene background (not to the circuit panel, meter, Evidence_Log, or controls) by one step. The overlay opacity for the scene background SHALL follow: Candle count 5 → 0%, 4 → 20%, 3 → 40%, 2 → 60%, 1 → 80%, 0 → 100%.
5. WHILE the Candle count is greater than zero, THE Game SHALL keep the Measure control enabled (subject to probe placement rules in Requirement 3).
6. IF the Candle count is zero AND the player activates the Measure control, THEN THE Game SHALL reject the action without decrementing the Candle count and display a message indicating that no measurements remain.
7. WHEN the Candle count reaches zero, THE Game SHALL disable the Measure control.
8. WHEN the Candle count reaches zero, THE Game SHALL keep the circuit diagram, multimeter display, Test Points, Evidence_Log, Diagnosis selector, and submit control fully visible and readable, unaffected by the scene darkness overlay.
9. IF an action other than a completed Measurement or an incorrect Diagnosis occurs in Challenge_Mode, THEN THE Game SHALL NOT decrement the Candle count.
10. WHEN an incorrect Diagnosis is submitted in Challenge_Mode, THE Game SHALL decrement the Candle count by one (not below zero) and update the candle indicator and darkness overlay as in criterion 4.
11. THE Game SHALL allow at most 2 Diagnosis_Attempts per Challenge Round (see Requirement 10).
12. THE Game SHALL NOT refill Candles when Retry is activated in Challenge_Mode. This supersedes the earlier rule that Retry starts a fresh attempt with the full candle budget and cleared evidence.
13. THE Game SHALL show, while a Challenge Round is in progress, a visible candle display of five candle icons (lit or extinguished) with the text 'N of 5 candles left' and an accessible status label 'Candles remaining: N of 5'.
14. THE Game SHALL explain the Challenge limits in plain language on the splash screen when Challenge_Mode is selected and on the playing screen: five candles, one burned per Measurement, one burned per wrong Diagnosis, probe movement is free, two Diagnosis_Attempts, a wrong Diagnosis allows only Try again on the same Scenario until the Round ends, Retry does not refill Candles, Diagnosis allowed at zero Candles, no hints, and the Fault explained when the Round ends.
15. THE darkness overlay SHALL be a child of the scene background layer and the UI panel SHALL be its sibling, the overlay SHALL have pointer-events disabled, and the overlay SHALL be fully clear on the splash and success screens and in Learning_Mode.

---

### Requirement 7: Learning Mode — Unlimited Measurements and Hints

**User Story:** As a player who wants to learn circuit analysis, I want unlimited measurements and optional reasoning hints, so that I can develop diagnostic skill without penalty.

#### Acceptance Criteria

1. WHEN Learning_Mode is active, THE Game SHALL allow an unlimited number of Measurements without decrementing any Candle count.
2. WHEN Learning_Mode is active, THE Game SHALL maintain steady scene illumination throughout the Round regardless of Measurement count.
3. WHILE Learning_Mode is active, THE Game SHALL display a Hint control and suppress the Candle count indicator.
4. WHEN the Hint control is activated, THE Game SHALL advance the hint level by one (maximum 3) and show the hint for that level. Hints are not available in Challenge_Mode.
5. THE level 1 hint SHALL describe a measurement strategy based on circuit behaviour for the Scenario's Difficulty (open break: nodes above read 9 V, nodes below read 0 V; degraded joint: part of the supply is dropped across it) without naming the Fault. THE Game SHALL show the level 1 hint even with an empty Evidence_Log. WHEN the hint level is 2 or 3 and the Evidence_Log is empty, THE Game SHALL show the level 1 hint plus a prompt to take a Measurement.
6. WHILE the Evidence_Log is not empty, THE level 2 hint SHALL interpret the latest reading, state how many candidates remain consistent with the recorded readings (each candidate re-simulated through the Simulation_Engine), and name only candidates the readings rule out. The true Fault SHALL NOT appear in that list.
7. WHILE the Evidence_Log is not empty, THE level 3 hint SHALL suggest the next probe pair, chosen by the Simulation_Engine to split the remaining candidates as evenly as possible; if exactly one candidate remains, THE level 3 hint SHALL state that the readings now match only that candidate.
8. THE Game SHALL derive hints only from the simulation and the Evidence_Log, never from stored answers.
9. THE Game SHALL explain Learning_Mode in plain language on the splash screen when Learning_Mode is selected and on the playing screen: unlimited Measurements, steady lighting, no Candles, progressive Hints, grounded wrong-Diagnosis feedback with Retry, and Show_Explanation.

---

### Requirement 8: Diagnosis Submission

**User Story:** As a player, I want to submit my diagnosis of the faulty component, so that the game can evaluate whether I found the fault.

#### Acceptance Criteria

1. THE Game SHALL present a Diagnosis selector listing the Scenario's candidate faults (three for Easy, four for Hard) with these labels: F1 "Open wire between battery (+) and switch (TP1-TP2)"; F2 "Open switch SW1 (TP2-TP3)"; F3 "Open wire between switch and lamp (TP3-TP4)"; H1 "High-resistance wire W1 (TP1-TP2)"; H2 "High-resistance switch SW1 contacts (TP2-TP3)"; H3 "High-resistance wire W2 (TP3-TP4)"; H4 "High-resistance return wire W3 (TP5-TP6)".
2. WHEN the player selects a fault from the Diagnosis selector and activates the submit control, THE Game SHALL compare the selected fault identifier to the active fault identifier.
3. WHEN the submitted Diagnosis matches the Fault of the current Scenario, THE Game SHALL trigger the success path defined in Requirement 9.
4. WHEN the submitted Diagnosis does not match the Fault of the current Scenario, THE Game SHALL trigger the failure path defined in Requirement 10.
5. IF the Candle count is zero in Challenge_Mode, THEN THE Game SHALL keep the Diagnosis selector and submit control enabled.
6. THE Game SHALL keep the submit control in a disabled state until the player has explicitly selected a fault from the Diagnosis selector.

---

### Requirement 9: Correct Diagnosis — Success Path

**User Story:** As a player who correctly diagnoses the fault, I want a satisfying resolution animation, so that success feels rewarding and conclusive.

#### Acceptance Criteria

1. WHEN a correct Diagnosis is submitted, THE Game SHALL play the Lighthouse_Animation, completing the full beam-sweep sequence within 5 seconds.
2. WHEN a correct Diagnosis is submitted, THE Game SHALL display a success message that includes the human-readable name of the fault that was repaired; THE Game SHALL keep that message visible until the player activates "New challenge".
3. WHEN a correct Diagnosis is submitted, THE Game SHALL start the electrical-startup success audio cue simultaneously with the first frame of the Lighthouse_Animation.
4. THE Game SHALL present a "New challenge" control that starts a new Round per Requirement 11.
5. WHILE the success screen is displayed, THE Game SHALL NOT display which measurements the player did not need.
6. WHEN a correct Diagnosis is submitted, THE Game SHALL move the circuit to the Restored_Circuit by evaluating the Simulation_Engine with no fault.
7. THE success screen SHALL show, from the Simulation_Engine only: the lamp voltage (TP4 to TP5) before and after repair, the loop current before and after repair, and the TP1 to TP5 voltages relative to TP6 in the Restored_Circuit (lamp 9.00 V, 90.0 mA healthy).
8. THE success screen SHALL show an explanation of the repaired Fault computed from the Simulation_Engine.

---

### Requirement 10: Incorrect Diagnosis: Feedback, Retry, and Round End

**User Story:** As a player who submits an incorrect diagnosis, I want feedback that keeps my evidence and my scenario so I can keep reasoning without the fault changing.

#### Acceptance Criteria

1. WHEN an incorrect Diagnosis is submitted and the Round continues, THE Game SHALL show a failure message without naming the correct Fault and keep the same Scenario, Fault, Evidence_Log, probe placement and Candle count.
2. WHEN an incorrect Diagnosis is submitted, THE Game SHALL play the incorrect-diagnosis audio cue.
3. WHEN an incorrect Diagnosis is submitted and the Round continues, THE Game SHALL show an enabled Retry control (labelled 'Try again' in Challenge_Mode); in Learning_Mode THE Game SHALL also show New_Challenge and Show_Explanation controls.
4. WHEN Retry is activated, THE Game SHALL return to play with the same Scenario, Fault, Evidence_Log, probes, Candle count, attempt count and hint level, with the Diagnosis selection cleared and no random selection performed.
5. WHEN New_Challenge is activated, THE Game SHALL start a new Round per Requirement 11.
6. WHEN an incorrect Diagnosis is submitted in Learning_Mode, THE Game SHALL preserve Measurements; show the first logged Measurement whose simulated reading under the chosen Diagnosis differs from the recorded reading, quoting both readings; if no logged Measurement differs, say that the evidence does not yet rule the choice out and suggest a separating Measurement; and advance the hint level by one (maximum 3) and show that hint.
7. WHEN Show_Explanation is activated in Learning_Mode, THE Game SHALL end the Round, reveal the Fault, and show an explanation computed from the Simulation_Engine (element, effect, loop current, lamp reading, reading across the faulty element), offering only New_Challenge.
8. WHEN an incorrect Diagnosis is submitted in Challenge_Mode, THE Game SHALL count one Diagnosis_Attempt and extinguish one Candle, and the feedback SHALL state the attempts remaining without evidence-grounded hints or the Fault.
9. THE Game SHALL allow at most 2 Diagnosis_Attempts per Challenge Round. WHEN the second incorrect Diagnosis is submitted, THE Game SHALL end the Round, disable Retry, reveal the Fault with the Simulation_Engine-computed explanation, and offer New_Challenge.
10. IF the Candle count is zero and attempts remain, THEN THE Game SHALL accept a Diagnosis and count an incorrect one as an attempt.
11. WHILE a Challenge Round continues after the first incorrect Diagnosis, THE Game SHALL offer only the 'Try again' control, SHALL NOT show New_Challenge or Show_Explanation, and SHALL ignore New_Challenge and Show_Explanation events, so that both Diagnosis_Attempts are used on the same Scenario.
12. WHEN 'Try again' is activated in Challenge_Mode, THE Game SHALL keep the same Scenario, Fault, Evidence_Log, probe placement, remaining Candles (after the wrong-Diagnosis penalty) and attempt count.
13. WHEN a correct Diagnosis is submitted on either Diagnosis_Attempt, THE Game SHALL show the repair as specified in Requirement 9.

---

### Requirement 11: New Round Initialization

**User Story:** As a player starting a new round, I want the game to set up a fresh circuit with a scenario at my chosen difficulty, so that replay has variety.

#### Acceptance Criteria

1. WHEN a Round begins by "Enter the workshop" or New_Challenge, THE Game SHALL choose a Scenario uniformly at random from the Scenario_Library entries of the selected Difficulty.
2. WHEN New_Challenge begins a Round and the selected Difficulty has more than one Scenario, THE Game SHALL exclude the Scenario of the immediately preceding Round.
3. THE Game SHALL implement Scenario selection as a pure function that accepts an injectable random source so that tests are deterministic.
4. WHEN a Round begins, THE Game SHALL clear the Evidence_Log, probes, hint level, hint text, attempt count and Diagnosis selection.
5. WHEN a Round begins in Challenge_Mode, THE Game SHALL reset Candles to five and the darkness overlay to 0%; in Learning_Mode no Candle count or overlay applies.
6. WHILE a Round is in progress, THE Game SHALL show only the Scenario symptom and SHALL NOT disclose the Fault or title through any channel.
7. THE Simulation_Engine SHALL evaluate every Measurement against the Fault of the Round's Scenario.
8. THE Game SHALL treat Difficulty and mode as independent; all four combinations are valid.

---

### Requirement 12: Visual Design and Accessibility

**User Story:** As a player, I want an atmospheric, readable interface, so that the horror theme enhances rather than hinders gameplay.

#### Acceptance Criteria

1. THE Game SHALL render all primary controls — Test Points, Measure button, Diagnosis selector, Candle indicator, and Evidence_Log — using SVG and CSS without converting the layout into a single background image with non-interactive overlay elements.
2. THE Game SHALL maintain a minimum contrast ratio of 4.5:1 (WCAG AA) for all text and control labels at every scene illumination level (including the darkest state at zero candles) in Challenge_Mode and in Learning_Mode.
3. THE Game SHALL use a color palette restricted to warm wood tones (HSL hue 20–40, saturation 20–60%, lightness 20–55%), cold blue shadows (HSL hue 200–240, saturation 10–40%, lightness 10–35%), and amber candlelight (HSL hue 30–50, saturation 60–100%, lightness 40–65%), with no background color exceeding 65% HSL lightness.
4. THE Game SHALL apply CSS transitions for scene illumination-level changes with a maximum duration of 1.5 seconds per transition step, unless reduced-motion is enabled.
5. WHERE reduced-motion is enabled (via the in-game toggle or the OS `prefers-reduced-motion` media query), THE Game SHALL replace all CSS transitions and animations with instant state changes.
6. THE Game SHALL mark all interactive SVG elements with appropriate ARIA roles and labels so that a screen reader can identify each Test Point and control by name.
7. THE Game SHALL be responsive, rendering without a horizontal scrollbar, without overlapping controls, and with all interactive controls fully visible and reachable at viewport widths from 375 px to 1440 px.
8. THE Game SHALL identify any SVG/CSS artwork that is a temporary placeholder with a visible "(placeholder)" label of at least 12 px font size positioned within the bounds of that asset.

---

### Requirement 13: Audio System

**User Story:** As a player, I want atmospheric audio that enhances immersion without being inaccessible, so that sound contributes to the horror tone without causing discomfort.

#### Acceptance Criteria

1. THE Game SHALL NOT start any audio playback before the player clicks the "Enter the workshop" button.
2. WHEN the player clicks "Enter the workshop", THE Game SHALL begin ambient background audio (quiet wind and occasional creaking) at no more than 40% of the maximum output gain, produced via Web Audio API synthesis or properly licensed audio files.
3. WHEN a Measurement is taken, THE Game SHALL play a probe-click and meter-beep audio cue with a combined duration no longer than 1.5 seconds.
4. WHEN a Candle is extinguished in Challenge_Mode, THE Game SHALL play a candle-extinguishing audio cue.
5. WHEN the Candle count reaches one in Challenge_Mode, THE Game SHALL increase the ambient audio gain by 15 percentage points above its current level.
6. WHEN a correct Diagnosis is submitted, THE Game SHALL play an electrical-startup audio cue followed by a calm atmospheric-release sound.
7. WHEN an incorrect Diagnosis is submitted, THE Game SHALL play a brief discordant feedback tone.
8. THE Game SHALL NOT play any audio at a gain level more than 2× the gain level of the preceding 500 milliseconds.
9. WHEN the browser page becomes hidden (Page Visibility API `visibilitychange` event), THE Game SHALL suspend all audio playback including any in-progress cue; WHEN the page becomes visible again, THE Game SHALL resume background audio if it was playing before suspension but SHALL NOT replay interrupted cues.

---

### Requirement 14: Audio and Accessibility Controls

**User Story:** As a player with audio sensitivities or motion sensitivities, I want controls to adjust or disable audio and motion effects, so that I can enjoy the game comfortably.

#### Acceptance Criteria

1. THE Game SHALL display a control panel, visible at all times during gameplay regardless of game state, containing: a mute toggle, a volume slider (range 0–100), a reduced-scare toggle, and a reduced-motion toggle.
2. WHEN the mute toggle is activated, THE Game SHALL silence all audio output immediately without stopping the audio graph, allowing unmute to resume instantly.
3. WHEN the volume slider is adjusted, THE Game SHALL apply the new volume level to all audio output within 50 ms.
4. WHEN the reduced-scare toggle is enabled, THE Game SHALL suppress sudden environmental audio cues.
5. WHEN the reduced-scare toggle is enabled, THE Game SHALL reduce supernatural visual movement to static decorative elements.
6. WHERE reduced-motion is enabled (via the in-game toggle or the OS `prefers-reduced-motion` media query), THE Game SHALL apply the motion rules stated in Requirement 12 criterion 5.
7. WHEN the game saves mute state, volume level, reduced-scare state, or reduced-motion state, THE Game SHALL write to localStorage such that reloading the page restores each setting to its saved value.
8. IF localStorage is unavailable or the write operation fails, THEN THE Game SHALL continue operating with the current in-session settings and SHALL display a non-blocking message indicating that settings will not persist across sessions.

---

### Requirement 15: Static Deployment and Repository

**User Story:** As a hackathon judge, I want a publicly deployed static app and a complete open-source repository, so that I can evaluate the submission without a local build.

#### Acceptance Criteria

1. THE Game SHALL be buildable as a static site using `npm run build` in the repository root with TypeScript and Vite, producing a deployable artifact in the `dist/` directory.
2. THE Game SHALL be deployed to a publicly accessible HTTPS URL with no login or paywall required.
3. THE Repository SHALL contain an open-source license file named `LICENSE` in the root directory.
4. THE Repository SHALL track the `.kiro` directory in Git, with `.kiro` absent from all `.gitignore` files in the repository.
5. THE Repository SHALL include a `README.md` containing: a project description, build instructions, the deployed URL as a working hyperlink, a demo video link, and license information.
6. THE Repository SHALL contain no API keys, authentication secrets, or packages that issue network requests to an AI inference service in any committed file.

---

### Requirement 16: Scenario Library and Difficulty

**User Story:** As a player, I want varied cases at a chosen difficulty, so that replays differ.

#### Acceptance Criteria

1. THE Scenario_Library SHALL be local typed data with no network access.
2. THE Scenario_Library SHALL give each Scenario a unique id, difficulty, title, symptom, one Fault, and candidates that include the Fault.
3. THE Scenario_Library SHALL contain exactly three Easy Scenarios, one each for F1, F2 and F3, with candidates F1 to F3.
4. THE Scenario_Library SHALL contain four Hard Scenarios, one each for H1 to H4, with candidates H1 to H4.
5. THE splash screen SHALL let the player choose Difficulty separately from mode.
6. FOR EVERY Scenario, the complete signatures of its candidates SHALL be pairwise distinct.
7. THE Scenario_Library SHALL store no voltages; every reading SHALL come from the Simulation_Engine.
8. THE Game SHALL provide a function that returns only the Scenarios of a given Difficulty, and tests SHALL cover that function.

---

### Requirement 17: Compact Workshop Layout and Dialog Panels

**User Story:** As a player on a laptop or desktop screen, I want the whole workshop visible without page scrolling, so that I can read the circuit, meter, diagnosis choices, candles and attempts together.

#### Acceptance Criteria

1. WHEN the viewport is at least 1280 px wide and at least 640 px tall at normal browser zoom (including 1366x768 and 1920x1080 screens), THE Game SHALL show the circuit diagram, multimeter, Measure control, diagnosis options and Submit control, candle display (Challenge_Mode) and attempts-left text together without page scrolling, on the playing screen.
2. THE Game SHALL NOT achieve criterion 1 by setting text below 14 px (0.875 rem), by clipping controls, or by hiding overflow on the page; WHEN the viewport is smaller or the browser zoom is increased, THE Game SHALL let the page scroll so every control stays reachable.
3. THE Game SHALL move the Evidence_Log, mode rules, Learning hints and detailed explanations into dialogs opened by clearly labelled buttons in a top bar: "Evidence (N)" showing the current number of Measurements, "Rules", "Hints" (Learning_Mode only), and "Explanation" (after a Round ends).
4. THE Game SHALL implement each dialog as a modal dialog with a labelled title, a visible "Close" button, closing on the Escape key, focus moved into the dialog on open, focus kept inside the dialog while open, focus returned to the opening button on close, and internal scrolling when the content is taller than the dialog.
5. WHILE a dialog is open and the game state updates, THE Game SHALL keep the dialog open, refresh its content from the current state, preserve its scroll position and keyboard focus where the focused control still exists, and SHALL close it only if its content is no longer available.
6. THE Game SHALL keep the Evidence_Log content, the current hint text and level, the mode rules and the explanation consistent with the game state whenever their dialogs are reopened.
7. THE Game SHALL show feedback after an incorrect Diagnosis as a compact summary with the key message, attempts or Candles consequence and the permitted actions, with the evidence-grounded detail and the Learning hint inside an expandable details control.
8. THE Game SHALL show the repair summary as a compact before-and-after line for lamp voltage and loop current, with the restored node voltages inside an expandable details control; the full explanation SHALL open in the Explanation dialog.
9. THE splash screen SHALL fit one viewport at the same sizes, show a one-line summary of the selected mode, and provide a "Rules" button that opens the rules dialog.
10. THE layout change SHALL NOT alter the two-attempt Challenge rule, Learning retries, Candle accounting, Scenario selection, electrical calculations, or the cleared-meter behaviour when probes move.
