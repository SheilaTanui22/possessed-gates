# Requirements Document

## Introduction

This feature polishes the Haunted Bench workshop screen (the `playing` screen and its shared header). It rebalances the vertical layout, simplifies the header, adds state-dependent probe instructions, keeps test-point labels visible alongside probe markers, clarifies the multimeter, and turns diagnosis options into fully clickable cards. The amber/charcoal theme is kept. Electrical calculations, candle rules, the two-attempt rule, Learning hints, dialogs, and meter clearing are unchanged. The feature also fixes layout tests that silently skip expected screens.

Current behavior that this feature must match (from `src/state/transitions.ts`):
- The first click on a test point sets the red probe.
- With red set and black empty, clicking a different test point sets the black probe. Clicking the red test point again clears both probes.
- With both probes set, clicking any test point sets it as the red probe and clears the black probe.
- Any probe click sets the meter display to blank.

## Glossary

- **Workshop_UI**: The rendered Haunted Bench interface, including the header, the playing screen, and the shared shell in `src/render/app.ts`.
- **Header**: The top bar of the Workshop_UI shown on all round screens.
- **Mode_Badge**: A compact badge in the Header showing the current mode (Challenge or Learning).
- **Difficulty_Badge**: A compact badge in the Header showing the current difficulty (Easy or Hard).
- **Candle_Indicator**: The Header element showing remaining candles in Challenge mode.
- **Evidence_Button**: The Header button that opens the Evidence dialog.
- **Rules_Button**: The Header button that opens the Rules dialog.
- **Circuit_Panel**: The panel rendering the circuit SVG with test points TP1 to TP6. The SVG has a minimum rendered width (Circuit_Min_Width) below which the Circuit_Panel scrolls horizontally inside its own panel.
- **Circuit_Min_Width**: The minimum rendered width of the circuit SVG, defined in the stylesheet, at which every Test_Point label renders at least 14 CSS px tall.
- **Test_Point**: One of TP1, TP2, TP3, TP4, TP5, or TP6 in the Circuit_Panel.
- **Probe_Marker**: A letter marker, "R" for the red probe or "B" for the black probe, drawn alongside a Test_Point label.
- **Probe_Instruction**: A visible text line that tells the player the next probe action.
- **Multimeter_Panel**: The panel with the meter display, probe status, and Measure button.
- **Measure_Button**: The button that records a voltage measurement.
- **Measure_Help**: A visible text line in the Multimeter_Panel, rendered only while a probe test point is missing, that states which probe test point is needed. The zero-candle prompt is not Measure_Help; it appears only in the Probe_Instruction.
- **Diagnosis_Panel**: The panel where the player selects a fault and submits a diagnosis.
- **Diagnosis_Card**: A selectable card for one diagnosis option in the Diagnosis_Panel.
- **Component_Name**: The concise name of the component in a Diagnosis_Card (for example "Wire W1").
- **Test_Point_Pair**: The two Test_Points that bound the component in a Diagnosis_Card (for example "TP1\u2013TP2").
- **Attempts_Counter**: The text "Diagnosis attempts left: N" shown in Challenge mode.
- **Layout_Test_Suite**: The tests in `src/render/__tests__/layoutGuards.test.ts` and related render tests that build screens from game states.
- **Desktop_Viewport**: A viewport at least 1024 px wide and 700 px tall at 100% browser zoom.
- **Compact_Viewport**: A viewport narrower than 1024 px, or a Desktop_Viewport width at 200% browser zoom.

## Requirements

### Requirement 1: Balanced Vertical Layout

**User Story:** As a player, I want the workshop screen laid out evenly with a larger circuit, so that I can read the circuit and still see every control without scrolling on a desktop.

#### Acceptance Criteria

1. WHILE the viewport is a Desktop_Viewport and the screen is `playing`, THE Workshop_UI SHALL display the Header, Circuit_Panel, Multimeter_Panel, and Diagnosis_Panel fully within the viewport, so that the document scroll height is no greater than the viewport height (vertical page scroll distance of 0 px).
2. THE Workshop_UI SHALL render the Circuit_Panel SVG with a viewBox of 800 units wide and at least 240 units high.
3. THE Workshop_UI SHALL size each panel to its content height, with no `flex-grow` greater than 0 and no fixed `height` declared on any panel.
4. THE Workshop_UI SHALL separate every pair of adjacent panels by the same gap, defined once as a single CSS custom property and referenced by all panel-spacing rules.
5. WHILE the viewport is a Compact_Viewport, THE Workshop_UI SHALL stack the panels in a single column, in the order Header, Circuit_Panel, Multimeter_Panel, Diagnosis_Panel, and allow vertical page scrolling.
6. THE Workshop_UI SHALL declare no `overflow: hidden` on any panel or on the page body, so that all panel content is visible or reachable by scrolling.
7. IF the viewport is a Desktop_Viewport and the combined panel content is taller than the viewport, THEN THE Workshop_UI SHALL allow vertical page scrolling and keep all content visible, without clipping any panel.

### Requirement 2: Simplified Header

**User Story:** As a player, I want a short header with only the essentials, so that I can focus on the circuit.

#### Acceptance Criteria

1. THE Header SHALL contain the project title "Haunted Bench", the Mode_Badge, the Difficulty_Badge, the Evidence_Button, and the Rules_Button on every round screen.
2. WHILE the mode is Challenge, THE Header SHALL contain the Candle_Indicator showing the current candle count.
3. WHILE the mode is Learning, THE Header SHALL omit the Candle_Indicator and the Learning status note that is currently shown in the Header.
4. THE Header SHALL omit the Attempts_Counter.
5. WHILE the mode is Challenge, THE Diagnosis_Panel SHALL display the Attempts_Counter as "Diagnosis attempts left: N", where N is 2, 1, or 0 and equals the number of diagnosis attempts the player has remaining.
6. THE Header SHALL render the project title in the existing monospace title style.
7. THE Mode_Badge and the Difficulty_Badge SHALL each render as a separate compact badge element, the Mode_Badge showing exactly "Challenge" or "Learning" and the Difficulty_Badge showing exactly "Easy" or "Hard".
8. WHERE additional dialog buttons are available for the current state (for example the Learning hint button), THE Header SHALL continue to show those buttons after the Evidence_Button and the Rules_Button.
9. WHILE the viewport is a Desktop_Viewport, THE Header SHALL render on a single row with a target minimum height of 64 px, and THE Header SHALL be allowed to wrap and grow, with no fixed `height`, no `max-height`, and no overflow clipping, so that no Header control is clipped.
10. WHILE the viewport is a Compact_Viewport, THE Header SHALL wrap its elements onto additional rows, growing in height, so that every Header element remains visible without horizontal page scrolling.

### Requirement 3: State-Dependent Probe Instructions

**User Story:** As a new player, I want on-screen instructions that tell me what to do with the probes, so that I can take a measurement without reading the rules first.

#### Acceptance Criteria

1. WHILE no red probe is placed and NOT (the mode is Challenge and the candle count is 0), THE Workshop_UI SHALL display the Probe_Instruction "Select a test point for the red probe."
2. WHILE the red probe is placed, the black probe is not placed, and NOT (the mode is Challenge and the candle count is 0), THE Workshop_UI SHALL display the Probe_Instruction "Select a different point for the black probe."
3. WHILE both probes are placed and NOT (the mode is Challenge and the candle count is 0), THE Workshop_UI SHALL display the Probe_Instruction "Press Measure to record the voltage."
4. THE Workshop_UI SHALL display exactly one Probe_Instruction at a time, in a single region with `role="status"` so that assistive technology announces each change.
5. WHEN the player clicks a Test_Point, THE Workshop_UI SHALL update the Probe_Instruction, within the same render, to the text matching the resulting probe state.
6. WHILE the mode is Challenge and the candle count is 0, THE Workshop_UI SHALL replace the Probe_Instruction with the text "No candles left. Use your evidence and submit a diagnosis.", regardless of probe placement, and SHALL display that text exactly once on the `playing` screen, in the Probe_Instruction only.
7. THE Workshop_UI SHALL display the Probe_Instruction in a sans-serif font at a computed size of at least 14 px.
8. WHEN the player clicks a Test_Point, THE Workshop_UI SHALL apply the probe placement rules listed in the Introduction without change.

### Requirement 4: Test-Point Labels With Probe Markers

**User Story:** As a player, I want to see which test point each probe is on without losing the test point names, so that I can reason about the circuit.

#### Acceptance Criteria

1. THE Circuit_Panel SHALL display the labels TP1, TP2, TP3, TP4, TP5, and TP6 at all times, regardless of probe placement.
2. WHEN the red probe is placed on a Test_Point, THE Circuit_Panel SHALL display an "R" Probe_Marker adjacent to that Test_Point's label, without removing or overlapping the label text.
3. WHEN the black probe is placed on a Test_Point, THE Circuit_Panel SHALL display a "B" Probe_Marker adjacent to that Test_Point's label, without removing or overlapping the label text.
4. WHEN a probe is removed from a Test_Point or moved to another Test_Point, THE Circuit_Panel SHALL remove that probe's Probe_Marker from the original Test_Point, so that at most one "R" marker and one "B" marker are displayed at any time.
5. THE Circuit_Panel SHALL render the "R" and "B" Probe_Markers with different fill colors, and for each marker the fill color or the outline (stroke) color SHALL have a contrast ratio of at least 3:1 against the Circuit_Panel background, so that color is not the only cue. THE Circuit_Panel SHALL render the black-probe marker and the black probe's Test_Point dot with a dark fill, a contrasting amber outline, and a clear "B" letter label, and SHALL render the letter of each Probe_Marker with a contrast ratio of at least 4.5:1 against that marker's fill color.
6. THE Circuit_Panel SHALL render every Test_Point label ("TP1" to "TP6") at a computed size of at least 14 CSS px at the smallest supported viewport width of 320 CSS px, where computed size is the SVG font size in viewBox units multiplied by the rendered SVG scale (rendered width divided by 800). THE Circuit_Panel SHALL render all other SVG text (component labels, "BAT+", "GND", and Probe_Marker letters) at a font size of at least 14 SVG units and at a computed size of at least 12 CSS px.
7. WHEN the player clicks a Test_Point, or presses the Enter key or the Space key while a Test_Point has keyboard focus, THE Circuit_Panel SHALL treat the action as a probe click on that Test_Point.
8. THE Circuit_Panel SHALL set the `aria-label` of each Test_Point to include the Test_Point name, and SHALL append the probe color ("red" or "black") when that probe is placed on the Test_Point.
9. THE Circuit_Panel SHALL keep the "BAT+" annotation on TP1 and the "GND" annotation on TP6 visible at all times, regardless of probe placement.
10. WHILE the viewport is narrower than the Circuit_Min_Width, THE Circuit_Panel SHALL scroll horizontally inside its own panel, with no page-level horizontal scroll, and THE Circuit_Panel SHALL keep every Test_Point hit area at least 44 by 44 CSS px after SVG scaling.

### Requirement 5: Multimeter Clarity

**User Story:** As a player, I want the meter to say what it measures and why I can't press Measure, so that I am never unsure what to do next.

#### Acceptance Criteria

1. THE Multimeter_Panel SHALL display the label "DC voltage" at all times on the `playing` screen.
2. WHILE no red probe is placed and the mode is Learning or the candle count is at least 1, THE Multimeter_Panel SHALL disable the Measure_Button and display Measure_Help stating that a red probe test point is needed.
3. WHILE the red probe is placed, the black probe is not placed, and the mode is Learning or the candle count is at least 1, THE Multimeter_Panel SHALL disable the Measure_Button and display Measure_Help stating that a black probe test point is needed.
4. WHILE both probes are placed and the mode is Learning or the candle count is at least 1, THE Multimeter_Panel SHALL enable the Measure_Button and omit the Measure_Help.
5. WHILE the mode is Challenge and the candle count is 0, THE Multimeter_Panel SHALL disable the Measure_Button and SHALL NOT display Measure_Help, regardless of probe placement, because the zero-candle prompt is shown only in the Probe_Instruction (Requirement 3, criterion 6).
6. THE Multimeter_Panel SHALL render the Measure_Help element with `role="status"` only while Measure_Help is displayed, THE Measure_Button SHALL reference that element with `aria-describedby` only while the element exists, and WHEN no Measure_Help is rendered (including the zero-candle case and when the Measure_Button is enabled), THE Measure_Button SHALL have no `aria-describedby` attribute.
7. THE Multimeter_Panel SHALL keep the existing display texts for voltage, floating, and error readings, and SHALL keep the existing voltage formatting.
8. WHEN the player clicks a Test_Point that changes either probe, THE Multimeter_Panel SHALL replace the current reading with the blank reading.
9. THE Multimeter_Panel SHALL render the meter reading and probe status in a monospace font stack.
10. IF the player activates the Measure_Button while it is disabled, THEN THE Workshop_UI SHALL ignore the activation, leaving the candle count, the Evidence entries, and the meter reading unchanged.

### Requirement 6: Diagnosis Cards

**User Story:** As a player, I want large clickable diagnosis cards with short names, so that I can pick a fault quickly and see what I picked.

#### Acceptance Criteria

1. THE Diagnosis_Panel SHALL render each candidate fault as a Diagnosis_Card whose entire area, including padding and border, selects that fault when clicked.
2. THE Diagnosis_Card SHALL show the Component_Name on its first line and the Test_Point_Pair on a separate line beneath the Component_Name.
3. THE Diagnosis_Card SHALL use a Component_Name of 1 to 24 characters.
4. THE Diagnosis_Card SHALL be implemented with a native radio input inside a label, so that arrow-key navigation and screen reader group semantics are kept.
5. WHEN the pointer hovers over a Diagnosis_Card, THE Diagnosis_Card SHALL change its border color or background color from the default style.
6. WHEN a Diagnosis_Card's radio input has keyboard focus, THE Diagnosis_Card SHALL display a visible focus outline of at least 2 px.
7. WHILE a Diagnosis_Card is selected, THE Diagnosis_Card SHALL display a selected style that differs from the default style by border color, background color, and a check mark glyph, and no other Diagnosis_Card SHALL display the selected style.
8. WHEN the player selects a Diagnosis_Card by mouse click or keyboard, THE Workshop_UI SHALL dispatch `DIAGNOSIS_SELECTED` exactly once with the fault identifier of that card.
9. WHILE no Diagnosis_Card is selected, THE Diagnosis_Panel SHALL keep the Submit Diagnosis button disabled.
10. THE Diagnosis_Panel SHALL render the Diagnosis_Cards in the sans-serif font stack at a size of at least 14 px.
11. THE Diagnosis_Panel SHALL list the same candidate faults, in the same order, as the current scenario defines.
12. THE Workshop_UI SHALL omit the `role="listbox"` attribute from the diagnosis fieldset, because the radio group already provides the semantics.
13. IF a Component_Name or Test_Point_Pair is not defined for a candidate fault, THEN THE Diagnosis_Panel SHALL render that card with the existing fault label as its only text and SHALL keep the card selectable.
14. THE Workshop_UI SHALL retain the existing fault-label text, unchanged, on the Evidence, Failure, Success, and Ended screens.

### Requirement 7: Typography and Theme

**User Story:** As a player, I want readable instructions and options within the existing amber and charcoal look, so that the game keeps its character.

#### Acceptance Criteria

1. THE Workshop_UI SHALL keep every color value of the existing amber and charcoal palette defined in the stylesheets unchanged, and SHALL add no new hue outside that palette to the Header, Circuit_Panel, Multimeter_Panel, or Diagnosis_Panel.
2. THE Workshop_UI SHALL render Probe_Instructions, Measure_Help, Diagnosis_Cards, and panel headings in a sans-serif font stack.
3. THE Workshop_UI SHALL render the project title, meter reading, and probe status in a monospace font stack.
4. THE Workshop_UI SHALL render all Probe_Instruction, Measure_Help, and Diagnosis_Card text with a contrast ratio of at least 4.5:1 against its background color, in every state of the element (default, hover, focus, selected, and disabled).
5. THE Workshop_UI SHALL define the sans-serif font stack once, as a single CSS custom property, and SHALL reference that custom property from every rule that sets a sans-serif font family, with no other sans-serif `font-family` declaration remaining in the stylesheets.

### Requirement 8: Accessibility at Zoom and Small Screens

**User Story:** As a player using zoom or a small screen, I want the game to stay usable, so that I can play without losing controls.

#### Acceptance Criteria

1. WHILE the viewport is a Compact_Viewport, THE Workshop_UI SHALL keep every control reachable by vertical scrolling, with no horizontal page scrolling at viewport widths from 320 CSS px to 1023 CSS px. Horizontal scrolling inside the Circuit_Panel (Requirement 4, criterion 10) is permitted.
2. THE Workshop_UI SHALL size each interactive control (Test_Points, Measure_Button, Diagnosis_Cards, Submit Diagnosis button, Header buttons) with a hit area of at least 44 by 44 CSS px, measured after SVG scaling for Test_Points.
3. THE Workshop_UI SHALL specify every font size in rem units, with no px, pt, or other absolute units, so that text scales with browser text zoom. (Exception: SVG text sized in viewBox units, subject to the computed-size minimums in criterion 6 of Requirement 4.)
4. WHILE an interactive control has keyboard focus, THE Workshop_UI SHALL display a focus outline of at least 2 px with a contrast ratio of at least 3:1 against the adjacent background.
5. THE Workshop_UI SHALL keep dialogs openable by the Enter and Space keys on their trigger buttons and closable by the Escape key, with the focus behavior unchanged from the current implementation.
6. WHILE the user prefers reduced motion, THE Workshop_UI SHALL apply no CSS transition or animation introduced by this feature, so that each transition duration computes to 0 s.

### Requirement 9: Preserved Game Behavior

**User Story:** As a player, I want the game rules to work exactly as before, so that the polish does not change gameplay.

#### Acceptance Criteria

1. THE Workshop_UI SHALL keep the simulation engine, scenario library, and state transition modules (`src/simulation`, `src/scenarios`, `src/state`) free of functional changes, so that the same inputs produce the same outputs and state transitions as before this feature.
2. WHEN the player presses the Measure_Button in Challenge mode with a candle count of 1 or more, THE Workshop_UI SHALL reduce the candle count by exactly 1 and add exactly 1 Evidence entry.
3. WHEN the player presses the Measure_Button in Learning mode, THE Workshop_UI SHALL add exactly 1 Evidence entry and leave the candle count unchanged.
4. WHEN the player submits a wrong diagnosis in Challenge mode with 2 attempts left, THE Workshop_UI SHALL move to the `failure` screen showing 1 attempt left, with the Retry action available to return to the `playing` screen.
5. WHEN the player submits a wrong diagnosis in Challenge mode with 1 attempt left, THE Workshop_UI SHALL reduce the attempts left to 0 and end the round by moving to the `ended` screen.
6. WHILE the mode is Learning, THE Workshop_UI SHALL allow an unlimited number of measurements and SHALL keep the progressive hint dialog available.
7. THE Workshop_UI SHALL keep the Evidence, Rules, hint, and explanation dialogs openable, with text content identical to the content before this feature.
8. WHEN either probe changes, THE Workshop_UI SHALL set the meter display to the blank reading.
9. WHEN the player presses the Measure_Button in Challenge mode with a candle count of 0, THE Workshop_UI SHALL leave the candle count and the Evidence entries unchanged, with the Measure_Button disabled and the zero-candle prompt shown once, in the Probe_Instruction.
10. THE existing unit and property tests for `src/simulation`, `src/scenarios`, `src/state`, and `src/persistence` SHALL pass without any modification to those test files.

### Requirement 10: Explicit Layout Test Failures

**User Story:** As a maintainer, I want layout tests to fail when an expected screen is not reached, so that a broken state flow cannot hide missing coverage.

#### Acceptance Criteria

1. IF the Layout_Test_Suite builds a state expected to be on the `failure`, `success`, or `ended` screen and the state is on a different screen, THEN THE Layout_Test_Suite SHALL fail that test with an error message that contains the expected screen name, the actual screen name, and the mode (Challenge or Learning), and SHALL NOT render or check that sample.
2. THE Layout_Test_Suite SHALL contain zero `if (state.screen === ...)` guards that skip rendering, and SHALL use an assertion that throws when the screen does not match the expected screen in each place a guard was removed.
3. THE Layout_Test_Suite SHALL produce six samples named "failure", "success", and "ended" for each of Challenge and Learning modes, and one test SHALL assert that all six named samples exist and that each is on its named screen.
4. THE Layout_Test_Suite SHALL contain zero conditional guards that skip a screen in any test file in `src/render/__tests__`, and SHALL use the same throwing assertion as criterion 2 in each place a guard was removed.
5. THE Layout_Test_Suite SHALL include one check for each of the following, and each check SHALL fail when its item is absent from the rendered markup: each of the three Probe_Instruction strings defined in Requirement 3; the "DC voltage" label; the labels TP1 to TP6 with both probes placed; the "R" Probe_Marker and the "B" Probe_Marker; the Measure_Help for each of the two probe-missing disabled reasons (no red probe, no black probe); for zero candles in Challenge mode, that the single Probe_Instruction contains the zero-candle prompt, the Measure_Button is disabled, no Measure_Help is rendered, and the prompt appears exactly once in the playing-screen markup; Diagnosis_Card structure (a radio input inside a label, a Component_Name line, and a Test_Point_Pair line).
6. THE Layout_Test_Suite SHALL keep the existing checks for minimum font size and for the absence of hidden overflow, and SHALL pass them against the new markup with unchanged thresholds.

### Requirement 11: Manual Verification Commands

**User Story:** As a maintainer, I want the exact commands to test and build the project, so that I can verify the change myself.

#### Acceptance Criteria

1. WHEN the implementation is complete, THE implementer SHALL include in the final report the single-run test command (`npx vitest --run`, without watch mode) and the build command (`npm run build`), each as a copyable line in a code block.
2. WHEN the implementation is complete, THE implementer SHALL NOT run the test command or the build command, and the final report SHALL state that neither was run.
3. WHEN the implementation is complete, THE final report SHALL include a manual checklist with one entry for each of these six scenarios: desktop one-screen fit at 1024 by 700 px and 100% zoom, 200% browser zoom, a 320 CSS px-wide viewport, keyboard-only play, Challenge mode, and Learning mode.
4. THE final report SHALL give each checklist entry a pass condition that can be observed. The conditions are: no page-level vertical scrolling for the desktop fit, no horizontal page scrolling at 320 CSS px, and every control reachable and operable by keyboard for keyboard-only play.
5. IF the test command or the build command in the final report does not match a script or tool configured in `package.json`, THEN THE implementer SHALL report the mismatch and the command to use instead.
