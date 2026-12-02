// src/gates/audio.ts
// Small original procedural sound engine (Web Audio, no audio files).
// Opt-in: the AudioContext is created only inside enable(), which the
// controller must call from a user gesture. The cue type deliberately has no
// GateState and no hidden behavior: sound can never depend on the hidden rule.

export interface AudioCue {
  candles: number;
  status: 'active' | 'won' | 'lost';
  reducedScares: boolean;
  /**
   * 'practice': title screen. Mild steady level, no breath, no creaks.
   * 'library': the Practice room. Calm bed with a restrained breath and rare,
   * very quiet creaks. Omitted elsewhere.
   */
  mode?: 'practice' | 'library';
}

export interface AudioDeps {
  createContext: () => AudioContext | null;
  /** Timer functions for the creak scheduler. Default to the global ones. */
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
  /** Random source in [0, 1). Default Math.random. */
  random?: () => number;
  doc?: {
    hidden: boolean;
    addEventListener(t: 'visibilitychange', f: () => void): void;
    removeEventListener(t: 'visibilitychange', f: () => void): void;
  } | null;
}

/** Playback status. Separate from the saved Sound preference. */
export type SoundStatus = 'off' | 'starting' | 'playing' | 'paused-hidden' | 'failed';

export const SOUND_STATUS_TEXT = {
  off: 'Sound: Off',
  starting: 'Starting sound...',
  playing: 'Sound is on',
  pausedHidden: 'Sound paused while the tab is hidden',
  failed: 'Sound is not playing. Your browser may need another click. Retry sound',
  pendingGesture: 'Sound is On and will start on your next click',
} as const;

/**
 * Status line for the Sound dialog and title toggle. "Sound is on" is produced
 * only for status 'playing' (which requires a running AudioContext).
 */
export function soundStatusText(status: SoundStatus, pref: boolean): string {
  switch (status) {
    case 'playing':
      return SOUND_STATUS_TEXT.playing;
    case 'starting':
      return SOUND_STATUS_TEXT.starting;
    case 'paused-hidden':
      return SOUND_STATUS_TEXT.pausedHidden;
    case 'failed':
      return SOUND_STATUS_TEXT.failed;
    default:
      return pref ? SOUND_STATUS_TEXT.pendingGesture : SOUND_STATUS_TEXT.off;
  }
}

export function defaultAudioDeps(): AudioDeps {
  return {
    createContext: () => {
      try {
        const g = globalThis as unknown as {
          AudioContext?: new () => AudioContext;
          webkitAudioContext?: new () => AudioContext;
        };
        const Ctor = g.AudioContext ?? g.webkitAudioContext;
        return Ctor ? new Ctor() : null;
      } catch {
        return null;
      }
    },
    doc:
      typeof document !== 'undefined'
        ? {
            get hidden(): boolean {
              return document.hidden;
            },
            addEventListener: (t, f) => document.addEventListener(t, f),
            removeEventListener: (t, f) => document.removeEventListener(t, f),
          }
        : null,
  };
}

// Relative ambience levels by candles remaining (index 0..3). Rise as candles fall.
// All of this is synthesized from oscillators and filtered noise. The wind,
// breath, creaks and knocks are rough approximations of those sounds, not
// recordings. The tension comes from texture and timing, not loudness.
const WIND = [0.3, 0.22, 0.15, 0.08] as const;
const GHOST = [0.1, 0.07, 0.04, 0.02] as const;
const DRONE = [0.1, 0.06, 0.02, 0] as const;
/** Breath: none at 3, faint at 2, closer at 1, faint again at 0. */
const BREATH = [0.05, 0.12, 0.04, 0] as const;
/** Drone amplitude pulse depth (stays below the drone level it modulates). */
const PULSE = [0.02, 0.04, 0, 0] as const;
/** Breath band center (Hz): lower is farther, brighter is closer. */
const BREATH_HZ = [600, 850, 450, 450] as const;

const REDUCED_FACTOR = 0.6;
const AMBIENCE_TC = 1.2;
const MASTER_TC = 0.2;
const DISABLE_STOP_AFTER = 0.5;
const DISABLE_SUSPEND_MS = 700;

/**
 * The ambience bus nominal gain. Kept at 0.5 so that no recorded gain value
 * ever exceeds the 0.5 test volume; a static makeup gain of 2 after it keeps
 * the overall ambience level unchanged.
 */
const BUS_NOMINAL = 0.5;
const DUCK_REL = 0.35;
const DUCK_REL_REDUCED = 0.6;

/** Creak scheduler: interval range and per-candle scale (index = candles). */
const CREAK_MIN_MS = 5000;
const CREAK_BASE_MS = 7000;
const CREAK_SPAN_MS = 11000;
const CREAK_SCALE = [0.5, 0.65, 0.85, 1] as const;
/** Never louder than the candle puff peak (0.16). */
const CREAK_PEAK = 0.05;
const KNOCK_PEAK = 0.08;

/** Library (Practice room) creaks: longer interval, quieter peaks. Never below CREAK_MIN_MS. */
const LIBRARY_CREAK_BASE_MS = 12000;
const LIBRARY_CREAK_SPAN_MS = 12000;
const LIBRARY_CREAK_PEAK_SCALE = 0.6;
/** Library breath: a restrained constant, dark and distant. */
const LIBRARY_BREATH = 0.03;
const LIBRARY_BREATH_HZ = 500;

/** Practice sounds (peaks are well below the 0.16 candle puff). */
const CLICK_PEAK = 0.04;
const THUMP_PEAK = 0.03;
const CLICK_MIN_GAP = 0.06;
const CUE_FADE = 0.02;
const CHECK_TICK_PEAK = 0.04;
const CHECK_LIT_PEAK = 0.07;
const CHECK_DARK_PEAK = 0.06;
const SIGH_PEAK = 0.05;
const REDUCED_CUE_FACTOR = 0.7;

/**
 * Storm cues (a synthesized approximation, not a recording): full thunder on
 * loss and a quieter crackless rumble at zero candles.
 *
 * Peak limits before the master gain. Layers that can sound together:
 * crack 0.2 + crackle 0.12 + roll 0.16 + body 0.05. Their envelopes only
 * overlap partly (the crack is nearly gone when the roll reaches its first
 * swell at +0.25 s), so the simultaneous sum stays <= THUNDER_SUM_LIMIT (0.4),
 * well under 1.0 at volume 1.
 */
export const THUNDER_SUM_LIMIT = 0.4;
const THUNDER_CRACK_PEAK = 0.2;
const THUNDER_CRACK_ATTACK = 0.005;
const THUNDER_CRACK_DECAY_TC = 0.07;
const THUNDER_CRACK_HP_HZ = 250;
const THUNDER_CRACK_LP_START_HZ = 6000;
const THUNDER_CRACK_LP_END_HZ = 1500;
const THUNDER_CRACK_LP_TC = 0.08;
const THUNDER_CRACK_STOP = 0.6;
const THUNDER_CRACKLE_AT = 0.07;
const THUNDER_CRACKLE_PEAK = 0.12;
const THUNDER_CRACKLE_DECAY_TC = 0.05;

interface StormRoll {
  /** Seconds after the cue start when the roll begins. */
  readonly start: number;
  /** Seconds after the cue start when the looping sources are stopped. */
  readonly stop: number;
  readonly peak: number;
  readonly lpStartHz: number;
  readonly lpEndHz: number;
  readonly lpTc: number;
  /** Low-mid emphasis (peaking filter) so energy sits in the 100-500 Hz band. */
  readonly emphasisHz: number;
  readonly emphasisDb: number;
  readonly emphasisQ: number;
  /** Envelope points: [seconds after cue start, fraction of peak]. Ends at 0. */
  readonly shape: ReadonlyArray<readonly [number, number]>;
  /** Triangle body layer. */
  readonly bodyPeak: number;
  readonly bodyHzStart: number;
  readonly bodyHzEnd: number;
  readonly bodyTc: number;
  /** Ambience bus duck. */
  readonly duckRel: number;
  readonly duckTc: number;
  readonly duckHold: number;
  readonly duckRecoverTc: number;
}

/** Full thunder roll: three decreasing swells (0.16, 0.12, 0.08) fading out by +2.8 s. */
const THUNDER_ROLL: StormRoll = {
  start: 0.08,
  stop: 3.2,
  peak: 0.16,
  lpStartHz: 900,
  lpEndHz: 300,
  lpTc: 0.7,
  emphasisHz: 200,
  emphasisDb: 8,
  emphasisQ: 0.7,
  shape: [
    [0.25, 1],
    [0.6, 0.45],
    [0.9, 0.75],
    [1.25, 0.3],
    [1.6, 0.5],
    [2.0, 0.2],
    [2.8, 0],
  ],
  bodyPeak: 0.05,
  bodyHzStart: 75,
  bodyHzEnd: 50,
  bodyTc: 0.8,
  duckRel: 0.3,
  duckTc: 0.05,
  duckHold: 1.6,
  duckRecoverTc: 0.8,
};

/** Zero-candle rumble: no crack, two soft swells, fades out by +2 s. */
const RUMBLE_ROLL: StormRoll = {
  start: 0,
  stop: 2.4,
  peak: 0.09,
  lpStartHz: 600,
  lpEndHz: 250,
  lpTc: 0.6,
  emphasisHz: 200,
  emphasisDb: 8,
  emphasisQ: 0.7,
  shape: [
    [0.3, 1],
    [0.75, 0.45],
    [1.1, 0.8],
    [1.5, 0.3],
    [2.0, 0],
  ],
  bodyPeak: 0.035,
  bodyHzStart: 60,
  bodyHzEnd: 60,
  bodyTc: 0.8,
  duckRel: 0.6,
  duckTc: 0.05,
  duckHold: 1.0,
  duckRecoverTc: 0.7,
};

/** Win cue: bell base frequency (Hz) and the delay before the warm chime resolves it. */
const BELL_HZ = 392;
const BELL_LEAD = 0.9;

/** Zero-candle breath swell: the breath gain never rises above this. */
const LAST_FLAME_BREATH_MAX = 0.09;

interface CueHandle {
  sources: AudioScheduledSourceNode[];
  gains: GainNode[];
}

interface Targets {
  wind: number;
  ghost: number;
  drone: number;
  breath: number;
  pulse: number;
  breathHz: number;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function stageOf(candles: number): number {
  const raw = Number.isFinite(candles) ? Math.floor(candles) : 0;
  return Math.min(3, Math.max(0, raw));
}

function targetsFor(cue: AudioCue): Targets {
  let c = stageOf(cue.candles);
  let t: Targets;
  if (cue.status === 'won') {
    t = { wind: 0.05, ghost: 0.02, drone: 0, breath: 0, pulse: 0, breathHz: 450 };
  } else {
    if (cue.status === 'lost') c = Math.min(c, 1);
    if (cue.mode === 'practice' || cue.mode === 'library') c = 3;
    t = {
      wind: WIND[c] ?? 0.08,
      ghost: GHOST[c] ?? 0.03,
      drone: DRONE[c] ?? 0,
      breath: BREATH[c] ?? 0,
      pulse: PULSE[c] ?? 0,
      breathHz: BREATH_HZ[c] ?? 450,
    };
    if (cue.mode === 'library') {
      t.breath = LIBRARY_BREATH;
      t.breathHz = LIBRARY_BREATH_HZ;
    }
  }
  if (cue.reducedScares) {
    t = {
      wind: t.wind * REDUCED_FACTOR,
      ghost: t.ghost * REDUCED_FACTOR,
      drone: 0,
      breath: 0,
      pulse: 0,
      breathHz: t.breathHz,
    };
  }
  return t;
}

interface Ambience {
  wind: GainNode;
  ghost: GainNode;
  drone: GainNode;
  breath: GainNode;
  pulse: GainNode;
  breathFilter: BiquadFilterNode;
  bus: GainNode;
}

type VisDoc = NonNullable<AudioDeps['doc']>;

export class GhostAudio {
  private readonly deps: AudioDeps;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambience: Ambience | null = null;
  private readonly tracked = new Set<AudioNode>();
  private _enabled = false;
  private _status: SoundStatus = 'off';
  private disposed = false;
  private gen = 0;
  private vol = 0.5;
  private lastKey = '';
  private visDoc: VisDoc | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  /** The one pending creak timer (never more than one). */
  private creakTimer: unknown = null;
  private creakEligible = false;
  private creakStage = 3;
  private creakReduced = false;
  private creakLibrary = false;
  private lastReduced = false;
  private clickHandle: CueHandle | null = null;
  private checkHandle: CueHandle | null = null;
  /** Shared by thunder and the zero-candle rumble, so they never overlap. */
  private stormHandle: CueHandle | null = null;
  /** Audio time until which a storm duck of the ambience bus is scheduled. */
  private stormDuckUntil = -Infinity;
  private endHandle: CueHandle | null = null;
  private lastClickT = -Infinity;
  /** Stage target of the breath gain from the latest update(). */
  private breathTarget = 0;
  /** Audio time until which a last-flame breath swell is scheduled (-Infinity: none). */
  private lastFlameUntil = -Infinity;

  constructor(deps: AudioDeps) {
    this.deps = deps;
  }

  get enabled(): boolean {
    return this._enabled;
  }

  get contextCreated(): boolean {
    return this.ctx !== null;
  }

  get status(): SoundStatus {
    return this._status;
  }

  async enable(volume: number, cue: AudioCue): Promise<boolean> {
    let gen = -1;
    try {
      if (this.disposed) return false;
      gen = ++this.gen;
      this._status = 'starting';
      this.vol = Number.isFinite(volume) ? clamp01(volume) : this.vol;
      this.clearSuspendTimer();
      if (!this.ctx) {
        const ctx = this.deps.createContext();
        if (!ctx) {
          this._status = 'failed';
          return false;
        }
        this.ctx = ctx;
        this.buildBase(ctx);
        this.registerVisibility();
      }
      const ctx = this.ctx;
      if (ctx.state === 'closed') {
        this._status = 'failed';
        return false;
      }
      if (ctx.state === 'suspended') await ctx.resume();
      if (this.disposed || gen !== this.gen || !this.ctx) return false;
      if (ctx.state !== 'running') {
        this._enabled = false;
        this._status = 'failed';
        return false;
      }
      this._enabled = true;
      this._status = 'playing';
      this.startAmbience();
      const m = this.master;
      if (m) m.gain.setTargetAtTime(this.vol, ctx.currentTime, MASTER_TC);
      this.lastKey = '';
      this.update(cue);
      return true;
    } catch {
      if (!this.disposed && gen === this.gen) {
        this._enabled = false;
        this._status = 'failed';
      }
      return false;
    }
  }

  /**
   * Plays one short, quiet cue. Returns true only when the context is running.
   * Call from a user gesture. Peak stays below the ambience levels.
   */
  testSound(): boolean {
    try {
      const ctx = this.ctx;
      const master = this.master;
      if (!this._enabled || !ctx || !master || ctx.state !== 'running') return false;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 440;
      const g = ctx.createGain();
      this.envelope(g, t, 0.06, 0.05, 0.12);
      osc.connect(g);
      g.connect(master);
      this.oneShot(osc, [osc, g], t, t + 0.6);
      return true;
    } catch {
      return false;
    }
  }

  disable(): void {
    try {
      this.gen++;
      this._enabled = false;
      this._status = 'off';
      this.clearCreak();
      this.stopCues();
      const ctx = this.ctx;
      if (!ctx) return;
      const now = ctx.currentTime;
      this.master?.gain.setTargetAtTime(0, now, 0.1);
      this.stopAmbience(now + DISABLE_STOP_AFTER);
      this.clearSuspendTimer();
      this.suspendTimer = setTimeout(() => {
        this.suspendTimer = null;
        if (!this._enabled && !this.disposed) this.safeSuspend();
      }, DISABLE_SUSPEND_MS);
    } catch {
      /* never throw */
    }
  }

  setVolume(v: number): void {
    try {
      if (!Number.isFinite(v)) return;
      this.vol = clamp01(v);
      if (this._enabled && this.ctx && this.master) {
        this.master.gain.setTargetAtTime(this.vol, this.ctx.currentTime, 0.1);
      }
    } catch {
      /* never throw */
    }
  }

  update(cue: AudioCue): void {
    try {
      const ctx = this.ctx;
      const a = this.ambience;
      if (!this._enabled || !ctx || !a) return;
      // Creaks only run in an active Challenge cue (not practice, won or lost).
      this.creakEligible = cue.status === 'active' && cue.mode !== 'practice';
      this.creakLibrary = cue.mode === 'library';
      this.creakStage = stageOf(cue.candles);
      this.creakReduced = cue.reducedScares;
      this.lastReduced = cue.reducedScares;
      this.syncCreaks();
      const t = targetsFor(cue);
      this.breathTarget = t.breath;
      const key = `${t.wind}|${t.ghost}|${t.drone}|${t.breath}|${t.pulse}|${t.breathHz}`;
      if (key === this.lastKey) return;
      this.lastKey = key;
      const now = ctx.currentTime;
      a.wind.gain.setTargetAtTime(t.wind, now, AMBIENCE_TC);
      a.ghost.gain.setTargetAtTime(t.ghost, now, AMBIENCE_TC);
      a.drone.gain.setTargetAtTime(t.drone, now, AMBIENCE_TC);
      a.breath.gain.setTargetAtTime(t.breath, now, AMBIENCE_TC);
      a.pulse.gain.setTargetAtTime(t.pulse, now, AMBIENCE_TC);
      a.breathFilter.frequency.setTargetAtTime(t.breathHz, now, AMBIENCE_TC);
    } catch {
      /* never throw */
    }
  }

  candleSpent(remaining: number, reducedScares: boolean): void {
    try {
      const ctx = this.ctx;
      const master = this.master;
      if (!this._enabled || !ctx || !master || !this.noise) return;
      const t = ctx.currentTime;

      // Snuff: a short noise puff whose band sweeps quickly downward
      // (a rough approximation of a flame being pinched out).
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(reducedScares ? 1600 : 2200, t);
      filter.frequency.setTargetAtTime(350, t, 0.06);
      filter.Q.value = 0.8;
      const g = ctx.createGain();
      const peak = reducedScares ? 0.08 : 0.16;
      this.envelope(g, t, peak, 0.03, 0.09);
      src.connect(filter);
      filter.connect(g);
      g.connect(master);
      this.oneShot(src, [src, filter, g], t, t + 0.35);

      // Brief dip of the ambience, then a slow return. The stronger return
      // comes from update() moving the targets to the next stage.
      this.duckBus(t, remaining === 0, reducedScares);

      if (remaining === 0 && reducedScares) {
        // Reduced scares: hush first, then one quiet high tone (not a scare).
        // Without Reduced scares the controller plays distantRumble() instead.
        const ts = t + 1.2;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = 330;
        const og = ctx.createGain();
        this.envelope(og, ts, 0.08, 0.5, 0.4, 0.3);
        osc.connect(og);
        og.connect(master);
        this.oneShot(osc, [osc, og], ts, ts + 1.1);
      }
    } catch {
      /* never throw */
    }
  }

  success(): void {
    try {
      const ctx = this.ctx;
      const master = this.master;
      if (!this._enabled || !ctx || !master) return;
      const t = ctx.currentTime;
      this.stopHandle(this.endHandle, t);
      const h: CueHandle = { sources: [], gains: [] };
      this.endHandle = h;
      // One quiet, inharmonic bell, then the warm chime resolves it.
      const bell: Array<[number, number]> = [
        [BELL_HZ, 0.05],
        [BELL_HZ * 1.5, 0.04],
        [BELL_HZ * 2.58, 0.025],
      ];
      for (const [f, peak] of bell) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = f;
        const g = ctx.createGain();
        this.envelope(g, t, peak, 0.02, 0.6);
        this.attach(osc, g, master);
        this.cueSource(h, osc, [osc, g], g, t, t + 1.8);
      }
      this.warmChime(t + BELL_LEAD, h);
    } catch {
      /* never throw */
    }
  }

  /** The original warm rising chime (three sine partials), starting at `start`. */
  private warmChime(start: number, h: CueHandle): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const partials = [523.25, 659.25, 783.99];
    partials.forEach((f, i) => {
      const s = start + i * 0.12;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      this.envelope(g, s, 0.09, 0.06, 0.3);
      this.attach(osc, g, master);
      this.cueSource(h, osc, [osc, g], g, s, s + 1.2);
    });
  }

  /**
   * Soft mechanical click for Practice controls. Takes no arguments, so it
   * sounds the same whatever the inputs or the gate. Ignored if another click
   * started less than 60 ms ago; a newer click fades out the previous one.
   */
  practiceClick(): void {
    try {
      const ctx = this.ctx;
      const master = this.master;
      if (!this._enabled || !ctx || !master || !this.noise || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      if (t - this.lastClickT < CLICK_MIN_GAP) return;
      this.lastClickT = t;
      this.stopHandle(this.clickHandle, t);
      const h: CueHandle = { sources: [], gains: [] };
      this.clickHandle = h;

      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 2400;
      f.Q.value = 1.2;
      const g = ctx.createGain();
      this.tickEnvelope(g, t, CLICK_PEAK, 0.012);
      src.connect(f);
      f.connect(g);
      g.connect(master);
      this.cueSource(h, src, [src, f, g], g, t, t + 0.1);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110, t);
      osc.frequency.setTargetAtTime(60, t, 0.02);
      const og = ctx.createGain();
      this.tickEnvelope(og, t, THUMP_PEAK, 0.02);
      osc.connect(og);
      og.connect(master);
      this.cueSource(h, osc, [osc, og], og, t, t + 0.1);
    } catch {
      /* never throw */
    }
  }

  /**
   * Lantern cue for the Practice Check button only: a latch tick, then a warm
   * tone (lit) or a muted thud (dark). A wrong prediction adds a gentle, low,
   * falling two-note sigh. A newer check cue fades out the previous one.
   */
  practiceCheck(correct: boolean, lit: boolean): void {
    try {
      const ctx = this.ctx;
      const master = this.master;
      if (!this._enabled || !ctx || !master || !this.noise || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      this.stopHandle(this.checkHandle, t);
      const h: CueHandle = { sources: [], gains: [] };
      this.checkHandle = h;
      const k = this.lastReduced ? REDUCED_CUE_FACTOR : 1;

      // Wooden latch tick.
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1500;
      f.Q.value = 2;
      const g = ctx.createGain();
      this.tickEnvelope(g, t, CHECK_TICK_PEAK * k, 0.015);
      src.connect(f);
      f.connect(g);
      g.connect(master);
      this.cueSource(h, src, [src, f, g], g, t, t + 0.12);

      // Glow (lit) or soft thud (dark).
      const ts = t + 0.05;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const og = ctx.createGain();
      if (lit) {
        osc.frequency.value = 330;
        og.gain.setValueAtTime(0, ts);
        og.gain.linearRampToValueAtTime(CHECK_LIT_PEAK * k, ts + 0.04);
        og.gain.setTargetAtTime(0, ts + 0.04, 0.15);
        this.attach(osc, og, master);
        this.cueSource(h, osc, [osc, og], og, ts, ts + 1.0);
      } else {
        osc.frequency.setValueAtTime(95, ts);
        osc.frequency.setTargetAtTime(55, ts, 0.05);
        this.tickEnvelope(og, ts, CHECK_DARK_PEAK * k, 0.05);
        this.attach(osc, og, master);
        this.cueSource(h, osc, [osc, og], og, ts, ts + 0.4);
      }

      if (!correct) {
        // Gentle falling sigh: two low sine notes, a minor third apart.
        [220, 185].forEach((freq, i) => {
          const s = t + 0.5 + i * 0.3;
          const so = ctx.createOscillator();
          so.type = 'sine';
          so.frequency.value = freq;
          const sg = ctx.createGain();
          sg.gain.setValueAtTime(0, s);
          sg.gain.linearRampToValueAtTime(SIGH_PEAK * k, s + 0.08);
          sg.gain.setTargetAtTime(0, s + 0.08, 0.12);
          this.attach(so, sg, master);
          this.cueSource(h, so, [so, sg], sg, s, s + 0.9);
        });
      }
    } catch {
      /* never throw */
    }
  }

  /**
   * Loss cue: a distant thunder-like roll. Synthesized approximation (filtered
   * noise plus a low sine), not a recording. One controlled burst, then a low
   * fading rumble. A newer call fades the previous one out first.
   */
  thunder(): void {
    this.playStorm('full');
  }

  /**
   * Zero-candle atmosphere: a short ominous rolling rumble, no crack, quieter
   * than thunder(). Skipped when Reduced scares is on. Shares the thunder
   * handle, so the two never overlap.
   */
  distantRumble(): void {
    if (this.lastReduced) return;
    this.playStorm('rumble');
  }

  /**
   * Plays the same full effect as a lost round, for the Sound settings
   * preview. Returns true only when the cue started. The caller decides about
   * Reduced scares.
   */
  previewThunder(): boolean {
    return this.playStorm('full');
  }

  /** Shared storm builder. Returns whether a cue was started. */
  private playStorm(kind: 'full' | 'rumble'): boolean {
    try {
      const ctx = this.ctx;
      const master = this.master;
      const noise = this.noise;
      if (this.disposed || !this._enabled || !ctx || !master || !noise || ctx.state !== 'running') {
        return false;
      }
      const t = ctx.currentTime;
      this.stopHandle(this.stormHandle, t);
      const h: CueHandle = { sources: [], gains: [] };
      this.stormHandle = h;
      const full = kind === 'full';
      const roll = full ? THUNDER_ROLL : RUMBLE_ROLL;

      if (full) {
        this.stormCrack(h, ctx, master, noise, t, 0, THUNDER_CRACK_PEAK, THUNDER_CRACK_DECAY_TC, true);
        this.stormCrack(
          h, ctx, master, noise, t, THUNDER_CRACKLE_AT, THUNDER_CRACKLE_PEAK, THUNDER_CRACKLE_DECAY_TC, false,
        );
      }

      // Roll: looping noise -> falling lowpass -> low-mid emphasis -> gain.
      const ts = t + roll.start;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(roll.lpStartHz, ts);
      lp.frequency.setTargetAtTime(roll.lpEndHz, ts, roll.lpTc);
      const emph = ctx.createBiquadFilter();
      emph.type = 'peaking';
      emph.frequency.value = roll.emphasisHz;
      emph.Q.value = roll.emphasisQ;
      emph.gain.value = roll.emphasisDb;
      const g = ctx.createGain();
      this.stormShape(g, t, ts, roll.peak, roll.shape);
      src.connect(lp);
      lp.connect(emph);
      emph.connect(g);
      g.connect(master);
      this.cueSource(h, src, [src, lp, emph, g], g, ts, t + roll.stop);

      // Body: triangle (its harmonics reach small speakers) following the roll shape.
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(roll.bodyHzStart, ts);
      if (roll.bodyHzEnd !== roll.bodyHzStart) {
        osc.frequency.setTargetAtTime(roll.bodyHzEnd, ts, roll.bodyTc);
      }
      const og = ctx.createGain();
      this.stormShape(og, t, ts, roll.bodyPeak, roll.shape);
      this.attach(osc, og, master);
      this.cueSource(h, osc, [osc, og], og, ts, t + roll.stop);

      // Duck the ambience underneath, then let it recover.
      const until = this.duckBusShape(
        t, roll.duckRel, roll.duckTc, t + 0.1 + roll.duckHold, roll.duckRecoverTc,
      );
      this.stormDuckUntil = until;
      return true;
    } catch {
      return false;
    }
  }

  /** Gain envelope from 0 at `ts` through [offset-from-t, fraction] points (linear ramps). */
  private stormShape(
    g: GainNode,
    t: number,
    ts: number,
    peak: number,
    shape: ReadonlyArray<readonly [number, number]>,
  ): void {
    g.gain.setValueAtTime(0, ts);
    for (const [off, frac] of shape) g.gain.linearRampToValueAtTime(peak * frac, t + off);
  }

  /**
   * One bright noise burst at t + delay: looping noise -> highpass -> lowpass
   * sweeping down. The crackle sweeps down to twice the crack's end frequency.
   */
  private stormCrack(
    h: CueHandle,
    ctx: AudioContext,
    master: GainNode,
    noise: AudioBuffer,
    t: number,
    delay: number,
    peak: number,
    decayTc: number,
    sweep: boolean,
  ): void {
    const ts = t + delay;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = THUNDER_CRACK_HP_HZ;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(THUNDER_CRACK_LP_START_HZ, ts);
    lp.frequency.setTargetAtTime(
      sweep ? THUNDER_CRACK_LP_END_HZ : THUNDER_CRACK_LP_END_HZ * 2,
      ts,
      THUNDER_CRACK_LP_TC,
    );
    const g = ctx.createGain();
    this.envelope(g, ts, peak, THUNDER_CRACK_ATTACK, decayTc);
    src.connect(hp);
    hp.connect(lp);
    lp.connect(g);
    g.connect(master);
    this.cueSource(h, src, [src, hp, lp, g], g, ts, ts + THUNDER_CRACK_STOP);
  }

  /**
   * Zero-candle sequence: one restrained swell of the ambience breath, starting
   * delaySec from now, then back to the stage level. No scream, no thunder.
   * Ignored when sound is off, when scares are reduced, or while a swell from
   * the same sequence is still scheduled. stopCues() cancels it.
   */
  lastFlameBreath(delaySec: number): void {
    try {
      const ctx = this.ctx;
      const a = this.ambience;
      if (!this._enabled || !ctx || !a || ctx.state !== 'running' || this.lastReduced) return;
      if (ctx.currentTime < this.lastFlameUntil) return;
      const delay = Number.isFinite(delaySec) ? Math.max(0, delaySec) : 0;
      const start = ctx.currentTime + delay;
      const base = this.breathTarget;
      const peak = Math.min(LAST_FLAME_BREATH_MAX, base + 0.05);
      a.breath.gain.cancelScheduledValues(start);
      a.breath.gain.setTargetAtTime(peak, start, 0.3);
      a.breath.gain.setTargetAtTime(base, start + 1.4, 0.6);
      this.lastFlameUntil = start + 1.4 + 2.4;
    } catch {
      /* never throw */
    }
  }

  /** Fades out any click, check or thunder cue still sounding. Ambience is untouched. */
  stopCues(): void {
    try {
      const ctx = this.ctx;
      const now = ctx ? ctx.currentTime : 0;
      if (ctx && this.ambience && now < this.lastFlameUntil) {
        // Cancel a pending or running breath swell and settle at the stage level.
        this.ambience.breath.gain.cancelScheduledValues(now);
        this.ambience.breath.gain.setTargetAtTime(this.breathTarget, now, 0.1);
      }
      this.lastFlameUntil = -Infinity;
      if (ctx && this.ambience && now < this.stormDuckUntil) {
        // A storm duck is in progress: bring the bus back to nominal.
        this.ambience.bus.gain.cancelScheduledValues(now);
        this.ambience.bus.gain.setTargetAtTime(BUS_NOMINAL, now, 0.1);
      }
      this.stormDuckUntil = -Infinity;
      if (ctx) {
        this.stopHandle(this.clickHandle, now);
        this.stopHandle(this.checkHandle, now);
        this.stopHandle(this.stormHandle, now);
        this.stopHandle(this.endHandle, now);
      }
      this.clickHandle = null;
      this.checkHandle = null;
      this.stormHandle = null;
      this.endHandle = null;
    } catch {
      /* never throw */
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.clickHandle = null;
    this.checkHandle = null;
    this.stormHandle = null;
    this.endHandle = null;
    this.disposed = true;
    this.gen++;
    this._enabled = false;
    this._status = 'off';
    try {
      this.clearCreak();
      this.clearSuspendTimer();
      if (this.visDoc) {
        try {
          this.visDoc.removeEventListener('visibilitychange', this.onVisibility);
        } catch {
          /* ignore */
        }
        this.visDoc = null;
      }
      for (const n of this.tracked) {
        try {
          (n as Partial<AudioScheduledSourceNode>).stop?.();
        } catch {
          /* never started or already stopped */
        }
        try {
          n.disconnect();
        } catch {
          /* ignore */
        }
      }
      this.tracked.clear();
      this.ambience = null;
      this.master = null;
      this.noise = null;
      const ctx = this.ctx;
      this.ctx = null;
      if (ctx && ctx.state !== 'closed') {
        try {
          void Promise.resolve(ctx.close()).catch(() => undefined);
        } catch {
          /* ignore */
        }
      }
    } catch {
      /* never throw */
    }
  }

  // ---- internals ----

  private readonly onVisibility = (): void => {
    try {
      const doc = this.visDoc;
      if (!doc || !this.ctx) return;
      if (doc.hidden) {
        // Only an active session pauses. A failed or off status is left as is.
        if (this._enabled && (this._status === 'playing' || this._status === 'starting')) {
          this._status = 'paused-hidden';
        }
        this.clearCreak();
        this.safeSuspend();
      } else if (this._enabled) {
        const gen = this.gen;
        const ctx = this.ctx;
        const settle = (): void => {
          if (this.disposed || gen !== this.gen || !this._enabled || this.ctx !== ctx) return;
          this._status = ctx.state === 'running' ? 'playing' : 'failed';
          if (this._status === 'playing') this.syncCreaks();
        };
        let p: Promise<void> | void = undefined;
        if (ctx.state === 'suspended') p = ctx.resume();
        Promise.resolve(p).then(settle, () => {
          if (!this.disposed && gen === this.gen && this._enabled) this._status = 'failed';
        });
      }
    } catch {
      /* never throw */
    }
  };

  private registerVisibility(): void {
    const doc = this.deps.doc;
    if (!doc || this.visDoc) return;
    doc.addEventListener('visibilitychange', this.onVisibility);
    this.visDoc = doc;
  }

  private safeSuspend(): void {
    try {
      const ctx = this.ctx;
      if (ctx && ctx.state === 'running') void Promise.resolve(ctx.suspend()).catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  private safeResume(): void {
    try {
      const ctx = this.ctx;
      if (ctx && ctx.state === 'suspended') void Promise.resolve(ctx.resume()).catch(() => undefined);
    } catch {
      /* ignore */
    }
  }

  private clearSuspendTimer(): void {
    if (this.suspendTimer !== null) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
  }

  private track<T extends AudioNode>(n: T): T {
    this.tracked.add(n);
    return n;
  }

  private buildBase(ctx: AudioContext): void {
    const master = this.track(ctx.createGain());
    master.gain.setValueAtTime(0, ctx.currentTime);
    master.connect(ctx.destination);
    this.master = master;
    const rate = ctx.sampleRate;
    const buf = ctx.createBuffer(1, Math.max(1, Math.floor(rate * 2)), rate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buf;
  }

  /** Creates the single looping ambience graph (no-op if already running). */
  private startAmbience(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (this.ambience || !ctx || !master || !this.noise) return;
    const now = ctx.currentTime;

    // Ambience bus: every layer goes through it so a snuff can duck them all.
    // Nominal 0.5 with a static x2 makeup (see BUS_NOMINAL).
    const bus = this.track(ctx.createGain());
    bus.gain.value = BUS_NOMINAL;
    const makeup = this.track(ctx.createGain());
    makeup.gain.value = 1 / BUS_NOMINAL;
    bus.connect(makeup);
    makeup.connect(master);

    // Wind: looping noise -> lowpass with very slow LFO on cutoff -> gain.
    const windSrc = this.track(ctx.createBufferSource());
    windSrc.buffer = this.noise;
    windSrc.loop = true;
    const windFilter = this.track(ctx.createBiquadFilter());
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 500;
    windFilter.Q.value = 0.7;
    const windLfo = this.track(ctx.createOscillator());
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.07;
    const windLfoDepth = this.track(ctx.createGain());
    windLfoDepth.gain.value = 250;
    const wind = this.track(ctx.createGain());
    wind.gain.setValueAtTime(0, now);
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windFilter.frequency);
    // Slow swell: the wind gain also rises and falls (~0.06 Hz) on top of
    // the cutoff movement.
    const windSwell = this.track(ctx.createGain());
    windSwell.gain.value = 0.7;
    const swellLfo = this.track(ctx.createOscillator());
    swellLfo.type = 'sine';
    swellLfo.frequency.value = 0.06;
    const swellDepth = this.track(ctx.createGain());
    swellDepth.gain.value = 0.3;
    swellLfo.connect(swellDepth);
    swellDepth.connect(windSwell.gain);
    windSrc.connect(windFilter);
    windFilter.connect(windSwell);
    windSwell.connect(wind);
    wind.connect(bus);

    // Ghost tone: two detuned sines -> lowpass -> slow tremolo -> gain.
    const o1 = this.track(ctx.createOscillator());
    o1.type = 'sine';
    o1.frequency.value = 220;
    const o2 = this.track(ctx.createOscillator());
    o2.type = 'sine';
    o2.frequency.value = 223;
    const lp = this.track(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const trem = this.track(ctx.createGain());
    trem.gain.value = 0.7;
    const tremLfo = this.track(ctx.createOscillator());
    tremLfo.type = 'sine';
    tremLfo.frequency.value = 0.25;
    const tremDepth = this.track(ctx.createGain());
    tremDepth.gain.value = 0.3;
    const ghost = this.track(ctx.createGain());
    ghost.gain.setValueAtTime(0, now);
    tremLfo.connect(tremDepth);
    tremDepth.connect(trem.gain);
    o1.connect(lp);
    o2.connect(lp);
    lp.connect(trem);
    trem.connect(ghost);
    ghost.connect(bus);

    // Low drone (silenced when scares are reduced): two sines about a minor
    // second apart (55 and ~58 Hz) so they beat unpleasantly. A very slow LFO
    // shifts the partner's pitch, and a ~0.7 Hz LFO adds a pulse whose depth
    // is set from update() (nonzero only near the last candle).
    const droneA = this.track(ctx.createOscillator());
    droneA.type = 'sine';
    droneA.frequency.value = 55;
    const droneB = this.track(ctx.createOscillator());
    droneB.type = 'sine';
    droneB.frequency.value = 58;
    const droneShift = this.track(ctx.createOscillator());
    droneShift.type = 'sine';
    droneShift.frequency.value = 0.04;
    const droneShiftDepth = this.track(ctx.createGain());
    droneShiftDepth.gain.value = 30; // cents
    droneShift.connect(droneShiftDepth);
    droneShiftDepth.connect(droneB.detune);
    const drone = this.track(ctx.createGain());
    drone.gain.setValueAtTime(0, now);
    droneA.connect(drone);
    droneB.connect(drone);
    drone.connect(bus);
    const pulseLfo = this.track(ctx.createOscillator());
    pulseLfo.type = 'sine';
    pulseLfo.frequency.value = 0.7;
    const pulse = this.track(ctx.createGain());
    pulse.gain.setValueAtTime(0, now);
    pulseLfo.connect(pulse);
    pulse.connect(drone.gain);

    // Breath: looping noise -> low-Q bandpass -> slow inhale/exhale shaping
    // (~0.25 Hz) -> gain. Lower center = farther, brighter = closer. This is
    // a rough approximation of breathing, not a recording.
    const breathSrc = this.track(ctx.createBufferSource());
    breathSrc.buffer = this.noise;
    breathSrc.loop = true;
    const breathFilter = this.track(ctx.createBiquadFilter());
    breathFilter.type = 'bandpass';
    breathFilter.frequency.value = 600;
    breathFilter.Q.value = 0.7;
    const breathShape = this.track(ctx.createGain());
    breathShape.gain.value = 0.5;
    const breathLfo = this.track(ctx.createOscillator());
    breathLfo.type = 'sine';
    breathLfo.frequency.value = 0.25;
    const breathLfoDepth = this.track(ctx.createGain());
    breathLfoDepth.gain.value = 0.5;
    breathLfo.connect(breathLfoDepth);
    breathLfoDepth.connect(breathShape.gain);
    const breath = this.track(ctx.createGain());
    breath.gain.setValueAtTime(0, now);
    breathSrc.connect(breathFilter);
    breathFilter.connect(breathShape);
    breathShape.connect(breath);
    breath.connect(bus);

    const sources = [
      windSrc, windLfo, swellLfo, o1, o2, tremLfo,
      droneA, droneB, droneShift, pulseLfo,
      breathSrc, breathLfo,
    ];
    for (const s of sources) {
      s.start(now);
      this.removeOnEnded(s, [s]);
    }
    this.ambience = { wind, ghost, drone, breath, pulse, breathFilter, bus };
    this.ambienceSources = sources;
    this.ambienceNodes = [
      windFilter, windLfoDepth, windSwell, swellDepth, wind, lp, trem, tremDepth, ghost,
      droneShiftDepth, drone, pulse, breathFilter, breathShape, breathLfoDepth, breath,
      bus, makeup,
    ];
  }

  // ---- ambience bus ducking ----

  /** Dips the ambience bus, holds, then brings it back slowly (audio time only). */
  private duckBus(t: number, final: boolean, reduced: boolean): void {
    this.duckBusShape(
      t,
      reduced ? DUCK_REL_REDUCED : DUCK_REL,
      0.05, // down over about 0.08 to 0.15 s
      t + 0.08 + (final ? 1.2 : 0.6),
      final ? 0.7 : 0.5, // back over ~1.5 to 2 s
    );
  }

  /**
   * Ducks the bus to `rel` x nominal (time constant `downTc`), then returns it
   * to nominal starting at `backAt` (time constant `upTc`). Returns the audio
   * time by which the recovery is essentially complete (0 if there is no bus).
   */
  private duckBusShape(t: number, rel: number, downTc: number, backAt: number, upTc: number): number {
    const bus = this.ambience?.bus;
    if (!bus) return 0;
    bus.gain.cancelScheduledValues(t);
    bus.gain.setTargetAtTime(BUS_NOMINAL * rel, t, downTc);
    bus.gain.setTargetAtTime(BUS_NOMINAL, backAt, upTc);
    return backAt + upTc * 4;
  }

  // ---- creaks and knocks ----

  private rand(): number {
    const r = this.deps.random ? this.deps.random() : Math.random();
    return Number.isFinite(r) ? Math.min(0.999999, Math.max(0, r)) : 0.5;
  }

  private setT(fn: () => void, ms: number): unknown {
    if (this.deps.setTimeout) return this.deps.setTimeout(fn, ms);
    return globalThis.setTimeout(fn, ms);
  }

  private clearT(handle: unknown): void {
    if (this.deps.clearTimeout) {
      this.deps.clearTimeout(handle);
      return;
    }
    globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>);
  }

  private clearCreak(): void {
    const h = this.creakTimer;
    this.creakTimer = null;
    if (h !== null) {
      try {
        this.clearT(h);
      } catch {
        /* ignore */
      }
    }
  }

  /** Starts or stops the single creak timer to match the current state. */
  private syncCreaks(): void {
    try {
      const hidden = (this.visDoc ?? this.deps.doc ?? null)?.hidden === true;
      const run =
        this._enabled && !this.disposed && this.ctx !== null && this.ambience !== null &&
        this.creakEligible && !hidden;
      if (!run) {
        this.clearCreak();
        return;
      }
      if (this.creakTimer !== null) return;
      const ms = this.creakLibrary
        ? Math.max(CREAK_MIN_MS, LIBRARY_CREAK_BASE_MS + this.rand() * LIBRARY_CREAK_SPAN_MS)
        : Math.max(
            CREAK_MIN_MS,
            (CREAK_BASE_MS + this.rand() * CREAK_SPAN_MS) * (CREAK_SCALE[this.creakStage] ?? 1),
          );
      this.creakTimer = this.setT(() => {
        this.creakTimer = null;
        try {
          if (this._enabled && this.creakEligible) this.playCreak();
        } catch {
          /* never throw */
        }
        this.syncCreaks();
      }, ms);
    } catch {
      /* never throw */
    }
  }

  /** One quiet event: a wooden creak or two soft thumps. Synthesized approximations. */
  private playCreak(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.noise || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const k = (this.creakReduced ? 0.5 : 1) * (this.creakLibrary ? LIBRARY_CREAK_PEAK_SCALE : 1);
    if (this.rand() < 0.5) {
      // Creak: noise through a resonant bandpass whose center slides.
      const dur = 0.5 + this.rand() * 0.4;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 9;
      f.frequency.setValueAtTime(220 + this.rand() * 80, t);
      f.frequency.linearRampToValueAtTime(380 + this.rand() * 120, t + dur);
      const g = ctx.createGain();
      this.envelope(g, t, CREAK_PEAK * k, 0.15, dur * 0.4);
      src.connect(f);
      f.connect(g);
      g.connect(master);
      this.oneShot(src, [src, f, g], t, t + dur + 0.6);
    } else {
      // Two soft low thumps, like distant steps.
      const gap = 0.3 + this.rand() * 0.2;
      [0, gap].forEach((dt, i) => {
        const s = t + dt;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(70, s);
        osc.frequency.setTargetAtTime(45, s, 0.05);
        const g = ctx.createGain();
        this.envelope(g, s, (i === 0 ? KNOCK_PEAK : KNOCK_PEAK * 0.75) * k, 0.01, 0.07);
        osc.connect(g);
        g.connect(master);
        this.oneShot(osc, [osc, g], s, s + 0.6);
      });
    }
  }

  private ambienceSources: AudioScheduledSourceNode[] = [];
  private ambienceNodes: AudioNode[] = [];

  private stopAmbience(when: number): void {
    const sources = this.ambienceSources;
    const nodes = this.ambienceNodes;
    this.ambience = null;
    this.ambienceSources = [];
    this.ambienceNodes = [];
    this.lastKey = '';
    for (const s of sources) {
      try {
        s.stop(when);
      } catch {
        /* ignore */
      }
    }
    // Disconnect supporting nodes only once their source has ended.
    const last = sources[0];
    if (last) {
      const prev = last.onended;
      last.onended = (ev: Event) => {
        if (typeof prev === 'function') prev.call(last, ev);
        for (const n of nodes) this.release(n);
      };
    }
  }

  private release(n: AudioNode): void {
    try {
      n.disconnect();
    } catch {
      /* ignore */
    }
    this.tracked.delete(n);
  }

  private removeOnEnded(src: AudioScheduledSourceNode, group: AudioNode[]): void {
    try {
      src.onended = () => {
        for (const n of group) this.release(n);
      };
    } catch {
      /* fakes without onended */
    }
  }

  /** Short gain envelope: linear attack to peak, then exponential-style decay. */
  private envelope(
    g: GainNode,
    t: number,
    peak: number,
    attack: number,
    decayTc: number,
    hold = 0,
  ): void {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(0, t + attack + hold, Math.max(0.05, decayTc));
  }

  private attach(osc: AudioNode, g: GainNode, master: GainNode): void {
    osc.connect(g);
    g.connect(master);
  }

  /** Very short envelope: quick attack, fast exponential-style decay. */
  private tickEnvelope(g: GainNode, t: number, peak: number, tc: number): void {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.setTargetAtTime(0, t + 0.002, tc);
  }

  private cueSource(
    h: CueHandle,
    src: AudioScheduledSourceNode,
    group: AudioNode[],
    gain: GainNode,
    start: number,
    stop: number,
  ): void {
    h.sources.push(src);
    h.gains.push(gain);
    this.oneShot(src, group, start, stop);
  }

  /** Fades out a still-playing one-shot family over CUE_FADE seconds. */
  private stopHandle(h: CueHandle | null, now: number): void {
    if (!h) return;
    for (const g of h.gains) {
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0, now, CUE_FADE / 4);
      } catch {
        /* ignore */
      }
    }
    for (const s of h.sources) {
      try {
        s.stop(now + CUE_FADE);
      } catch {
        /* already stopped or never started */
      }
    }
  }

  private oneShot(
    src: AudioScheduledSourceNode,
    group: AudioNode[],
    start: number,
    stop: number,
  ): void {
    for (const n of group) this.tracked.add(n);
    src.start(start);
    src.stop(stop);
    this.removeOnEnded(src, group);
  }
}
