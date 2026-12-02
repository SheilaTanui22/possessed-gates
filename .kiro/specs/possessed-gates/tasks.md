# Implementation Plan: Possessed Gates

## Overview

This is a record of the campaign update. `[x]` means the code or test file is written and present in the repository. It does not mean the file was run.

**No tests, type-check, build or browser checks have been run in this session.** Authoring used file read, search and edit tools only. The last task is for the user to run.

## Tasks

- [x] 1. Pure rules and levels
  - [x] 1.1 Generalize gate logic to 1 to 3 inputs in `src/gates/logic.ts` (AND, OR, NOT, NAND, NOR, XOR odd parity, XNOR as NOT XOR, BUFFER, STUCK_ON, STUCK_OFF)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_
  - [x] 1.2 Add the seven-level table and `signature` in `src/gates/levels.ts`
    - _Requirements: 2.1, 4.1, 4.2_
  - [x] 1.3 Generalize classification and explanations in `src/gates/evidence.ts`
    - _Requirements: 4.4, 6.4, 6.5, 6.7, 12.3_

- [x] 2. Round reducer and progress
  - [x] 2.1 Update `src/gates/game.ts` for levels, N inputs, repeat confirmation and frozen rounds
    - _Requirements: 2.2, 2.3, 2.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 6.1, 6.2, 6.3, 6.6_
  - [x] 2.2 Add `src/gates/progress.ts` with validation, storage fallback and `recordWin`
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 2.3 Add `src/gates/atmosphere.ts` (candle stages, dispelled, haunted, reduced scares)
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.6_

- [x] 3. Rendering and controller
  - [x] 3.1 Add the room scene `src/gates/scene.ts` and title art `src/gates/titleScene.ts`
    - _Requirements: 1.1, 9.5, 11.5, 12.2_
  - [x] 3.2 Update `src/gates/content.ts` and `src/gates/view.ts` (title, level list, More menu, dialogs, cards, result actions)
    - _Requirements: 1.2, 1.3, 1.4, 4.3, 5.7, 7.6, 7.7, 8.3, 8.4, 12.1_
  - [x] 3.3 Update `src/gates/controller.ts` (title and room screens, dialog queue, focus, live regions, persistence)
    - _Requirements: 1.5, 7.1, 7.8, 8.1, 8.2, 11.1, 11.2, 11.3, 11.4_
  - [x] 3.4 Update `src/gates.css` for the responsive layout and darkness stages
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 11.6_
  - [x] 3.5 Boot Possessed Gates directly from `src/render/app.ts` (workshop and `splash.ts` kept, not reachable)
    - _Requirements: 1.1, 13.1, 13.2_

- [x] 4. Tests written (not run)
  - [x] 4.1 Unit and example tests: `logic`, `levels`, `evidence`, `game`, `progress`, `atmosphere`, `scene`, `view`, `controller`, `integration` and `palette` tests in `src/gates/__tests__/`, plus `literalTables.ts`
    - _Requirements: 13.3_
  - [x] 4.2 Property tests 1 to 7 in `src/gates/__tests__/properties.test.ts`
    - **Properties 1 to 7**
    - **Validates: Requirements 2.2, 2.3, 2.4, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 6.1, 6.2, 6.3, 6.4, 6.6, 13.4**

- [x] 5. Spec, steering and final report updated to match the code
  - _Requirements: 13.5_

- [x] 6. Evidence matching, provided clues, audio and art update (written, not run)
  - [x] 6.1 Matching rules and clues in `src/gates/evidence.ts` and `src/gates/game.ts`: `matchingCandidates`, `chooseClueInput`, `MATCH_SUMMARY`, `AMBIGUOUS_SUBMIT`, `ZERO_CANDLE_CLUE_HINT`, `clues`, `guided`, `REVEAL_CLUE`, `canRevealClue`, `matchSummary`, new `DIAGNOSE` rules, `explainWrong/Right` with clues, `RIGHT_AMBIGUOUS` removed
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.9, 14.1, 14.2, 14.4, 14.5, 14.6_
  - [x] 6.2 Add `src/gates/audio.ts` (`GhostAudio`, `AudioCue`) and `soundOn`, `volume`, `setSound`, `setVolume` in `src/gates/progress.ts`
    - _Requirements: 15.1, 15.4, 15.6, 15.7, 15.8, 15.9_
  - [x] 6.3 Update `src/gates/view.ts`, `src/gates/controller.ts` and `src/gates/content.ts`: match summary, "Matches tests so far", reveal-clue button, provided clues list and Evidence section, "Solved with guidance", Next level first, Sound toggle and dialog with volume slider, Reduced scares: Off/On, `audioCueFor`, first-gesture resume, dispose on unmount
    - _Requirements: 6.6, 6.7, 7.6, 8.3, 14.3, 14.7, 14.8, 15.2, 15.3, 15.5, 15.10, 15.11_
  - [x] 6.4 Update `src/gates/scene.ts` (weathered room, moonbeams, cobwebs, candle glow tied to lit candles, layered cloth ghost, zero-candle figures above the overlay) and `src/gates.css` (desktop height `calc(100dvh - 2.125rem)`, scene fills height, right column scrolls)
    - _Requirements: 9.7, 9.8, 9.9, 9.10, 10.5, 10.6_
  - [x] 6.5 Write tests: new `clues.test.ts` and `audio.test.ts`, and updated `game`, `properties` (Properties 8 to 10), `evidence`, `view`, `controller`, `scene` and `progress` tests
    - **Properties 8, 9, 10**
    - **Validates: Requirements 6.2, 6.3, 6.4, 14.2, 14.4, 14.6, 14.8, 15.1, 15.8, 13.3**
  - [x] 6.6 Update spec, design, tasks, final report and steering to match the code
    - _Requirements: 13.5_

- [x] 7. Image reskin files written (not run)
  - [x] 7.1 `scene.ts` art option
  - [x] 7.2 `view.ts` stage, header Sound and title backdrop
  - [x] 7.3 `controller.ts` focus
  - [x] 7.4 `gates.css` image layers and header
  - [x] 7.5 `artLayers.test.ts`

- [x] 8. Sound status and verification
  - [x] 8.1 In `src/gates/audio.ts`, add `SoundStatus` (`off | starting | playing | paused-hidden | failed`), a `status` getter, `soundStatusText(status, pref)` and `testSound()`. `enable()` resolves true only when the context is `running`. The `visibilitychange` handler sets `paused-hidden` on hide and returns to `playing` on show only if the context is running. It never edits the saved preference.
    - _Requirements: 15.3, 15.6, 15.12, 15.13, 15.14, 15.15, 15.16_
  - [x] 8.2 Wire the status into `view.ts`, `controller.ts` and `content.ts`: the Sound dialog shows the status line, "Test sound" and "Retry sound" (only when `failed`, run inside the click gesture). The title toggle reads the same status. Keep "Sound could not start in this browser." when no context can be created.
    - _Requirements: 15.2, 15.10, 15.13, 15.14, 15.16_
  - [x] 8.3 Write `src/gates/__tests__/soundStatus.test.ts` and extend `audio.test.ts` with a fake AudioContext. Cover the muted default, hidden tab without failure or preference change, suspended context and failure showing Retry sound with no "Sound is on" claim, Test sound reporting `running`, reduced scares softening cues, and cue peaks at or below the master level.
    - **Property 16: Sound status never claims playback without a running context**
    - **Validates: Requirements 15.1, 15.3, 15.6, 15.9, 15.14, 15.15, 15.16**

- [x] 9. Candle-driven darkness and extinguish effect
  - [x] 9.1 Create `src/gates/effects.ts` with the pure `candleEffect(prev, next)` returning `{ spent, stage }`.
    - _Requirements: 16.1, 16.2, 16.8_
  - [x] 9.2 In `controller.apply` only (after the reducer, comparing `prev.candles` with `next.candles`), trigger the effect once per consumed candle: a one-shot `.pg-smoke` element keyed by an incrementing `data-smoke` token, plus the existing `GhostAudio.candleSpent`. Update `view.ts` and `gates.css`: apply the four stage variables only to room art layers, keep controls, evidence and lantern result at full contrast, show the result of the third test in the same interaction, make the effect static with no stage transition under reduced motion, and soften it under reduced scares. Derive audio intensity and the stage from the same candle count.
    - _Requirements: 9.1, 9.4, 9.5, 9.11, 9.12, 9.13, 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7, 16.8_
  - [x] 9.3 Write `src/gates/__tests__/effects.test.ts` for `candleEffect` over every count pair and reducer sequences.
    - **Property 11: Candle effect fires iff a candle is consumed**
    - **Validates: Requirements 16.1, 16.2, 16.3**
  - [x] 9.4 Add controller and view tests: the effect fires once per consumed candle (new row and confirmed repeat) and not on toggle, selection, repeat warning, dialog change or re-render. Also test the same-interaction third result, reduced motion, reduced scares, and darkness not applying to controls.
    - _Requirements: 9.12, 9.13, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7_

- [x] 10. The Unveiling
  - [x] 10.1 Add `rowSources(inputCount, evidence, clues)` to `src/gates/effects.ts` (Tested wins over Clue, otherwise Unseen).
    - _Requirements: 17.2, 17.3, 17.4_
  - [x] 10.2 Add `buildUnveilingBody(s, animating)` to `view.ts`, controller state (`unveilAnimating`) and `gates.css`. Show the gate name and symbol, a compact fixed-layout table (Inputs, Output, Source) with visible Tested, Clue or Unseen text and no horizontal overflow at 64rem and 20rem, "Solved with guidance", and a separate "Truth-table demonstration" indicator. Run the roughly 2 s row animation with "Skip animation" (cleared on skip, animation end, new round). Under reduced motion show the final state at once with no Skip control. Render Next level from the first frame. Play `GhostAudio.success` once and not again on skip. Use a gradual fade under reduced scares. Leave `displayed`, `evidence` and `clues` unchanged.
    - _Requirements: 14.8, 17.1, 17.2, 17.5, 17.6, 17.7, 17.8, 17.9, 17.10, 17.11, 17.12, 17.13_
  - [x] 10.3 Write the property test in `effects.test.ts`.
    - **Property 12: Row sources partition the table**
    - **Validates: Requirements 17.2, 17.3, 17.4, 17.11**
  - [x] 10.4 Add view and controller tests: 4 and 8 rows with labels, Skip shown only while animating and not under reduced motion, separate demonstration indicator, "Solved with guidance", Next level present immediately, one chime including after skip, and recorded outputs, evidence and clues identical before and after winning.
    - _Requirements: 17.1, 17.5, 17.6, 17.7, 17.8, 17.9, 17.10, 17.11, 17.12_

- [x] 11. Wrong-guess contradiction locating
  - [x] 11.1 Add `locateContradiction(guess, measured, clues)` to `effects.ts` and reword `explainWrong` in `evidence.ts` as a prediction against a recorded result (for example "OR predicts ON for this input, but your test recorded OFF."), also for clues. Mention only recorded rows. Leave the ambiguous-submit sentence unchanged.
    - _Requirements: 6.4, 6.10, 6.11, 19.2_
  - [x] 11.2 In `view.ts` and `gates.css`, mark the contradicting row (derived from `lastFeedback` and `rejected`, nothing new in `GateState`) in the Evidence list with the text "Contradicts this rule" and `pg-row-contradicts` highlight.
    - _Requirements: 6.10, 6.11_
  - [x] 11.3 Write the property test in `effects.test.ts`.
    - **Property 15: Contradiction wording is grounded in a recorded row**
    - **Validates: Requirements 6.4, 6.10, 6.11**
  - [x] 11.4 Add example tests: wording for a measured row and for a clue, no output revealed for an unrecorded vector, state unchanged apart from the guess, row label and highlight present, ambiguous feedback unchanged.
    - _Requirements: 6.3, 6.4, 6.10, 6.11, 19.2_

- [x] 12. Practice room
  - [x] 12.1 Create `src/gates/practice.ts`: `PracticeState`, `practiceReduce` (`SET_GATE`, `TOGGLE`, `PREDICT`, `CHECK`, `SET_EXPLORE`), `practiceResult`, `shownOutput`, `explainOutput`. Use `evaluate`, and import no Progress write functions.
    - _Requirements: 18.2, 18.4, 18.5, 18.6, 18.7, 18.9, 18.10, 18.11, 18.12, 18.14_
  - [x] 12.2 Update `view.ts`, `content.ts` and `gates.css`: the title buttons "Practice: Learn the gates" and "Challenge: Continue campaign" or "Challenge: Start challenge" (keeping `data-act="enter"`), and the Practice view (gate selector of seven gates, gate name, symbol and explanation, switches, lantern, prediction buttons, "Check prediction" disabled until a Prediction, one-gate truth table with the matching row highlighted, "Explore freely" toggle, optional three-input XOR/XNOR parity example, "Enter the challenge", no candles or scare art).
    - _Requirements: 1.4, 1.6, 1.7, 18.1, 18.2, 18.3, 18.4, 18.8, 18.9, 18.11, 18.13_
  - [x] 12.3 Wire the practice events in `controller.ts` (`open-practice`, `practice-gate`, `practice-toggle`, `practice-predict`, `practice-check`, `practice-explore`, `practice-example`, `practice-back`). "Enter the challenge" emits the existing `enter` event and uses the same path as Continue campaign. No practice handler calls `save()` or `recordWin`.
    - _Requirements: 1.5, 1.7, 18.1, 18.13, 18.14_
  - [x] 12.4 Write `src/gates/__tests__/practice.test.ts` for output equality with `evaluate`.
    - **Property 13: Practice output equals `evaluate`**
    - **Validates: Requirements 18.5, 18.9**
  - [x] 12.5 Add the feedback clearing property test in `practice.test.ts`.
    - **Property 14: Practice feedback clears on any change**
    - **Validates: Requirements 18.4, 18.6, 18.7, 18.10**
  - [x] 12.6 Add example tests in `practice.test.ts`: seven gates with NOT on one switch, 111 gives XOR 1 and XNOR 0, text never says "exactly one", unlimited retries, no import of Progress write functions.
    - _Requirements: 18.2, 18.8, 18.11, 18.12, 18.14_
  - [x] 12.7 Add view and controller tests: title Practice and Challenge labels, challenge starts the last unlocked level without opening Practice, "Enter the challenge" and title Continue emit the same `enter` event and start the same level, Practice leaves stored Progress unchanged, and sound and reduced-scares preferences are untouched.
    - _Requirements: 1.6, 1.7, 18.13, 18.14, 13.5_

- [x] 13. Regression checkpoint and final report
  - [x] 13.1 Confirm by reading the files that the existing `levels`, `evidence`, `game`, `progress`, `properties` and workshop tests were not changed or weakened, that `reduce` in `game.ts` is unchanged, and that no dependency, level or asset was added. Do not run commands.
    - _Requirements: 13.2, 13.5, 19.1, 19.5, 19.6_
  - [x] 13.2 Update `.kiro/specs/possessed-gates/final-report.md`: correct stale statements (for example that no application code changed), describe the Additions, and list unverified items honestly (tests, type-check, build, browser, sound, animations, layout fit). Claim no check passed unless it was run.
    - _Requirements: 13.6, 13.7_

- [x] 14. Atmosphere pass
  - [x] 14.1 Practice haunted scene: reuse the room art, a compact pumpkins → gate symbol → hanging lantern visual (1 pumpkin for NOT, 2 otherwise, 3 only for the parity example; lantern UNTESTED until Check in prediction mode, live in explore mode; ON/OFF text kept), faint ghost, slow mist, edge skeletons; Sound and Reduced scares controls in Practice; no scares, candle use or punishment.
    - _Requirements: 9, 15, 18_
  - [x] 14.2 Layered soundscape in the existing `GhostAudio` engine: shifting dissonant drone, slowly rising/falling filtered wind, sparse distant creaks/knocks, filtered-noise breath, clear candle snuff with a brief ambience dip then slightly stronger return; candle-stage intensity (3 wind+creaks, 2 +faint breath, 1 closer breath + pulsing drone, 0 hush then restrained swell); a mild steady Practice level; reduced scares removes breath and close approaches; no louder peaks; scheduled sounds cancelled on screen change/disable/dispose with no duplicate timers.
    - _Requirements: 15, 16, 18_
  - [x] 14.3 Challenge per-candle visual events via the existing atmosphere stage values and CSS only: 3→2 ghost noticeably visible, 2→1 ghost closer and skeletons emerge, 1→0 nearly black with pale figures; UI and lantern result unaffected; no replay on re-render; reduced motion disables drift/approach.
    - _Requirements: 9, 16_
  - [x] 14.4 Focused tests and report: practice lantern visibility (hidden until Check, live in explore) and pumpkin counts/states; scheduler cleanup (no duplicate timers, cancelled on disable/dispose/screen change); stage intensity mapping; keep existing tests; update `final-report.md` briefly with what needs a real listening/browser check.
    - _Requirements: 9, 15, 16, 18_

- [x] 15. Practice polish and locations
  - [x] 15.1 Practice desktop layout: compact header (Practice room | Sound toggle | More… with Sound settings, Reduced scares, Back to title; Enter the challenge stays visible). Two columns of about 60/40: scene with pumpkins, gate symbol and lantern | gate selector, short explanation, input controls, prediction, Check and feedback. Move the full truth table to an accessible dialog, add a compact Explore mode control, size the scene from the viewport height with `min-height: 0`, fit 1366×768 and 1920×1080 without page scroll or `overflow: hidden`, and use a stacked scrolling layout on narrow screens and zoom.
    - _Requirements: 10, 15, 18_
  - [x] 15.2 Practice sounds in the existing `GhostAudio`: quiet library ambience (low wind, sparse distant creaks, restrained breath), a soft click on pumpkin toggle, a short lantern cue on Check, and a gentle cue for a wrong prediction. Nothing reveals the output before Check, rapid presses do not overlap, and sound respects mute, volume, reduced scares and tab suspension.
    - _Requirements: 15, 18_
  - [x] 15.3 Presentation-only scene locations config: title campfire, practice library, levels 1–2 stone room, 3–4 chapel, 5–6 crypt, 7 clock tower. Load only the current location's image (via a CSS class per location). Missing art falls back to a plain palette gradient, never a recoloured or mirrored copy of the stone room, and live elements are never baked into the art.
    - _Requirements: 9, 10, 18_
  - [x] 15.4 Focused tests and report: practice layout markers (header, More menu items, two-column regions, truth-table dialog trigger), practice sound cue rules (click on toggle, cue on Check only, no output-dependent sound before Check, de-duplication), and location mapping for every level and screen. Update `final-report.md` with missing artwork filenames and unverified checks.
    - _Requirements: 10, 15, 18_

- [x] 16. Darkness, ghost growth and loss thunder
  - [x] 16.1 Darkness and ghost: candle stages as the single source (3 visible room, small faint ghost; 2 dimmer, larger clearer ghost; 1 very dark, larger bright ghost; 0 black background with only ghost and skeletons). Layers: background, darkness overlay, ghost and skeletons. Hide the illustrated mechanism at 0 candles without touching the recorded result. Ghost scale about 1.0, 1.15, 1.35, 1.6 with a cold-white glow, kept inside the scene. Growth and darkening animate once per consumed candle (not on re-render). Reduced motion: immediate. Reduced scares: clear darkness, smaller static ghost.
    - _Requirements: 9, 16_
  - [x] 16.2 Loss thunder: one controlled thunder cue and fading low rumble on the active-to-lost transition only (not at zero candles), once per loss, respecting mute and volume, stopped on screen change, omitted under reduced scares, no flashes.
    - _Requirements: 15, 16_
  - [x] 16.3 Focused tests and report: zero-candle visibility state, once-per-loss trigger, updated stage values; update `final-report.md` with browser and listening checks.
    - _Requirements: 9, 13, 15, 16_

- [x] 17. Zero-candle atmospheric text
  - [x] 17.1 Zero-candle text in the Challenge scene: heading "THE LAST FLAME IS GONE.", lines "You can no longer see the room. But something in the room can see you." and smaller "Use your evidence. Unmask the hidden rule."; Reduced scares shows "The candles are out. Your evidence remains." instead. Placed in the black space left of the ghost and above the skeletons, never overlapping ghost, skeletons or controls; pale ivory serif heading, muted lavender text, subtle glow; fades in once on the render that spends the third candle, shown immediately under reduced motion; independent of the hidden gate; no change to game rules. Add focused tests.
    - _Requirements: 9, 11, 12, 16_
  - [x] 17.2 Replace the zero-candle text with a once-per-round cinematic sequence: "THE LAST FLAME…" / "IS GONE." (0–1.2 s), "You cannot see them." (1.2–2.6 s), "THEY CAN SEE YOU." with the ghost's final bright state (2.6–4.2 s), then the final message plus "Use your evidence. Unmask the hidden rule."; a per-round event identity so re-renders, menus and clues never restart it; cancel on win, loss or leaving; a restrained breath swell if sound is on; reduced motion shows the final state; reduced scares shows "The candles are out. Your evidence remains." with no sequence or breath. New responsive composition: wide text area left, ghost right, skeletons along the lower edges, no clipping or overlap at 1366×768 and 1920×1080. Focused tests.
    - _Requirements: 9, 11, 12, 15, 16_

- [x] 18. Win and loss endings
  - [x] 18.1 Endings: the win ("THE CURSE IS BROKEN." / "You named the rule. The room releases you.", or "THE FINAL CURSE IS BROKEN." on level 7) restores moonlight with teal and amber accents, dissolves the ghost into mist and fades the skeletons. It plays one bell that resolves into a warm chime, sits alongside the existing Unveiling, and keeps Next level available immediately. The loss ("THE ROOM KEEPS ITS SECRET." / "The haunting remains. Return with new knowledge.") shows a dark room, a bright enlarged ghost and visible skeletons, plays the existing thunder once, and keeps the explanation, Retry and Back to title available immediately. Each ending starts once per round from the outcome transition, using the round identity. Re-renders do not replay it, and navigation or retry cancels it. Reduced motion shows the final state. Reduced scares removes the approach and thunder but keeps distinct colours. Ambiguous guesses, the first wrong guess and zero candles trigger no ending.
    - _Requirements: 9, 11, 15, 16, 17_
  - [x] 18.2 Focused tests: outcome triggers (win, final loss, none for ambiguous, first wrong or zero candles), no duplicate effects across re-renders, cleanup on navigation, state unchanged by the ending, and a final-report note.
    - _Requirements: 13, 16, 17_

- [x] 20. Clear navigation
  - [x] 20.1 Guide button and dialog (Challenge and Practice)
    - In `src/gates/view.ts`, add a visible "Guide" button beside More in the Challenge header and the Practice header (compact, no extra header row at desktop sizes). In `src/gates/content.ts`, reuse the existing How to play content; add no new copy.
    - In `src/gates/controller.ts`, open the guide through the existing dialog path (`dialogController.ts`) as an accessible dialog (role, label, focus moved in, Escape and a Close button close it, focus returns to the Guide button). Opening and closing change only the dialog field. They must not touch `GateState` (inputs, evidence, candles, guesses, selected answer), `PracticeState`, the unveiling or ending state, the last-flame sequence, or scheduled audio. Skip the full re-render of the scene where possible so animations and sounds do not restart; if a re-render is needed, key the one-shot effects by the existing round identity so they do not replay.
    - Update `src/gates.css` only as needed for the button and dialog.
    - _Requirements: 10, 11, 13, 15, 16, 17_
  - [x] 20.2 More menu level navigation with leave confirmation and cleanup
    - In `src/gates/view.ts` and `src/gates/content.ts`, add to the More menu: "Previous level" (shown above Level 1, disabled or hidden on Level 1), "Choose level" (opens the existing level picker listing unlocked levels, marks the current level with visible text such as "Current", keeps locked levels locked) and "Back to title". Every unlocked level can be replayed. Future levels cannot be started.
    - In `src/gates/controller.ts`, route Previous level, Choose level and Back to title through one guarded path using the existing `startLevel` and `goTitle`. If the round is active and has tests or guesses to lose, show the confirmation dialog with the text "Leave this puzzle? Your current tests and guesses will be reset." and the buttons "Stay here" and "Leave puzzle". "Stay here" and Escape close it and preserve everything, with focus returned to the opener. "Leave puzzle" starts a fresh round on the chosen level with three candles and two guesses. Progress and unlocks are never reduced.
    - Run cleanup only when the round is actually left: `clearEnding`, `clearLastFlame`, `stopCues`, and cancel pending ending, last-flame and cue timers. Opening More, opening the confirmation or choosing "Stay here" resets nothing. A finished round (won or lost) does not need confirmation.
    - Update `src/gates.css` for the menu items, current-level mark and dialog, keeping the desktop layout compact.
    - _Requirements: 4, 5, 7, 10, 11, 13, 15, 16, 17_
  - [x] 20.3 Result screen actions
    - In `src/gates/view.ts` and `src/gates/controller.ts`, after a win show "Next level", "Replay level" and "Choose level". After a loss show "Retry level", "Choose level" and "Guide". On the final level a win has no "Next level" and keeps the existing campaign-completion actions. On Level 1 nothing refers to a previous level. "Choose level" and "Guide" reuse the dialogs from 20.1 and 20.2 and do not replay the ending or the Unveiling. "Replay level" and "Retry level" start a fresh round through the existing path with the existing cleanup.
    - _Requirements: 7, 10, 11, 13, 16, 17_
  - [x] 20.4 Focused tests and final-report note
    - Add tests in `src/gates/__tests__/controller.test.ts`, `view.test.ts` and `integration.test.ts` (or a new `navigation.test.ts`) for: opening and closing Guide leaves `GateState`, `PracticeState`, candles, guesses, evidence and selected answer equal, and does not restart sounds or animations; Stay here and Escape preserve the round; Leave puzzle starts a fresh round (three candles, two guesses) and keeps unlocks; unlocked levels can be chosen and locked levels cannot; Previous level is absent on Level 1; the final-level win has no Next level; result-screen actions for win and loss; focus returns to the opener; cleanup runs only on leaving.
    - Update `.kiro/specs/possessed-gates/final-report.md` with a short note on the navigation changes. State that nothing was run and that the user needs to run `npm.cmd test` and `npm.cmd run build`.
    - _Requirements: 10, 11, 13, 15, 16, 17_

- [x] 21. Audible thunder and rumble
  - [x] 21.1 Thunder engine in `src/gates/audio.ts`
    - Cause: `thunder()` exists, is called once from `controller.ts` on the active→lost step (via lossThunder, skipped under Reduced scares) and routes through the master gain. It is synthesized (no asset file). Cleanup does not cut it off, because `clearLastFlame`'s `stopCues` runs before `thunder()` in apply. It is inaudible for these reasons: the only bright part is a 0.14-peak lowpassed noise burst (800→200 Hz) that decays with a 0.3 s time constant; the rumble sits below about 120 Hz (lowpass-120 noise at 0.06 and a 40 Hz sine at 0.03), which laptop speakers barely reproduce; the noise buffer is 2 s and not looped; nothing ducks the ambience, and the lost cue raises the wind level (about 0.22–0.3 after the bus makeup), which masks it. At zero candles only a quiet 110 Hz sine swell plays.
    - Reuse `GhostAudio`; add no dependencies and no asset file. Add a private shared builder used by `thunder()` and by a new `distantRumble()`.
    - `thunder()` (full): a recognizable crack (short bright broadband noise burst, fast attack, plus a second smaller crackle) followed by a rolling rumble of about 2–3 s. The rumble uses looping noise lowpassed or bandpassed so most energy sits around 100–500 Hz, with a few decreasing swells, plus a low triangle or sine layer whose harmonics reach laptop speakers.
    - `distantRumble()`: a short ominous rolling rumble of about 1.5–2 s, no crack, quieter than `thunder()`.
    - Both cues duck the ambience bus briefly underneath and then recover. Keep peaks controlled so the summed cue stays well below clipping at full volume.
    - Use one shared handle so a new thunder or rumble fades out the previous one (no overlap). `stopCues()` and `dispose()` stop both. Both are no-ops when sound is disabled, the context is suspended, or the engine is not running.
    - Remove the old zero-candle 110 Hz swell from `candleSpent` once the rumble replaces it. Keep the Reduced scares path quiet and rumble-free.
    - Add `previewThunder(): boolean`, which plays the same full effect and returns whether it started.
    - _Requirements: 15, 16, 17_
  - [x] 21.2 Triggers and preview in `controller.ts`, `view.ts` and `content.ts`
    - Zero candles: call `audio?.distantRumble()` once per round from the existing once-per-round last-flame start. Skip it under Reduced scares.
    - Final loss: keep the existing single `audio?.thunder()` call, so exactly one call site remains.
    - Menus, dialogs and re-renders never retrigger either cue. Leaving the round cancels pending audio through the existing `stopCues` paths.
    - Add a "Preview thunder" button to the Sound settings dialog. It calls `previewThunder()` only and changes no game, candle, guess, evidence or progress state. It respects mute and volume.
    - Show a clear message after each preview attempt. Sound off: explain that Sound must be turned on. Reduced scares on: explain that Reduced scares silences thunder and must be turned off to preview. Played: confirm it is the same effect as a lost round. Failed: suggest Retry sound. Put the copy in `content.ts`.
    - _Requirements: 13, 15, 16, 17_
  - [x] 21.3 Focused tests and final-report note
    - In `src/gates/__tests__/audio.test.ts`, update the thunder assertions that pinned the old values (the 0.14 burst peak, the 800→200 Hz lowpass sweep, the 0.3 s decay, the lowpass-120 noise at 0.06, the 40 Hz sine at 0.03, the 2 s non-looped buffer, and the zero-candle 110 Hz swell). List each updated assertion in the final report.
    - Add tests for: crack plus rumble structure and duration (at least 2 s); low-mid filter content (energy around 100–500 Hz); peak limits at full volume; ambience duck and recovery; no overlap between consecutive cues; `stopCues()` cancelling both cues; rumble once per round and not under Reduced scares; preview as a no-op when sound is off; preview leaving game state unchanged; a static check that exactly one `audio?.thunder()` call site exists in `controller.ts`.
    - Update `.kiro/specs/possessed-gates/final-report.md` with a section that separates code changes from the unverified listening checks (laptop speakers, headphones, ambience masking, volume levels). State that nothing was run and that the user needs to run `npm.cmd test` and `npm.cmd run build`.
    - _Requirements: 13, 15, 16, 17_

- [x] 22. Release fixes from review
  - [x] 22.1 Dialog and menu layout (`src/gates.css`)
    - Inspect the finding first; fix only if confirmed; no redesign, no new features.
    - Centre `.pg-dialog` explicitly (`margin: auto` plus `inset: 0` and `position: fixed` as appropriate), because a global `* { margin: 0 }` style reset defeats the UA dialog centring. Keep the max-width and max-height viewport bounds and `overflow-y: auto` for long dialogs.
    - Align More menu items (a checkbox mark column and a consistent left edge). Prevent awkward toggle-label wrapping (for example `white-space: nowrap` with a sufficient `min-width`).
    - _Requirements: 10, 11, 15, 16_
  - [x] 22.2 Level 7 diagnosis feedback (`src/gates/view.ts`, `src/gates.css`)
    - Inspect the finding first; fix only if confirmed; no redesign, no new features.
    - Keep wrong and ambiguous diagnosis feedback visible without scrolling below the six cards (for example next to the Identify button or above the cards). Make it an accessible status region with `role="status"` and `aria-live="polite"`. Preserve the existing keyboard focus behaviour.
    - _Requirements: 7, 10, 11, 16_
  - [x] 22.3 Practice fixes (`src/gates/view.ts`, `src/gates.css`, `src/style.css`)
    - Inspect the finding first; fix only if confirmed; no redesign, no new features.
    - Scope the Practice heading styles so the legacy global `h1` style in `src/style.css` does not override them. Keep UNTESTED inside the lantern label area. Move the skeleton away from the lantern. Use available space better without making the scene overflow on desktop (1366×768 and 1920×1080).
    - _Requirements: 10, 11, 12, 16_
  - [x] 22.4 Ghost and lantern separation in Levels 3–4 (chapel) and 7 (clock tower) (`src/gates/locations.ts`, `src/gates/scene.ts`, `src/gates.css`)
    - Inspect the finding first; fix only if confirmed; no redesign, no new features.
    - Move the ghost figure positions so the ghost never sits over the lantern. Keep the OFF and ON lantern states unmistakable.
    - _Requirements: 9, 11, 12, 16_
  - [x] 22.5 Copy (`src/gates/content.ts`, `src/gates/view.ts`, `index.html`)
    - Inspect the finding first; fix only if confirmed; no redesign, no new features.
    - Loss wording becomes "The haunting remains. The hidden rule was [gate name]." Replace contradictory wording such as MSG.lost "The rule stays hidden. Here is the full truth table." and any duplicate "The hidden rule was X." line.
    - Label the truth-table button clearly (for example "Show full truth table").
    - Replace "the lantern is restored" (MSG.won) with "The curse is broken", so a legitimate OFF output does not contradict it.
    - Show "Solved with guidance" once, prominently, instead of three times on the result screen.
    - The browser tab title in `index.html` becomes "Possessed Gates".
    - Update only the directly affected test assertions and list them in the final report. Do not weaken assertions.
    - _Requirements: 7, 10, 13, 17_
  - [x] 22.6 Release files (`README.md`, `.gitignore`, `package.json`)
    - Inspect the finding first; fix only if confirmed; no redesign, no new features.
    - Add a concise `README.md` covering: purpose and audience; Practice and Challenge rules; install, test, build and preview commands verified against the `package.json` scripts; sound and accessibility controls; the Kiro specs actually used (`.kiro/specs/possessed-gates`, `.kiro/specs/haunted-bench`, `.kiro/specs/workshop-ui-polish`) and the steering file `.kiro/steering/possessed-gates.md`; a statement that no hooks exist; a note that the original electrical-workshop code is retained but not exposed in navigation; asset provenance and known limitations. Make no claims of proven educational impact or of passing checks.
    - Add `.gitignore` with `node_modules`, `dist`, local secrets (`.env`, `.env.*`, with `!.env.example`), logs, temp, editor and OS files, and the `package.json.backup-*` pattern. Keep `.kiro` tracked.
    - Inspect the `test:e2e` script ("playwright test"). No Playwright config or spec files exist. Grep first, and remove the script and the unused `@playwright/test` devDependency entry only if nothing else references them. Do not hand-edit `package-lock.json` beyond what is safe. Note in the final report that `npm install` must be re-run to sync the lock file. Keep the `package.json` backup file on disk.
    - _Requirements: 13, 17_
  - [x] 22.7 Focused tests, final-report note and licence report
    - Inspect the finding first; fix only if confirmed; no redesign, no new features.
    - Add or update only the tests justified by 22.1 to 22.5: CSS text checks for dialog centring and menu nowrap, feedback region placement and role on level 7, Practice heading scoping and UNTESTED placement, ghost positions per location, copy strings, and the tab title. Do not weaken existing assertions.
    - Append a "Release fixes" section to `.kiro/specs/possessed-gates/final-report.md`. State that nothing was run and that the user needs to run `npm.cmd test` and `npm.cmd run build`.
    - Add a separate licence and asset status note: no LICENSE file exists, and asset authorship and licences are unknown. Do not invent them.
    - _Requirements: 10, 11, 13, 16, 17_

- [ ] 19. USER verification (not done)
  - Run, from the project folder: `npm.cmd test`, then `npm.cmd run build`, then `npm.cmd run dev -- --open`.
  - Also check in the browser:
    - Ambiguous submission feedback: no guess spent, exact message
    - Clue reveal at zero candles, repeated until one rule matches, no candle relit
    - Guided completion ("Solved with guidance") and Next level unlock
    - Sound Off/On, volume slider, saved preference, first-gesture start, pause when the tab is hidden, no overlapping loops after toggling
    - Reduced scares softening sound and art
    - Art at 3, 2, 1 and 0 candles
    - 1024x700 fit, including level 7 and the zero-candle message
    - Keyboard use for the new controls
    - Art alignment with pumpkins, box, lantern and candles
    - PNG transparency (no white boxes)
    - Darkness stages over the photo
    - Header at 1024 and 1280 widths
    - Title panel not covering the campfire skeletons
  - Check in the browser:
    - Title screen, Enter or Continue, level picker and locked levels
    - Level unlock, Next level, Replay level, Retry level and Back to title
    - Three-candle limit and the repeat-test warning
    - Stale-result clearing after a toggle or cancel
    - Zero-candle message and diagnosis with zero candles
    - Darkness stages (moonlit, dim, near-dark, dark, dispelled, haunted)
    - Reduced scares on title and in the More menu
    - 1024x700 fit, including level 7 with six cards
    - Keyboard use, More menu keys, dialog focus return
    - Small screen and 200% zoom
  - Report failures so they can be fixed. Nothing here is claimed as passed.
  - _Requirements: 10.6, 11.1, 13.4_

## Notes

- Property tests are marked as written, not as passed. Requirement numbers in tasks 1 to 4 refer to the numbering before the diagnosis section was rewritten; section 6 uses the current numbering.
- No command was run for the section 6 update. The attached ghost-room reference image was not received.
- The older workshop code and tests are unchanged.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "2.2"] },
    { "id": 1, "tasks": ["1.3", "2.3"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["3.1", "3.2"] },
    { "id": 4, "tasks": ["3.3", "3.4"] },
    { "id": 5, "tasks": ["3.5"] },
    { "id": 6, "tasks": ["4.1", "4.2"] },
    { "id": 7, "tasks": ["6.1", "6.2"] },
    { "id": 8, "tasks": ["6.3", "6.4"] },
    { "id": 9, "tasks": ["6.5", "6.6"] },
    { "id": 10, "tasks": ["8.1", "9.1", "12.1"] },
    { "id": 11, "tasks": ["8.2", "10.1"] },
    { "id": 12, "tasks": ["8.3", "9.2", "11.1", "12.4"] },
    { "id": 13, "tasks": ["9.3", "10.2", "12.5"] },
    { "id": 14, "tasks": ["9.4", "10.3", "11.2", "12.6"] },
    { "id": 15, "tasks": ["10.4", "11.3", "12.2"] },
    { "id": 16, "tasks": ["11.4", "12.3"] },
    { "id": 17, "tasks": ["12.7"] },
    { "id": 18, "tasks": ["13.1", "13.2"] },
    { "id": 19, "tasks": ["14.1", "14.2", "14.3"] },
    { "id": 20, "tasks": ["14.4"] },
    { "id": 21, "tasks": ["15.1"] },
    { "id": 22, "tasks": ["15.2"] },
    { "id": 23, "tasks": ["15.3"] },
    { "id": 24, "tasks": ["15.4"] },
    { "id": 25, "tasks": ["16.1"] },
    { "id": 26, "tasks": ["16.2"] },
    { "id": 27, "tasks": ["16.3"] },
    { "id": 28, "tasks": ["17.1"] },
    { "id": 29, "tasks": ["17.2"] },
    { "id": 30, "tasks": ["18.1"] },
    { "id": 31, "tasks": ["18.2"] },
    { "id": 32, "tasks": ["20.1"] },
    { "id": 33, "tasks": ["20.2"] },
    { "id": 34, "tasks": ["20.3"] },
    { "id": 35, "tasks": ["20.4"] },
    { "id": 36, "tasks": ["21.1"] },
    { "id": 37, "tasks": ["21.2"] },
    { "id": 38, "tasks": ["21.3"] },
    { "id": 39, "tasks": ["22.1"] },
    { "id": 40, "tasks": ["22.2"] },
    { "id": 41, "tasks": ["22.3"] },
    { "id": 42, "tasks": ["22.4"] },
    { "id": 43, "tasks": ["22.5"] },
    { "id": 44, "tasks": ["22.6"] },
    { "id": 45, "tasks": ["22.7"] }
  ]
}
```
