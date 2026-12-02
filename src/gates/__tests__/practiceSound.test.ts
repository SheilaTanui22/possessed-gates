// STATIC checks on controller.ts text (source shape, not runtime behavior):
// practice sounds are output-independent on input changes and tied to a real Check.
import { describe, expect, it } from 'vitest';
// The project has no @types/node, so the type checker may not resolve this import.
// @ts-ignore
import { readFileSync } from 'node:fs';

function controllerSource(): string {
  // @ts-ignore import.meta may not type-check without node types
  const text: string = readFileSync(new URL('../controller.ts', import.meta.url), 'utf8');
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function bodyOf(src: string, name: string): string {
  const head = new RegExp(`function ${name}\\([^)]*\\)[^{]*?:\\s*void\\s*\\{`).exec(src);
  expect(head, `function ${name} found`).not.toBeNull();
  const start = (head?.index ?? 0) + (head?.[0].length ?? 0);
  let depth = 1;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return src.slice(start, i);
  }
  throw new Error('unbalanced braces');
}

describe('STATIC: practice sound wiring in controller.ts', () => {
  const body = bodyOf(controllerSource(), 'sendPractice');

  it('practiceCheck is called once, only in the practice-check case, guarded by practiceResult', () => {
    expect(body.match(/practiceCheck\(/g)?.length).toBe(1);
    const m = /case 'practice-check':\s*\{([\s\S]*?)\n    \}/.exec(body);
    expect(m).not.toBeNull();
    const branch = m?.[1] ?? '';
    expect(branch).toMatch(/const result = practiceResult\(practice\);/);
    expect(branch).toMatch(/if \(result\) audio\?\.practiceCheck\(result\.correct, result\.output === 1\);/);
  });

  it('practiceClick takes no arguments and is only used in the practice-toggle case', () => {
    const calls = body.match(/practiceClick\([^)]*\)/g) ?? [];
    expect(calls).toEqual(['practiceClick()']);
    const m = /case 'practice-toggle':\s*\{([\s\S]*?)\n    \}/.exec(body);
    expect(m?.[1] ?? '').toContain('practiceClick()');
  });
});
