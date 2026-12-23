/**
 * `gen:ipa` writes into the vocabulary decks, so a flag it does not know must stop it before the
 * first file. The runs below have no `espeak-ng` on their PATH: were a run to get as far as the
 * decks, it would fail there and still change nothing.
 */
import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';

const run = (...args: string[]) => {
  const result = Bun.spawnSync([process.execPath, 'scripts/gen-ipa.ts', ...args], {
    cwd: join(import.meta.dir, '..'),
    env: { ...process.env, PATH: '/nonexistent' },
  });
  return {
    code: result.exitCode,
    out: result.stdout.toString(),
    err: result.stderr.toString(),
  };
};

describe('gen:ipa arguments', () => {
  test('--help prints the usage and stops', () => {
    const { code, out } = run('--help');
    expect(code).toBe(0);
    expect(out).toContain('Usage:');
    expect(out).toContain('--force');
    expect(out).not.toMatch(/filled \d/);
  });

  test('an unknown flag, a stray word or --only without a deck stops with an error', () => {
    for (const args of [['--chek'], ['essen-trinken'], ['--only'], ['--only', '--check']]) {
      const { code, out, err } = run(...args);
      expect(code).toBe(1);
      expect(err).toContain('gen:ipa:');
      expect(out).toBe('');
    }
  });
});
