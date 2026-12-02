// Static CSS text checks for dialog centring and More-menu alignment (task 22.1). Written, not run.
import { describe, it, expect } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';

const css: string = (readFileSync(new URL('../../gates.css', import.meta.url), 'utf8') as string).replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

function rule(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`).exec(css);
  expect(m, `rule for ${selector}`).not.toBeNull();
  return m![1] ?? '';
}

describe('dialog centring CSS', () => {
  const body = rule('.pg-dialog,\n.pg-dialog[open]');

  it('centres explicitly against the global margin reset', () => {
    expect(body).toMatch(/position:\s*fixed/);
    expect(body).toMatch(/inset:\s*0\b/);
    expect(body).toMatch(/margin:\s*auto/);
  });

  it('bounds height with min(...) and scrolls long content', () => {
    expect(body).toMatch(/max-height:\s*min\(/);
    expect(body).toMatch(/overflow-y:\s*auto/);
  });
});

describe('More menu CSS', () => {
  it('keeps item labels on one line with a leading mark column', () => {
    const item = rule('.pg-menu-item');
    expect(item).toMatch(/white-space:\s*nowrap/);
    expect(item).toMatch(/padding:[^;]*2rem/);
  });

  it('positions the check mark absolutely in that column', () => {
    expect(rule('.pg-menu-check')).toMatch(/position:\s*absolute/);
  });
});
