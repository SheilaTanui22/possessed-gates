// src/gates/__tests__/soundStatus.test.ts
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SOUND_STATUS_TEXT, soundStatusText } from '../audio.js';
import type { SoundStatus } from '../audio.js';
import { MSG } from '../content.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import type { CampaignProgress } from '../progress.js';
import { buildSoundBody, buildTitleHtml } from '../view.js';

const STATUSES: SoundStatus[] = ['off', 'starting', 'playing', 'paused-hidden', 'failed'];

function progress(over: Partial<CampaignProgress> = {}): CampaignProgress {
  return { ...DEFAULT_PROGRESS, seenGates: [], ...over };
}

describe('soundStatusText', () => {
  it('maps each status to its line', () => {
    expect(soundStatusText('off', false)).toBe('Sound: Off');
    expect(soundStatusText('starting', true)).toBe(SOUND_STATUS_TEXT.starting);
    expect(soundStatusText('playing', true)).toBe('Sound is on');
    expect(soundStatusText('paused-hidden', true)).toBe(SOUND_STATUS_TEXT.pausedHidden);
    expect(soundStatusText('failed', true)).toContain('Retry sound');
  });

  it('shows a pending message, not "Sound is on", when the preference is On but nothing plays', () => {
    const t = soundStatusText('off', true);
    expect(t).toBe(SOUND_STATUS_TEXT.pendingGesture);
    expect(t).not.toContain('Sound is on');
  });
});

describe('muted default', () => {
  it('title and Sound dialog default to off with no claim of playback', () => {
    const title = buildTitleHtml({ progress: progress() });
    expect(title).toContain('data-status="off"');
    expect(title).toContain('Sound: Off');
    expect(title).not.toContain('Sound is on');
    const body = buildSoundBody(progress());
    expect(body).toContain('data-status="off"');
    expect(body).not.toContain('Sound is on');
    expect(body).toContain(MSG.soundNote);
  });
});

describe('Sound dialog actions', () => {
  it('always offers Test sound, and Retry sound only when failed', () => {
    for (const s of STATUSES) {
      const body = buildSoundBody(progress({ soundOn: true }), s);
      expect(body).toContain('data-act="test-sound"');
      expect(body).toContain('>Test sound</button>');
      expect(body.includes('data-act="retry-sound"')).toBe(s === 'failed');
    }
  });

  it('failure shows Retry sound and no "Sound is on" claim', () => {
    const body = buildSoundBody(progress({ soundOn: true }), 'failed');
    expect(body).toContain('>Retry sound</button>');
    expect(body).toContain('data-status="failed"');
    expect(body).not.toContain('Sound is on');
  });

  it('suspended or hidden states do not claim playback', () => {
    for (const s of ['starting', 'paused-hidden', 'off'] as const) {
      expect(buildSoundBody(progress({ soundOn: true }), s)).not.toContain('Sound is on');
    }
  });

  it('shows the Test sound result message only when a result exists', () => {
    expect(buildSoundBody(progress(), 'playing', null)).not.toContain('data-sound-test');
    expect(buildSoundBody(progress(), 'playing', 'ok')).toContain(MSG.soundTestOk);
    expect(buildSoundBody(progress(), 'playing', 'silent')).toContain(MSG.soundTestSilent);
  });

  it('a hidden tab leaves the saved preference visible in the toggle', () => {
    const body = buildSoundBody(progress({ soundOn: true }), 'paused-hidden');
    expect(body).toContain('aria-pressed="true"');
    expect(body).toContain('>Sound: On</button>');
    expect(body).toContain(SOUND_STATUS_TEXT.pausedHidden);
  });
});

describe('title toggle reads the same status', () => {
  it('shows the status line for every status', () => {
    for (const s of STATUSES) {
      const html = buildTitleHtml({ progress: progress({ soundOn: true }), soundStatus: s });
      expect(html).toContain(`data-status="${s}"`);
      expect(html).toContain(soundStatusText(s, true));
    }
  });
});

describe('Property 16: Sound status never claims playback without a running context', () => {
  // **Validates: Requirements 15.1, 15.3, 15.6, 15.9, 15.14, 15.15, 15.16**
  const statusArb = fc.constantFrom(...STATUSES);

  it('"Sound is on" appears only for status playing', () => {
    fc.assert(
      fc.property(statusArb, fc.boolean(), (status, pref) => {
        const text = soundStatusText(status, pref);
        expect(text.includes('Sound is on')).toBe(status === 'playing');
        const body = buildSoundBody(progress({ soundOn: pref }), status);
        expect(body.includes('Sound is on')).toBe(status === 'playing');
        const title = buildTitleHtml({ progress: progress({ soundOn: pref }), soundStatus: status });
        expect(title.includes('Sound is on')).toBe(status === 'playing');
      }),
    );
  });

  it('Retry sound is offered exactly when failed', () => {
    fc.assert(
      fc.property(statusArb, fc.boolean(), (status, pref) => {
        const body = buildSoundBody(progress({ soundOn: pref }), status);
        expect(body.includes('data-act="retry-sound"')).toBe(status === 'failed');
      }),
    );
  });
});
