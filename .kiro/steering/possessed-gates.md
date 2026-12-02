---
inclusion: manual
---

# Possessed Gates invariants

- The hidden behavior is chosen from the level's candidates and is fixed for the whole round. It changes only when a new round starts.
- Gates are deterministic. Outputs come from `evaluate` with no randomness or timing. XOR is odd parity over all inputs. XNOR is NOT XOR (even parity). Levels 1 to 7 are defined in `src/gates/levels.ts`, each solvable with at most three tests.
- Explanations and "Still possible / Ruled out" labels use only recorded evidence. The hidden behavior is named only after a round ends.
- Matching is not correct. Several candidates can match incomplete evidence. A win needs exactly one match, and a matching candidate is never called a correct answer.
- Submitting a matching candidate while several match costs no guess and reveals nothing. Only contradicted submissions spend a guess.
- Provided clues are truthful, unseen input rows, listed apart from measured evidence. They appear only after the candles are spent, never relight a candle, and mark a win "Solved with guidance".
- Audio is opt-in and muted by default. The audio cue carries only candles, status and reduced scares, never the hidden rule. The game never requires sound.
- Atmosphere depends only on candles, status and the reduced-scares preference, never on the hidden behavior. Darkness affects the environment only, not controls or text.
- Only campaign progress and preferences (including sound on/off and volume) are persisted (`hb:possessed-gates:v1`). Never store round state or the hidden behavior.
- The electrical workshop source and tests are unchanged and stay out of navigation.
- Authoring sessions run no terminal commands.
- Never claim that tests, type-check, build or browser checks passed unless they were actually run.
