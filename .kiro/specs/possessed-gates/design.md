# Design Document: Possessed Gates

## Overview

Possessed Gates is a seven-level deduction game built in TypeScript with plain DOM strings and inline SVG. A hidden gate (or fault) drives a lantern. The player toggles one to three pumpkin switches, spends one of three candles per test, and identifies the rule with at most two guesses.

`src/render/app.ts` now boots Possessed Gates directly (`view = 'gates'`, `initApp()` calls `openGates()`, which calls `mountGates`). The electrical workshop source, its tests and `src/render/screens/splash.ts` are kept, but nothing in navigation reaches them.

Design decisions:

- Pure modules hold all rules. Only `controller.ts` touches the DOM.
- Gate behavior is one generalized `evaluate(gate, inputs)` over 1 to 3 inputs, so level data and truth tables cannot drift apart.
- Atmosphere is a pure function whose input type has no field for the hidden behavior.
- Progress is the only persisted data. Round state is never stored.

This document describes what is written in the repository. No test, type-check, build or browser check has been run in the authoring sessions (see Unverified).

## Architecture

```mermaid
flowchart LR
  app[render/app.ts] --> ctl[gates/controller.ts]
  ctl --> game[game.ts reducer]
  ctl --> view[view.ts HTML builders]
  ctl --> prog[progress.ts]
  ctl --> atm[atmosphere.ts]
  view --> scene[scene.ts]
  view --> title[titleScene.ts]
  view --> content[content.ts]
  view --> ev[evidence.ts]
  game --> ev
  game --> lv[levels.ts]
  ev --> lv
  lv --> logic[logic.ts]
  ev --> logic
```

### Modules (`src/gates/`)

| Module | Responsibility |
| --- | --- |
| `logic.ts` | `GateId`, `evaluate`, `supportsArity`, `gateKind`, `allInputVectors`, `inputKey`, `parseInputKey`, `INPUT_NAMES` |
| `levels.ts` | `LEVELS` table, `getLevel`, `LEVEL_COUNT`, `signature` |
| `evidence.ts` | `classify`, `possibleBehaviors`, `matchingCandidates`, `chooseClueInput`, `uniquelySupported`, `explainWrong/Right/Lost`, `GATE_DISPLAY`, `MATCH_SUMMARY`, `AMBIGUOUS_SUBMIT`, `ZERO_CANDLE_CLUE_HINT`, fixed sentences |
| `game.ts` | `GateState`, `reduce`, `newRound`, `isRecorded`, `lanternText`, `canRevealClue`, `matchSummary`, `CANDLES`, `ATTEMPTS` |
| `audio.ts` | `GhostAudio` opt-in Web Audio engine, `AudioCue`, `defaultAudioDeps` |
| `progress.ts` | `CampaignProgress`, validation, load/save, `recordWin`, seen-gate, `setSound`, `setVolume` and preference helpers |
| `atmosphere.ts` | `atmosphereFor`, `ZERO_CANDLE_MESSAGE` |
| `content.ts` | Static strings, `GATE_INFO` labels and descriptions, `MSG`, dialog titles |
| `scene.ts` | Room SVG (viewBox 640x360) from visible state only |
| `titleScene.ts` | Title-screen SVG (viewBox 1200x675): skeleton campfire, calm lower centre |
| `view.ts` | Pure HTML builders, dialog bodies, `UiEvent`, `bindHandlers` |
| `controller.ts` | Screens, dialogs, focus, live regions, storage; exports pure helpers |
| `palette.ts` | Colors and contrast helpers used by the palette test |

`src/gates.css` holds all styling (`.pg-*` classes). `index.html` links it.

## Components and Interfaces

### logic.ts

```ts
type GateId = 'AND'|'OR'|'NOT'|'NAND'|'NOR'|'XOR'|'XNOR'|'BUFFER'|'STUCK_ON'|'STUCK_OFF';
evaluate(g: GateId, inputs: readonly Bit[]): Bit   // RangeError on bad arity or bit
supportsArity(g, n): boolean
```

Arity: NOT and BUFFER take 1 input. STUCK_ON and STUCK_OFF take 1 to 3. The others take 2 or 3.

Definitions, with `ones` the count of 1 inputs and `n` the input count:

| Gate | Output is 1 when |
| --- | --- |
| AND | `ones === n` |
| OR | `ones > 0` |
| NAND | `ones !== n` |
| NOR | `ones === 0` |
| XOR | `ones` is odd (parity) |
| XNOR | `ones` is even, which is NOT XOR |
| NOT | the single input is 0 |
| BUFFER | the single input is 1 |
| STUCK_ON | always |
| STUCK_OFF | never |

`allInputVectors(n)` lists vectors in ascending binary order with the first input most significant. Keys are strings such as `"110"` (A, B, C).

### levels.ts

```ts
interface Level { id; title; inputs: 1|2|3; candidates: GateId[];
                  introduces: GateId[]; verification: string[]; note?: string }
```

### game.ts

```ts
interface GateState {
  level; inputCount; candidates; behavior; inputs: Bit[];
  candles; attemptsLeft; evidence: EvidenceRow[];
  clues: EvidenceRow[]; guided: boolean;
  displayed: 'untested' | Bit; selected: GateId | null;
  pendingRepeat: boolean; status: 'active'|'won'|'lost';
  lastFeedback: { id: string; text: string } | null;
  rejected: GateId[]; revision: number;
}
type GateAction = TOGGLE{index} | TEST | CONFIRM_REPEAT | CANCEL_REPEAT
                | SELECT{behavior} | DIAGNOSE | REVEAL_CLUE | NEW_ROUND{rng, level?}
canRevealClue(s): boolean
matchSummary(s): { count: number; text: string }
```

Reducer rules:

- `NEW_ROUND` is accepted in any status. It picks `candidates[floor(rng() * len)]`, clamped to the last index, sets 3 candles, 2 guesses, all inputs 0, and increments `revision`.
- Any other action on a finished round returns the same object.
- `TOGGLE` ignores an out-of-range index. A valid toggle sets `displayed = 'untested'` and clears `pendingRepeat`.
- `TEST` returns the same state when candles are 0 or a repeat is pending. For a recorded input it sets `pendingRepeat` and the warning. Otherwise it spends a candle, appends a row and sets `displayed`.
- `CONFIRM_REPEAT` spends a candle and adds no row. `CANCEL_REPEAT` clears the flag.
- `SELECT` ignores non-candidates, rejected candidates and the current selection.
- `DIAGNOSE` needs a selection. The matching set is every candidate that agrees with measured rows and clues. If the selection matches and more than one candidate matches, the state keeps its guesses, selection and status and only sets `AMBIGUOUS_SUBMIT` as feedback. If the selection is the only match, the round is won. If the selection does not match, it is rejected and a guess is spent with `attemptsLeft > 1`, and the last such submission loses. If the only match is not the hidden rule, the reducer throws an invariant error.
- `REVEAL_CLUE` is allowed only while active, with 0 candles, no pending repeat and more than one matching candidate. It appends the hidden rule's output for the vector from `chooseClueInput` to `clues`, sets `guided`, and leaves candles unchanged.

`lastFeedback.id` prefixes (`test-`, `repeat-`, `clue-`, `ambiguous-`, `wrong-`, `won-`, `lost-`) let the controller route live-region messages.

**Clues algorithm.** `chooseClueInput(candidates, rows, inputCount)` takes the matching candidates and scans input vectors that have no row (measured or provided). It skips vectors on which all matching candidates agree. Among the rest it prefers the vector that splits the matching candidates into two non-empty groups (the only possible count for a bit output) and, on ties, the one with the smaller larger group. It returns the first best vector in binary order, or null when at most one candidate matches or no vector splits them. The vector depends only on candidates and rows, so it never points at the hidden rule beyond what its output reveals.

### evidence.ts

`classify(candidates, rows)` marks each candidate `possible` or `ruled-out` with its first contradicting row. `matchingCandidates` returns the possible ones. Several can match incomplete evidence, and a match is never called correct. Fixed strings: `MATCH_SUMMARY(n)` ("N rules match your evidence. Test another input combination." or "Your evidence identifies one rule. Select it to unlock the next level."), `AMBIGUOUS_SUBMIT` ("This rule fits, but your tests have not distinguished it yet.") and `ZERO_CANDLE_CLUE_HINT`.

- `explainWrong(guess, measured, clues)`: names the first contradicting measured row, then the first contradicting clue ("Provided clue ..."), for example "Row A=0, B=0 lit the lantern, but AND would leave it off." Without a contradiction it returns the "still fits ... not the hidden one" sentence.
- `explainRight(hidden, candidates, measured, clues)`: lists, per contradicting row or clue, which candidates it rules out. Clue rows are prefixed "Provided clue". The old ambiguous-win sentence (`RIGHT_AMBIGUOUS`) was removed, because a win now needs a unique match.
- `explainLost(hidden, level)`: names the hidden rule, the level's verification sequence and every candidate's signature.

### progress.ts

```ts
interface CampaignProgress { unlocked: number; lastLevel: number;
  reducedScares: boolean; introSeen: boolean; seenGates: GateId[];
  soundOn: boolean; volume: number }
PROGRESS_KEY = 'hb:possessed-gates:v1'
```

`soundOn` must be exactly `true`, otherwise false. `volume` is a finite number clamped to 0..1, otherwise 0.5. `setSound` and `setVolume` return updated copies.

- `validateProgress` repairs field by field. `unlocked` must be an integer 1 to 7 or becomes 1. `lastLevel` is clamped to 1..`unlocked`. `seenGates` keeps unique known ids. Booleans must be exactly `true`.
- `loadProgress` returns defaults for null storage, a missing key, bad JSON or a throwing `getItem`.
- `saveProgress` validates, writes JSON, and returns `false` instead of throwing.
- `recordWin(p, level)` sets `unlocked = max(unlocked, min(7, level + 1))` and `lastLevel = min(unlocked, level + 1)`.
- `unseenGates(p, level)` is `level.introduces` minus `seenGates`.

Persistence schema:

```json
{ "unlocked": 1, "lastLevel": 1, "reducedScares": false,
  "introSeen": false, "seenGates": [], "soundOn": false, "volume": 0.5 }
```

### atmosphere.ts

```ts
atmosphereFor({ candles, status, reducedScares }): Atmosphere
```

The input type has no hidden-behavior or `GateState` field. Candles are floored and clamped to 0..3 (non-finite becomes 0).

| Candles (active) | Stage | darkness | ghostOpacity | ghostScale | skeletonOpacity | mistOpacity | moonOpacity |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | moonlit | 0.05 | 0.25 | 0.9 | 0.2 | 0.25 | 1 |
| 2 | dim | 0.3 | 0.45 | 0.95 | 0.35 | 0.35 | 0.75 |
| 1 | near-dark | 0.55 | 0.65 | 1.02 | 0.6 | 0.45 | 0.45 |
| 0 | dark | 0.8 | 0.85 | 1.1 | 0.85 | 0.55 | 0.15 |

- Won: stage `dispelled`, darkness 0, ghostOpacity 0, skeletonOpacity 0.15, mistOpacity 0.2, moonOpacity 1, ghostScale from the candle row.
- Lost: stage `haunted`, the candle row values, with ghostOpacity at least 0.65.
- Reduced scares: ghostOpacity and skeletonOpacity times 0.6, ghostScale at most 0.95, darkness at most 0.6.

`ZERO_CANDLE_MESSAGE` is "The candles are out. Your evidence remains. Identify the rule."

### scene.ts and titleScene.ts

`renderScene(view)` takes inputs, displayed output, candles, revision, atmosphere, `animate` and an optional `ended` flag. It never receives the hidden behavior or candidate list. The room is a weathered room with an arched window casting moonbeams, a shelf, cobwebs in both upper corners and a vignette. The ghost is layered tattered cloth (back silhouette, middle layer, shading, front drape and sleeves). The warm `pg-candleglow` opacity is `candles / 3 * 0.5`, so it follows lit candles only and never the lantern output or the hidden rule. At zero candles the pale ghost and skeleton figures draw above the darkness overlay. Everything readable sits above the overlay, so darkness changes the environment only. The mechanism art is identical in every state. The ghost-room reference image attached to the request was not received, so the art is original and follows the written description.

`renderTitleScene({ reducedScares })` draws skeletons around a campfire and a faint ghost. The lower centre is left calm for text. Reduced scares lowers the ghost opacity and softens its face.

### Image layers

PNG assets in `src/gates/assets` are referenced only from `src/gates.css` through `url()`: room, ghost, peeking skeleton (left), crouching skeleton (right), a second crouching skeleton (extra at dark and haunted stages, mirrored) and the title backdrop. The mockup PNG is not used. `sceneHtml` in `view.ts` builds a 16:9 `.pg-stage` with art divs and CSS variables from `atmosphereFor`, then `renderScene({ art: 'image' })` draws only the interactive mechanism. Darkness is a CSS layer over the room only. Whether the PNGs have transparent backgrounds is unverified.

### view.ts

Pure builders: `buildTitleHtml`, `buildHtml` (room), `headerHtml`, `sceneHtml`, `stripHtml`, `hypothesesHtml`, `feedbackHtml`, `resultHtml`, `exitConfirmHtml`, `menuHtml`, and dialog bodies `buildRulesBody`, `buildHowToBody`, `buildEvidenceBody`, `buildTruthTableBody`, `buildGateIntroBody`, `buildLevelsBody`. `bindHandlers(el, send)` maps `data-act` attributes to `UiEvent`s and tolerates fake elements in tests.

- Label words (gate names) appear only inside the candidate list, the result panel, feedback and dialogs, all marked `data-allow-labels` or rendered outside `buildHtml`.
- The More menu items are Rules, How to play, Levels, Reduced scares, Sound settings and Back to title. The title screen has a `Sound: Off` or `Sound: On` toggle and a `Reduced scares: Off` or `On` toggle.
- Candidate cards read "Matches tests so far" or "Ruled out". The hypotheses panel shows the match summary from `matchSummary`. Below it, a "Reveal a distinguishing clue" button appears only when `canRevealClue` is true, with the `ZERO_CANDLE_CLUE_HINT` text. The room lists provided clues apart from measured evidence, and the Evidence dialog has a "Provided clues" section after "Your tests".
- Result actions: won gives Next level first and primary (levels 1 to 6) or "Campaign complete." on level 7, then Full truth table, Replay level, Back to title, and a "Solved with guidance" label when `guided`. Lost gives Full truth table, Retry level, Back to title.
- `buildSoundBody(progress)` renders the Sound dialog: toggle, a 0 to 100 volume slider (step 5) and the muted-by-default note.
- Locked levels render as disabled buttons labelled "Locked".

### controller.ts

Module state: screen (`title` or `room`), progress, storage, game, menu and dialog state, the dialog queue, the live-region ids already announced, and the set of level notes already shown.

Exported pure helpers: `shouldConfirmExit`, `liveMessageChanged`, `nextMenuIndex`, `introDialogs`, `nextLevelOf`. `mountGates(app, { rng?, storage? })` builds the shell: a content container, two polite live regions (outcome and feedback) and a `<dialog>`. `storage: undefined` uses `localStorage` when usable, `null` disables persistence.

Flow:

```mermaid
flowchart TD
  T[Title] -->|enter or choose level| S[startLevel n]
  S --> Q[introDialogs queue: howto, gates]
  Q --> R[Room, active]
  R -->|win: recordWin + save| W[Result won]
  R -->|second wrong guess| L[Result lost]
  W -->|Next level| S
  W -->|Replay level| S
  L -->|Retry level| S
  W -->|Back to title| T
  L -->|Back to title| T
  R -->|Back to title, confirm if progress| T
```

- `startLevel(n)` requires `isUnlocked`, closes dialogs, creates `newRound(n, rng)`, saves `lastLevel`, clears live regions, renders, then opens the first queued dialog. Closing a dialog opens the next one. Closing the how-to dialog sets `introSeen`. Opening the gates dialog marks `level.introduces` as seen and records the level note as shown.
- `apply(action)` runs the reducer, ignores unchanged state, calls `recordWin` and saves on the active-to-won transition, re-renders, updates live regions and restores focus. When a round ends, focus goes to Next level, Retry level, Replay level or Full truth table, in that order.
- `reveal-clue` dispatches `REVEAL_CLUE`. `toggle-sound`, `set-volume` and `open-sound` drive the audio described below.
- Choosing a level during an active round with progress asks "Leave this round?" first.
- The More menu closes on Escape, Tab or an outside click. Escape and Tab return focus to the menu button.
- `data-stage` on the root element carries the atmosphere stage so CSS can darken the scene.

## Audio

`audio.ts` exports `GhostAudio`, a procedural Web Audio engine with no audio files. `controller.ts` owns one instance (injectable through `mountGates({ audio })`, `null` disables sound).

- **Cue.** `AudioCue = { candles, status, reducedScares }`. `audioCueFor(game | null, reducedScares)` builds it, using a calm cue on the title screen. The type has no `GateState`, behavior, evidence or candidates, so sound cannot depend on the hidden rule.
- **Graph.** A master gain feeds the destination. Ambience is a looping noise source through a lowpass with a slow LFO (wind), two detuned sines through a lowpass and tremolo (ghost tone) and a 55 Hz drone. Wind and ghost gain rise as candles fall (index 0 to 3 tables). Won uses a quiet fixed level. Lost behaves like at most one candle. Reduced scares multiplies wind and ghost by 0.6 and silences the drone. `candleSpent` plays a filtered noise puff and, at zero candles, a low sine swell. `success` plays three short sine partials. All are quieter or higher and softer under reduced scares.
- **Opt-in.** The context is created only inside `enable()`, which the controller calls from the click that turns Sound on. Default is off and volume 0.5. If `soundOn` was saved, the controller arms a first-gesture listener and calls `enable()` on the first gesture, never earlier. If no context can be created, the controller shows the "Sound could not start" message and the game continues.
- **Lifecycle.** A generation counter drops stale `enable()` promises. `startAmbience` is a no-op while an ambience graph exists, so loops never overlap. `disable()` ramps the master to 0, stops the ambience, and suspends the context after a short delay. A `visibilitychange` listener suspends the context when the page is hidden and resumes it when visible and enabled. `dispose()` runs on unmount, stops and disconnects every tracked node, removes the listener and closes the context. Audio methods catch their own errors and never throw.
- **Persistence.** `soundOn` and `volume` live in `CampaignProgress`. Volume changes call `setVolume` immediately and save.

## Additions for Requirements 1, 6, 9, 15 to 19

Name check against the code: `GhostAudio` (with `candleSpent(remaining, reducedScares)` and `success()`), `atmosphereFor`, `evaluate` (`logic.ts`) and `buildTruthTableBody` (`view.ts`) all exist under those names. Two differences shape the design. `buildTruthTableBody(s: GateState)` returns `''` while a round is active and renders one column per candidate, so it cannot serve the Practice room or Row sources directly. Its row enumeration (`allInputVectors` plus `evaluate`) is reused through new pure helpers instead. `controller.apply` already calls `candleSpent` when `next.candles < prev.candles`, which is the only existing hook for candle effects.

New modules (all pure except where noted, so node-env vitest can test them):

| Module | Responsibility |
| --- | --- |
| `effects.ts` | `candleEffect(prev, next)`, `rowSources(inputCount, evidence, clues)`, `locateContradiction(guess, measured, clues)` |
| `practice.ts` | `PracticeState` and reducer-style functions. Imports `evaluate` and `logic` types only, never `progress.ts` write functions |
| `soundStatus.ts` | `SoundStatus` and `soundStatusText` (may live in `audio.ts`) |

Existing modules receive small edits: `view.ts` (title buttons, Unveiling panel, practice view, sound dialog status), `controller.ts` (wiring), `audio.ts` (status, `testSound`), `evidence.ts` (wording), `gates.css` (effects), `content.ts` (strings). No dependency, level or asset is added (Req 19.5), and `reduce` in `game.ts` is unchanged.

### Title choices (Req 1.6, 1.7, 18.13)

The title shows "Practice: Learn the gates" (event `open-practice`) and a challenge button labelled "Challenge: Continue campaign" when `lastLevel > 1` (matching the current `progress` test in `buildTitleHtml`) and "Challenge: Start challenge" otherwise. The challenge button keeps `data-act="enter"` and the existing `enter` event, so `sendTitle` still runs `startLevel(clamp(lastLevel, 1, unlocked))` without requiring Practice. The Practice room's "Enter the challenge" button emits the same `{ kind: 'enter' }` event and goes through the same code path as the title's Continue, which uses the saved progress and so reaches the highest unlocked level the player last played (Req 18.13). Practice never writes progress.

### Candle extinguish effects (Req 9.12, 9.13, 16)

```ts
// effects.ts
export function candleEffect(prev: number, next: number): { spent: boolean; stage: AtmosphereStage }
```

`spent` is true exactly when `prev` is 1 to 3 and `next === prev - 1`; `stage` is `atmosphereFor({candles: next, status: 'active', reducedScares}).stage` for the CSS class. The controller calls it in `apply` only, after the reducer, comparing `prev.candles` with `next.candles` (the same comparison that already triggers `audio.candleSpent`). Re-renders, toggles, selection, repeat-warning changes and dialog changes never reach this comparison with a lower count, so they fire nothing. A repeat warning spends nothing until confirmed. A clue leaves candles at 0.

- **Visual.** When `spent`, the controller sets `data-smoke` to an incrementing token on the scene art container (a one-shot element with class `pg-smoke`, animated for about 0.9 s by CSS and removed on `animationend`). Because the token changes only on a spent candle, a re-render that rebuilds the same markup does not restart it.
- **Result timing.** The reducer has already recorded the row and set `displayed` before the effect starts, and the effect is a CSS overlay, so the third test shows its result in the same interaction (Req 16.4).
- **Darkness scope.** The darkness CSS variables (`--pg-dark`, ghost and skeleton opacities) are set on `.pg-stage` and read only by the room art layers. `.pg-controls`, the evidence list, labels and the lantern result sit above and do not read them (Req 9.13, 16.7).
- **Reduced motion.** Under `prefers-reduced-motion: reduce` the `.pg-smoke` element is not animated (static, `opacity: 0`) and the stage transition has `transition: none`, so the new stage shows immediately (Req 16.5).
- **Reduced scares.** `atmosphereFor` already scales ghost and skeleton opacity and caps darkness. `candleSpent` already takes `reducedScares` and softens its puff and swell (Req 16.6).
- **Audio.** `audioCueFor` and `atmosphereFor` both read `game.candles`, so ambience intensity and the stage come from the same count (Req 9.12). The cue is the existing `GhostAudio.candleSpent`.

### The Unveiling (Req 17)

```ts
type RowSource = 'tested' | 'clue' | 'unseen';
// effects.ts
export function rowSources(
  inputCount: 1 | 2 | 3,
  evidence: readonly EvidenceRow[],
  clues: readonly EvidenceRow[],
): { inputs: Bit[]; source: RowSource }[]   // one entry per allInputVectors(inputCount), in order
```

Each vector gets `tested` if `evidence` has its key, else `clue` if `clues` has its key, else `unseen`. Tested wins when both exist. The three sets partition the table. The result is a pure function of its arguments and does not touch the state.

`buildUnveilingBody(s: GateState, animating: boolean)` in `view.ts`, shown in the won result panel only:

- Gate name with its standard symbol (from `GATE_INFO[behavior]`), the "Solved with guidance" label when `s.guided`, and a compact table with columns Inputs, Output and Source. Output is `evaluate(s.behavior, inputs)`, the same evaluator `buildTruthTableBody` uses. The Source cell holds the visible text "Tested", "Clue" or "Unseen", with row classes for styling as an addition to the text.
- The table uses `table-layout: fixed`, small padding and `overflow-wrap: anywhere`, so 8 rows with labels fit without horizontal scrolling at 64rem and at 20rem.
- Rows are revealed one by one with CSS `animation-delay` steps over about 2 s. The "Truth-table demonstration" indicator is a separate element (`.pg-demo`) that shows the output of the row currently revealed, not the lantern. The lantern keeps `s.displayed`, and `s.evidence` and `s.clues` are not copied or changed (Req 17.11).
- "Skip animation" is a button shown only while `animating`. The controller keeps a local `unveilAnimating` flag set when the round becomes won and cleared on Skip, on `animationend` of the last row, on a new round, and at once under reduced motion (where the button is never rendered). Next level is rendered and enabled from the first frame (Req 17.6).
- The chime is already `audio.success()` on the active-to-won transition in `apply`. Skip only clears the flag and re-renders, so the chime is not repeated (Req 17.9).
- Dissolve: the ghost fades with an opacity transition and moonlight returns via `atmosphereFor` (`dispelled`). Reduced scares uses a gradual fade with no flashing keyframes.

### Wrong-guess explanation (Req 6.4, 6.10, 6.11)

```ts
// effects.ts
export function locateContradiction(guess: GateId, measured: readonly EvidenceRow[], clues: readonly EvidenceRow[]):
  { row: EvidenceRow; from: 'measured' | 'clue' } | null
```

It returns the first measured row, then the first clue, where `evaluate(guess, row.inputs) !== row.out`. `explainWrong` uses it and words the result as a prediction: "<GATE> predicts ON for this input, but your test recorded OFF." or "... but the provided clue shows OFF." with the input values named. It only mentions rows already in `evidence` or `clues`, so no unrecorded output is revealed, and it does not change state. The evidence list marks that row with the text "Contradicts this rule" and the `pg-row-contradicts` highlight. The row to mark is the first row returned by `locateContradiction` for the last rejected guess, so it is derived from `lastFeedback` and `rejected` and nothing new is stored in `GateState`. The existing ambiguous-submit path (Req 6.3, 19.2) is unchanged and keeps its single fixed sentence.

### Practice room (Req 18)

```ts
// practice.ts
type PracticeGate = 'AND'|'OR'|'NOT'|'NAND'|'NOR'|'XOR'|'XNOR';
interface PracticeState {
  gate: PracticeGate; inputs: Bit[];            // length 1 for NOT, otherwise 2 (or 3 in the XOR example)
  prediction: Bit | null; checked: boolean; explore: boolean;
}
initialPractice(): PracticeState
practiceReduce(s, a): PracticeState   // SET_GATE | TOGGLE{index} | PREDICT{bit} | CHECK | SET_EXPLORE{on}
practiceResult(s): { output: Bit; correct: boolean | null; explanation: string; row: string } | null
shownOutput(s): Bit | null            // null unless s.checked or s.explore
```

- `SET_GATE`, `TOGGLE` and `SET_EXPLORE` return a state with `prediction = null` and `checked = false`; `SET_GATE` also resets inputs to zeros of the right length. `CHECK` needs a prediction (otherwise it returns the same state), which is what keeps "Check prediction" disabled in the view (Req 18.4). `PREDICT` is ignored while `explore` is on.
- `practiceResult` computes `output = evaluate(gate, inputs)` and `correct = prediction === output`. `row` is `inputKey(inputs)`, which the view uses to highlight the single matching row of the table. The explanation text comes from a pure `explainOutput(gate, inputs)` built from the ones count, for example "XOR is 1 when an odd number of inputs are 1. Here 3 inputs are 1, so the output is 1." It never says "exactly one" for XOR (Req 18.12).
- The view reuses the pumpkin switch markup and lantern from `scene.ts` and builds a one-gate truth table with `allInputVectors` and `evaluate`. `GATE_INFO` supplies the name, symbol and short explanation. The three-input example (XOR and XNOR, states "odd number of inputs are 1" and shows 111 gives XOR 1, XNOR 0) is a toggle on the same state with `inputs.length = 3`.
- No candles, guesses, darkness or scare art are rendered. The room uses plain `.pg-practice` styling. The module has no import of `progress.ts` write functions, and the controller's practice handlers call neither `save()` nor `recordWin` (Req 18.14). New events: `open-practice`, `practice-gate`, `practice-toggle`, `practice-predict`, `practice-check`, `practice-explore`, `practice-example`, `practice-back`. "Enter the challenge" reuses the `enter` event.

### Sound preference and playback status (Req 15)

The saved preference (`progress.soundOn`) and the playback status are separate values. The status is kept in `GhostAudio` and read by the controller.

```ts
type SoundStatus = 'off' | 'starting' | 'playing' | 'paused-hidden' | 'failed';
soundStatusText(status: SoundStatus, pref: boolean): string
```

| Status | Meaning | Shown text |
| --- | --- | --- |
| `off` | Preference off, no context | "Sound: Off" |
| `starting` | `enable()` in progress | "Starting sound..." |
| `playing` | Context state is `running` and ambience started | "Sound is on" |
| `paused-hidden` | Page hidden while preference On | "Sound paused while the tab is hidden" (not an error) |
| `failed` | No context, `resume()` rejected, or state not `running` | "Sound is not playing. Your browser may need another click. Retry sound" |

- `enable()` resolves `true` only when, after `resume()`, `ctx.state === 'running'`. It sets `failed` otherwise. The text "Sound is on" and any claim that sound plays are produced only for `playing`.
- The `visibilitychange` handler sets `paused-hidden` on hide and returns to `playing` on show only if the context reaches `running` (otherwise `failed`). It never edits `progress.soundOn`, so a hidden tab does not reset the preference (Req 15.6).
- `GhostAudio` gains a `status` getter and `testSound(): boolean`, which plays one short cue at no more than the ambience master level and returns whether `ctx.state === 'running'`. The Sound dialog shows "Test sound", the status line, and "Retry sound" when the status is `failed`. Retry runs `enable()` inside the click gesture. The title toggle and the dialog both read the same status.
- Gain ramps and the peak cap on cues are unchanged (Req 15.15). The `Sound could not start in this browser.` message remains for the case where no context can be created.

## Level Table

Verification sequences are written as input keys (A first). Signature is the lantern output for each key in order. Each row was computed from the truth tables above and has distinct signatures.

| Level | Title | Inputs | Verification | Signatures |
| --- | --- | --- | --- | --- |
| 1 | First haunting | 2 | 00, 10 | AND 00, OR 01, STUCK_ON 11 |
| 2 | The mirror | 1 | 0, 1 | BUFFER 01, NOT 10, STUCK_OFF 00 |
| 3 | Reversed rules | 2 | 00, 10 | AND 00, NAND 11, OR 01, NOR 10 |
| 4 | The twins | 2 | 00, 10, 11 | AND 001, OR 011, XOR 010, XNOR 101 |
| 5 | The third visitor | 3 | 000, 100 | AND 00, OR 01, NAND 11, NOR 10 |
| 6 | The parity chamber | 3 | 000, 100, 110 | AND 000, OR 011, XOR 010, XNOR 101 |
| 7 | Final haunting | 3 | 000, 100, 110 | AND 000, OR 011, NAND 111, NOR 100, XOR 010, XNOR 101 |

Gates introduced: level 1 AND, OR, STUCK_ON; level 2 BUFFER, NOT, STUCK_OFF; level 3 NAND, NOR; level 4 XOR, XNOR. Levels 5 to 7 introduce none. Levels 5 and 6 carry notes about three inputs and three-input parity (XOR on one or three ON, XNOR on zero or two ON).

## Layout

Approach in `gates.css`:

- `.pg-root` fills the viewport height minus the body padding (`100dvh - 1rem`, with a `100vh` fallback) and is a flex column. `.pg-room` and `.pg-grid` flex to fill it, so the page scrolls only when content cannot fit.
- From 64rem, `.pg-room` height is `calc(100dvh - 2.125rem)`. The scene fills the remaining height of the left column, and the right column has `overflow-y: auto` so a tall candidate, clue or result panel scrolls inside the column.
- Below 64rem, `.pg-grid` is a single column.
- From 64rem, `.pg-grid` has two columns: `minmax(0, 1fr)` and `minmax(18rem, 24rem)`. The left column holds the scene (dominant, `min-height: 14rem`, SVG height up to `100dvh - 12rem`) and the control strip. The right column holds the candidate panel or the result panel.
- `.pg-cards` is one column. With `.pg-cards--many` (more than four candidates, so level 7) it becomes two compact columns from 64rem, and the right column widens to `minmax(22rem, 28rem)`.
- Buttons, switches and cards have a minimum height of 2.75rem. The level picker uses `repeat(auto-fill, minmax(9.5rem, 1fr))`.
- `prefers-reduced-motion: reduce` disables animation under `.pg-root`.
- The darkness overlay and ghost live inside the scene SVG, so text and controls keep their contrast.

From the 64rem desktop breakpoint, six-candidate levels widen the right column (22–28rem) and use two compact card columns. Whether level 7 fits 1024x700 without scrolling remains unverified.

## Data Models

Types as defined in the source (`Bit` and `GateId` come from `logic.ts`).

```ts
// game.ts
interface GateState {
  level: number; inputCount: 1 | 2 | 3; candidates: readonly GateId[];
  behavior: GateId; inputs: Bit[]; candles: number; attemptsLeft: number;
  evidence: EvidenceRow[]; clues: EvidenceRow[]; guided: boolean;
  displayed: 'untested' | Bit; selected: GateId | null;
  pendingRepeat: boolean; status: 'active' | 'won' | 'lost';
  lastFeedback: { id: string; text: string } | null;
  rejected: GateId[]; revision: number;
}

// evidence.ts
interface EvidenceRow { inputs: Bit[]; out: Bit; }

// levels.ts
interface Level {
  id: number; title: string; inputs: 1 | 2 | 3;
  candidates: readonly GateId[]; introduces: readonly GateId[];
  verification: readonly string[]; note?: string;
}

// progress.ts (persisted under 'hb:possessed-gates:v1')
interface CampaignProgress {
  unlocked: number; lastLevel: number; reducedScares: boolean;
  introSeen: boolean; seenGates: GateId[];
  soundOn: boolean; volume: number;   // volume 0..1, default 0.5
}

// audio.ts (no hidden behavior, no GateState)
interface AudioCue { candles: number; status: 'active' | 'won' | 'lost'; reducedScares: boolean }
```

Only `CampaignProgress` is persisted. Its default value is the schema shown under progress.ts.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system. Properties connect human-readable requirements to machine-verifiable checks.*

Properties 1 to 10 are written in `src/gates/__tests__/properties.test.ts` with fast-check (100 runs each, random level 1 to 7, seed and action sequences up to 40 actions, including invalid toggle indexes and selections). `literalTables.ts` holds an independent literal truth table used by the tests.

### Property 1: Hidden behavior and level are fixed, evidence matches the literal table

For any level, seed and action sequence, the behavior, level and candidates never change, and every evidence row equals the literal truth-table output for that behavior.

**Validates: Requirements 2.2, 2.3, 3.1, 3.2, 3.3, 3.4**

### Property 2: The hidden behavior is never ruled out

For any level, seed and action sequence, `classify` over measured rows and clues reports the hidden behavior as possible after every step, and `possibleBehaviors` contains it.

**Validates: Requirements 6.1, 6.6**

### Property 3: Candle accounting

For any sequence, a candle is spent only by a new-row test or a confirmed repeat. Candles stay within 0 to 3, evidence has no duplicate keys and at most three rows, and the input vector length equals the level's input count.

**Validates: Requirements 5.1, 5.3, 5.4, 5.5**

### Property 4: Toggle invalidates the output and preserves the record

For any valid toggle, exactly that input flips, the lantern becomes untested, `pendingRepeat` clears, and evidence and candles are unchanged. An invalid toggle returns the same state.

**Validates: Requirements 5.2, 5.6**

### Property 5: Attempts and endings

For any sequence, attempts never rise. Diagnosing never changes candles, evidence, clues, inputs or the hidden behavior. A matching selection with several matches keeps the round active, spends no guess, keeps the selection and sets `AMBIGUOUS_SUBMIT`. A matching selection that is the only match wins. The first contradicted selection rejects it and clears the selection. The second loses.

**Validates: Requirements 6.2, 6.3, 6.4, 6.5**

### Property 6: Finished rounds are frozen

For any finished round and any later action other than `NEW_ROUND`, the reducer returns the identical state.

**Validates: Requirements 6.8**

### Property 7: New round resets

For any prior state, seed and optional level, `NEW_ROUND` yields a fresh active round for that level with the behavior picked by the injected rng, 3 candles, 2 guesses, zero inputs, empty evidence, no feedback, and `revision` incremented.

**Validates: Requirements 2.2, 2.4, 5.1**

### Property 8: Clues appear only at zero candles and never relight

For any sequence, candles never increase. Clues grow only through `REVEAL_CLUE`, only at 0 candles with no pending repeat, by exactly one row for a vector with no existing row, with `guided` true, evidence unchanged and candles still 0. `guided` equals "clues is non-empty".

**Validates: Requirements 14.2, 14.4, 14.6, 14.8**

### Property 9: A win means exactly one match, and it is the hidden rule

For any sequence, when an active round becomes won, the matching candidates over measured rows and clues are exactly the hidden behavior, and it is the selection.

**Validates: Requirements 6.1, 6.2**

### Property 10: Guesses are spent only on contradicted submissions

For any sequence, `attemptsLeft` changes only on `DIAGNOSE` with a selection that is not among the matching candidates.

**Validates: Requirements 6.3, 6.4**

### Property 11: Candle effect fires iff a candle is consumed

For any previous and next candle counts from 0 to 3, `candleEffect(prev, next).spent` is true exactly when `next === prev - 1`, and for any action sequence applied through the reducer the number of effects equals the number of candles consumed (3 minus final candles).

**Validates: Requirements 16.1, 16.2, 16.3**

### Property 12: Row sources partition the table

For any level input count, evidence and clues, `rowSources` returns exactly one entry per input vector, each with one source, `tested` whenever evidence has the vector (even if a clue also has it), `clue` only when evidence lacks it and a clue has it, otherwise `unseen`. It leaves its arguments unchanged.

**Validates: Requirements 17.2, 17.3, 17.4, 17.11**

### Property 13: Practice output equals `evaluate`

For any practice gate, valid input vector and prediction, after `CHECK` `practiceResult(...).output` equals `evaluate(gate, inputs)`, `correct` equals `prediction === output`, and the highlighted row key equals `inputKey(inputs)`. In explore mode `shownOutput` equals `evaluate` for every input change.

**Validates: Requirements 18.5, 18.9**

### Property 14: Practice feedback clears on any change

For any practice state and any `SET_GATE`, `TOGGLE` or `SET_EXPLORE` action, the resulting state has no prediction, `checked` false, and `shownOutput` null unless explore is on. For any state with no prediction, `CHECK` returns the same state.

**Validates: Requirements 18.4, 18.6, 18.7, 18.10**

### Property 15: Contradiction wording is grounded in a recorded row

For any level, hidden rule and sequence of tests, and any candidate that does not match the evidence, `locateContradiction` returns a recorded row or clue on which `evaluate(candidate, row.inputs) !== row.out`, and the explanation contains the gate name and that row's recorded output. For a matching candidate it returns null.

**Validates: Requirements 6.4, 6.10, 6.11**

### Property 16: Sound status never claims playback without a running context

For any sequence of enable results, hide and show events and context states, `soundStatusText` reports "Sound is on" only when the status is `playing`, `playing` requires a running context, and hide or show events never change the saved preference or produce `failed` by themselves.

**Validates: Requirements 15.3, 15.6, 15.14, 15.16**

Other checks are example or exhaustive tests, listed under Testing Strategy.

## Error Handling

- `evaluate` throws `RangeError` for an unsupported arity or a non-bit value.
- `getLevel` truncates and clamps any id to 1..7, and non-finite ids to 1.
- Reducer actions with invalid indexes, unknown or rejected behaviors, or a missing selection return the same state.
- `validateProgress` repairs bad stored data. `loadProgress` and `saveProgress` swallow storage and JSON errors. `defaultStorage` returns null when `localStorage` is missing or unusable.
- `atmosphereFor` clamps non-finite or out-of-range candle counts.
- `<dialog>`: if `showModal` is missing or throws, the controller falls back to setting the `open` attribute.
- `bindHandlers` ignores elements without `querySelectorAll`, and ignores non-integer indexes and unknown gate ids.

## Testing Strategy

PBT applies to the reducer and evidence logic, so the Correctness Properties section is kept. UI rendering, scene art and layout use example, snapshot-style and string-contains tests, not PBT. All tests use vitest with fast-check, written under `src/gates/__tests__/`.

| File | Covers |
| --- | --- |
| `logic.test.ts` | Truth tables for every gate and arity against `literalTables.ts`, three-input parity, unsupported arities, `gateKind`, vector helpers |
| `levels.test.ts` | Seven levels, candidate and input counts, verification sequences, `getLevel`, `signature` |
| `evidence.test.ts` | `classify` over every row subset per level, verification rows identify the hidden rule, sentence strings, `explainWrong/Right/Lost` |
| `game.test.ts` | `newRound`, toggling, testing, repeat warning and confirm, selecting and diagnosing (ambiguous, contradicted, unique), `REVEAL_CLUE`, frozen rounds, `NEW_ROUND` |
| `clues.test.ts` | `matchingCandidates`, `chooseClueInput`, repeated clues until one match, clue explanations, guided completion |
| `audio.test.ts` | `GhostAudio` with a fake context: opt-in creation, single ambience loop, disable, volume, visibility, dispose, cue independence |
| `properties.test.ts` | Properties 1 to 10 |
| `progress.test.ts` | Validation, load and save fallbacks, `recordWin`, seen gates, preferences, `soundOn` and `volume` |
| `atmosphere.test.ts` | Candle-to-stage table, won and lost stages, reduced scares, no hidden-rule dependency, stage follows candles only |
| `scene.test.ts` | Switch plates per arity, lantern labels, lit candles, purity and secrecy, title scene |
| `view.test.ts` | Header, switches, Test button, repeat warning, candidate cards, feedback, result screens, dialogs, More menu, title and levels, `bindHandlers`, leak test |
| `controller.test.ts` | `introDialogs`, `nextLevelOf`, `shouldConfirmExit`, `liveMessageChanged`, `nextMenuIndex` |
| `integration.test.ts` | Reducer, evidence and view working together |
| `palette.test.ts` | Contrast ratios for text pairs |
| `effects.test.ts` | Properties 11, 12 and 15. Examples: `candleEffect` for each count pair, `rowSources` Tested, Clue and Unseen rows, wrong-guess wording with a measured row and with a clue, no output revealed for unrecorded vectors |
| `practice.test.ts` | Properties 13 and 14. Examples: seven gates and arities (NOT has one switch), 111 gives XOR 1 and XNOR 0, explanation never says "exactly one", no import of progress write functions, retries unlimited |
| `soundStatus.test.ts` | Property 16 with a fake context: hidden tab pauses without failure or preference change, failed shows Retry, Test sound reports `running`, no claim while suspended, reduced scares softens cues, mute default |
| `view.test.ts` (additions) | Title Practice and Challenge labels, Unveiling panel (8 rows with labels, Skip animation only while animating and not under reduced motion, "Truth-table demonstration" separate from lantern, "Solved with guidance"), Practice view, "Contradicts this rule" label, secrecy leak test still passes |
| `controller.test.ts` (additions) | Practice leaves Progress unchanged, "Enter the challenge" and title Continue emit the same `enter` event and start the same level, effect triggered once per consumed candle and not by toggle, selection, dialogs or re-render, success presentation leaves recorded outputs unchanged |

Req 13.5 coverage: Practice predictions use `evaluate` (`practice.test.ts`); feedback cleared by input or gate change (Property 14); Practice leaves Progress unchanged and challenge progression and solvability stay as before (controller and existing `levels`, `evidence`, `game` tests, not weakened); Unveiling row sources (Property 12); success leaves recorded outputs unchanged (`view` and `controller` tests); Extinguish once per candle (Property 11); sound activation, failure, retry and Test sound (`soundStatus.test.ts`, extended `audio.test.ts`); reduced motion, reduced scares and mute (`view`, `atmosphere` and `audio` tests). CSS animation, smoke visuals and real audio cannot run under node vitest and stay under Unverified.

Each property test carries a comment `Feature: possessed-gates, Property N: ...` and runs 100 iterations. The older workshop tests remain in place and are not modified.

## Unverified

No terminal command was run while writing the code, tests or these documents. Not verified:

- Whether the tests pass (`npm.cmd test`).
- Whether TypeScript compiles and the Vite build succeeds (`npm.cmd run build`).
- Any browser behavior: title screen, unlock, replay, retry and next flow, repeat warning, stale-result clearing, zero-candle message, darkness stages, reduced scares, keyboard, menu and dialog focus.
- Clues and diagnosis in a browser: ambiguous submission feedback, clue reveal at zero candles, "Solved with guidance", Next level unlock.
- Sound in a real browser: opt-in, on/off, volume, first-gesture resume, pause when hidden, no overlapping loops, reduced scares. `audio.test.ts` uses a fake context.
- Art at 3, 2, 1 and 0 candles, including the zero-candle figures above the overlay.
- Layout: the 1024x700 fit by viewport height (including level 7 and the zero-candle message), small screens and 200% zoom.
- Color contrast and screen-reader behavior beyond what `palette.test.ts` computes.
- The behavior of the `<dialog>` fallback in older browsers.
- The smoke wisp, the roughly 2 second Unveiling animation, Skip animation and the 20rem table fit in a browser.
- Sound status text on a real `AudioContext` (hidden tab, suspended context, Retry sound, Test sound).
- Practice room layout and the title screen with the two new buttons.
