// src/gates/__tests__/audio.test.ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GhostAudio } from '../audio.js';
import type { AudioCue, AudioDeps } from '../audio.js';
import { newRound } from '../game.js';
import { getLevel } from '../levels.js';

interface Call {
  m: 'set' | 'target' | 'linear' | 'expo' | 'cancel';
  v: number;
  t: number;
  tc?: number;
}

class FakeParam {
  value = 0;
  calls: Call[] = [];
  setValueAtTime(v: number, t: number): this {
    this.calls.push({ m: 'set', v, t });
    return this;
  }
  setTargetAtTime(v: number, t: number, tc: number): this {
    this.calls.push({ m: 'target', v, t, tc });
    return this;
  }
  linearRampToValueAtTime(v: number, t: number): this {
    this.calls.push({ m: 'linear', v, t });
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number): this {
    this.calls.push({ m: 'expo', v, t });
    return this;
  }
  cancelScheduledValues(t: number): this {
    this.calls.push({ m: 'cancel', v: 0, t });
    return this;
  }
}

class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  detune = new FakeParam();
  type = 'sine';
  buffer: unknown = null;
  loop = false;
  onended: unknown = null;
  connections: unknown[] = [];
  disconnects = 0;
  starts: number[] = [];
  stops: Array<number | undefined> = [];
  constructor(readonly kind: string) {}
  connect(n: unknown): unknown {
    this.connections.push(n);
    return n;
  }
  disconnect(): void {
    this.disconnects++;
  }
  start(t?: number): void {
    this.starts.push(t ?? 0);
  }
  stop(t?: number): void {
    this.stops.push(t);
  }
}

class FakeCtx {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode('destination');
  nodes: FakeNode[] = [];
  buffers = 0;
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;
  rejectResume = false;
  private make(kind: string): FakeNode {
    const n = new FakeNode(kind);
    this.nodes.push(n);
    return n;
  }
  createGain(): FakeNode {
    return this.make('gain');
  }
  createOscillator(): FakeNode {
    return this.make('osc');
  }
  createBiquadFilter(): FakeNode {
    return this.make('filter');
  }
  createBufferSource(): FakeNode {
    return this.make('bufsrc');
  }
  createBuffer(_ch: number, len: number, _rate: number): { getChannelData(c: number): Float32Array } {
    this.buffers++;
    return { getChannelData: () => new Float32Array(len) };
  }
  resume(): Promise<void> {
    this.resumeCalls++;
    if (this.rejectResume) return Promise.reject(new Error('blocked'));
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.suspendCalls++;
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closeCalls++;
    this.state = 'closed';
    return Promise.resolve();
  }
}

class FakeDoc {
  hidden = false;
  listeners = new Set<() => void>();
  addEventListener(_t: 'visibilitychange', f: () => void): void {
    this.listeners.add(f);
  }
  removeEventListener(_t: 'visibilitychange', f: () => void): void {
    this.listeners.delete(f);
  }
  fire(): void {
    for (const f of [...this.listeners]) f();
  }
}

function setup(): { ctx: FakeCtx; doc: FakeDoc; audio: GhostAudio; created: () => number } {
  const ctx = new FakeCtx();
  const doc = new FakeDoc();
  let created = 0;
  const deps: AudioDeps = {
    createContext: () => {
      created++;
      return ctx as unknown as AudioContext;
    },
    doc,
  };
  return { ctx, doc, audio: new GhostAudio(deps), created: () => created };
}

const CUE: AudioCue = { candles: 3, status: 'active', reducedScares: false };
const VOL = 0.5;

function loopers(ctx: FakeCtx): FakeNode[] {
  return ctx.nodes.filter(
    (n) => (n.kind === 'osc' || n.kind === 'bufsrc') && n.starts.length > 0 && n.stops.length === 0,
  );
}

function gainValues(ctx: FakeCtx): number[] {
  const out: number[] = [];
  for (const n of ctx.nodes) {
    if (n.kind !== 'gain') continue;
    for (const c of n.gain.calls) if (c.m !== 'cancel') out.push(c.v);
  }
  return out;
}

/** Sum of the last setTargetAtTime value on every non-master gain node. */
function ambienceLevel(ctx: FakeCtx): number {
  let sum = 0;
  ctx.nodes.forEach((n, i) => {
    if (n.kind !== 'gain' || i === 0) return;
    const targets = n.gain.calls.filter((c) => c.m === 'target');
    const last = targets[targets.length - 1];
    if (last) sum += last.v;
  });
  return sum;
}

function log(ctx: FakeCtx): unknown {
  return ctx.nodes.map((n) => ({
    kind: n.kind,
    gain: n.gain.calls,
    freq: n.frequency.calls,
    starts: n.starts,
    stops: n.stops,
    loop: n.loop,
  }));
}

afterEach(() => {
  vi.useRealTimers();
});

describe('opt-in', () => {
  it('creates no context and no nodes before enable()', () => {
    const { ctx, audio, created } = setup();
    audio.update(CUE);
    audio.candleSpent(0, false);
    audio.success();
    audio.setVolume(0.7);
    audio.disable();
    expect(created()).toBe(0);
    expect(ctx.nodes.length).toBe(0);
    expect(audio.enabled).toBe(false);
    expect(audio.contextCreated).toBe(false);
  });

  it('returns false when no context can be created', async () => {
    const audio = new GhostAudio({ createContext: () => null, doc: null });
    expect(await audio.enable(VOL, CUE)).toBe(false);
    expect(audio.enabled).toBe(false);
    expect(audio.contextCreated).toBe(false);
  });

  it('returns false and stays disabled when createContext throws', async () => {
    const audio = new GhostAudio({
      createContext: () => {
        throw new Error('nope');
      },
    });
    expect(await audio.enable(VOL, CUE)).toBe(false);
    expect(audio.enabled).toBe(false);
  });
});

describe('enable', () => {
  it('creates one context and one looping ambience graph', async () => {
    const { ctx, audio, created } = setup();
    expect(await audio.enable(VOL, CUE)).toBe(true);
    expect(audio.enabled).toBe(true);
    expect(audio.contextCreated).toBe(true);
    expect(created()).toBe(1);
    expect(ctx.resumeCalls).toBe(1);
    expect(ctx.buffers).toBe(1);
    const n = loopers(ctx).length;
    expect(n).toBeGreaterThan(0);
    expect(loopers(ctx).some((s) => s.kind === 'bufsrc' && s.loop)).toBe(true);

    await audio.enable(VOL, CUE);
    for (let i = 0; i < 50; i++) audio.update({ ...CUE, candles: i % 4 });
    expect(created()).toBe(1);
    expect(ctx.buffers).toBe(1);
    expect(loopers(ctx).length).toBe(n);
    expect(ctx.nodes.filter((x) => x.kind === 'osc' || x.kind === 'bufsrc').length).toBe(n);
  });

  it('resolves false when resume rejects', async () => {
    const { ctx, audio } = setup();
    ctx.rejectResume = true;
    expect(await audio.enable(VOL, CUE)).toBe(false);
    expect(audio.enabled).toBe(false);
    expect(loopers(ctx).length).toBe(0);
  });

  it('disable stops ambience; re-enable reuses the same context', async () => {
    vi.useFakeTimers();
    const { ctx, audio, created } = setup();
    await audio.enable(VOL, CUE);
    const first = loopers(ctx).length;
    audio.disable();
    expect(audio.enabled).toBe(false);
    expect(loopers(ctx).length).toBe(0);
    const master = ctx.nodes[0] as FakeNode;
    const lastMaster = master.gain.calls[master.gain.calls.length - 1] as Call;
    expect(lastMaster).toMatchObject({ m: 'target', v: 0 });
    expect(lastMaster.tc).toBeGreaterThanOrEqual(0.05);
    vi.advanceTimersByTime(1000);
    expect(ctx.suspendCalls).toBe(1);

    expect(await audio.enable(VOL, CUE)).toBe(true);
    expect(created()).toBe(1);
    expect(loopers(ctx).length).toBe(first);
  });

  it('does nothing audible while disabled after disable()', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    audio.disable();
    const count = ctx.nodes.length;
    audio.candleSpent(0, false);
    audio.success();
    audio.update(CUE);
    expect(ctx.nodes.length).toBe(count);
  });
});

describe('one-shots', () => {
  it('candleSpent creates short scheduled one-shots and a final cue at 0', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    const loopBefore = loopers(ctx).length;

    audio.candleSpent(2, false);
    const puff = ctx.nodes.slice(before).filter((n) => n.kind === 'bufsrc' || n.kind === 'osc');
    expect(puff.length).toBe(1);
    for (const s of puff) {
      expect(s.loop).toBe(false);
      expect(s.stops.length).toBe(1);
      expect(typeof s.stops[0]).toBe('number');
      expect((s.stops[0] as number) - (s.starts[0] as number)).toBeLessThanOrEqual(0.4);
    }

    const mid = ctx.nodes.length;
    audio.candleSpent(0, false);
    const shots = ctx.nodes.slice(mid).filter((n) => n.kind === 'bufsrc' || n.kind === 'osc');
    // The old 110 Hz swell is gone: only the snuff puff remains (the rumble is distantRumble()).
    expect(shots.length).toBe(1);
    expect(shots.some((s) => s.kind === 'osc')).toBe(false);
    expect(loopers(ctx).length).toBe(loopBefore);

    const mid2 = ctx.nodes.length;
    audio.candleSpent(0, true);
    const reduced = ctx.nodes.slice(mid2).filter((n) => n.kind === 'bufsrc' || n.kind === 'osc');
    expect(reduced.length).toBe(2);
    const tone = reduced.find((s) => s.kind === 'osc') as FakeNode;
    expect((tone.stops[0] as number) - (tone.starts[0] as number)).toBeLessThanOrEqual(1.2);
  });

  it('at zero candles only the Reduced scares path keeps a quiet 330 Hz final tone', async () => {
    const a = setup();
    const b = setup();
    await a.audio.enable(VOL, CUE);
    await b.audio.enable(VOL, CUE);
    const na = a.ctx.nodes.length;
    const nb = b.ctx.nodes.length;
    a.audio.candleSpent(0, false);
    b.audio.candleSpent(0, true);
    expect(a.ctx.nodes.slice(na).some((n) => n.kind === 'osc')).toBe(false);
    const toneB = b.ctx.nodes.slice(nb).find((n) => n.kind === 'osc') as FakeNode;
    expect(toneB.frequency.value).toBe(330);
    const g = toneB.connections[0] as FakeNode;
    expect(Math.max(...g.gain.calls.map((c) => c.v))).toBeLessThanOrEqual(0.08);
  });

  it('success plays a quiet bell, then a short rising chime of sine partials', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    audio.success();
    const oscs = ctx.nodes.slice(before).filter((n) => n.kind === 'osc');
    expect(oscs.length).toBe(6);
    for (const o of oscs) {
      expect(o.type).toBe('sine');
      expect(o.stops.length).toBe(1);
    }
    const bell = oscs.slice(0, 3);
    const chime = oscs.slice(3);
    const bellStart = bell[0]?.starts[0] as number;
    for (const o of bell) {
      expect(o.starts[0]).toBe(bellStart);
      expect((o.stops[0] as number) - bellStart).toBeLessThanOrEqual(1.8 + 1e-9);
      // Bell gain: peak at most 0.05, attack at least 0.01 s.
      const g = ctx.nodes[ctx.nodes.indexOf(o) + 1] as FakeNode;
      const ramp = g.gain.calls.find((c) => c.m === 'linear') as Call;
      expect(ramp.v).toBeLessThanOrEqual(0.05);
      expect(ramp.t - bellStart).toBeGreaterThanOrEqual(0.01);
    }
    for (const o of chime) {
      expect((o.starts[0] as number) - bellStart).toBeGreaterThanOrEqual(0.8);
      expect((o.stops[0] as number) - (o.starts[0] as number)).toBeLessThanOrEqual(1.5);
    }
    const freqs = chime.map((o) => o.frequency.value);
    expect([...freqs].sort((x, y) => x - y)).toEqual(freqs);
  });

  it('stopCues fades out a pending success cue', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    audio.success();
    audio.stopCues();
    const fresh = ctx.nodes.slice(before);
    const oscs = fresh.filter((n) => n.kind === 'osc');
    for (const o of oscs) expect(o.stops.length).toBe(2);
    for (const g of fresh.filter((n) => n.kind === 'gain')) {
      expect(g.gain.calls.some((c) => c.m === 'cancel')).toBe(true);
    }
  });

  it('never records a gain value above the volume', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, { candles: 0, status: 'active', reducedScares: false });
    audio.candleSpent(0, false);
    audio.candleSpent(1, true);
    audio.success();
    audio.update({ candles: 0, status: 'lost', reducedScares: false });
    audio.update({ candles: 0, status: 'won', reducedScares: false });
    const values = gainValues(ctx);
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(VOL);
    }
    const master = ctx.nodes[0] as FakeNode;
    for (const c of master.gain.calls) expect(c.v).toBeLessThanOrEqual(VOL);
  });

  it('uses time constants of at least 0.05s for every target ramp', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    audio.update({ candles: 0, status: 'active', reducedScares: false });
    audio.candleSpent(0, false);
    audio.success();
    audio.setVolume(0.2);
    for (const n of ctx.nodes) {
      for (const c of n.gain.calls) if (c.m === 'target') expect(c.tc).toBeGreaterThanOrEqual(0.05);
    }
  });

  it('setVolume clamps and ramps the master gain', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    audio.setVolume(5);
    audio.setVolume(-2);
    const master = ctx.nodes[0] as FakeNode;
    const targets = master.gain.calls.filter((c) => c.m === 'target').map((c) => c.v);
    expect(targets.slice(-2)).toEqual([1, 0]);
  });
});

describe('ambience levels', () => {
  it('rises as candles fall from 3 to 0', async () => {
    const levels: number[] = [];
    for (const candles of [3, 2, 1, 0]) {
      const { ctx, audio } = setup();
      await audio.enable(VOL, { candles, status: 'active', reducedScares: false });
      levels.push(ambienceLevel(ctx));
    }
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i] as number).toBeGreaterThan(levels[i - 1] as number);
    }
  });

  it('is at most 60% as loud with reduced scares, at the same candles', async () => {
    for (const candles of [3, 2, 1, 0]) {
      const a = setup();
      const b = setup();
      await a.audio.enable(VOL, { candles, status: 'active', reducedScares: false });
      await b.audio.enable(VOL, { candles, status: 'active', reducedScares: true });
      expect(ambienceLevel(b.ctx)).toBeLessThan(ambienceLevel(a.ctx));
      expect(ambienceLevel(b.ctx)).toBeLessThanOrEqual(ambienceLevel(a.ctx) * 0.6 + 1e-9);
    }
  });

  it('update changes targets without creating nodes', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ambienceLevel(ctx);
    const count = ctx.nodes.length;
    audio.update({ candles: 0, status: 'active', reducedScares: false });
    expect(ctx.nodes.length).toBe(count);
    expect(ambienceLevel(ctx)).toBeGreaterThan(before);
  });

  it('won fades to a calm level below the full-candle level; lost stays haunted', async () => {
    const calm = setup();
    const full = setup();
    const lost = setup();
    await calm.audio.enable(VOL, { candles: 1, status: 'won', reducedScares: false });
    await full.audio.enable(VOL, { candles: 3, status: 'active', reducedScares: false });
    await lost.audio.enable(VOL, { candles: 0, status: 'lost', reducedScares: false });
    expect(ambienceLevel(calm.ctx)).toBeLessThan(ambienceLevel(full.ctx));
    expect(ambienceLevel(lost.ctx)).toBeGreaterThan(ambienceLevel(full.ctx));
  });
});

describe('dispose', () => {
  it('stops and disconnects all nodes, closes context, removes listener', async () => {
    const { ctx, doc, audio } = setup();
    await audio.enable(VOL, CUE);
    audio.candleSpent(0, false);
    expect(doc.listeners.size).toBe(1);
    const nodes = [...ctx.nodes];
    audio.dispose();
    expect(doc.listeners.size).toBe(0);
    expect(ctx.closeCalls).toBe(1);
    expect(audio.enabled).toBe(false);
    expect(audio.contextCreated).toBe(false);
    for (const n of nodes) {
      expect(n.disconnects).toBeGreaterThan(0);
      if (n.kind === 'osc' || n.kind === 'bufsrc') expect(n.stops.length).toBeGreaterThan(0);
    }
    expect(() => audio.dispose()).not.toThrow();
    expect(ctx.closeCalls).toBe(1);
  });

  it('is safe before enable and blocks later enable', async () => {
    const { audio, created } = setup();
    expect(() => audio.dispose()).not.toThrow();
    expect(await audio.enable(VOL, CUE)).toBe(false);
    expect(created()).toBe(0);
  });
});

describe('visibility', () => {
  it('suspends when hidden and resumes when visible while enabled', async () => {
    const { ctx, doc, audio } = setup();
    await audio.enable(VOL, CUE);
    expect(doc.listeners.size).toBe(1);
    doc.hidden = true;
    doc.fire();
    expect(ctx.suspendCalls).toBe(1);
    expect(ctx.state).toBe('suspended');
    const resumes = ctx.resumeCalls;
    doc.hidden = false;
    doc.fire();
    expect(ctx.resumeCalls).toBe(resumes + 1);
    expect(ctx.state).toBe('running');
  });

  it('does not resume on visible when disabled', async () => {
    vi.useFakeTimers();
    const { ctx, doc, audio } = setup();
    await audio.enable(VOL, CUE);
    audio.disable();
    vi.advanceTimersByTime(1000);
    const resumes = ctx.resumeCalls;
    doc.hidden = false;
    doc.fire();
    expect(ctx.resumeCalls).toBe(resumes);
  });

  it('registers the listener once across repeated enables', async () => {
    const { doc, audio } = setup();
    await audio.enable(VOL, CUE);
    await audio.enable(VOL, CUE);
    expect(doc.listeners.size).toBe(1);
  });
});

describe('hidden rule independence', () => {
  it('cue has exactly candles/status/reducedScares', () => {
    for (let level = 1; level <= 7; level++) {
      const s = newRound(level, () => 0);
      const cue: AudioCue = { candles: s.candles, status: s.status, reducedScares: false };
      expect(Object.keys(cue).sort()).toEqual(['candles', 'reducedScares', 'status']);
      expect(JSON.stringify(cue)).not.toContain(s.behavior);
    }
  });

  it('recorded automation is identical for every hidden behavior', async () => {
    async function run(candles: number, status: AudioCue['status']): Promise<unknown> {
      const { ctx, audio } = setup();
      const cue: AudioCue = { candles, status, reducedScares: false };
      await audio.enable(VOL, cue);
      audio.update(cue);
      audio.candleSpent(0, false);
      audio.success();
      audio.update({ ...cue, candles: 0 });
      return log(ctx);
    }
    let baseline: unknown = null;
    for (let level = 1; level <= 7; level++) {
      const len = getLevel(level).candidates.length;
      for (let i = 0; i < len; i++) {
        const s = newRound(level, () => (i + 0.5) / len);
        const recorded = await run(s.candles, s.status);
        if (baseline === null) baseline = recorded;
        expect(recorded).toEqual(baseline);
      }
    }
    expect(baseline).not.toBeNull();
  });
});

describe('sound status', () => {
  const flush = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
  };

  it('is off with no context by default (muted)', () => {
    const { ctx, audio, created } = setup();
    expect(audio.status).toBe('off');
    expect(created()).toBe(0);
    expect(ctx.nodes.length).toBe(0);
  });

  it('is playing only after the context is running', async () => {
    const { ctx, audio } = setup();
    expect(await audio.enable(VOL, CUE)).toBe(true);
    expect(ctx.state).toBe('running');
    expect(audio.status).toBe('playing');
  });

  it('fails (not playing) when the context stays suspended after resume', async () => {
    const { ctx, audio } = setup();
    ctx.resume = (): Promise<void> => {
      ctx.resumeCalls++;
      return Promise.resolve();
    };
    expect(await audio.enable(VOL, CUE)).toBe(false);
    expect(audio.enabled).toBe(false);
    expect(audio.status).toBe('failed');
    expect(loopers(ctx).length).toBe(0);
  });

  it('fails when resume rejects, and when no context can be created', async () => {
    const a = setup();
    a.ctx.rejectResume = true;
    await a.audio.enable(VOL, CUE);
    expect(a.audio.status).toBe('failed');
    const b = new GhostAudio({ createContext: () => null, doc: null });
    await b.enable(VOL, CUE);
    expect(b.status).toBe('failed');
  });

  it('a hidden tab pauses without failing and returns to playing when visible', async () => {
    const { ctx, doc, audio } = setup();
    await audio.enable(VOL, CUE);
    doc.hidden = true;
    doc.fire();
    expect(audio.status).toBe('paused-hidden');
    expect(audio.enabled).toBe(true);
    doc.hidden = false;
    doc.fire();
    await flush();
    expect(ctx.state).toBe('running');
    expect(audio.status).toBe('playing');
    expect(audio.enabled).toBe(true);
  });

  it('becomes failed when the context cannot resume after the tab is visible again', async () => {
    const { ctx, doc, audio } = setup();
    await audio.enable(VOL, CUE);
    doc.hidden = true;
    doc.fire();
    ctx.resume = (): Promise<void> => Promise.resolve();
    doc.hidden = false;
    doc.fire();
    await flush();
    expect(audio.status).toBe('failed');
  });

  it('hiding the tab does not turn a failed or off status into paused', async () => {
    const { ctx, doc, audio } = setup();
    ctx.rejectResume = true;
    await audio.enable(VOL, CUE);
    doc.hidden = true;
    doc.fire();
    expect(audio.status).toBe('failed');
    const off = setup();
    off.audio.disable();
    expect(off.audio.status).toBe('off');
  });

  it('disable returns to off and dispose leaves off', async () => {
    vi.useFakeTimers();
    const { audio } = setup();
    await audio.enable(VOL, CUE);
    audio.disable();
    expect(audio.status).toBe('off');
    await audio.enable(VOL, CUE);
    audio.dispose();
    expect(audio.status).toBe('off');
  });
});

describe('testSound', () => {
  it('returns false before enable, after failure, and when the context is not running', async () => {
    const a = setup();
    expect(a.audio.testSound()).toBe(false);
    const b = setup();
    b.ctx.rejectResume = true;
    await b.audio.enable(VOL, CUE);
    expect(b.audio.testSound()).toBe(false);
    const c = setup();
    await c.audio.enable(VOL, CUE);
    c.ctx.state = 'suspended';
    expect(c.audio.testSound()).toBe(false);
  });

  it('plays one short quiet tone when the context is running', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    expect(ctx.state).toBe('running');
    expect(audio.testSound()).toBe(true);
    const oscs = ctx.nodes.slice(before).filter((n) => n.kind === 'osc');
    expect(oscs.length).toBe(1);
    const o = oscs[0] as FakeNode;
    expect(o.loop).toBe(false);
    expect((o.stops[0] as number) - (o.starts[0] as number)).toBeLessThanOrEqual(1);
    const g = o.connections[0] as FakeNode;
    const peak = Math.max(...g.gain.calls.map((c) => c.v));
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(VOL);
  });

  it('returns false after disable', async () => {
    vi.useFakeTimers();
    const { audio } = setup();
    await audio.enable(VOL, CUE);
    audio.disable();
    expect(audio.testSound()).toBe(false);
  });
});

describe('cue levels against the master level', () => {
  it('every one-shot peak, including reduced scares, is at or below the master level', async () => {
    for (const reduced of [false, true]) {
      const { ctx, audio } = setup();
      await audio.enable(VOL, { candles: 0, status: 'active', reducedScares: reduced });
      audio.candleSpent(2, reduced);
      audio.candleSpent(0, reduced);
      audio.success();
      audio.testSound();
      for (const v of gainValues(ctx)) expect(v).toBeLessThanOrEqual(VOL);
    }
  });
});

// ---- layered soundscape (task 14.2) ----

interface FakeTimers {
  pending: Map<number, { fn: () => void; ms: number }>;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (h: unknown) => void;
  /** Runs the one pending timer, if any. */
  fireNext(): number | null;
}

function fakeTimers(): FakeTimers {
  const pending = new Map<number, { fn: () => void; ms: number }>();
  let id = 0;
  return {
    pending,
    setTimeout: (fn, ms) => {
      id++;
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (h) => {
      pending.delete(h as number);
    },
    fireNext: () => {
      const first = [...pending.entries()][0];
      if (!first) return null;
      pending.delete(first[0]);
      first[1].fn();
      return first[1].ms;
    },
  };
}

function setupWith(random: () => number): {
  ctx: FakeCtx;
  doc: FakeDoc;
  audio: GhostAudio;
  timers: FakeTimers;
} {
  const ctx = new FakeCtx();
  const doc = new FakeDoc();
  const timers = fakeTimers();
  const audio = new GhostAudio({
    createContext: () => ctx as unknown as AudioContext,
    doc,
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout,
    random,
  });
  return { ctx, doc, audio, timers };
}

function lastTarget(n: FakeNode): number | null {
  const targets = n.gain.calls.filter((c) => c.m === 'target');
  const last = targets[targets.length - 1];
  return last ? last.v : null;
}

/** Breath gain: second looping noise source -> bandpass -> shaping gain -> breath gain. */
function breathGain(ctx: FakeCtx): FakeNode {
  const loops = ctx.nodes.filter((n) => n.kind === 'bufsrc' && n.loop);
  const filter = (loops[1] as FakeNode).connections[0] as FakeNode;
  const shape = filter.connections[0] as FakeNode;
  return shape.connections[0] as FakeNode;
}

const cueAt = (candles: number, reducedScares = false): AudioCue => ({
  candles,
  status: 'active',
  reducedScares,
});

describe('breath layer', () => {
  it('is 0 at 3 candles, and above 0 at 2 and 1 (growing)', async () => {
    const levels: number[] = [];
    for (const c of [3, 2, 1]) {
      const { ctx, audio } = setup();
      await audio.enable(VOL, cueAt(c));
      levels.push(lastTarget(breathGain(ctx)) ?? -1);
    }
    expect(levels[0]).toBe(0);
    expect(levels[1] as number).toBeGreaterThan(0);
    expect(levels[2] as number).toBeGreaterThan(levels[1] as number);
  });

  it('is 0 at every stage with reduced scares', async () => {
    for (const c of [3, 2, 1, 0]) {
      const { ctx, audio } = setup();
      await audio.enable(VOL, cueAt(c, true));
      expect(lastTarget(breathGain(ctx))).toBe(0);
    }
  });

  it('practice cue has no breath and the same steady level as 3 candles', async () => {
    const p = setup();
    const full = setup();
    await p.audio.enable(VOL, { ...cueAt(0), mode: 'practice' });
    await full.audio.enable(VOL, cueAt(3));
    expect(lastTarget(breathGain(p.ctx))).toBe(0);
    expect(ambienceLevel(p.ctx)).toBeCloseTo(ambienceLevel(full.ctx), 9);
  });
});

describe('creak scheduler', () => {
  it('keeps at most one pending timer across repeated enable and update calls', async () => {
    const { audio, timers } = setupWith(() => 0.5);
    await audio.enable(VOL, cueAt(3));
    expect(timers.pending.size).toBe(1);
    await audio.enable(VOL, cueAt(3));
    for (let i = 0; i < 20; i++) audio.update(cueAt(i % 4));
    expect(timers.pending.size).toBe(1);
  });

  it('uses intervals between 5 s and 18 s', async () => {
    for (const r of [0, 0.999]) {
      for (const c of [3, 0]) {
        const { audio, timers } = setupWith(() => r);
        await audio.enable(VOL, cueAt(c));
        const ms = [...timers.pending.values()][0]?.ms as number;
        expect(ms).toBeGreaterThanOrEqual(5000);
        expect(ms).toBeLessThanOrEqual(18000);
      }
    }
  });

  it('plays a quiet event, schedules exactly one next timer, and stays under 0.16', async () => {
    for (const r of [0.1, 0.9]) {
      const { ctx, audio, timers } = setupWith(() => r);
      await audio.enable(VOL, cueAt(2));
      const before = ctx.nodes.length;
      expect(timers.fireNext()).not.toBeNull();
      expect(ctx.nodes.length).toBeGreaterThan(before);
      expect(timers.pending.size).toBe(1);
      const fresh = ctx.nodes.slice(before);
      expect(fresh.some((n) => n.kind === 'osc' || n.kind === 'bufsrc')).toBe(true);
      for (const n of fresh) {
        for (const c of n.gain.calls) if (c.m !== 'cancel') expect(c.v).toBeLessThanOrEqual(0.16);
        if (n.kind === 'osc' || n.kind === 'bufsrc') expect(n.stops.length).toBe(1);
      }
    }
  });

  it('clears the timer on disable and on dispose', async () => {
    vi.useFakeTimers();
    const a = setupWith(() => 0.5);
    await a.audio.enable(VOL, cueAt(3));
    expect(a.timers.pending.size).toBe(1);
    a.audio.disable();
    expect(a.timers.pending.size).toBe(0);
    a.audio.update(cueAt(3));
    expect(a.timers.pending.size).toBe(0);
    await a.audio.enable(VOL, cueAt(3));
    expect(a.timers.pending.size).toBe(1);

    const b = setupWith(() => 0.5);
    await b.audio.enable(VOL, cueAt(3));
    b.audio.dispose();
    expect(b.timers.pending.size).toBe(0);
  });

  it('clears the timer when the tab is hidden and restarts once when visible', async () => {
    const { doc, audio, timers } = setupWith(() => 0.5);
    await audio.enable(VOL, cueAt(3));
    doc.hidden = true;
    doc.fire();
    expect(timers.pending.size).toBe(0);
    audio.update(cueAt(2));
    expect(timers.pending.size).toBe(0);
    doc.hidden = false;
    doc.fire();
    await Promise.resolve();
    await Promise.resolve();
    expect(timers.pending.size).toBe(1);
  });

  it('does not run for the won cue or practice, and resumes for an active cue', async () => {
    const { audio, timers } = setupWith(() => 0.5);
    await audio.enable(VOL, cueAt(3));
    expect(timers.pending.size).toBe(1);
    audio.update({ candles: 3, status: 'won', reducedScares: false });
    expect(timers.pending.size).toBe(0);
    audio.update({ ...cueAt(3), mode: 'practice' });
    expect(timers.pending.size).toBe(0);
    audio.update(cueAt(1));
    expect(timers.pending.size).toBe(1);
    audio.update({ candles: 0, status: 'lost', reducedScares: false });
    expect(timers.pending.size).toBe(0);
  });
});

describe('library mode (Practice room)', () => {
  const LIB = (reduced = false): AudioCue => ({ ...cueAt(3, reduced), mode: 'library' });

  it('has a breath above 0, and 0 under reduced scares', async () => {
    const a = setup();
    await a.audio.enable(VOL, LIB());
    expect(lastTarget(breathGain(a.ctx)) as number).toBeGreaterThan(0);
    const b = setup();
    await b.audio.enable(VOL, LIB(true));
    expect(lastTarget(breathGain(b.ctx))).toBe(0);
  });

  it('stays close to the 3-candle Challenge level', async () => {
    const lib = setup();
    const full = setup();
    await lib.audio.enable(VOL, LIB());
    await full.audio.enable(VOL, cueAt(3));
    expect(ambienceLevel(lib.ctx)).toBeLessThanOrEqual(ambienceLevel(full.ctx) + 0.05);
  });

  it('runs exactly one creak timer with intervals of at least 12 s', async () => {
    for (const r of [0, 0.999]) {
      const { audio, timers } = setupWith(() => r);
      await audio.enable(VOL, LIB());
      expect(timers.pending.size).toBe(1);
      const ms = [...timers.pending.values()][0]?.ms as number;
      expect(ms).toBeGreaterThanOrEqual(12000);
      audio.update(LIB());
      expect(timers.pending.size).toBe(1);
    }
  });

  it('title (practice mode) still has no breath and no timer', async () => {
    const { ctx, audio, timers } = setupWith(() => 0.5);
    await audio.enable(VOL, { ...cueAt(3), mode: 'practice' });
    expect(lastTarget(breathGain(ctx))).toBe(0);
    expect(timers.pending.size).toBe(0);
  });
});

describe('practice sounds', () => {
  const peaks = (ctx: FakeCtx, from = 0): number[] =>
    ctx.nodes
      .slice(from)
      .filter((n) => n.kind === 'gain')
      .flatMap((n) => n.gain.calls.filter((c) => c.m === 'set' || c.m === 'linear').map((c) => c.v));

  it('are no-ops before enable and after disable', async () => {
    const { ctx, audio } = setup();
    audio.practiceClick();
    audio.practiceCheck(false, true);
    expect(ctx.nodes.length).toBe(0);
    await audio.enable(VOL, CUE);
    audio.disable();
    const n = ctx.nodes.length;
    audio.practiceClick();
    audio.practiceCheck(true, false);
    expect(ctx.nodes.length).toBe(n);
  });

  it('are no-ops while the context is suspended', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    ctx.state = 'suspended';
    const n = ctx.nodes.length;
    audio.practiceClick();
    audio.practiceCheck(true, true);
    expect(ctx.nodes.length).toBe(n);
  });

  it('click is short, quiet and at most 0.05', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const n = ctx.nodes.length;
    audio.practiceClick();
    expect(ctx.nodes.length).toBeGreaterThan(n);
    for (const v of peaks(ctx, n)) expect(v).toBeLessThanOrEqual(0.05);
    for (const node of ctx.nodes.slice(n)) {
      for (const s of node.stops) expect(s as number).toBeLessThanOrEqual(0.12);
    }
  });

  it('click records identical automation in two fresh setups', async () => {
    const a = setup();
    const b = setup();
    await a.audio.enable(VOL, CUE);
    await b.audio.enable(VOL, { ...CUE, mode: 'library' });
    const na = a.ctx.nodes.length;
    const nb = b.ctx.nodes.length;
    a.audio.practiceClick();
    b.audio.practiceClick();
    expect(log({ ...b.ctx, nodes: b.ctx.nodes.slice(nb) } as FakeCtx)).toEqual(
      log({ ...a.ctx, nodes: a.ctx.nodes.slice(na) } as FakeCtx),
    );
  });

  it('clicks within 60 ms create nodes only once; a later click fades the earlier one', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    audio.practiceClick();
    const n = ctx.nodes.length;
    ctx.currentTime = 0.03;
    audio.practiceClick();
    expect(ctx.nodes.length).toBe(n);
    ctx.currentTime = 0.1;
    audio.practiceClick();
    expect(ctx.nodes.length).toBeGreaterThan(n);
    const first = ctx.nodes.slice(n - 4, n).filter((x) => x.kind === 'osc' || x.kind === 'bufsrc');
    expect(first.length).toBeGreaterThan(0);
    for (const s of first) expect(s.stops[s.stops.length - 1]).toBeCloseTo(0.12, 6);
  });

  it('check peaks are at most 0.08 (sigh at most 0.05) and within the master level', async () => {
    for (const reduced of [false, true]) {
      for (const lit of [true, false]) {
        const { ctx, audio } = setup();
        await audio.enable(VOL, { ...CUE, reducedScares: reduced });
        const n = ctx.nodes.length;
        audio.practiceCheck(false, lit);
        for (const v of peaks(ctx, n)) {
          expect(v).toBeLessThanOrEqual(0.08);
          expect(v).toBeLessThanOrEqual(VOL);
        }
      }
    }
    const a = setup();
    const b = setup();
    await a.audio.enable(VOL, CUE);
    await b.audio.enable(VOL, { ...CUE, reducedScares: true });
    const na = a.ctx.nodes.length;
    const nb = b.ctx.nodes.length;
    a.audio.practiceCheck(true, true);
    b.audio.practiceCheck(true, true);
    expect(Math.max(...peaks(b.ctx, nb))).toBeLessThanOrEqual(Math.max(...peaks(a.ctx, na)));
  });

  it('a second check stops the first one’s sources', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    audio.practiceCheck(true, true);
    const first = ctx.nodes.filter((x) => x.kind === 'osc' || x.kind === 'bufsrc').filter((x) => x.stops.length === 1 && x.starts.length === 1);
    expect(first.length).toBeGreaterThan(0);
    ctx.currentTime = 0.5;
    audio.practiceCheck(false, false);
    for (const s of first) {
      expect(s.stops.length).toBe(2);
      expect(s.stops[1]).toBeCloseTo(0.52, 6);
    }
  });

  it('a wrong check adds the sigh nodes and a right check does not', async () => {
    const wrong = setup();
    const right = setup();
    await wrong.audio.enable(VOL, CUE);
    await right.audio.enable(VOL, CUE);
    const nw = wrong.ctx.nodes.length;
    const nr = right.ctx.nodes.length;
    wrong.audio.practiceCheck(false, true);
    right.audio.practiceCheck(true, true);
    expect(wrong.ctx.nodes.length - nw).toBeGreaterThan(right.ctx.nodes.length - nr);
  });
});

describe('candle snuff ducking', () => {
  it('ducks the ambience bus, then returns it to its nominal level', async () => {
    const { ctx, audio } = setupWith(() => 0.5);
    await audio.enable(VOL, cueAt(2));
    audio.candleSpent(1, false);
    const bus = ctx.nodes.find((n) => n.kind === 'gain' && n.gain.calls.some((c) => c.m === 'cancel'));
    expect(bus).toBeDefined();
    const targets = (bus as FakeNode).gain.calls.filter((c) => c.m === 'target');
    expect(targets.length).toBe(2);
    const [down, up] = targets as [Call, Call];
    expect(down.v).toBeGreaterThan(0);
    expect(down.v).toBeLessThanOrEqual(up.v * 0.36);
    expect(up.v).toBeLessThanOrEqual(VOL);
    expect(up.t).toBeGreaterThan(down.t);
    expect(down.tc).toBeGreaterThanOrEqual(0.05);
    expect(up.tc).toBeGreaterThanOrEqual(0.05);
  });

  it('holds the hush longer when the last candle goes out', async () => {
    const a = setupWith(() => 0.5);
    const b = setupWith(() => 0.5);
    await a.audio.enable(VOL, cueAt(1));
    await b.audio.enable(VOL, cueAt(1));
    a.audio.candleSpent(2, false);
    b.audio.candleSpent(0, false);
    const ret = (ctx: FakeCtx): number => {
      const bus = ctx.nodes.find((n) => n.gain.calls.some((c) => c.m === 'cancel')) as FakeNode;
      const t = bus.gain.calls.filter((c) => c.m === 'target');
      return (t[1] as Call).t;
    };
    expect(ret(b.ctx)).toBeGreaterThan(ret(a.ctx));
  });
});

describe('thunder (loss cue)', () => {
  /** One-shot sources created after the ambience graph exists. */
  function cueNodes(ctx: FakeCtx, before: number): FakeNode[] {
    return ctx.nodes.slice(before).filter((n) => n.kind === 'osc' || n.kind === 'bufsrc');
  }

  it('is a no-op before enable, after disable and while suspended', async () => {
    vi.useFakeTimers();
    const { ctx, audio } = setup();
    audio.thunder();
    expect(ctx.nodes.length).toBe(0);
    await audio.enable(VOL, CUE);
    ctx.state = 'suspended';
    let n = ctx.nodes.length;
    audio.thunder();
    expect(ctx.nodes.length).toBe(n);
    ctx.state = 'running';
    audio.disable();
    n = ctx.nodes.length;
    audio.thunder();
    expect(ctx.nodes.length).toBe(n);
  });

  it('builds crack + crackle + looping roll + triangle body, all stopped by 3.2 s, with bounded gains and time constants', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    ctx.currentTime = 10;
    audio.thunder();
    const src = cueNodes(ctx, before);
    expect(src.length).toBe(4);
    const bufs = src.filter((s) => s.kind === 'bufsrc');
    expect(bufs.length).toBe(3);
    for (const s of bufs) expect(s.loop).toBe(true);
    const body = src.find((s) => s.kind === 'osc') as FakeNode;
    expect(body.type).toBe('triangle');
    for (const s of src) {
      expect(s.starts.length).toBe(1);
      expect(s.stops.length).toBe(1);
      expect((s.stops[0] ?? Infinity) - 10).toBeLessThanOrEqual(3.2);
    }
    // The roll (latest-ending noise source) lasts at least 2 s past the crack.
    const rollStop = Math.max(...bufs.map((s) => (s.stops[0] ?? 0) - 10));
    expect(rollStop).toBeGreaterThanOrEqual(2.8);
    const added = ctx.nodes.slice(before);
    let peak = 0;
    for (const n of added) {
      for (const c of [...n.gain.calls, ...n.frequency.calls]) {
        if (c.m === 'target') expect(c.tc ?? 0).toBeGreaterThanOrEqual(0.05);
      }
      if (n.kind !== 'gain') continue;
      for (const c of n.gain.calls) {
        if (c.m === 'cancel') continue;
        expect(c.v).toBeLessThanOrEqual(VOL);
        peak = Math.max(peak, c.v);
      }
    }
    // Largest single layer is the 0.2 crack; the summed layer peaks are documented as <= 0.4.
    expect(peak).toBeLessThanOrEqual(0.2);
    expect(peak).toBeGreaterThan(0.14);
  });

  it('a second call fades out the first call\'s sources', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    audio.thunder();
    const first = cueNodes(ctx, before);
    ctx.currentTime = 0.5;
    audio.thunder();
    for (const s of first) expect(s.stops.length).toBe(2);
  });

  it('stopCues stops a pending thunder', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    audio.thunder();
    const first = cueNodes(ctx, before);
    ctx.currentTime = 0.5;
    audio.stopCues();
    for (const s of first) expect(s.stops.length).toBe(2);
  });

  it('dispose after thunder leaves nothing running', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, CUE);
    const before = ctx.nodes.length;
    audio.thunder();
    const first = cueNodes(ctx, before);
    audio.dispose();
    for (const s of first) expect(s.stops.length).toBeGreaterThanOrEqual(2);
    const after = ctx.nodes.length;
    audio.thunder();
    expect(ctx.nodes.length).toBe(after);
  });
});

describe('lastFlameBreath (zero-candle swell)', () => {
  const targets = (n: FakeNode): Call[] => n.gain.calls.filter((c) => c.m === 'target');

  it('is a no-op before enable and after disable', async () => {
    const { ctx, audio } = setup();
    audio.lastFlameBreath(2.6);
    expect(ctx.nodes.length).toBe(0);
    await audio.enable(VOL, cueAt(0));
    audio.disable();
    const n = ctx.nodes.length;
    audio.lastFlameBreath(2.6);
    expect(ctx.nodes.length).toBe(n);
  });

  it('schedules breath targets of at most 0.09 with time constants of 0.05 or more', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, cueAt(0));
    const breath = breathGain(ctx);
    const stage = lastTarget(breath) as number;
    const before = targets(breath).length;
    ctx.currentTime = 10;
    audio.lastFlameBreath(2.6);
    const added = targets(breath).slice(before);
    expect(added).toHaveLength(2);
    expect(added[0]?.t).toBeCloseTo(12.6, 9);
    expect(added[1]?.t).toBeCloseTo(14.0, 9);
    for (const c of added) {
      expect(c.v).toBeGreaterThanOrEqual(0);
      expect(c.v).toBeLessThanOrEqual(0.09);
      expect(c.tc as number).toBeGreaterThanOrEqual(0.05);
    }
    // Swell up, then back to the stage level.
    expect(stage).toBeGreaterThanOrEqual(0);
    expect(added[0]?.v as number).toBeGreaterThan(added[1]?.v as number);
    expect(added[1]?.v).toBe(stage);
  });

  it('ignores a second call within the same sequence', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, cueAt(0));
    const breath = breathGain(ctx);
    ctx.currentTime = 1;
    audio.lastFlameBreath(2.6);
    const n = breath.gain.calls.length;
    ctx.currentTime = 2;
    audio.lastFlameBreath(2.6);
    expect(breath.gain.calls.length).toBe(n);
  });

  it('stopCues cancels the swell and settles at the stage level', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, cueAt(0));
    const breath = breathGain(ctx);
    const stage = lastTarget(breath) as number;
    ctx.currentTime = 1;
    audio.lastFlameBreath(2.6);
    const n = breath.gain.calls.length;
    ctx.currentTime = 2;
    audio.stopCues();
    const after = breath.gain.calls.slice(n);
    expect(after[0]?.m).toBe('cancel');
    expect(after[1]?.m).toBe('target');
    expect(after[1]?.v).toBe(stage);
    expect(after[1]?.tc as number).toBeGreaterThanOrEqual(0.05);
    // A new sequence may start again afterwards.
    audio.lastFlameBreath(2.6);
    expect(breath.gain.calls.length).toBeGreaterThan(n + 2);
  });

  it('does nothing under reduced scares', async () => {
    const { ctx, audio } = setup();
    await audio.enable(VOL, cueAt(0, true));
    const breath = breathGain(ctx);
    const n = breath.gain.calls.length;
    audio.lastFlameBreath(2.6);
    expect(breath.gain.calls.length).toBe(n);
  });
});

// ---- storm cues (task 21.3) ----
// Structural checks on the node graph only. Nobody has listened to these
// sounds; these tests cannot say whether they are recognisable or audible.

describe('storm cues', () => {
  const isSource = (n: FakeNode): boolean => n.kind === 'osc' || n.kind === 'bufsrc';

  /** Nodes created after `before`. */
  const added = (ctx: FakeCtx, before: number): FakeNode[] => ctx.nodes.slice(before);

  /** Follows first connections from a source until the master gain (nodes[0]). */
  function chainOf(ctx: FakeCtx, src: FakeNode): FakeNode[] {
    const master = ctx.nodes[0];
    const out: FakeNode[] = [src];
    let cur = src;
    for (let i = 0; i < 12; i++) {
      const next = cur.connections[0] as FakeNode | undefined;
      if (!next || next === master) break;
      out.push(next);
      cur = next;
    }
    return out;
  }

  /** The ambience bus: the gain node that feeds the makeup gain (which feeds master). */
  function busOf(ctx: FakeCtx): FakeNode {
    const master = ctx.nodes[0];
    const makeup = ctx.nodes.find((n) => n.kind === 'gain' && n.connections.includes(master) && n.gain.value === 2);
    const bus = ctx.nodes.find((n) => n.kind === 'gain' && makeup !== undefined && n.connections.includes(makeup));
    expect(bus).toBeDefined();
    expect((bus as FakeNode).gain.value).toBe(0.5);
    return bus as FakeNode;
  }

  const targetsOf = (n: FakeNode): Call[] => n.gain.calls.filter((c) => c.m === 'target');

  const peakOf = (n: FakeNode): number =>
    Math.max(0, ...n.gain.calls.filter((c) => c.m !== 'cancel').map((c) => c.v));

  async function ready(cue: AudioCue = CUE): Promise<{ ctx: FakeCtx; audio: GhostAudio }> {
    const { ctx, audio } = setup();
    await audio.enable(VOL, cue);
    return { ctx, audio };
  }

  it('thunder builds a bright, fast crack: highpass + high lowpass start, attack within 10 ms', async () => {
    const { ctx, audio } = await ready();
    const before = ctx.nodes.length;
    ctx.currentTime = 10;
    audio.thunder();
    const cracks = added(ctx, before)
      .filter((n) => n.kind === 'bufsrc')
      .map((s) => chainOf(ctx, s))
      .filter((c) => c.some((n) => n.type === 'highpass'));
    expect(cracks.length).toBeGreaterThanOrEqual(1);
    for (const chain of cracks) {
      const lp = chain.find((n) => n.type === 'lowpass') as FakeNode;
      expect(lp).toBeDefined();
      const first = lp.frequency.calls.find((c) => c.m === 'set') as Call;
      expect(first.v).toBeGreaterThanOrEqual(4000);
      const g = chain[chain.length - 1] as FakeNode;
      const set = g.gain.calls.find((c) => c.m === 'set') as Call;
      const ramp = g.gain.calls.find((c) => c.m === 'linear') as Call;
      expect(ramp.t - set.t).toBeLessThanOrEqual(0.01);
    }
  });

  it('thunder roll lasts at least 2 s, loops, has low-mid emphasis, and has a triangle body', async () => {
    const { ctx, audio } = await ready();
    const before = ctx.nodes.length;
    ctx.currentTime = 10;
    audio.thunder();
    const nodes = added(ctx, before);
    const sources = nodes.filter(isSource);
    const latestStop = Math.max(...sources.map((s) => (s.stops[0] ?? 0) - 10));
    expect(latestStop).toBeGreaterThanOrEqual(2.8);

    const rolls = nodes
      .filter((n) => n.kind === 'bufsrc')
      .map((s) => ({ src: s, chain: chainOf(ctx, s) }))
      .filter((r) => r.chain.some((n) => n.type === 'peaking'));
    expect(rolls.length).toBe(1);
    const roll = rolls[0] as { src: FakeNode; chain: FakeNode[] };
    expect(roll.src.loop).toBe(true);
    expect((roll.src.stops[0] ?? 0) - 10).toBeGreaterThanOrEqual(2.8);
    const peaking = roll.chain.find((n) => n.type === 'peaking') as FakeNode;
    expect(peaking.frequency.value).toBeGreaterThanOrEqual(100);
    expect(peaking.frequency.value).toBeLessThanOrEqual(500);
    const lp = roll.chain.find((n) => n.type === 'lowpass') as FakeNode;
    const lpEnd = lp.frequency.calls.filter((c) => c.m === 'target');
    expect(lpEnd.length).toBe(1);
    expect((lpEnd[0] as Call).v).toBeGreaterThanOrEqual(200);
    expect((lpEnd[0] as Call).v).toBeLessThanOrEqual(600);
    expect(nodes.some((n) => n.kind === 'osc' && n.type === 'triangle')).toBe(true);
  });

  it('keeps every storm gain at or below 0.2, the per-node peak sum at or below 0.6, and below the volume', async () => {
    const { ctx, audio } = await ready();
    const before = ctx.nodes.length;
    audio.thunder();
    const gains = added(ctx, before).filter((n) => n.kind === 'gain');
    let sum = 0;
    for (const g of gains) {
      const p = peakOf(g);
      expect(p).toBeLessThanOrEqual(0.2);
      expect(p).toBeLessThanOrEqual(VOL);
      sum += p;
    }
    // The sum of per-node peaks is an upper bound. The simultaneous level is
    // lower because the layer envelopes only partly overlap (the crack has
    // mostly decayed when the roll reaches its first swell).
    expect(sum).toBeLessThanOrEqual(0.6);
    for (const v of gainValues(ctx)) expect(v).toBeLessThanOrEqual(VOL);
  });

  it('ducks the ambience bus below nominal, then schedules it back to 0.5, with slow time constants', async () => {
    const { ctx, audio } = await ready();
    const bus = busOf(ctx);
    const before = ctx.nodes.length;
    ctx.currentTime = 10;
    audio.thunder();
    const t = targetsOf(bus);
    expect(t.length).toBe(2);
    const [down, up] = t as [Call, Call];
    expect(down.v).toBeLessThan(0.5);
    expect(down.v).toBeGreaterThan(0);
    expect(Math.abs(down.t - 10)).toBeLessThanOrEqual(0.2);
    expect(up.v).toBe(0.5);
    expect(up.t).toBeGreaterThan(down.t);
    expect(down.tc).toBeGreaterThanOrEqual(0.05);
    expect(up.tc).toBeGreaterThanOrEqual(0.05);
    for (const n of added(ctx, before)) {
      for (const c of [...n.gain.calls, ...n.frequency.calls]) {
        if (c.m === 'target') expect(c.tc ?? 0).toBeGreaterThanOrEqual(0.05);
      }
    }
  });

  it('does not overlap: thunder then rumble, rumble then thunder, thunder twice', async () => {
    for (const [first, second] of [
      ['thunder', 'distantRumble'],
      ['distantRumble', 'thunder'],
      ['thunder', 'thunder'],
    ] as const) {
      const { ctx, audio } = await ready();
      const before = ctx.nodes.length;
      audio[first]();
      const firstSources = added(ctx, before).filter(isSource);
      expect(firstSources.length).toBeGreaterThan(0);
      ctx.currentTime = 0.5;
      audio[second]();
      for (const s of firstSources) expect(s.stops.length).toBe(2);
    }
  });

  it('stopCues during thunder stops every storm source and schedules the bus back to 0.5', async () => {
    const { ctx, audio } = await ready();
    const bus = busOf(ctx);
    const before = ctx.nodes.length;
    audio.thunder();
    const sources = added(ctx, before).filter(isSource);
    ctx.currentTime = 0.5;
    audio.stopCues();
    for (const s of sources) expect(s.stops.length).toBe(2);
    const last = bus.gain.calls[bus.gain.calls.length - 1] as Call;
    expect(last).toMatchObject({ m: 'target', v: 0.5, t: 0.5 });
    expect(last.tc).toBeGreaterThanOrEqual(0.05);
    expect(bus.gain.calls.some((c) => c.m === 'cancel' && c.t === 0.5)).toBe(true);
  });

  it('stopCues after the duck has finished leaves the bus alone', async () => {
    const { ctx, audio } = await ready();
    const bus = busOf(ctx);
    audio.thunder();
    const n = bus.gain.calls.length;
    ctx.currentTime = 60;
    audio.stopCues();
    expect(bus.gain.calls.length).toBe(n);
  });

  it('distantRumble has no crack, ends within 2.5 s, peaks at 0.09 or less, and ducks less than thunder', async () => {
    const { ctx, audio } = await ready();
    const bus = busOf(ctx);
    const before = ctx.nodes.length;
    ctx.currentTime = 10;
    audio.distantRumble();
    const nodes = added(ctx, before);
    expect(nodes.length).toBeGreaterThan(0);
    expect(nodes.some((n) => n.type === 'highpass')).toBe(false);
    for (const s of nodes.filter(isSource)) expect((s.stops[0] ?? Infinity) - 10).toBeLessThanOrEqual(2.5);
    for (const g of nodes.filter((n) => n.kind === 'gain')) expect(peakOf(g)).toBeLessThanOrEqual(0.09);
    const down = targetsOf(bus)[0] as Call;
    expect(down.v).toBeLessThan(0.5);
    expect(down.v).toBeGreaterThan(0.5 * 0.3);

    const full = await ready();
    full.audio.thunder();
    const fullDown = targetsOf(busOf(full.ctx))[0] as Call;
    expect(down.v).toBeGreaterThan(fullDown.v);
  });

  it('distantRumble is a no-op under Reduced scares, before enable and after disable', async () => {
    vi.useFakeTimers();
    const pre = setup();
    pre.audio.distantRumble();
    expect(pre.ctx.nodes.length).toBe(0);

    const reduced = await ready(cueAt(0, true));
    let n = reduced.ctx.nodes.length;
    reduced.audio.distantRumble();
    expect(reduced.ctx.nodes.length).toBe(n);

    const off = await ready();
    off.audio.disable();
    n = off.ctx.nodes.length;
    off.audio.distantRumble();
    expect(off.ctx.nodes.length).toBe(n);
  });

  it('previewThunder returns false before enable, after disable, and while suspended', async () => {
    vi.useFakeTimers();
    const pre = setup();
    expect(pre.audio.previewThunder()).toBe(false);
    expect(pre.ctx.nodes.length).toBe(0);

    const sus = await ready();
    sus.ctx.state = 'suspended';
    const n = sus.ctx.nodes.length;
    expect(sus.audio.previewThunder()).toBe(false);
    expect(sus.ctx.nodes.length).toBe(n);

    const off = await ready();
    off.audio.disable();
    expect(off.audio.previewThunder()).toBe(false);
  });

  it('previewThunder returns true and builds the same node structure as thunder()', async () => {
    const a = await ready();
    const b = await ready();
    const na = a.ctx.nodes.length;
    const nb = b.ctx.nodes.length;
    a.audio.thunder();
    expect(b.audio.previewThunder()).toBe(true);
    const kinds = (ctx: FakeCtx, from: number): string[] =>
      ctx.nodes.slice(from).map((x) => `${x.kind}:${x.type}:${x.loop}`);
    expect(kinds(b.ctx, nb)).toEqual(kinds(a.ctx, na));
    expect(b.ctx.nodes.length - nb).toBeGreaterThan(0);
  });
});
