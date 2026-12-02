# Requirements Document

## Introduction

Possessed Gates is a seven-level deduction game. A hidden logic behavior controls a lantern. The player toggles pumpkin switches, spends one of three candles per test, and identifies the behavior from the recorded evidence with at most two guesses. The game boots directly into a title screen. The original electrical workshop game remains in the repository (source and tests) but is not reachable from navigation.

## Glossary

- **Game**: The Possessed Gates application.
- **Round**: One play of one level with one hidden behavior.
- **Behavior**: The gate or fault controlling the lantern for a round. It is fixed for the round.
- **Candidates**: The behaviors listed for a level. The hidden behavior is always one of them.
- **Evidence**: The recorded rows of tested inputs and the lantern output.
- **Verification sequence**: The ordered input vectors that give every candidate a different output pattern.
- **Matching candidate**: A candidate that agrees with every measured row and provided clue. Several candidates can match incomplete evidence. A matching candidate is not a correct answer until it is the only match.
- **Provided clue**: An evidence row the Game computes from the hidden rule for an unseen input vector, revealed only after the candles are spent.
- **Progress**: Persisted campaign data: unlocked level, last level, reduced-scares preference, intro flag, seen gates, sound preference and volume.
- **Atmosphere**: Presentation of the scene derived only from candles and round status.
- **Reduced scares**: A preference that softens ghost and skeleton art and caps darkness.
- **Reduced motion**: The user's `prefers-reduced-motion: reduce` setting.
- **Candle count**: The `candles` value in the round state. It is the single source for Atmosphere stage and audio intensity.
- **Consumed candle**: A candle spent by a new-row test or a confirmed repeat test (Requirement 5.3 and 5.5).
- **Extinguish effect**: The short extinguishing cue, smoke wisp and darkness transition played for one Consumed candle.
- **Unveiling**: The result presentation after a round is won by unique identification.
- **Practice room**: The single optional room where a learner predicts the output of one gate, with no candles, guesses or scares.
- **Prediction**: The learner's committed choice of "Lantern ON" or "Lantern OFF" in the Practice room.
- **Row source**: One of Tested (a measured row), Clue (a provided clue) or Unseen (no row recorded) for a truth-table row.

## Requirements

### Requirement 1: Title screen and entry

**User Story:** As a player, I want a title screen, so that I can start or continue the campaign.

#### Acceptance Criteria

1. WHEN the Game starts, THE Game SHALL show the title screen with skeleton campfire artwork and without showing the electrical workshop.
2. WHILE Progress is fresh, THE Game SHALL label the primary button "Enter the haunted room".
3. WHILE Progress has a level beyond level 1, THE Game SHALL label the primary button "Continue campaign" and show the last level.
4. THE Game SHALL offer How to play, Reduced scares and a level picker on the title screen.
5. WHEN the primary button is activated, THE Game SHALL start the last level that is unlocked.
6. THE Game SHALL offer on the title screen a "Practice: Learn the gates" button and a challenge button labelled "Challenge: Continue campaign" while Progress has a level beyond level 1, and "Challenge: Start challenge" otherwise (see Requirement 18).
7. WHEN the challenge button is activated, THE Game SHALL start the last unlocked level without requiring the Practice room to have been opened.

### Requirement 2: Campaign levels

**User Story:** As a player, I want a graded campaign, so that I meet each gate step by step.

#### Acceptance Criteria

1. THE Game SHALL provide exactly seven levels: 1 First haunting (2 inputs: AND, OR, STUCK_ON); 2 The mirror (1 input: BUFFER, NOT, STUCK_OFF); 3 Reversed rules (2 inputs: AND, NAND, OR, NOR); 4 The twins (2 inputs: AND, OR, XOR, XNOR); 5 The third visitor (3 inputs: AND, OR, NAND, NOR); 6 The parity chamber (3 inputs: AND, OR, XOR, XNOR); 7 Final haunting (3 inputs: AND, OR, NAND, NOR, XOR, XNOR).
2. WHEN a round starts, THE Game SHALL choose the hidden behavior from the level candidates with the injected random source.
3. THE Game SHALL keep the hidden behavior and level unchanged until a new round starts.
4. WHEN a level starts, THE Game SHALL set every input to 0 and show the lantern as untested.

### Requirement 3: Gate definitions

**User Story:** As a player, I want exact gate rules, so that evidence can be reasoned about.

#### Acceptance Criteria

1. THE Game SHALL evaluate AND as 1 when every input is 1, and OR as 1 when at least one input is 1.
2. THE Game SHALL evaluate NAND as NOT AND, and NOR as NOT OR, for two or three inputs.
3. THE Game SHALL evaluate XOR as 1 when an odd number of inputs are 1.
4. THE Game SHALL evaluate XNOR as NOT XOR, which is 1 when an even number of inputs are 1, including zero.
5. THE Game SHALL evaluate NOT as the inverse of its single input, and BUFFER as equal to its single input.
6. THE Game SHALL evaluate STUCK_ON as always 1 and STUCK_OFF as always 0, and SHALL describe them as faults, not standard gates.
7. IF a gate is evaluated with an unsupported input count, THEN THE Game SHALL throw a RangeError.

### Requirement 4: Three-candle solvability

**User Story:** As a player, I want every round solvable within three tests, so that failure reflects my reasoning.

#### Acceptance Criteria

1. THE Game SHALL define for each level a verification sequence of at most three input vectors that gives every candidate a distinct output pattern.
2. THE Game SHALL use the verification sequences 00, 10 (levels 1 and 3); 0, 1 (level 2); 00, 10, 11 (level 4); 000, 100 (level 5); and 000, 100, 110 (levels 6 and 7).
3. WHILE a round is active, THE Game SHALL NOT display a verification sequence or name a solving input vector.
4. WHEN a round is lost, THE Game SHALL show the verification sequence and the pattern of each candidate.

### Requirement 5: Testing and evidence

**User Story:** As a player, I want tests to cost candles and record evidence, so that choices matter.

#### Acceptance Criteria

1. THE Game SHALL start each round with three candles and two guesses.
2. WHEN the player toggles a switch, THE Game SHALL flip that input, show the lantern as untested, and keep candles and evidence unchanged.
3. WHEN the player tests inputs that are not yet recorded, THE Game SHALL spend one candle, record one evidence row and show the lantern output.
4. WHEN the player tests inputs that are already recorded, THE Game SHALL warn that the test spends a candle without adding evidence and SHALL keep the candle count until the player confirms.
5. WHEN the player confirms a repeated test, THE Game SHALL spend one candle and add no evidence row.
6. WHEN a switch changes or the player cancels, THE Game SHALL clear the repeat warning and any stale lantern result.
7. WHILE candles are 0, THE Game SHALL disable testing, keep switches usable and show "The candles are out. Your evidence remains. Identify the rule."
8. WHEN the Test button is activated by a double click or a held key repeat, THE Game SHALL ignore the extra activation.

### Requirement 6: Diagnosis and feedback

**User Story:** As a player, I want honest feedback, so that I learn from evidence.

#### Acceptance Criteria

1. THE Game SHALL use one fixed hidden rule per round, and SHALL treat a candidate as matching when it agrees with every recorded measured row and provided clue.
2. WHEN a candidate is selected and Identify is activated, and that candidate is the only matching candidate, THE Game SHALL end the round as won.
3. WHEN a matching candidate is submitted while more than one candidate matches, THE Game SHALL consume no guess, reveal nothing about the hidden rule, and show exactly "This rule fits, but your tests have not distinguished it yet."
4. WHEN a candidate that contradicts a recorded row or clue is submitted with a guess left, THE Game SHALL spend one guess, reject that candidate, clear the selection and name the contradicting row or clue.
5. WHEN a candidate that contradicts a recorded row or clue is submitted with no guess left, THE Game SHALL end the round as lost.
6. THE Game SHALL label each candidate card "Matches tests so far" or "Ruled out" using only recorded evidence, and SHALL NOT call a matching candidate a correct answer.
7. THE Game SHALL show a match summary of "N rules match your evidence. Test another input combination." for N greater than 1, and "Your evidence identifies one rule. Select it to unlock the next level." for N equal to 1.
8. WHEN a round ends, THE Game SHALL freeze it so that every further action leaves the state unchanged.
9. WHEN a round is won, THE Game SHALL explain which rows or provided clues ruled out each other candidate.
10. WHEN a guess is rejected because of a contradicting row or clue, THE Game SHALL word the explanation as a prediction against a recorded result, for example "OR predicts ON for this input, but your test recorded OFF.", and SHALL mark that row in the Evidence list with a visible text label "Contradicts this rule" and a highlight.
11. WHEN a guess is rejected, THE Game SHALL reveal no output for an input vector that has no recorded row, and SHALL leave the hidden rule, the evidence and the clues unchanged.

### Requirement 7: Progression and persistence

**User Story:** As a player, I want my campaign saved, so that I can return later.

#### Acceptance Criteria

1. WHEN a level is won by unique identification, THE Game SHALL unlock the next level and set the last level to it.
2. WHILE a level is locked, THE Game SHALL show it disabled and SHALL NOT start it.
3. THE Game SHALL store Progress under the key `hb:possessed-gates:v1` and nothing about a round.
4. WHEN stored data is missing, malformed or out of range, THE Game SHALL use or repair it to valid defaults.
5. IF storage is unavailable or throws, THEN THE Game SHALL continue with in-memory Progress.
6. WHEN a round is won, THE Game SHALL offer Next level (levels 1 to 6) as the first and primary action, then Replay level and Back to title; on level 7 THE Game SHALL show "Campaign complete."
7. WHEN a round is lost, THE Game SHALL offer Retry level and Back to title.
8. WHEN the player leaves an active round that has progress, THE Game SHALL ask for confirmation.

### Requirement 8: Gate introduction and help

**User Story:** As a player, I want help for new gates, so that I can learn the rules.

#### Acceptance Criteria

1. WHEN a level introduces unseen gates or has a note not yet shown this session, THE Game SHALL show a dialog describing them with a truth-table reference.
2. WHEN the how-to has not been seen, THE Game SHALL show it before the gate dialog on the first level start.
3. THE More menu SHALL offer Rules, How to play, Levels, Reduced scares, Sound settings and Back to title.
4. THE Game SHALL show the full truth table for the level's candidates only after a round has ended.

### Requirement 9: Atmosphere and darkness

**User Story:** As a player, I want the room to darken as candles go out, so that tension builds.

#### Acceptance Criteria

1. WHILE a round is active, THE Game SHALL map 3, 2, 1 and 0 candles to the stages moonlit, dim, near-dark and dark.
2. WHEN a round is won, THE Game SHALL show the dispelled stage with no darkness.
3. WHEN a round is lost, THE Game SHALL show the haunted stage.
4. THE Atmosphere SHALL depend only on candles, status and reduced scares, never on the hidden behavior or evidence.
5. THE Game SHALL darken only the environment and keep controls, evidence and text at full contrast.
6. WHERE Reduced scares is on, THE Game SHALL lower ghost and skeleton opacity, cap ghost scale and cap darkness at 0.6.
7. THE Game SHALL draw the room as a weathered room with a window casting moonbeams, cobwebs in the upper corners and a ghost made of layered tattered cloth.
8. THE Game SHALL tie the warm candle glow only to the number of lit candles, and SHALL NOT use light, color or glow to imply a Boolean test result or the hidden rule.
9. WHILE candles are 0, THE Game SHALL draw the pale ghost and skeleton figures above the darkness overlay so that they remain visible.
10. THE Game SHALL draw original art from the written description. The reference ghost-room image attached to the request was not received.
11. WHILE a round is active, THE Game SHALL present the stages as: 3 candles moonlit with a faint ghost; 2 candles noticeably darker with a more apparent ghost; 1 candle deep shadows with skeletons emerging; 0 candles a near-black environment with the pale ghost and skeletons visible.
12. THE Game SHALL derive Atmosphere and audio intensity from the Candle count only, through `atmosphereFor` and `AudioCue`.
13. THE Game SHALL apply darkness to the room background only, and SHALL keep controls, evidence, input labels and the lantern result at full contrast at every stage.

### Requirement 10: Layout

**User Story:** As a player, I want the room to fit my screen, so that I can play without scrolling where possible.

#### Acceptance Criteria

1. WHILE the viewport is at least 64rem wide, THE Game SHALL show the scene and controls in the left column and the candidate or result panel in a right column of 18 to 24rem.
2. WHILE the viewport is narrower than 64rem, THE Game SHALL stack the content in one column.
3. WHILE a level has more than four candidates and the viewport is at least 64rem wide, THE Game SHALL widen the right column to 22 to 28rem and arrange candidate cards in two compact columns.
4. THE Game SHALL give interactive controls a minimum size of 2.75rem.
5. WHILE the viewport is at least 64rem wide, THE Game SHALL size the room by viewport height (`100dvh` minus 2.125rem), let the scene fill the remaining height of the left column and let the right column scroll vertically when its content is taller.
6. THE Game SHALL treat a 1024x700 viewport as a target. This fit is unverified.

### Requirement 11: Accessibility

**User Story:** As a player using a keyboard or assistive technology, I want full access, so that I can play.

#### Acceptance Criteria

1. THE Game SHALL make every control operable by keyboard with visible focus.
2. WHEN a test or round result occurs, THE Game SHALL announce it in a polite live region once per new message.
3. THE More menu SHALL support ArrowUp, ArrowDown, Home, End and Escape, and SHALL return focus to its button when closed.
4. WHEN a dialog closes, THE Game SHALL return focus to the control that opened it or the first switch.
5. THE Game SHALL hide the decorative scene and title art from assistive technology.
6. WHERE the user prefers reduced motion, THE Game SHALL disable animations.

### Requirement 12: Secrecy of the hidden behavior

**User Story:** As a player, I want the markup not to give the answer away, so that the puzzle is fair.

#### Acceptance Criteria

1. WHILE a round is active, THE Game SHALL render markup that does not reveal the hidden behavior outside the candidate list.
2. THE scene renderer SHALL accept only visible state and SHALL NOT accept the hidden behavior or candidate list.
3. WHEN a round has not ended, THE Game SHALL show explanations built only from recorded evidence.

### Requirement 13: Scope and tests

**User Story:** As a maintainer, I want the change isolated and tested, so that the old game is safe.

#### Acceptance Criteria

1. THE Game SHALL keep Possessed Gates code in `src/gates/`, `src/gates.css` and the small edits in `src/render/app.ts` and `index.html`.
2. THE Game SHALL leave the electrical workshop source and its tests unchanged.
3. THE Game SHALL include automated tests for logic, levels, evidence, game, clues, properties, progress, atmosphere, scene, view, controller helpers, audio, integration and palette contrast.
4. FOR ALL levels, seeds and action sequences, THE Game SHALL satisfy the properties listed in the design.
5. THE Game SHALL include automated tests, without weakening existing tests, for: Practice predictions using `evaluate`; Practice feedback cleared by an input or gate change; Practice leaving challenge Progress unchanged; Unveiling row sources (Tested, Clue, Unseen); success presentation leaving recorded outputs unchanged; Extinguish effects once per Consumed candle; sound activation, failure, retry and Test sound; reduced motion, reduced scares and mute; and unchanged progression and solvability.
6. THE authoring sessions SHALL treat browser sound, visual transitions and the desktop fit as unverified until the user checks them manually.
7. THE authoring sessions SHALL NOT claim that tests, type-check, build or browser checks passed unless they were run.

### Requirement 14: Provided clues

**User Story:** As a player who has spent all candles, I want a fair hint, so that I can still reach a unique answer.

#### Acceptance Criteria

1. WHILE candles are 0 and more than one candidate matches, THE Game SHALL offer a "Reveal a distinguishing clue" action.
2. WHEN the clue action is activated, THE Game SHALL add one provided clue computed from the hidden rule for an input vector that has no recorded row and on which the matching candidates disagree.
3. THE Game SHALL list provided clues separately from measured evidence, labelled "Provided clues", in the room and in the Evidence dialog.
4. WHEN a clue is revealed, THE Game SHALL leave the candle count at 0 and SHALL NOT relight a candle.
5. WHILE more than one candidate still matches after a clue, THE Game SHALL allow further clues until exactly one candidate matches.
6. WHILE candles are above 0, or exactly one candidate matches, or the round has ended, THE Game SHALL NOT offer a clue.
7. WHEN candles are 0 and more than one candidate matches, THE Game SHALL show "Your candles are spent and more than one rule still matches. Reveal a distinguishing clue to continue."
8. WHEN a round is won after at least one clue was revealed, THE Game SHALL label the result "Solved with guidance".

### Requirement 15: Optional audio

**User Story:** As a player, I want optional ambient sound, so that the room feels haunted without surprising me.

#### Acceptance Criteria

1. WHEN the Game starts with no saved preference, THE Game SHALL be muted and SHALL create no audio context.
2. THE Game SHALL provide a "Sound: Off" or "Sound: On" toggle on the title screen and a Sound settings dialog with a volume slider from 0 to 100 percent.
3. WHEN the player turns Sound on, THE Game SHALL start audio inside that user gesture.
4. THE Game SHALL persist the sound preference and the volume with Progress, with a default of Off and 50 percent.
5. WHILE the saved preference is On after a reload, THE Game SHALL start audio on the first user gesture and not before.
6. WHEN the page becomes hidden, THE Game SHALL pause audio, and WHEN it becomes visible while Sound is On, THE Game SHALL resume audio.
7. WHEN Sound is turned off or the screen is unmounted, THE Game SHALL stop the ambience and release audio nodes, and SHALL keep at most one ambience loop running at a time.
8. THE audio cue SHALL depend only on candles, round status and Reduced scares, and SHALL NOT depend on the hidden rule, evidence or candidates.
9. WHERE Reduced scares is on, THE Game SHALL lower ambience levels, drop the low drone and soften one-shot sounds.
10. IF the browser cannot start audio, THEN THE Game SHALL show "Sound could not start in this browser." and continue to be playable.
11. THE Game SHALL NOT require sound to play or to win.
12. THE Game SHALL enable sound only through an explicit user action, in the order: Sound toggle, saved preference, AudioContext resume, master gain, then ambience and event cues.
13. THE Sound settings dialog SHALL offer a "Test sound" button that plays one quiet cue within the user gesture while Sound is On and the AudioContext is running.
14. IF audio startup fails or the AudioContext stays suspended, THEN THE Game SHALL show a status explaining that sound is not playing, SHALL offer a "Retry sound" control, and SHALL NOT show or announce that sound is playing.
15. THE Game SHALL fade ambience and one-shot cues through gain ramps and cap each cue peak at or below the ambience master level, so that no cue produces a sudden loud jump at any volume setting.
16. WHEN Sound is On after a successful start, THE Game SHALL show the status "Sound is on" only while the AudioContext state is running.

### Requirement 16: Candle extinguish effects

**User Story:** As a player, I want each spent candle to be felt, so that the darkness builds tension without hiding my evidence.

#### Acceptance Criteria

1. WHEN a candle is consumed, THE Game SHALL play one Extinguish effect consisting of a smoke wisp, the transition to the new Atmosphere stage returned by `atmosphereFor(candles)`, and, WHERE Sound is On, one short extinguishing cue from `GhostAudio.candleSpent`.
2. WHEN a candle is consumed, THE Game SHALL trigger the Extinguish effect exactly once for that candle.
3. IF a re-render, input toggle, candidate selection, repeat-warning change or dialog change occurs without a candle being consumed, THEN THE Game SHALL NOT trigger the Extinguish effect.
4. WHEN a test consumes the third candle, THE Game SHALL record and show the lantern result in the same interaction, and SHALL NOT delay the result by any animation.
5. WHERE Reduced motion is on, THE Game SHALL show the new Atmosphere stage and the final smoke state immediately, with no animated transition.
6. WHERE Reduced scares is on, THE Game SHALL soften the ghost approach, the skeleton imagery and the `GhostAudio.candleSpent` cue by applying the existing reduced-scares factors.
7. WHILE the Candle count is 0, THE Game SHALL keep the evidence list, the candidate list, the Identify action and the clue action visible and enabled, except where the round status is not active.
8. THE Extinguish effect SHALL depend only on the Candle count, round status and Reduced scares setting, plus the Reduced motion and Sound settings for the behavior defined in criteria 1 and 5.

### Requirement 17: The Unveiling

**User Story:** As a player, I want a clear and satisfying reveal when I identify the rule, so that I understand why I was right.

#### Acceptance Criteria

1. WHEN a round is won by unique identification, THE Game SHALL show the gate name with its standard symbol, dissolve the ghost, restore moonlight and show the full truth table (every input combination of the level: 4 rows for two inputs, 8 rows for three inputs) in a compact result panel.
2. THE Game SHALL build the truth table from the existing `buildTruthTableBody` evaluator and SHALL label every row with its Row source as visible text ("Tested", "Clue" or "Unseen") in addition to styling.
3. THE Game SHALL assign each row exactly one Row source: "Tested" if at least one evidence record exists for that input combination, otherwise "Clue" if a clue record revealed the output for that input combination, otherwise "Unseen".
4. WHERE an input combination has both an evidence record and a clue record, THE Game SHALL label its row "Tested".
5. THE Game SHALL keep the 8-row table of a three-input level readable without horizontal scrolling at 64rem and at 20rem viewport widths, with all 8 rows and their Row source labels visible and no horizontal overflow in the result panel.
6. THE Unveiling SHALL take about 2 seconds from the winning action to the final state, and the Next level control (levels 1 to 6) SHALL be available immediately, without waiting for the animation to finish.
7. WHILE the Unveiling animation runs, THE Game SHALL offer a "Skip animation" control, and WHEN the player activates it, THE Game SHALL show the final state immediately and hide the control.
8. WHERE Reduced motion is on, THE Game SHALL show the final state immediately after the winning action, run no animation, and not show the "Skip animation" control.
9. WHERE Sound is On, THE Game SHALL play exactly one quiet release chime from `GhostAudio.success` per Unveiling, and SHALL NOT play it again when the animation is skipped.
10. WHERE the truth-table rows are animated, THE Game SHALL show their outputs in an indicator labelled "Truth-table demonstration", separate from the lantern.
11. THE Unveiling SHALL leave the last-tested lantern result, the evidence records and the clue records identical to their values immediately before the winning action.
12. WHEN a round is won after at least one clue was used, THE Game SHALL show the "Solved with guidance" label in the Unveiling.
13. WHERE Reduced scares is on, THE Game SHALL use a dissolve based on a gradual fade with no flashing.

### Requirement 18: Practice room

**User Story:** As a new player, I want an optional place to learn each gate, so that I can enter the challenge with confidence.

#### Acceptance Criteria

1. WHEN "Practice: Learn the gates" is activated, THE Game SHALL open one Practice room that reuses the pumpkin switches, lantern and truth-table renderers.
2. THE Practice room SHALL offer a gate selector with exactly seven options: AND, OR, NOT, NAND, NOR, XOR and XNOR, using one input switch for NOT and two input switches for each of the others.
3. WHEN a gate is selected, THE Practice room SHALL show that gate's name, standard symbol and a short plain-language explanation.
4. WHILE no Prediction has been chosen, THE Practice room SHALL keep the "Check prediction" control disabled.
5. WHEN a learner has set the inputs, chosen "Lantern ON" or "Lantern OFF", and activated "Check prediction", THE Game SHALL show the output computed by `evaluate`, highlight the one truth-table row matching the current inputs, indicate whether the Prediction was correct or incorrect, and show an explanation of why the output has that value.
6. WHILE no Prediction has been committed and "Explore freely" is off, THE Game SHALL NOT show the current output.
7. WHEN an input or the selected gate changes, THE Game SHALL clear the prior Prediction, the displayed result, the explanation and the truth-table row highlight.
8. THE Practice room SHALL allow unlimited retries and SHALL NOT use candles, a guess limit, darkness or scare art.
9. WHERE "Explore freely" is on, THE Game SHALL, on each input change, update the lantern to the output computed by `evaluate` and highlight the matching truth-table row, and SHALL label the mode "Explore freely" apart from prediction practice.
10. WHEN "Explore freely" is switched on or off, THE Game SHALL clear any Prediction, result, explanation and row highlight.
11. WHERE the optional three-input example is opened, THE Practice room SHALL state that XOR is 1 when an odd number of inputs are 1, and SHALL show that inputs 111 give XOR 1 and XNOR 0.
12. THE Game SHALL NOT describe three-input XOR as "exactly one input ON".
13. WHEN "Enter the challenge" is activated, THE Game SHALL start the highest-numbered level already unlocked in Progress, or level 1 if none beyond level 1 is unlocked.
14. THE Practice room SHALL NOT write Progress, SHALL NOT unlock levels, and SHALL NOT change the sound or reduced-scares preference except through the existing settings.

### Requirement 19: Preserved challenge rules

**User Story:** As a maintainer, I want the improvements to leave the fair challenge intact, so that existing play and progress still work.

#### Acceptance Criteria

1. THE Game SHALL provide exactly three candles, exactly two guesses per level, one hidden rule per level that does not change during play, and exactly seven curated levels.
2. WHEN a candidate that matches all observed test results but is ambiguous is submitted, THE Game SHALL deduct zero guesses, apply no limit on the number of such submissions, and show the same feedback for every matching candidate, so that the feedback does not reveal whether the selected candidate is the hidden rule.
3. THE Game SHALL display only clues that are true for the hidden rule and that distinguish between candidates, SHALL label them "Provided clues", and SHALL display "Solved with guidance" for levels solved with provided clues.
4. THE Game SHALL provide, for each curated level, a verification sequence of at most three tests that identifies the hidden rule among that level's candidates, and SHALL NOT display any statement that any three tests distinguish every candidate.
5. THE Game SHALL add no new dependency, level, room-transition system, wall-etching system, asset requirement or ambient effect, and SHALL preserve the current artwork, the format and values of existing saved Progress, and the existing responsive layout.
6. THE Game SHALL reuse the existing `GhostAudio`, `atmosphereFor`, `evaluate` and truth-table builders, and SHALL contain exactly one game engine.
