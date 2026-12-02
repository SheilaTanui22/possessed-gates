# Design Document

## Overview

This design polishes the `playing` screen and the shared round header of Haunted Bench. It changes only the render layer (`src/render/**`), the stylesheets, and the render tests. `src/simulation`, `src/scenarios`, `src/state` and `src/persistence` are read-only (Requirement 9). The amber/charcoal palette is kept.

Changes in one place:

- **Layout.** Two columns on a desktop viewport (circuit and multimeter on the left, diagnosis on the right), one column below that. A single `--panel-gap` token spaces all panels.
- **Header.** Title, two badges, candle indicator (Challenge only), and dialog buttons taken from `availableDialogs(state)`. The attempts counter moves into the diagnosis panel. The header has a 64 px target minimum height. It may wrap and grow, and never clips (see Header sizing).
- **Guidance.** A state-dependent probe instruction under the circuit and, only while a probe is missing, a measure-help line in the multimeter. Both come from one pure function. The zero-candle sentence is shown once, in the probe instruction.
- **Circuit.** Test-point names stay visible, R/B markers sit beside them, BAT+/GND annotations are drawn. The SVG has a 36rem minimum width so that test-point labels compute to at least 14 CSS px and hit areas to far more than 44 CSS px. On narrow screens the circuit scrolls sideways inside its own panel.
- **Diagnosis.** Radio inputs inside label cards, each with a component name and a test-point pair.
- **Tests.** `layoutGuards.test.ts` loses its silent `if (state.screen === ...)` guards and gains checks for every new element.

The desktop height of the `playing` screen is an estimate in this document, not a measurement. It must be measured in a real browser before the feature is accepted (see Height budget and Manual Verification).

### Research findings that shape the design

All findings come from reading the repository.

| Finding | Consequence |
|---|---|
| `render()` in `app.ts` replaces `#app.innerHTML` on every dispatch, so the focused element and any scroll position inside `#app` are destroyed after every click or radio change. | Add a view-layer focus and scroll restore step keyed by `data-focus-key` (see Focus and re-render). Required for keyboard-only play, for arrow-key use of the radio group, and for keeping the circuit scroll position on narrow screens. |
| The dialog is a native `<dialog>` outside `#app`; `dialogController` re-opens focus on `[data-open-dialog]` triggers. | Header buttons must keep `data-open-dialog` and `aria-haspopup`. `dialogController.ts` and `dialogs.ts` are not edited (8.5, 9.7). |
| `availableDialogs(state)` in `src/state/workshop.ts` already returns the dialog ids per screen and mode (Hints only in Learning on `playing` and `failure`; Explanation on `success` and `ended`), and `dialogButtonLabel` gives the labels. | The header button list is derived from these two functions (read-only use). No button is hardcoded. |
| `circuitSvg.ts` writes the label inside the circle and replaces it with "R"/"B" when a probe is placed. The `TP1\nBAT+` label strings in `TP_POSITIONS` are never drawn. The SVG carries `role="img"`, which hides its focusable children from assistive technology. A literal "(placeholder)" is drawn. | Labels move below the circle, markers are separate badges, annotations are drawn, `role="group"` replaces `role="img"`, the placeholder text is removed. |
| `FAULT_LABELS` already contains the component and TP pair as prose. | Component names and pairs go into a render-layer map; `FAULT_LABELS` is the fallback and is not edited (6.13, 6.14). |
| No `font-size` in `src/*.css` uses `px` or `pt`. These rem sizes are below 0.875rem: `.probe-status` 0.8, `.no-measures-msg` 0.8, `.candle-zero-note` 0.8, `.diagnosis-option` 0.85, `.hint-box` 0.85 (overridden), `.scenario-meta` 0.8, `.failure-note` 0.85, `.attempts-note` 0.8, `.repair-table` 0.8 (overridden), `.candle-placeholder` 0.8125. | Raise them to 0.875rem in their base rules so nothing depends on overrides. |
| SVG text is sized in viewBox units, so its rendered size is the font units times the SVG scale. The earlier 16 and 18 unit sizes rendered at about 11 and 12 CSS px at the 34rem minimum width. | Requirement 4.6 now states computed CSS px. The design raises the Test_Point label to 20 units, other text to 17 units, and the minimum width to 36rem (see Scaled text and hit areas). |
| Vitest runs `environment: 'node'`, `include: src/**/__tests__/**/*.test.ts`. Tests use a fake element with `querySelector → null`. `fast-check` is already a dev dependency. | Renderers must tolerate `querySelector → null` and `querySelectorAll → []`. Layout cannot be measured in tests. CSS can be read as text with `node:fs`. |
| `package.json` scripts: `test` = `vitest --run`, `build` = `tsc --noEmit && vite build`. | The commands required by Requirement 11 match the scripts; no mismatch to report. |

## Architecture

```mermaid
flowchart LR
  S[GameState / PlayingState<br/>read-only] --> G[probeGuidance.ts<br/>pure]
  S --> C[circuitLabels.ts<br/>pure]
  S --> D[diagnosisCards.ts<br/>pure]
  W[state/workshop.ts<br/>availableDialogs, read-only] --> H
  S --> H[topbar.ts<br/>pure HTML builder]
  G --> M[multimeter.ts]
  G --> V[circuitSvg.ts]
  C --> V
  D --> P[diagnosisPanel.ts]
  H --> A[app.ts renderShell]
  M --> A
  V --> A
  P --> A
  A --> F[focus and scroll restore<br/>focusRestore.ts + app.ts]
```

New files, all under `src/render/`:

| File | Responsibility |
|---|---|
| `probeGuidance.ts` | Pure: instruction text, measure-help text, measure enablement. |
| `circuitLabels.ts` | Pure: test-point geometry, probe marker styles, font and hit-size constants, scaled-size helpers, marker selection, `aria-label` text. |
| `diagnosisCards.ts` | Pure: component name and TP pair per fault, with fallback. |
| `topbar.ts` | Pure: header HTML for a round state. |
| `focusRestore.ts` | Pure: choose which recorded focus key to restore. |

Edited render files: `app.ts`, `circuitSvg.ts`, `multimeter.ts`, `diagnosisPanel.ts`, `candleIndicator.ts`. Edited stylesheets: `style.css`, `workshop.css`, `screens.css`, `lighting.css`. The old `.playing-layout` rules in `style.css` are unused and are left alone.

## Components and Interfaces

### probeGuidance.ts (Requirements 3, 5)

```ts
import type { GameMode, ProbeState } from '../state/gameState.js';

export const NO_CANDLES_PROMPT = 'No candles left. Use your evidence and submit a diagnosis.';
export const PROBE_INSTRUCTIONS = {
  red: 'Select a test point for the red probe.',
  black: 'Select a different point for the black probe.',
  measure: 'Press Measure to record the voltage.',
  noCandles: NO_CANDLES_PROMPT,
} as const;
export const MEASURE_HELP = {
  red: 'Measure is unavailable: choose a test point for the red probe.',
  black: 'Measure is unavailable: choose a different test point for the black probe.',
} as const;   // no noCandles entry: the zero-candle prompt is never Measure_Help

export type GuidanceStep = 'noCandles' | 'red' | 'black' | 'measure';
export interface ProbeGuidance {
  step: GuidanceStep;
  instruction: string;          // exactly one of PROBE_INSTRUCTIONS
  measureHelp: string | null;   // non-null only for steps 'red' and 'black'
  measureEnabled: boolean;
}
export function probeGuidance(input: { probes: ProbeState; mode: GameMode; candleCount: number }): ProbeGuidance;
```

`PlayingState` satisfies the input type structurally. Evaluation order and result:

| # | Condition (first match wins) | step | instruction | measureHelp | measureEnabled |
|---|---|---|---|---|---|
| 1 | `mode === 'challenge' && candleCount <= 0` | `noCandles` | NO_CANDLES_PROMPT | **null** | false |
| 2 | `probes.red === null` | `red` | "Select a test point for the red probe." | MEASURE_HELP.red | false |
| 3 | `probes.black === null` | `black` | "Select a different point for the black probe." | MEASURE_HELP.black | false |
| 4 | otherwise | `measure` | "Press Measure to record the voltage." | null | true |

Row 1 comes first, which gives the override required by 3.6 and 5.5 regardless of probe placement. `measureEnabled` is the same condition the reducer uses to accept `MEASURE` (both probes set, not exhausted), so the button and the reducer cannot disagree (5.10, 9.9). Measure_Help exists exactly for the two probe-missing cases (5.2, 5.3).

**The zero-candle sentence appears exactly once on the `playing` screen, in the Probe_Instruction (3.6, 5.5, 9.9).** The multimeter renders no help element and no `aria-describedby` in that case. The diagnosis-panel "All measurements spent…" note is removed, and neither the header candle indicator nor any other panel emits the sentence. A test counts occurrences in the full playing-screen markup (Property 2).

### circuitLabels.ts and circuitSvg.ts (Requirement 4)

```ts
import type { ProbeState } from '../state/gameState.js';
import type { TestPoint } from '../simulation/types.js';

export const CIRCUIT_VIEWBOX = { width: 800, height: 240 } as const;
export const TP_HIT = { width: 128, height: 132 } as const;   // SVG units
export const TP_LABEL_FONT_UNITS = 20;                        // "TP1".."TP6" labels
export const SVG_TEXT_FONT_UNITS = 17;                        // component labels, BAT+, GND, marker letters
export const CIRCUIT_MIN_WIDTH_REM = 36;                      // min-width of the circuit SVG (576 px at 16 px root)
export type ProbeMarker = 'R' | 'B';
export const PROBE_STYLE = {
  R: { fill: '#e55', stroke: '#c8b48a', strokeWidth: 2, letter: 'hsl(220, 15%, 10%)' },
  B: { fill: '#333', stroke: '#c8b48a', strokeWidth: 2, letter: '#c8b48a' },
} as const;
export interface TpGeometry { x: number; y: number; annotation: 'BAT+' | 'GND' | null }
export const TP_GEOMETRY: Readonly<Record<TestPoint, TpGeometry>>;
export function markersFor(tp: TestPoint, probes: ProbeState): ProbeMarker[];
export function tpAriaLabel(tp: TestPoint, probes: ProbeState): string; // "Test Point TP2" | "Test Point TP2, red probe" | "... black probe"

/** Scale at the minimum width: CIRCUIT_MIN_WIDTH_REM * rootPx / CIRCUIT_VIEWBOX.width. */
export function minScale(rootPx?: number): number;                      // rootPx defaults to 16
/** Minimum rendered text size in CSS px: units * minScale(rootPx). */
export function minScaledFontPx(units: number, rootPx?: number): number; // rootPx defaults to 16
/** Minimum rendered hit size in CSS px: TP_HIT * minScale(rootPx). */
export function minScaledHitPx(rootPx?: number): { width: number; height: number }; // rootPx defaults to 16
```

**Geometry** (viewBox `0 0 800 240`; wire at y = 120; all values in SVG units; the viewBox height stays 240, see the vertical-space check below):

| Element | Placement | Font size (units) |
|---|---|---|
| TP centers | x = 70, 202, 334, 466, 598, 730 (spacing 132), y = 120 | |
| Visible TP dot | circle r = 18. Default fill `#8a7a5a`. Red probe: fill `#e55`. Black probe: fill `#333` with a `#c8b48a` stroke of width 2 (dark fill, amber outline). | |
| TP label "TPn" | centered at (x, 166), always drawn | `TP_LABEL_FONT_UNITS` = 20 |
| Probe marker | badge rect 26×24 at x+24 to x+50, y 148 to 172, letter centered at (x+37, 166). R: fill `#e55`, dark letter. B: fill `#333`, stroke `#c8b48a` width 2, letter `#c8b48a`. The R badge also gets the `#c8b48a` outline so both badges share one shape. | `SVG_TEXT_FONT_UNITS` = 17 |
| Annotation | "BAT+" at (70, 190), "GND" at (730, 190), outside the test-point group, `pointer-events: none` | 17 |
| Component labels W1, SW1, W2, LAMP1 100Ω, W3 | centered on each wire segment, y = 96 | 17 |
| Battery symbol | stem (70, 102)→(70, 84), plates at y = 84 (x 56–84) and y = 78 (x 62–78), "9V" at (70, 62) | 17 |
| Ground symbol | wire extends from x = 730 to 770, then rises (770, 120)→(770, 100) with bars at y = 100 (x 758–782), 94 (x 762–778), 88 (x 766–774) | |
| Hit target | transparent rect `TP_HIT` = 128 wide × 132 high, centered on (x, 120), `pointer-events` on | |
| Focus ring | circle r = 30 around the dot, stroke 3, visible on `:focus-visible` | |

**Overlap and vertical-space check with the larger text.**

- Label "TPn" is about 36 units wide at 20 units (3 glyphs at about 0.6 em), so it spans x−18 to x+18. The marker badge spans x+24 to x+50, a 6-unit gap from the label. The next point's label starts at x+114, 64 units after the badge ends. Labels, badges and neighbouring labels never overlap (4.2, 4.3).
- Rightmost badge ends at 730 + 50 = 780, inside the 800-unit viewBox. Leftmost label starts at 70 − 18 = 52.
- Component labels sit at y = 96 (moved up from 100). "LAMP1 100Ω" is about 102 units wide at 17 units, centered on 532, so it spans about 481–583. The free span between dots is 96 units (132 − 2 × 18) at wire height, but the label is above the dot tops (dots start at y = 102), so only the dot corners are near it. No overlap.
- The ground symbol rises above the wire instead of dropping below it. The old drop (y 140–152) would collide with the TP6 badge (x 754–780, y 148–172) at the larger text size.
- Vertical extent: topmost item is "9V" at baseline 62 (top about 50). Bottom is the BAT+/GND baseline at 190 (descent to about 194). The label baseline is 166 and the badge ends at 172, so the annotation sits 6 or more units below. All content fits in 240 units with 46 units free at the bottom, so **the viewBox height stays 240** (1.2 asks for at least 240) and no extra height is added at a given width. The rendered height at a given scale is unchanged from the previous design. The only height effect is at the minimum width: 36rem gives a 576 px wide SVG that is 173 px tall (previously 34rem, 163 px). That occurs only in the scrolling compact layout, which scrolls vertically by design, so the desktop height budget is not affected (the desktop SVG is wider than the minimum, so the minimum width does not apply).

Each test point is one focusable group:

```html
<g class="tp" role="button" tabindex="0" data-tp="TP2" data-focus-key="tp:TP2"
   aria-label="Test Point TP2, red probe">
  <rect class="tp-hit" x="138" y="54" width="128" height="132" fill="transparent"/>
  <circle class="tp-focus" cx="202" cy="120" r="30" fill="none"/>
  <circle class="tp-dot" cx="202" cy="120" r="18" fill="#e55" stroke="#c8b48a" stroke-width="2"/>
  <text class="tp-label" x="202" y="166" text-anchor="middle" font-size="20">TP2</text>
  <g class="tp-marker" data-marker="R"> … </g>   <!-- only when a probe is here; letter font-size="17" -->
</g>
```

A moved probe re-renders the whole SVG, so a stale marker cannot remain (4.4).

**Probe marker colours (4.5).** Requirement 4.5 says that for each marker, the fill OR the outline must have at least 3:1 contrast against the panel, that the letter must have at least 4.5:1 against the marker's fill, and that the two fills differ. The black probe and its dot keep a dark fill (`#333`) with an amber outline (`#c8b48a`, stroke at least 2 units) and a clear amber "B". Contrast figures are approximate WCAG ratios from the existing palette values; the panel background is `hsl(220, 15%, 10%)`.

| Part | Colours | Ratio | Rule |
|---|---|---|---|
| R badge fill vs panel | `#e55` on panel | about 5:1 | fill or outline ≥ 3:1: met by fill |
| R letter vs R fill | dark letter on `#e55` | about 5:1 | ≥ 4.5:1 |
| B badge fill vs panel | `#333` on panel | about 1.4:1 | not used for the rule |
| B badge outline vs panel | `#c8b48a` on panel | about 8.6:1 | fill or outline ≥ 3:1: met by outline |
| B letter vs B fill | `#c8b48a` on `#333` | about 6.2:1 | ≥ 4.5:1 |
| R fill vs B fill | `#e55` vs `#333` | clearly different hue and lightness | fills differ |

Different letters ("R", "B") and different fills mean that colour is not the only cue.

#### Scaled text and hit areas

The SVG is drawn with `viewBox="0 0 800 240"` and `width="100%"`, so one SVG unit renders as `rendered_svg_width_px / 800` CSS px. The formulas:

```
scale                = rendered_svg_width_px / 800
computed_font_css_px = svg_font_units * scale
hit_css_px           = hit_units * scale
min_scale            = CIRCUIT_MIN_WIDTH_REM * root_px / 800          (SVG held at its minimum width)
```

The wrapper `<div class="circuit-scroll">` gives the SVG `min-width: 36rem`. At the smallest supported viewport (320 CSS px, 16 px root font) the SVG stays at its minimum width, 576 px, and the wrapper scrolls, so `scale = 576 / 800 = 0.72`. Where the panel is wider than the minimum, the SVG fills the panel. Worked values (the 1024 px and 1440 px rows are estimates from assumed padding, not measurements):

| Quantity (units) | 320 px viewport: SVG 576 px, scale 0.72 | 768 px viewport: SVG about 712 px, scale 0.89 | 1024 px desktop: left-column SVG about 652 px, scale 0.815 | 1440 px, if the layout has no max width: SVG about 1068 px, scale 1.335 |
|---|---|---|---|---|
| TP label, 20 | 20 × 0.72 = **14.4 px** (≥ 14) | 17.8 px | 16.3 px | 26.7 px |
| Other SVG text, 17 (component labels, BAT+, GND, marker letters) | 17 × 0.72 = **12.24 px** (≥ 12) | 15.1 px | 13.9 px | 22.7 px |
| Hit rect width, 128 | 128 × 0.72 = **92.2 px** (≥ 44) | 113.9 px | 104.3 px | 170.9 px |
| Hit rect height, 132 | 132 × 0.72 = **95.0 px** (≥ 44) | 117.5 px | 107.6 px | 176.2 px |
| Dot diameter, 36 | 25.9 px | 32.0 px | 29.3 px | 48.1 px |

Margins at the minimum scale: the TP label needs a scale of at least 14 / 20 = 0.70 (560 px, 35rem), and other text needs 12 / 17 = 0.706 (565 px, 35.3rem). 36rem (0.72) clears both with a small margin. A hit rect needs only 44 / 128 = 0.344. Because `rem` follows the root font size, any root size of 16 px or larger keeps the computed sizes at or above these values. The interactive target is the transparent hit rect (92 × 95 px minimum, 8.2, 4.10). The dot and ring are smaller than 44 px by design and are not the target. Neighbouring hit rects are 128 units wide on 132-unit spacing, so they never overlap.

`minScaledFontPx(units, rootPx = 16)` returns `units * CIRCUIT_MIN_WIDTH_REM * rootPx / CIRCUIT_VIEWBOX.width`, and `minScaledHitPx(rootPx = 16)` returns the same factor times `TP_HIT.width` and `TP_HIT.height`. Tests derive their expectations from these helpers and the constants, not from literal numbers.

**Horizontal scrolling stays inside the circuit panel.** Below the width where the 36rem SVG fits, the wrapper scrolls horizontally inside the panel (`overflow-x: auto`, never `hidden`). There is no page-level horizontal scroll (4.10, 8.1). The probe instruction, multimeter and diagnosis panels are outside the wrapper and stay in the normal vertical flow.

**Keyboard access to the scroll wrapper: decision.** The wrapper is not given `tabindex`. It contains focusable test points, so keyboard users reach every part of it by tabbing, and the browser scrolls a focused test point into view natively. After a re-render the wrapper's `scrollLeft` is saved and restored together with focus (see Focus and re-render), so a probe click at the far right does not jump the view back to the left.

Click, Enter and Space handlers are unchanged and bound on `.tp` groups instead of circles (4.7). The invalid `height="auto"` is dropped.

### multimeter.ts (Requirement 5)

```html
<section class="multimeter" aria-label="Multimeter">
  <p class="meter-label">DC voltage</p>
  <div class="meter-display meter-voltage" aria-live="polite" aria-label="Multimeter reading">3.21 V DC</div>
  <div class="probe-status"><span class="probe-red">Red: TP2</span><span class="probe-black">Black: —</span></div>
  <button class="measure-btn" id="measure-btn" data-focus-key="measure" aria-label="Measure voltage"
          disabled aria-describedby="measure-help">Measure</button>   <!-- aria-describedby only while the help element is rendered -->
  <p class="measure-help" id="measure-help" role="status">Measure is unavailable: …</p>  <!-- only when measureHelp != null -->
</section>
```

Measure_Help is rendered only for the no-red and no-black cases (5.2, 5.3). `aria-describedby` is present only while the `measure-help` element exists (5.6). In the zero-candle case (button disabled) and when the button is enabled, there is no help element and no `aria-describedby`, so no dangling reference remains. Display texts for blank, voltage, floating and error and `formatVoltage` are unchanged (5.7). The click listener is attached only when `measureEnabled` (5.10). The old `.no-measures-msg` is removed.

### Probe instruction placement

`renderCircuitSvg` appends `<p class="probe-instruction" id="probe-instruction" role="status">…</p>` below the scroll wrapper, inside the circuit panel. One element, one string from `probeGuidance` (3.4, 3.5: it is rebuilt on every render, and every click renders). It is the only place the zero-candle sentence appears.

### diagnosisCards.ts (Requirement 6)

```ts
import type { FaultId } from '../simulation/types.js';
export const COMPONENT_NAME_MAX = 24;
export interface CardInfo { name: string; pair: string }
export interface CardText { name: string; pair: string | null }
export const COMPONENT_CARDS: Readonly<Partial<Record<FaultId, CardInfo>>>;
export function cardText(
  id: FaultId,
  labels: Readonly<Record<FaultId, string>> = FAULT_LABELS,
  map: Readonly<Partial<Record<FaultId, CardInfo>>> = COMPONENT_CARDS,
): CardText; // missing mapping → { name: labels[id], pair: null }
```

| Fault | Component_Name (chars) | Test_Point_Pair |
|---|---|---|
| F1 | Open wire W1 (12) | TP1–TP2 |
| F2 | Open switch SW1 (15) | TP2–TP3 |
| F3 | Open wire W2 (12) | TP3–TP4 |
| H1 | Resistive wire W1 (17) | TP1–TP2 |
| H2 | Resistive switch SW1 (20) | TP2–TP3 |
| H3 | Resistive wire W2 (17) | TP3–TP4 |
| H4 | Resistive wire W3 (17) | TP5–TP6 |

The separator is an en dash, as in `FAULT_LABELS`. The pairs match the circuit: W1 = TP1–TP2, SW1 = TP2–TP3, W2 = TP3–TP4, W3 = TP5–TP6. Easy and hard candidate sets never mix, so "Open" and "Resistive" restate what the difficulty already implies and never reveal the answer. `fault-free` is never a candidate and has no entry; it would fall back to its label.

Card markup (native radio inside a label; the input is visually hidden with a clip pattern, not `display: none`, so keyboard and group semantics stay):

```html
<label class="dx-card dx-card--selected">
  <input class="dx-card__input" type="radio" name="diagnosis" value="F1" checked data-focus-key="dx:F1" />
  <span class="dx-card__text">
    <span class="dx-card__name">Open wire W1</span>
    <span class="dx-card__pair">TP1–TP2</span>
  </span>
  <span class="dx-card__check" aria-hidden="true">✓</span>
</label>
```

- `role="listbox"` is removed from the fieldset; the per-input `aria-label` is removed so the accessible name comes from the label text (6.12).
- Fallback card: `<span class="dx-card__name">` holds the `FAULT_LABELS` text and the pair span is omitted (6.13).
- Selection is rendered server-style: the selected card gets `dx-card--selected` and the check glyph is visible only on that class. Exactly one card can be selected (6.7).
- The listener is `change` on each input only. A label click triggers one native `change` on the input, so `DIAGNOSIS_SELECTED` is dispatched once per selection (6.8). Clicking the already selected card fires no `change` and dispatches nothing.
- The attempts counter stays here, `Diagnosis attempts left: N`, with `N = max(0, 2 − attemptsUsed)`, Challenge only (2.5).
- The old `candle-zero-note` ("All measurements spent…") stays removed from this panel, so the zero-candle sentence appears only in the probe instruction.

### topbar.ts (Requirement 2)

```ts
import type { GameState } from '../state/gameState.js';
export type RoundState = Exclude<GameState, { screen: 'splash' }>;
export function topbarHtml(round: RoundState): string;
```

The dialog buttons come from `availableDialogs(round)` (read-only, `src/state/workshop.ts`), in that order, each labelled by `dialogButtonLabel(id, round)`. Nothing is hardcoded, so Hints appears only where the state module allows it (Learning on `playing` and `failure`), and Explanation appears on `success` and `ended` as today. `availableDialogs` already lists Evidence before Rules, so 2.1 and 2.8 hold.

```html
<header class="topbar">
  <h1 class="topbar__title">Haunted Bench</h1>
  <span class="badge badge--mode">Challenge</span>
  <span class="badge badge--difficulty">Easy</span>
  <div class="topbar__candles" id="candle-panel">…candle indicator markup (Challenge only)…</div>
  <nav class="topbar__actions" aria-label="Panels">
    <!-- one button per id in availableDialogs(round): -->
    <button type="button" class="panel-btn" data-open-dialog="<id>" data-focus-key="open:<id>" aria-haspopup="dialog"><dialogButtonLabel></button>
  </nav>
</header>
```

- The candle indicator HTML is produced by a new exported `candleIndicatorHtml(playing)` in `candleIndicator.ts`; `renderCandleIndicator` keeps its signature and assigns that string. The `(placeholder art)` span is dropped from the markup. The header can then be built as a pure string, with no `querySelector` after the fact. `candleIndicatorHtml` must not emit the zero-candle sentence.
- Learning mode: no candle container, no status note. Header never contains the attempts counter.
- `renderShell` in `app.ts` becomes: `app.innerHTML = '<div class="workshop">' + topbarHtml(round) + symptom + '<main class="stage" id="stage"></main></div>'`.

#### Header sizing (2.9, 2.10)

64 px is a **target minimum height** on a Desktop_Viewport. The header may wrap and grow, and it never clips a control:

- `.topbar` sets `min-height: 4rem` (64 px at a 16 px root) and `display: flex; flex-wrap: wrap; align-items: center`. It sets no `height`, `max-height` or `overflow` (any of these would allow clipping).
- If text zoom, a long label or extra buttons make the content taller, the header wraps and grows. Controls stay visible.
- Growth beyond 64 px is allowed provided no control is clipped, but every extra pixel consumes the desktop height budget (see Height budget).
- The manual check records the measured header height and whether all controls are on one row at 1024 × 700, 100% zoom. A header above 64 px with every control visible is reported as a finding, not as a failure, and is not clipped to fit.

### Symptom line

The symptom stays as a full-width paragraph directly under the header (outside the header, inside the same single-gap flow). It is shown on `playing` and `failure` as today. It is budgeted at two lines (estimate 42 px) because the longest scenario symptom is about 100 characters and wraps at narrow desktop widths.

### Focus and re-render

This is a **view-layer change only**. It changes no game state, adds no dispatch, and touches no reducer. `DIAGNOSIS_SELECTED` still dispatches exactly once per `change` event (6.8); restoring focus fires no `change`, `click` or `input` event.

`app.ts` already rebuilds the DOM on every dispatch. New behavior in `render()`:

1. Before `renderScreen`: if `document.activeElement` is inside `#app`, record its closest `[data-focus-key]` value. Also record `scrollLeft` of `.circuit-scroll` (if present).
2. After `renderScreen`, `bindDialogTriggers` and before `refreshDialog`: restore `scrollLeft` first, then call the pure helper below with the new DOM's keys, and `focus()` the returned element. Setting `scrollLeft` before `focus()` keeps the focused test point from re-scrolling the panel to an unexpected position; call `focus({ preventScroll: true })`.

```ts
// focusRestore.ts (pure, unit-testable)
export interface FocusCandidate { key: string; disabled: boolean }
export function resolveFocusKey(
  recordedKey: string | null,
  candidates: readonly FocusCandidate[],
  dialogOpen: boolean,
): string | null; // null when: no recorded key, a dialog is open, key absent, or target disabled
```

The helper returns `null` (restore nothing) when a dialog is open, when nothing was focused inside `#app`, when the recorded element no longer exists, or when it is disabled. Restoration therefore never steals focus from an open dialog and never throws on a missing element. The scroll position is restored independently of the focus result.

Keys: `tp:TPn`, `dx:<FaultId>`, `measure`, `submit`, `open:<DialogId>`. Effects:

- Keyboard play works: Enter/Space on a test point keeps focus on that point; arrow keys inside the radio group keep moving after each re-render, one `DIAGNOSIS_SELECTED` per arrow press.
- The dialog is untouched. When it is open, focus is in the dialog (outside `#app`), so step 1 records nothing. `dialogController`'s own focus-key logic for the hint button is unchanged. On close, focus still returns to the `[data-open-dialog]` trigger (8.5).
- When the Measure button becomes disabled by that click (last candle), the key resolves to a disabled element and focus is not restored; the browser leaves focus on the document, as it does today.

## Data Models

No game-state model changes. New view-level types are the ones listed above (`ProbeGuidance`, `TpGeometry`, `CardInfo`, `CardText`, `RoundState`, `FocusCandidate`).

### CSS tokens (`style.css`, `:root`)

```css
:root {
  --panel-gap: 0.75rem;
  --font-sans: system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --font-mono: 'Courier New', monospace;
  --hit-min: 44px;
  --focus-color: hsl(40, 80%, 60%);   /* existing value from workshop.css */
}
```

Rules:

- `body` and `.meter-display` use `var(--font-mono)` (replacing the two literal stacks). `.probe-instruction`, `.measure-help`, `.dx-card`, `h2`, `h3`, `.diagnosis-panel h3` use `var(--font-sans)`. `.topbar__title`, `.meter-display`, `.probe-status` use `var(--font-mono)` (7.2, 7.3, 7.5). `button { font-family: inherit }` is kept.
- Every `gap`/`row-gap` on `.workshop`, `.playing-grid`, `.col-left`, `.col-right` is `var(--panel-gap)` (1.4). `body` padding stays `0.5rem 1rem`.
- No panel gets `flex-grow`, `height` or `overflow: hidden`; the current `#circuit-panel svg { max-height: 30vh }` is removed (1.3, 1.6). `.topbar` uses `min-height` and `flex-wrap` only (see Header sizing). `.circuit-scroll` uses `overflow-x: auto` (never `hidden`) and the circuit SVG inside it has `min-width: 36rem`. `.evidence-log { max-height: 200px; overflow-y: auto }` in `style.css` is left alone for non-dialog use; it is already `none`/`visible` inside the dialog.
- `button { min-height: var(--hit-min) }`, `.panel-btn`, `.hb-dialog__close`, `.submit-btn` drop their 2.25–2.5rem minimums; `.measure-btn` keeps `min-width: var(--hit-min)`; `.dx-card { min-height: var(--hit-min) }` (8.2). Test points get their 44 px from the scaled hit rect (see Scaled text and hit areas).
- Font sizes below 0.875rem are raised (list under Research findings). All CSS font sizes stay in rem (8.3). SVG text uses unitless viewBox sizes, exempt from the rem rule and governed by the computed-size minimums in 4.6.
- No `transition` or `animation` is added. The existing `.darkness-overlay` transition and its `prefers-reduced-motion` reset in `lighting.css` are the only motion in the stylesheets (8.6).
- Focus: the existing 2px `:focus-visible` rule for buttons, summary and inputs stays. New: `.dx-card:focus-within { outline: 2px solid var(--focus-color); outline-offset: 2px }` and `.tp:focus-visible .tp-focus { stroke: var(--focus-color) }` (stroke 3 units renders at 3 × 0.72 = 2.16 px at the minimum scale, so at least 2 px). The color is bright against every adjacent background (above 5:1) (8.4).
- No new hue: every new rule uses colors already present in the stylesheets or in `circuitSvg.ts` (`#e55`, `#333`, `#c8b48a`, `#8a7a5a`) (7.1).

### Diagnosis card colors and contrast (7.4)

Approximate WCAG ratios, computed from the existing palette values:

| State | Background | Name text | Pair text | Border |
|---|---|---|---|---|
| default | `hsl(220, 15%, 10%)` | `hsl(35, 60%, 80%)` (≈12:1) | `hsl(35, 50%, 75%)` (≈10:1) | `hsl(35, 30%, 30%)` |
| hover | `hsl(30, 40%, 20%)` | same (≈9:1) | same (≈8:1) | `hsl(35, 40%, 40%)` |
| focus | as default or selected | same | same | outline `--focus-color`, 2 px |
| selected | `hsl(30, 40%, 26%)` | same (≈6.4:1) | same (≈5.6:1) | `hsl(40, 70%, 55%)`, check glyph `hsl(40, 70%, 65%)` |

Cards have no disabled state, so there is no reduced-opacity case. `.probe-instruction` uses `hsl(35, 60%, 80%)` and `.measure-help` uses `hsl(40, 60%, 55%)` (≈7.6:1) on `hsl(220, 15%, 10%)`. The circuit panel gets the same background and border as the other panels so the SVG contrast base is defined.

## Layout

### Decision: two columns on desktop, one column below `64rem`

```css
.playing-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--panel-gap); }
@media (min-width: 64rem) { .playing-grid { grid-template-columns: minmax(0, 1fr) 19rem; } }
```

Why not a single column on desktop: by estimate, a full-width circuit is about 290 px tall (968 × 240 / 800), and the stacked panels (header 64, symptom 42, circuit 290 + 52, multimeter 140, diagnosis in a two-card-wide grid about 250, gaps 48, padding 16) would total about 890 px, above 700 px. Two columns are estimated to total much less (below). Requirement 1.5 only forces one column for Compact_Viewport, which this satisfies. The media query uses `rem`, so text-size zoom also moves to the compact layout earlier, which is the safer direction.

### Height budget at 1024 × 700, 100% zoom: ESTIMATE, not measured

Every number in this table comes from assumed sizes (line heights, paddings, SVG aspect ratio), not from a browser. The worst case is Challenge, Hard, four cards. **Whether the screen fits in 700 px is unverified.**

Assumed content width: 1024 − 2 × 16 (body padding) = 992 px. Right column 304 px, gap 12 px, left column 676 px, circuit inner width about 652 px (above the 576 px minimum, so the SVG fills the panel and scale is about 0.815).

| Item | Estimated px | Assumption |
|---|---|---|
| Body padding top + bottom | 16 | `0.5rem` × 2 |
| Header | 64 | target minimum height (2.9); grows if content wraps |
| Gap | 12 | `--panel-gap` |
| Symptom (2 lines) | 42 | 15 px × 1.4 × 2 |
| Gap | 12 | |
| Stage | 400 | max(left 400, right 394) |
| Total | about 546 | estimate only |

The header figure rose from 58 to 64 because 2.9 now makes 64 px the target minimum, so the previous "about 540" is recomputed to about 546. The circuit height is unchanged by the larger text (the viewBox stays 240 units, and the desktop SVG width is above the minimum), so no other number moves. If the header wraps, each extra row adds its height to this total.

Left column estimate: circuit panel about 248 (24 padding + 196 SVG at 652 × 0.3 + 28 instruction line and gap) + gap 12 + multimeter about 140 (24 padding, label 20, display 40, probe status 20, help 21, row gaps 15) = 400.

Right column estimate: diagnosis panel about 394 (24 padding, heading 24, attempts note 21, legend 21, four cards at 53 px with 8 px gaps = 236, 8 gap, submit 44, 16 slack).

**Required measurement before acceptance.** In a real browser at 1024 × 700 and 100% zoom, measure both Challenge/Hard with four cards and Learning/Easy, and record:

- `document.documentElement.scrollHeight` and `window.innerHeight`
- header height (`.topbar` `getBoundingClientRect().height`)
- height of each panel: circuit, multimeter, diagnosis (and the symptom line)

If `scrollHeight` is greater than `innerHeight` (700), the layout is adjusted before the feature is accepted. Candidate adjustments, in order: a shorter circuit within the 800 × at-least-240 viewBox constraint (1.2 keeps 240 as the floor, so the room here is the SVG scale and annotation spacing, not the viewBox), a tighter symptom line (one line with ellipsis is not allowed because it would clip text; shorten padding instead), smaller card padding while keeping 44 px height, and smaller panel padding. The header cannot be shrunk below its 64 px target minimum. Compact layouts at other sizes are not part of this budget; they scroll vertically by design.

### Compact behavior (< 64rem)

One column in DOM order Header → Symptom → Circuit → Multimeter → Diagnosis (1.5). The header wraps (`flex-wrap: wrap`; 2.10). The circuit SVG keeps `min-width: 36rem` inside an `overflow-x: auto` wrapper so test-point labels compute to at least 14 CSS px and hit areas stay above 44 px. Horizontal scrolling happens inside the circuit panel only; the page never scrolls horizontally at 320–1023 px (8.1). Diagnosis cards are a single column; on widths above 36rem they use `grid-template-columns: repeat(2, minmax(0, 1fr))`.

### Zoom behavior

Browser zoom shrinks the CSS viewport. At 200% on a 1920 px display the CSS width is 960 px, below `64rem`, so the compact layout applies, stacked and scrollable. At 200% on a 1024 px-wide window the CSS width is 512 px, same layout. The page scrolls vertically, all controls are reachable, and no panel is clipped.

### Wireframes

Desktop (≥ 64rem, 1024 × 700; schematic, not to scale):

```
+------------------------------------------------------------------------------+
| Haunted Bench [Challenge][Easy]  (|)(|)(|)(|)(|) 3 of 5      [Evidence (2)][Rules] |  <= header, target min 64 px
+------------------------------------------------------------------------------+
| The lamp glows a weak orange, far dimmer than it should. Fog is rolling in.  |  <= symptom
+--------------------------------------------------------+---------------------+
| CIRCUIT PANEL                                          | DIAGNOSE THE FAULT  |
|   9V   W1        SW1       W2     LAMP1 100Ω   W3      | Attempts left: 2    |
|  (o)------(o)------(o)------(o)--------(o)------(o)==  | Select the faulty   |
|  TP1      TP2      TP3      TP4        TP5     TP6     | component:          |
|  BAT+     [R]TP2    ...                       GND      | +-----------------+ |
|  Select a test point for the red probe.                | |Resistive wire W1| |
+--------------------------------------------------------+ |TP1–TP2        ✓| |
| MULTIMETER                         +------------------+ | +-----------------+ |
| DC voltage                         |                  | | | …3 more cards…  | |
| [ 3.21 V DC                      ] |     Measure      | | +-----------------+ |
| Red: TP2   Black: —                |                  | | [Submit Diagnosis]  |
| Measure is unavailable: …          +------------------+ |                     |
+--------------------------------------------------------+---------------------+
```

Compact (< 64rem), scrolls vertically:

```
+--------------------------------+
| Haunted Bench [Challenge][Easy]|
| (|)(|)(|)(|)(|) 3 of 5        |   <= header wraps
| [Evidence (2)] [Rules]         |
+--------------------------------+
| Symptom text …                 |
+--------------------------------+
| CIRCUIT (pans sideways inside) |
| Select a test point for the …  |
+--------------------------------+
| MULTIMETER                     |
+--------------------------------+
| DIAGNOSE THE FAULT (cards)     |
| [Submit Diagnosis]             |
+--------------------------------+
```

## Requirement Traceability

| Req | Design decision |
|---|---|
| 1.1, 1.7 | Two columns ≥ 64rem. The about-546 px figure is an estimate; fit is accepted only after the browser measurement; normal page scroll otherwise. |
| 1.2 | `CIRCUIT_VIEWBOX` 800 × 240 (height unchanged by the larger text; vertical-space check in the geometry section). |
| 1.3, 1.4, 1.6 | No `flex-grow`, `height` or `overflow: hidden` on panels or the header; `--panel-gap` used by all panel gaps; `max-height: 30vh` removed; the circuit scroll wrapper uses `overflow-x: auto`. |
| 1.5 | Single column below `64rem`, DOM order circuit → multimeter → diagnosis. |
| 2.1–2.4, 2.7, 2.8 | `topbarHtml` with buttons from `availableDialogs`; attempts counter moved to the diagnosis panel (2.5). |
| 2.6 | `.topbar__title` uses `--font-mono`. |
| 2.9, 2.10 | 64 px target minimum: `.topbar` uses `min-height: 4rem` and `flex-wrap: wrap`, never `height`, `max-height` or `overflow`; growth allowed, never clipped; measured height recorded manually. |
| 3.1–3.5, 3.7, 3.8 | `probeGuidance` table; one `role="status"` instruction element; sans-serif ≥ 0.875rem; probe rules untouched. |
| 3.6 | Row 1 of the guidance table; the sentence is rendered once, in the Probe_Instruction. |
| 4.1–4.4, 4.8, 4.9 | Geometry table, marker badges, `tpAriaLabel`, annotations. |
| 4.5 | `PROBE_STYLE`: fill OR outline ≥ 3:1 vs panel, letter ≥ 4.5:1 vs fill, fills differ, B keeps `#333` fill with a `#c8b48a` outline of at least 2 units. |
| 4.6 | `TP_LABEL_FONT_UNITS` = 20 (14.4 px at 320 px) and `SVG_TEXT_FONT_UNITS` = 17 (12.24 px, and at least 14 units); `minScaledFontPx`; scaled-size table. |
| 4.7 | Click, Enter and Space handlers bound on `.tp` groups. |
| 4.10 | Wrapper `overflow-x: auto`, SVG `min-width: 36rem`; hit rect 92 × 95 px minimum (`minScaledHitPx`); no page-level horizontal scroll. |
| 5.1, 5.7–5.10 | Multimeter markup with `DC voltage`; same enablement as the reducer; blank reading on probe change. |
| 5.2–5.4 | `measureHelp` for steps `red` and `black` only; enabled case has no help. |
| 5.5, 5.6 | Row 1: `measureHelp` null, no `measure-help` element, no `aria-describedby`; `aria-describedby` only while the help element exists. |
| 6.1–6.14 | Label cards, `cardText` map and fallback, `change`-only dispatch, `listbox` removed, other screens keep `FAULT_LABELS`. |
| 7.1–7.5 | Existing palette only; `--font-sans`/`--font-mono` tokens; contrast tables. |
| 8.1 | Panel-local scroll for the circuit, page never scrolls horizontally; manual check at 320 px. |
| 8.2 | `--hit-min`; scaled hit rect formula and test (92.2 × 95.0 px minimum); manual `getBoundingClientRect` check. |
| 8.3 | CSS font sizes in rem; SVG text exempt but bounded by 4.6. |
| 8.4–8.6 | Focus rings; dialogs untouched; no new transitions. |
| 9.1–9.8, 9.10 | Only `src/render`, CSS and render tests change; focus restore is view-only. |
| 9.9 | Disabled Measure at zero candles; the prompt appears once, in the Probe_Instruction. |
| 10.1–10.4, 10.6 | Test strategy below. |
| 10.5 | Checks listed under Rewriting layoutGuards.test.ts, including the zero-candle once-only check. |
| 11.1–11.5 | Manual verification section. |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Reflection: the per-step guidance criteria (3.1–3.3, 3.6, 5.2–5.5) collapse into one function property. The markup criteria for the instruction, the multimeter and the blank reading share one reachable-state generator, so they form one property. Marker count, position, style, labels, annotations and font sizes are one SVG property. Header criteria are one property. The attempts counter is separate because it lives in a different component. Card structure criteria are one property, and the name table is another. Focus-key resolution is its own pure function and its own property.

### Property 1: Probe guidance is total and follows the table

For any mode, any candle count from −1 to 5, and any probe placement (including the unreachable red-null, black-set case), `probeGuidance` returns exactly one of the four instruction strings; the zero-candle string when mode is Challenge and candles ≤ 0; otherwise the red, black or measure string according to which probes are placed. `measureEnabled` is true if and only if both probes are placed and not (Challenge and candles ≤ 0). `measureHelp` is non-null if and only if the step is `red` or `black`, and it is null in the zero-candle case and when `measureEnabled`.

**Validates: Requirements 3.1, 3.2, 3.3, 3.6, 5.2, 5.3, 5.4, 5.5**

### Property 2: Circuit and multimeter markup agree with the guidance

For any reachable playing state (generated by applying random sequences of `TEST_POINT_CLICKED`, `MEASURE` and candle-count overrides with `applyEvent` from a start state), the circuit markup contains exactly one probe instruction, equal to `probeGuidance(state).instruction`, inside one element with `role="status"`; the multimeter markup contains "DC voltage"; the Measure button carries `disabled` if and only if `measureEnabled` is false; the `measure-help` element exists if and only if `measureHelp` is non-null (so never in the zero-candle case and never when the button is enabled), has `role="status"`, and the button has an `aria-describedby` pointing at its id if and only if that element exists; the displayed reading is the blank dash immediately after any probe-changing click; and in the full playing-screen markup (header, circuit, multimeter and diagnosis panel together) the zero-candle sentence occurs exactly once when mode is Challenge and candles ≤ 0, and zero times otherwise.

**Validates: Requirements 3.4, 3.5, 3.6, 5.1, 5.4, 5.5, 5.6, 5.8, 9.8, 9.9**

### Property 3: Circuit markup shows every label, annotation and exactly the placed markers

For any valid probe placement (red and black each null or a test point, never equal), the circuit markup has viewBox width 800 and height at least 240; contains the labels TP1 to TP6, "BAT+" and "GND"; contains exactly one "R" marker if red is placed and none otherwise, exactly one "B" marker if black is placed and none otherwise, each inside the group of its test point; for each marker the fill or the stroke has at least 3:1 contrast against the panel colour, the letter has at least 4.5:1 contrast against the marker fill, the R and B fills differ, and the B marker has fill `#333`, a `#c8b48a` stroke of width at least 2 and a `#c8b48a` letter; every TP label has `font-size` equal to `TP_LABEL_FONT_UNITS`, every other `font-size` attribute is at least `SVG_TEXT_FONT_UNITS` and at least 14, `minScaledFontPx(TP_LABEL_FONT_UNITS)` is at least 14 and `minScaledFontPx` of every other font size in the markup is at least 12 (so the computed sizes hold at the 320 px viewport); and each test point's `aria-label` contains its name and contains "red" or "black" if and only if that probe is on it.

**Validates: Requirements 1.2, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.8, 4.9**

### Property 4: Header composition depends only on mode and screen

For any round state (any screen except splash, either mode, either difficulty, any candle count and attempts used), the header markup contains the title "Haunted Bench", a mode badge whose text is exactly "Challenge" or "Learning" and a difficulty badge whose text is exactly "Easy" or "Hard", and exactly one button per id in `availableDialogs(state)`, in that order, each with `data-open-dialog` equal to its id and text equal to `dialogButtonLabel(id, state)`. The Evidence button comes before the Rules button, and Hints appears if and only if `availableDialogs(state)` contains it (Learning on `playing` and `failure`). The header contains the candle indicator if and only if the mode is Challenge, and never contains "Diagnosis attempts left" or the Learning status note.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.7, 2.8, 9.6**

### Property 5: Attempts counter matches attempts used

For any mode and any attempts used from 0 to 3, the diagnosis panel markup contains "Diagnosis attempts left: N" with N = max(0, 2 − attemptsUsed) if and only if the mode is Challenge.

**Validates: Requirements 2.5**

### Property 6: Diagnosis cards mirror the scenario and the selection

For any scenario and any selection that is null or one of the scenario's candidates, the diagnosis markup contains one radio input per candidate, in the scenario's order, each inside a `label`, each card with a name line followed by a pair line; exactly the selected card has the selected class, a checked input and a visible check glyph (none when the selection is null); the submit button is disabled if and only if the selection is null; and the markup contains no `role="listbox"`.

**Validates: Requirements 6.2, 6.4, 6.7, 6.9, 6.11, 6.12**

### Property 7: Card text is bounded, and unmapped faults fall back to the label

For any fault id that has a mapping, the component name has 1 to 24 characters and the pair matches `TPn–TPm`. For any fault id and any mapping that omits it, `cardText` returns the `FAULT_LABELS` text as the name and no pair, and the rendered card is still a selectable radio.

**Validates: Requirements 6.3, 6.13**

### Property 8: Focus restoration never targets a missing, disabled or dialog-blocked element

For any recorded focus key (or none), any list of candidate keys with disabled flags, and any dialog-open flag, `resolveFocusKey` returns a key if and only if no dialog is open, a key was recorded, a candidate with that key exists, and that candidate is not disabled; in that case the returned key equals the recorded key. In every other case it returns null.

**Validates: Requirements 6.8, 8.5, 9.1**

## Error Handling

- **Unreachable probe state** (black set, red null): `probeGuidance` row 2 applies; nothing throws.
- **Out-of-range candle count** (negative): treated as ≤ 0, as `candleStates` already clamps.
- **Zero candles with probes placed or missing**: row 1 applies; the button is disabled, no help element and no `aria-describedby` are rendered, and the prompt appears once, in the Probe_Instruction.
- **Unmapped fault id**: label-only card, still selectable (6.13).
- **Missing DOM during tests**: renderers use `querySelector(...)?.` and `querySelectorAll(...).forEach`, so the fake element works.
- **Focus-restore target missing, disabled, or a dialog is open**: `resolveFocusKey` returns null, nothing is focused, nothing throws, no event is fired.
- **Missing `.circuit-scroll` on restore** (for example on screens without the circuit): the scroll save and restore steps are skipped.
- **Unknown `data-tp` value in a click handler**: ignored; the existing cast is kept but the handler dispatches only for the six known ids.
- **Disabled Measure activation**: native `disabled` blocks the event, no listener is bound, and the reducer ignores `MEASURE` anyway (5.10).
- **Header content taller than the target**: the header wraps and grows; nothing is clipped (2.9, 2.10). The growth consumes height budget and is reported by the manual check.
- **Circuit narrower than its minimum width**: the wrapper scrolls inside the panel; the SVG is never scaled below 36rem, so label and hit sizes hold (4.6, 4.10).

## Testing Strategy

Property-based testing applies: guidance, SVG markup, header, cards, card text and focus-key resolution are pure functions of state with large input spaces. Layout, scrolling and visual criteria cannot be asserted in the node environment (no DOM, no layout engine), so they use CSS-text checks, constant-derived size checks, or the manual checklist.

**Library and configuration.** `fast-check` (already in `devDependencies`), `numRuns: 100` minimum per property, one property test per correctness property. Each carries a comment of the form `// Feature: workshop-ui-polish, Property N: <title>`. Generators build `PlayingState` values by spreading a start state (as `dialogs.test.ts` does) and by applying `applyEvent` from `state/transitions.ts` (read-only use).

**Files.**

| File | Content |
|---|---|
| `src/render/__tests__/probeGuidance.test.ts` | Property 1; table examples. |
| `src/render/__tests__/workshopMarkup.test.ts` | Properties 2–7, using `fakeEl()`; examples for display kinds (5.7). |
| `src/render/__tests__/focusRestore.test.ts` | Property 8; examples for each null case. |
| `src/render/__tests__/cssRules.test.ts` | CSS-text checks and constant-based size checks (below), reading `src/*.css` with `node:fs`. |
| `src/render/__tests__/layoutGuards.test.ts` | Rewritten as below. |
| `src/render/__tests__/screenAssert.ts` | Shared `expectScreen` helper (not a `.test.ts`, so not collected). |

No file under `src/simulation`, `src/scenarios`, `src/state` or `src/persistence` is modified (9.10). `dialogs.test.ts` guards (`if (s.screen !== 'playing' ...) throw`) throw rather than skip, so they stay.

### Rewriting layoutGuards.test.ts (Requirement 10)

```ts
export function expectScreen<S extends GameState['screen']>(
  state: GameState, screen: S, mode: GameMode,
): asserts state is Extract<GameState, { screen: S }> {
  if (state.screen !== screen) {
    throw new Error(`Expected screen "${screen}" but got "${state.screen}" (mode: ${mode})`);
  }
}
```

- Each `if (failed.screen === 'failure') { … }`, `success`, `ended` guard is replaced by `expectScreen(state, 'failure' | 'success' | 'ended', mode)` followed by the render call (10.1, 10.2, 10.4).
- `collect()` becomes a lazily memoized `getSamples()` called from inside each `it`, so a wrong screen fails that test with the message above instead of failing at file load.
- The dialog loop iterates `availableDialogs(s)` and asserts `dialogView(...)` is non-null, and asserts null for unavailable ids; the `if (view !== null)` skip is removed.
- Named samples: `failure challenge`, `failure learning`, `success challenge`, `success learning`, `ended challenge`, `ended learning`, each stored with its expected screen. One test asserts all six names exist and each state's screen equals the name's screen (10.3).
- A source-scan test reads every `src/render/__tests__/*.test.ts` and fails if it finds `if (… .screen === '…')` blocks that wrap a render or `samples.push` (10.2, 10.4).
- Requirement 10.5 checks, each a named function that throws when its item is missing, with one run on real markup and one negative run on markup with the item removed:
  1. the three probe instructions (red, black, measure); 2. "DC voltage"; 3. TP1–TP6 labels with both probes placed; 4. R and B markers; 5. the Measure_Help strings for the two probe-missing reasons (no red, no black); 6. zero candles in Challenge: the single Probe_Instruction contains the zero-candle prompt, the Measure_Button is disabled, no `measure-help` element is rendered, no `aria-describedby` is present, and the prompt occurs exactly once in the playing-screen markup; 7. card structure (radio inside a label, name line, pair line).
- Kept unchanged: the minimum font-size check (0.875rem / 14), the "never hides overflow" check, and the circuit-label check (10.6). The tests that use them now also cover the new markup.

### CSS-text and constant checks (`cssRules.test.ts`)

| Criteria | Check |
|---|---|
| 1.3, 1.4, 1.6, 7.5 | `--panel-gap` and `--font-sans` each defined once; panel gaps use `var(--panel-gap)`; no `overflow: hidden`; no `flex-grow` or fixed `height` on panel selectors; every `font-family` is a `var(...)` or `inherit`, with literal stacks only in `:root`. |
| 2.9, 2.10 | `.topbar` declares `min-height` (4rem) and `flex-wrap: wrap`, and declares no `height`, `max-height` or `overflow`. |
| 1.5 | Two-column `grid-template-columns` only inside `@media (min-width: 64rem)`. |
| 3.7, 6.10, 7.2, 7.3 | Font family tokens and sizes ≥ 0.875rem on `.probe-instruction`, `.measure-help`, `.dx-card`; mono on title, reading, probe status. |
| 7.4 | Parse the declared colors per state and compute WCAG ratios: card default, hover, focus, selected; instruction; help (each ≥ 4.5:1). |
| 4.5 | Using `PROBE_STYLE` and the panel background: for each of R and B, `max(contrast(fill, panel), contrast(stroke, panel)) ≥ 3`; R fill vs panel ≥ 3:1; B outline (`#c8b48a`) vs panel ≥ 3:1 and stroke width ≥ 2; R letter vs R fill ≥ 4.5:1; B letter vs B fill ≥ 4.5:1; R fill and B fill are different colours; B fill is dark (`#333`). |
| 4.6 (a) | Scaled font sizes from constants: `minScaledFontPx(TP_LABEL_FONT_UNITS)` ≥ 14 (14.4 expected); `minScaledFontPx(SVG_TEXT_FONT_UNITS)` ≥ 12 (12.24 expected); `SVG_TEXT_FONT_UNITS` ≥ 14. For any root size ≥ 16 px the results are at least these values (they grow linearly with root size). |
| 4.10, 8.2 (a) | Scaled hit size from constants: `minScaledHitPx(16)` width and height are each ≥ 44 (92.16 and 95.04 expected). The CSS text must contain `min-width: 36rem` on the circuit SVG, and its number must equal `CIRCUIT_MIN_WIDTH_REM`, so the constant and the stylesheet cannot drift. `.circuit-scroll` declares `overflow-x: auto` and never `hidden`. Hit rect width < spacing (128 < 132) so neighbours do not overlap. |
| 8.4 | Focus colour vs each adjacent background ≥ 3:1; `.dx-card:focus-within` outline width ≥ 2px. |
| 6.5, 6.6 | `:hover` changes border or background. |
| 7.1 | Every color literal in the new rules is in an allow-list of the palette values that existed before the change. |
| 8.3 | Every CSS `font-size` uses `rem`. |
| 8.6 | No `transition` or `animation` outside `lighting.css`. |

### Not verifiable by unit tests (manual checklist, Requirement 11)

1.1 (fit and measured heights), 1.7 (scroll), 2.9 and 2.10 (measured header height and wrap), 4.6 and 4.10 (rendered text and hit sizes, b), 4.7 and 6.8 (real events), 8.1 (no horizontal page scroll), 8.2 (rendered hit sizes, b), 8.5 (dialog focus), keyboard focus and scroll restoration, and the visual side of 6.1, 6.5, 6.6.

## Manual Verification (Requirement 11)

The implementer does not run either command and says so in the final report. Both match `package.json` scripts, so there is no mismatch to report.

```
npx vitest --run
```

```
npm run build
```

Every measurement below is **UNVERIFIED** until it is actually performed in a browser. The final report marks each one as UNVERIFIED unless the implementer did it.

| # | Scenario | Pass condition |
|---|---|---|
| 1 | Desktop fit, 1024 × 700, 100% zoom, run twice: Challenge/Hard with four cards, and Learning/Easy | Record `document.documentElement.scrollHeight` vs `window.innerHeight`, the measured header height (`.topbar` `getBoundingClientRect().height`), and the height of each panel (symptom, circuit, multimeter, diagnosis). Pass: no vertical page scrollbar (scrollHeight ≤ innerHeight) and all header controls visible. Growth of the header beyond 64 px is allowed provided no control is clipped; record it as a finding, and note that it consumes the height budget (each extra px counts toward scrollHeight). If scrollHeight exceeds 700, adjust the layout before acceptance. The estimate of about 546 px is UNVERIFIED. |
| 2 | 200% browser zoom | Layout is one column in the order header, circuit, multimeter, diagnosis; page scrolls vertically; no panel is clipped; every control reachable. |
| 3 | 320 CSS px wide viewport, 16 px root font | No horizontal page scrollbar; the circuit pans inside its own panel; the probe instruction, Measure and Submit stay reachable by vertical scroll. Record the rendered SVG width (expect 576 px, scale 0.72). Record `getBoundingClientRect()` height of each `.tp-label` text (TP1–TP6) and compare with the formula `20 × (svg_width / 800)` (expect about 14.4 px; the text box height is at least the font size) and record `getBoundingClientRect()` width and height of each of the six `.tp-hit` rects: each must be at least 44 × 44 CSS px (expected about 92 × 95). UNVERIFIED until measured. |
| 3b | 1024 CSS px wide viewport | Record the rendered SVG width (expect about 652 px, scale about 0.815). Record `getBoundingClientRect()` of each `.tp-label` and `.tp-hit`: label at least 14 px (expected about 16.3), hit rect at least 44 × 44 (expected about 104 × 108). Cross-check against `computed = svgFontUnits × (renderedSvgWidthPx / 800)` and `hit_css_px = hit_units × (rendered_svg_width_px / 800)`. UNVERIFIED until measured. |
| 4 | Keyboard only | Tab reaches header buttons, every test point, Measure, every diagnosis card, Submit; Enter/Space place probes and focus stays on the same point; at 320 px, tabbing to a test point scrolls it into view inside the circuit panel and a probe click does not reset the panel's scroll position (`scrollLeft` is restored); arrow keys change the card selection one card per press and focus stays on the new card; with a dialog open, a re-render does not move focus out of the dialog; Escape closes dialogs and focus returns to the trigger. |
| 5 | Challenge mode | Candles show in the header; "Diagnosis attempts left: N" is in the diagnosis panel, not in the header; after the last candle the Measure button is disabled, the "No candles left…" prompt appears exactly once on the screen (the probe instruction under the circuit), and the multimeter shows no help line. |
| 6 | Learning mode | No candles and no status note in the header; the Hints button appears on `playing` and `failure` only (as `availableDialogs` decides) and follows Evidence and Rules; measuring never disables Measure. |

## Decisions

The four requirement changes below were approved and are reflected in `requirements.md` and in this design.

1. **Marker contrast (4.5).** The marker rule is "fill OR outline at least 3:1 against the panel", with the letter at least 4.5:1 against its fill and different fills. The black probe dot and the B marker keep a dark `#333` fill with an amber `#c8b48a` outline of at least 2 units and an amber "B". The contrast table and tests check the rule as written.
2. **Zero-candle prompt (3.6, 5.5, 5.6, 9.9, 10.5).** The sentence appears exactly once on the playing screen, in the Probe_Instruction. There is no Measure_Help in the zero-candle case, Measure_Help is rendered only for no-red and no-black, and `aria-describedby` exists only while the help element exists.
3. **Header height (2.9, 2.10).** 64 px is a target minimum height on desktop. The header may wrap and grow, `.topbar` uses `min-height` and `flex-wrap`, and never `height`, `max-height` or `overflow`.
4. **Rendered SVG text size (4.6, 4.10, 8.1–8.3).** Test_Point labels compute to at least 14 CSS px at a 320 px viewport, other SVG text to at least 12 CSS px and 14 units, using `computed = svgFontUnits × (renderedSvgWidthPx / 800)`. The design uses 20 and 17 units and a 36rem minimum SVG width. Horizontal scrolling stays inside the circuit panel.

One item remains open:

- **Desktop fit (1.1) is unverified.** The about-546 px height is an estimate. Acceptance depends on the browser measurement at 1024 × 700 and 100% zoom (Manual Verification, scenario 1). Focus restoration stays view-layer only: no dispatch and no state change.
