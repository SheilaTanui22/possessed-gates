# Implementation Plan: Workshop UI Polish

## Overview

Implementation language: TypeScript (as used in design.md). Work is limited to `src/render/**`, the stylesheets in `src/*.css`, and render tests in `src/render/__tests__`.

Constraints that apply to every task:

- Do not modify `src/simulation`, `src/scenarios`, `src/state`, `src/persistence` or their tests (Requirement 9.10). Use `availableDialogs`, `dialogButtonLabel`, `applyEvent` and similar only as read-only imports.
- Preserve game rules, candle rules and the two-attempt behavior (Requirement 9). Do not add dispatches or change reducers.
- Focus restoration is view-layer only. Restoring focus must not fire `change`, `click` or `input`.
- The sentence "No candles left. Use your evidence and submit a diagnosis." appears exactly once on the playing screen, in the Probe_Instruction. Add no zero-candle note to the diagnosis panel, and render no Measure_Help (and no `aria-describedby`) in the zero-candle case.
- Do not edit `dialogController.ts`, `dialogs.ts`, `requirements.md`, `design.md` or `.config.kiro`.
- Do NOT run `npx vitest --run` or `npm run build` (Requirement 11.2). Write tests but do not execute them.
- Add no new CSS `transition` or `animation`. Use only existing palette colors.

## Tasks

- [x] 1. Decisions
  - [x] 1.1 Record approved decisions
    - (1) 4.5: each probe marker passes on fill OR outline contrast of at least 3:1 against the panel; the B marker and B dot use dark `#333` fill with a `#c8b48a` outline (stroke at least 2 units) and an amber "B"; letters at least 4.5:1 against their fill; R and B fills differ.
    - (2) 3.6, 5.5: the zero-candle sentence appears exactly once, in the Probe_Instruction. No Measure_Help in that case, and `aria-describedby` exists only while a help element exists.
    - (3) 2.9: the header target minimum height is 64 px (`min-height: 4rem`); it may wrap and grow and is never clipped.
    - (4) 4.6: test-point labels are at least 14 CSS px at 320 px with a 36rem minimum SVG width (scale 0.72). TP label 20 units, other SVG text 17 units (at least 12 CSS px), hit rect at least 44 CSS px after scaling.
    - Already resolved: no decisions.md file and no user_input call are needed. Do not edit requirements.md or design.md.
    - _Requirements: 2.9, 3.6, 4.5, 4.6, 5.5_

- [ ] 2. CSS tokens
  - [ ] 2.1 Add shared tokens to `:root` in `src/style.css`
    - Define `--panel-gap`, `--font-sans`, `--font-mono`, `--hit-min` and `--focus-color` once each, with the values given in design.md (Data Models, CSS tokens).
    - Replace the two literal monospace stacks with `var(--font-mono)`. Keep `button { font-family: inherit }`.
    - _Requirements: 1.4, 7.2, 7.3, 7.5, 8.2, 8.4_

- [ ] 3. Pure render helpers
  - [ ] 3.1 Create `src/render/probeGuidance.ts`
    - Export `NO_CANDLES_PROMPT`, `PROBE_INSTRUCTIONS`, `MEASURE_HELP` (only `red` and `black` entries; no `MEASURE_HELP.noCandles`), `GuidanceStep`, `ProbeGuidance`, `probeGuidance(input)` with the four-row evaluation order from design.md.
    - `measureEnabled` must equal the reducer's MEASURE acceptance condition. `measureHelp` is null in the zero-candle row and when enabled; non-null only for steps `red` and `black`.
    - _Requirements: 3.1, 3.2, 3.3, 3.6, 5.2, 5.3, 5.4, 5.5, 5.10_

  - [ ] 3.2 Create `src/render/circuitLabels.ts`
    - Export `CIRCUIT_VIEWBOX` (800 x 240), `TP_HIT` (128 x 132), `TP_LABEL_FONT_UNITS` (20), `SVG_TEXT_FONT_UNITS` (17), `CIRCUIT_MIN_WIDTH_REM` (36), `PROBE_STYLE` (R: fill `#e55`, stroke `#c8b48a`, width 2, dark letter; B: fill `#333`, stroke `#c8b48a`, width 2, letter `#c8b48a`), `TpGeometry`, `TP_GEOMETRY` (x = 70, 202, 334, 466, 598, 730; BAT+ on TP1, GND on TP6), `markersFor`, `tpAriaLabel`.
    - Export `minScale(rootPx = 16)` (`CIRCUIT_MIN_WIDTH_REM * rootPx / 800`), `minScaledFontPx(units, rootPx = 16)` and `minScaledHitPx(rootPx = 16)` returning `{ width, height }`.
    - _Requirements: 1.2, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.8, 4.9, 4.10, 8.2_

  - [ ] 3.3 Create `src/render/diagnosisCards.ts`
    - Export `COMPONENT_NAME_MAX`, `CardInfo`, `CardText`, `COMPONENT_CARDS` (F1, F2, F3, H1 to H4 per design table, en dash in pairs) and `cardText(id, labels, map)` with fallback to `FAULT_LABELS` and `pair: null`.
    - Do not edit `FAULT_LABELS`.
    - _Requirements: 6.2, 6.3, 6.13, 6.14_

  - [ ] 3.4 Add `candleIndicatorHtml(playing)` to `src/render/candleIndicator.ts`
    - Return the indicator markup as a string, without the "(placeholder art)" span and without the zero-candle sentence. `renderCandleIndicator` keeps its signature and assigns this string.
    - Raise `.candle-zero-note` and `.candle-placeholder` related font sizes in task 6.3, not here.
    - _Requirements: 2.2, 2.3, 3.6, 9.8_

  - [ ] 3.5 Create `src/render/topbar.ts`
    - Export `RoundState` and `topbarHtml(round)`: title, mode badge, difficulty badge, candle indicator container (Challenge only, from `candleIndicatorHtml`), and one `panel-btn` per id in `availableDialogs(round)` in order (derived from `availableDialogs`, never hardcoded), labelled by `dialogButtonLabel`. The header uses `min-height: 4rem` via CSS (task 6.2). Keep `data-open-dialog`, `aria-haspopup="dialog"`, and add `data-focus-key="open:<id>"`.
    - No attempts counter and no Learning status note in the header.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.6, 2.7, 2.8, 8.5, 9.6_

  - [ ] 3.6 Create `src/render/focusRestore.ts`
    - Export `FocusCandidate` and `resolveFocusKey(recordedKey, candidates, dialogOpen)`. Return null when a dialog is open, nothing was recorded, the key is absent, or the target is disabled. The `scrollLeft` save and restore is not in this helper; it is handled in `app.ts` (task 5.4).
    - _Requirements: 6.8, 8.5, 9.1_

  - [ ]* 3.7 Write property test for probe guidance in `src/render/__tests__/probeGuidance.test.ts`
    - **Property 1: Probe guidance is total and follows the table**
    - Include the unreachable red-null, black-set case and candle counts from -1 to 5; `numRuns` at least 100.
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.6, 5.2, 5.3, 5.4, 5.5**

  - [ ]* 3.8 Write property test for focus resolution in `src/render/__tests__/focusRestore.test.ts`
    - **Property 8: Focus restoration never targets a missing, disabled or dialog-blocked element**
    - Add one example per null case.
    - **Validates: Requirements 6.8, 8.5, 9.1**

- [ ] 4. Checkpoint - Helpers complete
  - Review that helpers compile by inspection only (do not run the build). Ask the user if questions arise.

- [ ] 5. Renderer edits
  - [ ] 5.1 Edit `src/render/circuitSvg.ts`
    - Wrap the SVG in `<div class="circuit-scroll">` (`overflow-x: auto`, no `tabindex`). Draw SVG with viewBox 800 x 240, `width="100%"`, `role="group"`, minimum width 36rem (`CIRCUIT_MIN_WIDTH_REM`), no `height="auto"`, no "(placeholder)" text.
    - Each test point is a `g.tp` with `role="button"`, `tabindex="0"`, `data-tp`, `data-focus-key="tp:TPn"`, `aria-label` from `tpAriaLabel`, a transparent `TP_HIT` rect (128 x 132, centered on the dot), focus ring circle r 30, dot r 18 (R: `#e55`; B: `#333` fill with `#c8b48a` stroke width 2), label "TPn" at y = 166 with font-size `TP_LABEL_FONT_UNITS` (20), and R/B badge markers from `markersFor`: rect 26 x 24 at x+24 to x+50, y 148 to 172, letter at (x+37, 166). R badge fill `#e55` with dark letter; B badge fill `#333`, stroke `#c8b48a` width 2, amber letter; the R badge also has the `#c8b48a` outline.
    - Draw BAT+ at (70, 190) and GND at (730, 190) (`pointer-events: none`), battery symbol with "9V" at (70, 62), ground symbol rising (wire to x = 770, then up with bars at y = 100, 94, 88), component labels at y = 96. All SVG text other than TP labels uses `SVG_TEXT_FONT_UNITS` (17).
    - Append `<p class="probe-instruction" id="probe-instruction" role="status">` from `probeGuidance`, below the scroll wrapper.
    - Bind click, Enter and Space on `.tp` groups; ignore unknown `data-tp` values. Tolerate `querySelector` returning null and `querySelectorAll` returning [].
    - _Requirements: 1.2, 3.4, 3.5, 3.6, 3.8, 4.1 to 4.10, 8.1, 8.2_

  - [ ] 5.2 Edit `src/render/multimeter.ts`
    - Add `DC voltage` label, `data-focus-key="measure"`, measure help element (`id="measure-help"`, `role="status"`) only when `measureHelp` is non-null (the no-red and no-black cases; never in the zero-candle case), `aria-describedby` only while that element exists, `disabled` from `!measureEnabled`, and bind the click listener only when enabled.
    - Keep display texts and `formatVoltage` unchanged. Remove the old `.no-measures-msg`.
    - _Requirements: 5.1 to 5.10, 9.2, 9.3, 9.9_

  - [ ] 5.3 Edit `src/render/diagnosisPanel.ts`
    - Render label cards: native radio inside `label.dx-card`, `dx-card__name` and `dx-card__pair` lines (pair omitted on fallback), selected class and `dx-card__check` glyph, `data-focus-key="dx:<id>"`. Remove `role="listbox"` and per-input `aria-label`.
    - Dispatch `DIAGNOSIS_SELECTED` from a single `change` listener per input. Keep submit disabled while nothing is selected and keep candidate order.
    - Show `Diagnosis attempts left: N` (N = max(0, 2 - attemptsUsed)) in Challenge only. Do NOT add a zero-candle note; remove the old `candle-zero-note`.
    - _Requirements: 2.5, 6.1, 6.2, 6.4, 6.7, 6.8, 6.9, 6.11, 6.12, 6.13, 9.4, 9.5_

  - [ ] 5.4 Edit `src/render/app.ts` shell and focus restoration
    - `renderShell` builds `<div class="workshop">` + `topbarHtml(round)` + symptom paragraph (playing and failure) + `<main class="stage" id="stage">`.
    - In `render()`: before re-rendering, record the closest `data-focus-key` of `document.activeElement` inside `#app` and the `.circuit-scroll` `scrollLeft`; after render and `bindDialogTriggers`, restore `scrollLeft` first, then focus the element chosen by `resolveFocusKey` using `focus({ preventScroll: true })` (dialog-open check via the dialog element). Skip the scroll step when `.circuit-scroll` is absent. No new dispatches.
    - Do not edit `dialogController.ts` or `dialogs.ts`.
    - _Requirements: 2.1 to 2.4, 6.8, 8.5, 9.1_

- [ ] 6. Stylesheets
  - [ ] 6.1 Edit `src/style.css`: layout, panels, hit areas, focus
    - `.playing-grid` single column, two columns (`minmax(0, 1fr) 19rem`) only inside `@media (min-width: 64rem)`. All panel gaps use `var(--panel-gap)`.
    - Remove `#circuit-panel svg { max-height: 30vh }`. No panel `flex-grow`, fixed `height` or `overflow: hidden`.
    - `.circuit-scroll { overflow-x: auto }` (never hidden) and circuit SVG `min-width: 36rem` (must equal `CIRCUIT_MIN_WIDTH_REM`). Give the circuit panel the same background and border as other panels.
    - Buttons use `min-height: var(--hit-min)`. Add `.tp:focus-visible .tp-focus { stroke: var(--focus-color) }`.
    - _Requirements: 1.1, 1.3 to 1.7, 8.1, 8.2, 8.4_

  - [ ] 6.2 Edit `src/workshop.css`: header, instruction, help, cards
    - `.topbar`: `display: flex; flex-wrap: wrap; align-items: center; min-height: 4rem`; no `height`, `max-height` or `overflow` (the header may wrap and grow, never clip). Title uses `var(--font-mono)`; badges, `.topbar__candles`, `.topbar__actions`.
    - `.probe-instruction`, `.measure-help`, `.dx-card`, headings use `var(--font-sans)` at least 0.875rem; meter reading and probe status use `var(--font-mono)`.
    - Diagnosis cards: single column, two columns above 36rem; `min-height: var(--hit-min)`; visually hidden radio using a clip pattern (not `display: none`); hover, `:focus-within` outline 2px `var(--focus-color)`, selected style with colors from the design contrast table.
    - Drop the 2.25 to 2.5rem minimum heights on `.panel-btn`, `.hb-dialog__close`, `.submit-btn`.
    - Add no transitions or animations.
    - _Requirements: 1.4, 2.6, 2.9, 2.10, 3.7, 6.5, 6.6, 6.7, 6.10, 7.1 to 7.5, 8.2, 8.4, 8.6_

  - [ ] 6.3 Edit `src/screens.css` and `src/lighting.css`: font sizes only
    - Raise every font size below 0.875rem to 0.875rem in base rules (`.probe-status`, `.no-measures-msg` if still present, `.candle-zero-note`, `.diagnosis-option`, `.hint-box`, `.scenario-meta`, `.failure-note`, `.attempts-note`, `.repair-table`, `.candle-placeholder`), wherever they live across `src/*.css`. Keep all sizes in rem.
    - Leave the existing `.darkness-overlay` transition and reduced-motion reset untouched.
    - _Requirements: 3.7, 6.10, 8.3, 8.6_

- [ ] 7. Tests
  - [ ] 7.1 Rewrite `src/render/__tests__/layoutGuards.test.ts` with a throwing `expectScreen`
    - Create `src/render/__tests__/screenAssert.ts` exporting `expectScreen(state, screen, mode)` that throws `Expected screen "<expected>" but got "<actual>" (mode: <mode>)`.
    - Replace every `if (state.screen === ...)` guard with `expectScreen`. Make sample collection lazy (`getSamples()` called inside each `it`).
    - Build six named samples: failure, success, ended for Challenge and Learning. One test asserts all six exist and each is on its named screen.
    - Dialog loop: iterate `availableDialogs(s)` and assert `dialogView` is non-null, and null for unavailable ids; no `if (view !== null)` skip.
    - Add a source-scan test that reads every `src/render/__tests__/*.test.ts` and fails on `if (... .screen === '...')` blocks wrapping a render or `samples.push`.
    - Keep the min font-size, no-hidden-overflow and circuit-label checks with unchanged thresholds. Do not execute the tests.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6_

  - [ ] 7.2 Add Requirement 10.5 checks with negative controls to `layoutGuards.test.ts`
    - One named check function per item, each throwing when the item is missing, each run on real markup and once on markup with the item removed (expects throw): the three probe instructions; "DC voltage"; TP1 to TP6 labels with both probes placed; R and B markers; the two measure-help strings (no red, no black); zero candles in Challenge (the single Probe_Instruction contains the prompt, the Measure button is disabled, no Measure_Help element and no `aria-describedby`, and the prompt count is exactly 1 in the playing-screen markup); card structure (radio in label, name line, pair line).
    - _Requirements: 10.5, 3.1 to 3.3, 3.6, 4.1 to 4.3, 5.1 to 5.5, 6.2, 6.4_

  - [ ] 7.3 Write the scaled-size test in `src/render/__tests__/cssRules.test.ts`
    - Assert `minScaledFontPx(TP_LABEL_FONT_UNITS) >= 14` (14.4 expected) and `minScaledFontPx(SVG_TEXT_FONT_UNITS) >= 12` (12.24 expected). Assert `minScaledHitPx(16)` width and height are each at least 44 (92.16 and 95.04 expected). Assert all three stay at or above 14, 12 and 44 for every root size of 16 px and above (for example 16, 18, 20, 24, 32).
    - Read `src/style.css` with `node:fs`; assert the circuit SVG rule contains `min-width: 36rem` and the number equals `CIRCUIT_MIN_WIDTH_REM`. Assert `TP_HIT.width` (128) is less than the 132-unit test-point spacing.
    - _Requirements: 4.6, 4.10, 8.2, 4.7_

  - [ ]* 7.4 Add remaining CSS-text and contrast checks to `cssRules.test.ts`
    - Checks per the design table: tokens defined once and used; no `overflow: hidden`; no `flex-grow` or fixed `height` on panels; two-column grid only inside `@media (min-width: 64rem)`; `.topbar` has `min-height` and `flex-wrap: wrap` and no `height`, `max-height`, `overflow`; font families via tokens; sizes at least 0.875rem and all in rem; WCAG contrast for cards, instruction and help; 4.5 contrast per marker (fill OR outline vs panel at least 3:1; letter vs its fill at least 4.5:1; R and B fills differ; B outline width at least 2); focus outline width and contrast; hover changes; palette allow-list; no `transition` or `animation` outside `lighting.css`.
    - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.9, 2.10, 3.7, 4.5, 6.5, 6.6, 6.10, 7.1 to 7.5, 8.3, 8.4, 8.6_

  - [ ]* 7.5 Write property test for guidance markup in `src/render/__tests__/markupGuidance.test.ts`
    - **Property 2: Circuit and multimeter markup agree with the guidance**
    - Generate reachable playing states with `applyEvent` (read-only) and the `fakeEl()` helper. Count the zero-candle sentence across the full playing-screen markup: exactly once when Challenge and candles at most 0, zero times otherwise. Assert the `measure-help` element and `aria-describedby` exist only together, and neither exists when no help applies.
    - **Validates: Requirements 3.4, 3.5, 3.6, 5.1, 5.4, 5.5, 5.6, 5.8, 9.8, 9.9**

  - [ ]* 7.6 Write property test for circuit markup in `src/render/__tests__/markupCircuit.test.ts`
    - **Property 3: Circuit markup shows every label, annotation and exactly the placed markers**
    - Also assert: TP labels have font-size 20 and other SVG text at least 17 (and at least 14); `minScaledFontPx` is at least 14 for TP labels and at least 12 for every other font size; marker contrast per 4.5 (fill or outline at least 3:1, letter at least 4.5:1, R and B fills differ, B stroke `#c8b48a` width at least 2).
    - **Validates: Requirements 1.2, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.8, 4.9**

  - [ ]* 7.7 Write property test for header markup in `src/render/__tests__/markupHeader.test.ts`
    - **Property 4: Header composition depends only on mode and screen**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.7, 2.8, 9.6**

  - [ ]* 7.8 Write property test for the attempts counter in `src/render/__tests__/markupAttempts.test.ts`
    - **Property 5: Attempts counter matches attempts used**
    - **Validates: Requirements 2.5**

  - [ ]* 7.9 Write property test for diagnosis cards in `src/render/__tests__/markupCards.test.ts`
    - **Property 6: Diagnosis cards mirror the scenario and the selection**
    - **Validates: Requirements 6.2, 6.4, 6.7, 6.9, 6.11, 6.12**

  - [ ]* 7.10 Write property test for card text in `src/render/__tests__/cardText.test.ts`
    - **Property 7: Card text is bounded, and unmapped faults fall back to the label**
    - **Validates: Requirements 6.3, 6.13**

- [ ] 8. Checkpoint - Code and tests written
  - Confirm by inspection that no file under `src/simulation`, `src/scenarios`, `src/state`, `src/persistence` changed and no tests were executed. Ask the user if questions arise.

- [ ] 9. Final report
  - [ ] 9.1 Produce the final report in `.kiro/specs/workshop-ui-polish/final-report.md` and in the closing message
    - Include the two commands, each in its own code block: `npx vitest --run` and `npm run build`. State that neither was run. Note both match `package.json` scripts.
    - State that the browser checks in tasks 10.1 to 10.4 are unverified unless the user reports results.
    - Include a manual checklist with one entry and an observable pass condition for each: desktop fit at 1024 x 700 and 100% zoom (no page vertical scroll, scrollHeight at most innerHeight); 200% zoom (single column, no clipping, all controls reachable); 320 CSS px (no horizontal page scroll, every control reachable); keyboard-only play (every control reachable and operable); Challenge mode; Learning mode.
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_

- [ ] 10. User/browser verification (performed by the user; the implementer must NOT mark these complete)
  - [ ] 10.1 USER: Measure desktop fit at 1024 x 700, 100% zoom. UNVERIFIED until performed in a browser by the user; implementer must not mark complete
    - For Challenge/Hard with 4 cards and for Learning/Easy record `document.documentElement.scrollHeight`, `window.innerHeight`, the `.topbar` height (`getBoundingClientRect().height`) and the height of the symptom, circuit, multimeter and diagnosis panels. The ~546 px figure in design.md is an unverified estimate. If scrollHeight exceeds 700, adjust the layout per design.md before accepting. A header above 64 px with all controls visible is a finding, not a failure.
    - _Requirements: 1.1, 1.7, 2.9, 2.10_

  - [ ] 10.2 USER: Measure test-point hit rects and text sizes. UNVERIFIED until performed in a browser by the user; implementer must not mark complete
    - At 320 CSS px record the rendered SVG width (expect 576 px) and `getBoundingClientRect()` of each of the six `.tp-hit` rects (expect about 92 x 95; each at least 44 x 44). Record each `.tp-label` computed size (`getComputedStyle` font-size times scale, or the rendered text bounding box height); it must be at least 14 px (expect about 14.4). Other SVG text (component labels, BAT+, GND, marker letters) must be at least 12 px (expect about 12.24).
    - Optionally repeat at 1024 CSS px (expect `.tp-hit` about 104 x 108, label about 16.3 px).
    - _Requirements: 4.6, 4.10, 8.2_

  - [ ] 10.3 USER: Keyboard-only pass. UNVERIFIED until performed in a browser by the user; implementer must not mark complete
    - Tab reaches header buttons, every test point, Measure, every card and Submit. Enter and Space on a test point keep focus on it (focus restore after re-render). Arrow keys move card selection one card per press and focus stays on the new card. At 320 px a probe click keeps the circuit scroll position (`scrollLeft` restored). A re-render does not pull focus out of an open dialog; Escape closes the dialog and focus returns to its trigger.
    - _Requirements: 4.7, 6.4, 6.8, 8.4, 8.5_

  - [ ] 10.4 USER: 200% zoom and 320 px checks. UNVERIFIED until performed in a browser by the user; implementer must not mark complete
    - At 200% zoom: one column in order header, circuit, multimeter, diagnosis; vertical scroll only; nothing clipped. At 320 CSS px: no horizontal page scrollbar, circuit pans inside its own panel, instruction, Measure and Submit reachable.
    - _Requirements: 1.5, 8.1_

## Notes

- Tasks marked with `*` are optional and can be skipped for faster MVP. The layoutGuards rewrite (7.1, 7.2) and the scaled hit-area test (7.3) are required.
- Property tests use `fast-check` with `numRuns` of at least 100 and a comment `// Feature: workshop-ui-polish, Property N: <title>`. Each is in its own file (a small deviation from the single `workshopMarkup.test.ts` in design.md) so they can run in the same wave.
- Tasks 10.1 to 10.4 are user-performed and remain open until the user confirms.
- No task may run the test or build commands.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["2.1", "3.1", "3.2", "3.3", "3.4", "3.6"] },
    { "id": 1, "tasks": ["3.5", "3.7", "3.8"] },
    { "id": 2, "tasks": ["5.1", "5.2", "5.3"] },
    { "id": 3, "tasks": ["5.4", "6.1", "6.2", "6.3"] },
    { "id": 4, "tasks": ["7.1", "7.3", "7.5", "7.6", "7.7", "7.8", "7.9", "7.10"] },
    { "id": 5, "tasks": ["7.2", "7.4"] },
    { "id": 6, "tasks": ["9.1"] },
    { "id": 7, "tasks": ["10.1", "10.2", "10.3", "10.4"] }
  ]
}
```
