// src/gates/__tests__/thunderPreview.test.ts
// Task 21.3: the Sound dialog thunder preview and where the controller triggers storm audio.
// Rendering uses the pure view builder. Checks labelled STATIC read controller.ts as text,
// because the controller has no fake-document harness. They check structure only, not sound.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';
import { MSG } from '../content.js';
import { DEFAULT_PROGRESS } from '../progress.js';
import { buildSoundBody } from '../view.js';

const ctl: string = (readFileSync(new URL('../controller.ts', import.meta.url), 'utf8') as string)
  .replace(/\r\n/g, '\n')
  .replace(/\/\/.*$/gm, '');

function fnBody(name: string): string {
  const start = ctl.indexOf(`function ${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const next = ctl.indexOf('\nfunction ', start + 1);
  return ctl.slice(start, next < 0 ? undefined : next);
}

describe('Sound dialog: Preview thunder', () => {
  it('renders the Preview thunder button after Test sound', () => {
    const html = buildSoundBody(DEFAULT_PROGRESS);
    const test = html.indexOf('id="pg-sound-test"');
    const thunder = html.indexOf('id="pg-sound-thunder"');
    expect(test).toBeGreaterThanOrEqual(0);
    expect(thunder).toBeGreaterThan(test);
    expect(html).toContain('data-act="preview-thunder"');
    expect(html).toContain(`>${MSG.previewThunder}</button>`);
  });

  it('renders the exact message for each preview result, and none for null', () => {
    const cases = [
      ['played', MSG.thunderPlayed],
      ['off', MSG.thunderOff],
      ['reduced', MSG.thunderReduced],
      ['failed', MSG.thunderFailed],
    ] as const;
    for (const [result, msg] of cases) {
      const html = buildSoundBody(DEFAULT_PROGRESS, 'off', null, result);
      expect(html).toContain('data-thunder-preview');
      expect(html).toContain(`>${msg}</p>`);
    }
    expect(buildSoundBody(DEFAULT_PROGRESS, 'off', null, null)).not.toContain('data-thunder-preview');
    expect(buildSoundBody(DEFAULT_PROGRESS)).not.toContain('data-thunder-preview');
  });

  it('the four messages are distinct', () => {
    const set = new Set([MSG.thunderPlayed, MSG.thunderOff, MSG.thunderReduced, MSG.thunderFailed]);
    expect(set.size).toBe(4);
  });
});

describe('controller storm audio triggers', () => {
  it('STATIC: exactly one audio?.thunder() call site', () => {
    expect(ctl.match(/audio\?\.thunder\(\)/g)?.length).toBe(1);
  });

  it('STATIC: startLastFlameEffects calls distantRumble() after the Reduced scares early return', () => {
    const body = fnBody('startLastFlameEffects');
    const guard = body.indexOf('if (progress.reducedScares) return;');
    const rumble = body.indexOf('distantRumble(');
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(rumble).toBeGreaterThan(guard);
    expect(ctl.match(/distantRumble\(/g)?.length).toBe(1);
  });

  it('STATIC: the preview handler only touches audio and the dialog, never the round or saved progress', () => {
    const body = fnBody('previewThunder');
    expect(body).toContain('previewThunder()');
    expect(body).toContain('progress.reducedScares');
    expect(body).toContain('progress.soundOn');
    for (const bad of [
      'reduce(',
      'apply(',
      'startLevel',
      'save()',
      'renderContent',
      'game =',
      'practice =',
      'progress =',
      'audio?.thunder()',
    ]) {
      expect(body, bad).not.toContain(bad);
    }
  });

  it('STATIC: render, menu and dialog helpers never play storm audio', () => {
    // Matches audio calls only. openDialog legitimately resets the preview message state.
    const audioCall = /\.(thunder|distantRumble|previewThunder)\(|lossThunder/;
    for (const fn of ['rerenderUi', 'renderContent', 'openMenu', 'closeMenu', 'openDialog']) {
      expect(fnBody(fn), fn).not.toMatch(audioCall);
    }
  });
});
