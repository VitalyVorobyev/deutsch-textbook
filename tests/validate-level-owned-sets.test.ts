/**
 * The validator checks the items of a level-owned set (checkpoint, placement, exam practice) like
 * any other set's. The rule lives in `scripts/validate.ts`, which is a script and cannot be
 * imported, so this runs it over a copy of the corpus with one broken item per role.
 */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import YAML from 'yaml';

const REPO = resolve(import.meta.dir, '..');
let root = '';

/** Everything linked to the repository except the exercise sets, which are a real copy. */
beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'da-validate-'));
  const link = (from: string, to: string, except: string) => {
    for (const name of readdirSync(from))
      if (name !== except) symlinkSync(join(from, name), join(to, name));
  };
  link(REPO, root, 'content');
  mkdirSync(join(root, 'content'));
  link(join(REPO, 'content'), join(root, 'content'), 'exercises');
  cpSync(join(REPO, 'content/exercises'), join(root, 'content/exercises'), { recursive: true });
});

afterAll(() => rmSync(root, { recursive: true, force: true }));

test('a broken item in a level-owned set of each role fails validation', () => {
  const planted = new Map<string, string>();
  for (const level of readdirSync(join(root, 'content/exercises'))) {
    for (const name of readdirSync(join(root, 'content/exercises', level))) {
      const file = join(root, 'content/exercises', level, name);
      const set = YAML.parse(readFileSync(file, 'utf8')) as {
        role?: string;
        items: Array<{ id: string; type: string; correct?: number }>;
      };
      if (!['checkpoint', 'placement', 'exam-practice'].includes(set.role ?? '')) continue;
      if (planted.has(set.role!)) continue;
      const item = set.items.find((candidate) => candidate.type === 'mc');
      if (!item) continue;
      item.correct = 99;
      writeFileSync(file, YAML.stringify(set));
      planted.set(set.role!, `content/exercises/${level}/${name} → item "${item.id}"`);
    }
  }
  expect([...planted.keys()].sort()).toEqual(['checkpoint', 'exam-practice', 'placement']);

  const run = Bun.spawnSync(['bun', join(REPO, 'scripts/validate.ts')], {
    env: { ...process.env, DEUTSCH_ATLAS_ROOT: root },
  });
  const output = run.stdout.toString() + run.stderr.toString();
  for (const where of planted.values())
    expect(output).toContain(`${where}: correct index 99 out of range`);
  expect(run.exitCode).toBe(1);
}, 60_000);
