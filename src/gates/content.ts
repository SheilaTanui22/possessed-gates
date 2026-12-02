// src/gates/content.ts
// Static strings. Nothing here depends on the hidden behavior or names a
// solving input pair for the current round.

import type { GateId } from './logic.js';

export const TITLE = 'Haunted Bench / Possessed Gates';

export const TAGLINE =
  'Three tests. Two guesses. Discover the rule hiding inside the lantern.';

export const INTRO_STEPS: readonly string[] = [
  'Toggle the pumpkins.',
  'Spend a candle to test the lantern.',
  'Use the evidence to identify its rule.',
];

export const INTRO_FACTS: readonly string[] = [
  'You have three candles and two guesses.',
  'Changing the switches is free.',
  'A test costs one candle.',
  'The hidden rule stays the same for the whole round.',
  'When candles go out the room darkens, but the round does not end.',
  'If your candles run out while more than one rule still matches, you can reveal a distinguishing clue.',
];

export const TITLE_SCREEN = 'Possessed Gates';

export const TITLE_SUBTITLE = 'Three candles. Two guesses. Unmask the hidden rule.';

export const HEADING = 'Identify the hidden rule.';

export interface RuleExample {
  label: string;
  text: string;
}

export const RULE_EXAMPLES: readonly RuleExample[] = [
  { label: 'AND', text: 'The lantern lights only if A and B are both ON.' },
  { label: 'OR', text: 'The lantern lights if A, B or both are ON.' },
  { label: 'Always on', text: 'The lantern lights no matter what A and B are.' },
];

export const FAULT_NOTE = 'Always on is a fault behavior, not a standard logic gate.';

export const HYPOTHESIS_NOTE = 'Each card is a prediction about the same hidden mechanism.';

export interface GateInfo {
  label: string;
  technical: string;
  summary: string;
  description: string;
  kindNote?: string;
}

const FAULT_KIND_NOTE = 'Fault behavior, not a standard logic gate.';

export const GATE_INFO: Record<GateId, GateInfo> = {
  AND: {
    label: 'All ON',
    technical: 'AND',
    summary: 'ON only when all inputs are ON',
    description: 'The lantern lights only when every pumpkin is ON.',
  },
  OR: {
    label: 'Any ON',
    technical: 'OR',
    summary: 'ON when at least one input is ON',
    description: 'The lantern lights when at least one pumpkin is ON.',
  },
  NOT: {
    label: 'Reverser',
    technical: 'NOT',
    summary: 'Flips the input',
    description: 'The lantern lights when the pumpkin is OFF, and goes dark when it is ON.',
  },
  NAND: {
    label: 'Not all ON',
    technical: 'NAND',
    summary: 'OFF only when all inputs are ON',
    description: 'The lantern lights unless every pumpkin is ON.',
  },
  NOR: {
    label: 'None ON',
    technical: 'NOR',
    summary: 'ON only when all inputs are OFF',
    description: 'The lantern lights only when every pumpkin is OFF.',
  },
  XOR: {
    label: 'Odd count',
    technical: 'XOR',
    summary: 'ON when an odd number of inputs are ON',
    description: 'The lantern lights when an odd number of pumpkins are ON.',
  },
  XNOR: {
    label: 'Even count',
    technical: 'XNOR',
    summary: 'ON when an even number of inputs are ON',
    description: 'The lantern lights when an even number of pumpkins are ON, including none.',
  },
  BUFFER: {
    label: 'Pass-through',
    technical: 'BUFFER',
    summary: 'Passes the input through',
    description: 'The lantern copies the pumpkin: lit when ON, dark when OFF.',
    kindNote: 'Comparison behavior: passes its input through.',
  },
  STUCK_ON: {
    label: 'Always on',
    technical: 'STUCK_ON (fault)',
    summary: 'On no matter what',
    description: 'The lantern lights whatever the pumpkins say.',
    kindNote: FAULT_KIND_NOTE,
  },
  STUCK_OFF: {
    label: 'Always off',
    technical: 'STUCK_OFF (fault)',
    summary: 'Never lights',
    description: 'The lantern stays dark whatever the pumpkins say.',
    kindNote: FAULT_KIND_NOTE,
  },
};

/** @deprecated Use GATE_INFO. */
export const HYPOTHESES: Record<'AND' | 'OR' | 'STUCK_ON', GateInfo> = {
  AND: GATE_INFO.AND,
  OR: GATE_INFO.OR,
  STUCK_ON: GATE_INFO.STUCK_ON,
};

export const RULES_TITLE = 'How to play';

export type DialogKind = 'rules' | 'howto' | 'evidence' | 'truth' | 'levels' | 'gates' | 'sound' | 'practice-truth';

export const DIALOG_TITLES: Record<DialogKind, string> = {
  rules: 'Rules',
  howto: 'How to play',
  evidence: 'Evidence log',
  truth: 'Full truth table',
  levels: 'Levels',
  gates: 'New gates',
  sound: 'Sound',
  'practice-truth': 'Truth table',
};

export const ENDING = {
  win: {
    title: 'THE CURSE IS BROKEN.',
    finalTitle: 'THE FINAL CURSE IS BROKEN.',
    line: 'You named the rule. The room releases you.',
  },
  loss: {
    title: 'THE ROOM KEEPS ITS SECRET.',
    /** The full sentence is this line, a space, the rule prefix and the gate name, then a full stop. */
    line: 'The haunting remains.',
    rulePrefix: 'The hidden rule was',
  },
} as const;

export const MSG = {
  untested: 'Untested.',
  noCandles: 'No tests left. Use your evidence to identify the rule.',
  repeatWarning: 'Already tested. Testing again will spend a candle without adding evidence.',
  repeatConfirm: 'Test again — spend 1 candle',
  repeatCancel: 'Cancel',
  testButton: 'Test the lantern',
  identify: 'Identify the rule',
  newRound: 'New Round',
  backToMenu: 'Back to menu',
  leavePrompt: 'Leave this puzzle? Your current tests and guesses will be reset.',
  leave: 'Leave puzzle',
  stay: 'Stay here',
  previousLevel: 'Previous level',
  chooseLevel: 'Choose level',
  rules: 'Rules',
  howTo: 'How to play',
  guide: 'Guide',
  enter: 'Challenge: Start challenge',
  continue: 'Challenge: Continue campaign',
  practice: 'Practice: Learn the gates',
  enterChallenge: 'Enter the challenge',
  levels: 'Levels',
  reducedScares: 'Reduced scares',
  soundLabel: 'Sound',
  soundSettings: 'Sound settings',
  soundSettingsMenu: 'Sound settings…',
  volume: 'Volume',
  revealClue: 'Reveal a distinguishing clue',
  soundNote: 'Sound starts muted and only plays after you turn it on. It is never needed to play.',
  soundFailed: 'Sound could not start in this browser.',
  testSound: 'Test sound',
  retrySound: 'Retry sound',
  soundTestOk: 'Test sound played. If you hear nothing, check your device volume.',
  soundTestSilent: 'Test sound could not play. Turn Sound on first, or use Retry sound.',
  previewThunder: 'Preview thunder',
  thunderPlayed: 'Thunder preview played at your current volume. It is the same effect as losing a round.',
  thunderOff: 'Sound is off. Turn Sound on to preview thunder.',
  thunderReduced: 'Reduced scares is on, so thunder is silenced during play. Turn Reduced scares off to preview it.',
  thunderFailed: 'Thunder could not play. Your browser may need another click. Use Retry sound.',
  backToTitle: 'Back to title',
  nextLevel: 'Next level',
  replay: 'Replay level',
  retry: 'Retry level',
  evidence: 'Evidence',
  locked: 'Locked',
  more: 'More ⋯',
  menuLabel: 'More',
  fullTruth: 'Show full truth table',
  close: 'Close',
  dismissIntro: 'Got it',
  won: 'Mechanism identified.',
} as const;

/** Decorative text in the Challenge scene at zero candles. Constant: no gate, input or level data. */
export const ZERO_CANDLE_SCENE = {
  flame: ['THE LAST FLAME…', 'IS GONE.'],
  unseen: 'You cannot see them.',
  see: 'THEY CAN SEE YOU.',
  hint: 'Use your evidence. Unmask the hidden rule.',
  reduced: 'The candles are out. Your evidence remains.',
} as const;
