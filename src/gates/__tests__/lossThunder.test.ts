// src/gates/__tests__/lossThunder.test.ts
// STATIC checks of controller.ts source text (not behaviour): the thunder call
// site and the cue-stopping calls on screen changes.
import { describe, expect, it } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';

const ctl: string = readFileSync(new URL('../controller.ts', import.meta.url), 'utf8');

function body(name: string): string {
  const start = ctl.indexOf(`function ${name}(`);
  expect(start).toBeGreaterThanOrEqual(0);
  const next = ctl.indexOf('\nfunction ', start + 1);
  return ctl.slice(start, next < 0 ? undefined : next);
}

describe('STATIC: controller.ts loss thunder wiring', () => {
  it('calls audio?.thunder() exactly once, guarded by lossThunder, inside apply()', () => {
    expect(ctl.split('audio?.thunder()').length - 1).toBe(1);
    expect(body('apply')).toMatch(
      /if \(lossThunder\(prev, next, progress\.reducedScares\)\) audio\?\.thunder\(\)/,
    );
  });

  it('calls audio?.stopCues() in goTitle, startLevel, openPractice and leavePractice', () => {
    for (const fn of ['goTitle', 'startLevel', 'openPractice', 'leavePractice']) {
      expect(body(fn)).toContain('audio?.stopCues()');
    }
  });
});
