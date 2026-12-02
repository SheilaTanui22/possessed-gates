# Possessed Gates

**A haunted logic-gate detective game for the browser.** A possessed lantern is wired to a hidden rule: a logic gate such as AND or XOR, or a fault. You flip pumpkin switches, spend a candle to test the lantern, and use the evidence to name the rule before the candles run out and the room goes dark.

Truth tables are usually memorised. Here you have to *use* them: each test costs a candle, so you must choose the inputs that tell the remaining rules apart. That is the same reasoning engineers use when they diagnose a faulty circuit.

It is meant for learners meeting AND, OR, NOT, NAND, NOR, XOR and XNOR for the first time, and for anyone who likes small logic puzzles. It has not been tested with learners, so it makes no claim about educational effectiveness.

- **Play it:** https://possessed-gates.vercel.app/
- Built for the Kiroween 2026 hackathon (Devpost). The repository folder was originally called `haunted-bench`, after the project's first version (see "Original workshop game" below).

## How to play

The title screen offers two modes.

### Practice: Learn the gates

- Free exploration of the gates. No candles, no guesses, no scares, no punishment.
- Pick a gate, toggle the pumpkins, predict whether the lantern will be ON or OFF, then press "Check prediction".
- "Explore freely" shows the output live without predicting.
- A truth table is available in a dialog. A three-input parity example shows XOR and XNOR on three inputs.
- Practice does not change your campaign progress.

### Challenge: the campaign

- Seven levels. Each level hides one rule chosen from a short list of candidates for that level.
- You have three candles and two guesses per round.
- Changing the pumpkin switches is free. Testing the lantern costs one candle and records a row of evidence.
- Testing the same input again asks for confirmation and still spends a candle without adding evidence.
- When the candles run out the room goes dark, but the round continues. You can still guess from your evidence.
- If more than one candidate rule still matches your evidence at zero candles, you can reveal a distinguishing clue. A win reached this way is shown as "Solved with guidance".
- A wrong guess uses one of your two guesses. Two wrong guesses lose the round. You can retry the level.
- Winning a level unlocks the next one. Unlocked levels can be replayed from the menu. Progress is saved in the browser's local storage.

| Level | Title | Inputs | Candidate rules |
| --- | --- | --- | --- |
| 1 | First haunting | 2 | AND, OR, always on |
| 2 | The mirror | 1 | Pass-through (buffer), NOT, always off |
| 3 | Reversed rules | 2 | AND, NAND, OR, NOR |
| 4 | The twins | 2 | AND, OR, XOR, XNOR |
| 5 | The third visitor | 3 | AND, OR, NAND, NOR |
| 6 | The parity chamber | 3 | AND, OR, XOR, XNOR |
| 7 | Final haunting | 3 | AND, OR, NAND, NOR, XOR, XNOR |

With three inputs, XOR is ON when an odd number of inputs are ON, and XNOR is ON when an even number are ON.

## Run it

Requires Node.js 18 or later and npm.

macOS or Linux:

```bash
npm install            # install dependencies
npm test               # run the tests once (Vitest)
npm run build          # type-check, then build into dist/
npm run dev -- --open  # start the Vite dev server and open the game
npx vite preview       # serve the production build from dist/
```

Windows PowerShell: use the same commands with `npm.cmd` and `npx.cmd` in place of `npm` and `npx`.

`npm run test:watch` runs the tests in watch mode.

Last full run (2 December 2026, Windows, Vitest 2.1.9): 54 test files and 1,349 tests passed, and the production build succeeded.

### Where things are

| Path | Contents |
| --- | --- |
| `src/gates/` | The game: rules (`logic.ts`, `game.ts`, `levels.ts`), screens (`view.ts`, `controller.ts`), sound (`audio.ts`) and art (`assets/`) |
| `src/gates/__tests__/` | Tests for the game, including the property-based tests |
| `src/gates.css` | The game's styles |
| `.kiro/` | Kiro specs and steering used to build the project |
| `src/render`, `src/simulation`, `src/state`, `src/scenarios` | The original workshop game (not reachable from the menus) |

### Deploy

The live version is hosted on Vercel, imported from this GitHub repository. Vercel detects Vite and uses `npm run build` with the `dist` output folder; no extra configuration file is needed.

## Sound and accessibility

- Sound is off by default and is never needed to play. It starts only after you turn it on. The title and game headers have a Sound toggle.
- "Sound settings" has a volume slider, a "Test sound" button, a "Preview thunder" button (plays the loss thunder without changing the game), and "Retry sound" if the browser blocked audio.
- All sound is synthesized with the Web Audio API in code. There are no audio files.
- "Reduced scares" softens or removes the breath sounds, thunder and approaching-ghost effects, and replaces the zero-candle sequence with a calm message. The setting is saved.
- Animations respect the browser's reduced-motion setting (`prefers-reduced-motion`). The code and CSS also show final states instead of animated ones in that case.
- The game uses native dialogs with Escape to close, a keyboard-navigable More menu (arrow keys, Home, End, Escape), focus returned to the opening control, and `aria-live` status regions for outcomes and feedback.
- Lantern state and evidence sources are shown as text (ON/OFF, Tested/Clue/Unseen), not by colour alone.

These features are implemented in code and covered by tests written for them. They have not been audited with a screen reader or reviewed against a formal accessibility standard.

## Built with Kiro

The game was written with Kiro, using these specs in `.kiro/specs`:

- `possessed-gates`: the current game (requirements, design, tasks, final report).
- `haunted-bench`: the original electrical-workshop game.
- `workshop-ui-polish`: UI polish for the original workshop game.

Steering: `.kiro/steering/possessed-gates.md`.

No Kiro hooks were used. There is no `.kiro/hooks` folder.

How the specs were used:

- Each spec was written requirements-first (`.config.kiro`: `"workflowType": "requirements-first"`), then turned into a design and a numbered task list.
- `possessed-gates/tasks.meta.json` holds Kiro's execution history for the spec tasks.
- The steering file records the game's invariants: the hidden rule is fixed per round, explanations use only recorded evidence, sound and atmosphere never depend on the hidden rule, and no check may be claimed as passed unless it was run.
- Property-based tests (fast-check, `src/gates/__tests__/properties.test.ts`) play random action sequences on every level and check the game's rules: the hidden rule never changes and is never ruled out, recorded evidence matches the literal truth table, candles are counted correctly and never increase, clues appear only at zero candles, guesses are spent only on contradicted submissions, and a win always means exactly one matching rule. `levels.test.ts` checks that each level's three-test sequence gives every candidate a different result.
- `possessed-gates/final-report.md` records what each pass changed and what was not verified.

## Development history and disclosures

- The project was started on 14 November 2026, inside the hackathon submission period (30 October to 4 December 2026). No code from before the submission period was reused.
- It began as an electrical-workshop fault-finding game (see below) and was redirected to logic gates on 23 November 2026.
- The game code and tests were written with Kiro. Claude (Anthropic) and ChatGPT (OpenAI) were used outside Kiro for idea critique, design feedback, release review and a browser playtest. Kiro wrote the first version of this README; Claude revised it and added the `LICENSE` file. Neither Claude nor ChatGPT wrote the game code.
- Inspiration: the board book *Computer Engineering for Babies* by Chase Roberts, in which you press buttons and a light shows how each logic gate behaves. Possessed Gates borrows that press-a-switch, watch-the-light idea. It does not use any of the book's artwork, text or design.
- Third-party dependencies (development and build only): Vite, Vitest and fast-check (MIT) and TypeScript (Apache-2.0). The game ships no runtime dependencies, fonts or audio files.

## Original workshop game

The first version of this project was an electrical-workshop fault-finding game. Its code (`src/render`, `src/simulation`, `src/state`, `src/scenarios` and related files) is still in the repository. It is not reachable from the current navigation: `src/render/app.ts` opens Possessed Gates directly. Some of the original specs list Playwright end-to-end tests, but they were never written, and the Playwright dependency and `test:e2e` script were removed from `package.json`.

## Assets

Images in `src/gates/assets`:

- Moonlit crouching skeleton (1).png
- Moonlit Crouching Skeleton.png
- Moonlit Floating Cloth Ghost.png
- Moonlit Haunted Stone Room.png
- Moonlit Skeleton Peeking Inward.png
- Moonlit Skeletons by Haunted Gates.png
- Possessed Gates_ Ghostly Logic Puzzle.png

These images were generated by the author, Sheila Tanui, with ChatGPT (OpenAI's image generation) for this project. They are not covered by the MIT licence, which applies to the source code only. Ask before reusing them elsewhere.

`Possessed Gates_ Ghostly Logic Puzzle.png` is not used by the game.

## Licence

Source code: MIT, see [LICENSE](LICENSE). Images: see Assets above.

## Known limitations

- Several locations have no art yet: the Practice library, the chapel (levels 3 and 4), the crypt (levels 5 and 6) and the clock tower (level 7). They fall back to a plain gradient. Only the title campfire and the stone room (levels 1 and 2) have images.
- Not tested across browsers or on touch devices.
