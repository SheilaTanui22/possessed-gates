// src/gates/__tests__/audioScreens.test.ts
// Task 14.4: creak scheduler cleanup when the screen changes (room <-> title/practice),
// with injected fake timers. Written, not run. Cases already in audio.test.ts
// (single timer across repeated enables, disable, dispose clearing, practice stops it)
// are not repeated; this file adds the screen-change sequence and the "nothing fires
// after dispose" check.
import { describe, expect, it } from 'vitest';
import { GhostAudio } from '../audio.js';
import type { AudioCue } from '../audio.js';

class FakeParam {
  value = 0;
  setValueAtTime(): this {
    return this;
  }
  setTargetAtTime(): this {
    return this;
  }
  linearRampToValueAtTime(): this {
    return this;
  }
  exponentialRampToValueAtTime(): this {
    return this;
  }
  cancelScheduledValues(): this {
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
  connect(n: unknown): unknown {
    return n;
  }
  disconnect(): void {}
  start(): void {}
  stop(): void {}
}

class FakeCtx {
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode();
  created = 0;
  private make(): FakeNode {
    this.created++;
    return new FakeNode();
  }
  createGain(): FakeNode {
    return this.make();
  }
  createOscillator(): FakeNode {
    return this.make();
  }
  createBiquadFilter(): FakeNode {
    return this.make();
  }
  createBufferSource(): FakeNode {
    return this.make();
  }
  createBuffer(_c: number, len: number): { getChannelData(c: number): Float32Array } {
    return { getChannelData: () => new Float32Array(len) };
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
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
}

function setup(): {
  ctx: FakeCtx;
  audio: GhostAudio;
  pending: Map<number, () => void>;
  everSet: () => number;
} {
  const ctx = new FakeCtx();
  const pending = new Map<number, () => void>();
  let id = 0;
  const audio = new GhostAudio({
    createContext: () => ctx as unknown as AudioContext,
    doc: new FakeDoc(),
    setTimeout: (fn: () => void) => {
      id++;
      pending.set(id, fn);
      return id;
    },
    clearTimeout: (h: unknown) => {
      pending.delete(h as number);
    },
    random: () => 0.5,
  });
  return { ctx, audio, pending, everSet: () => id };
}

const ROOM: AudioCue = { candles: 3, status: 'active', reducedScares: false };
const PRACTICE: AudioCue = { candles: 3, status: 'active', reducedScares: false, mode: 'practice' };
const VOL = 0.5;

describe('creak scheduler across screen changes', () => {
  it('room 1 timer, title/practice 0, back to room 1; repeated updates never exceed 1', async () => {
    const { audio, pending } = setup();
    await audio.enable(VOL, ROOM);
    expect(pending.size).toBe(1);

    audio.update(PRACTICE);
    expect(pending.size).toBe(0);
    for (let i = 0; i < 10; i++) audio.update(PRACTICE);
    expect(pending.size).toBe(0);

    audio.update(ROOM);
    expect(pending.size).toBe(1);
    for (let i = 0; i < 10; i++) {
      audio.update({ ...ROOM, candles: i % 4 });
      expect(pending.size).toBeLessThanOrEqual(1);
    }
    expect(pending.size).toBe(1);

    // Several round trips keep the invariant.
    for (let i = 0; i < 5; i++) {
      audio.update(PRACTICE);
      expect(pending.size).toBe(0);
      audio.update(ROOM);
      expect(pending.size).toBe(1);
    }
  });

  it('library runs exactly one timer; room <-> library <-> title keep at most 1; title is 0', async () => {
    const { audio, pending } = setup();
    const LIBRARY: AudioCue = { ...PRACTICE, mode: 'library' };
    await audio.enable(VOL, LIBRARY);
    expect(pending.size).toBe(1);
    audio.update(ROOM);
    expect(pending.size).toBe(1);
    audio.update(LIBRARY);
    expect(pending.size).toBe(1);
    audio.update(PRACTICE);
    expect(pending.size).toBe(0);
    audio.update(LIBRARY);
    expect(pending.size).toBe(1);
    audio.update(PRACTICE);
    audio.update(ROOM);
    expect(pending.size).toBe(1);
  });

  it('a timer that fires in the room schedules exactly one next timer', async () => {
    const { audio, pending } = setup();
    await audio.enable(VOL, ROOM);
    const [first] = [...pending.entries()];
    expect(first).toBeDefined();
    pending.delete((first as [number, () => void])[0]);
    (first as [number, () => void])[1]();
    expect(pending.size).toBe(1);
  });

  it('enabling directly on a title/practice cue starts no timer', async () => {
    const { audio, pending } = setup();
    await audio.enable(VOL, PRACTICE);
    expect(pending.size).toBe(0);
    audio.update(ROOM);
    expect(pending.size).toBe(1);
  });

  it('disable leaves zero timers; dispose leaves zero and nothing fires or creates nodes afterwards', async () => {
    const a = setup();
    await a.audio.enable(VOL, ROOM);
    a.audio.disable();
    expect(a.pending.size).toBe(0);

    const b = setup();
    await b.audio.enable(VOL, ROOM);
    const stale = [...b.pending.values()];
    expect(stale.length).toBe(1);
    const nodesBefore = b.ctx.created;
    const setsBefore = b.everSet();
    b.audio.dispose();
    expect(b.pending.size).toBe(0);
    // Even if a callback that was already queued runs late, it must do nothing.
    for (const fn of stale) fn();
    expect(b.pending.size).toBe(0);
    expect(b.ctx.created).toBe(nodesBefore);
    expect(b.everSet()).toBe(setsBefore);
    b.audio.update(ROOM);
    expect(b.pending.size).toBe(0);
  });
});
