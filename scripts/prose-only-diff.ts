/**
 * Proves that a language edit changed explanations and nothing else (docs/team.md).
 *
 *   bun scripts/prose-only-diff.ts [base] [--allow <key,key>]     base defaults to main
 *
 * Compares every changed file under content/ with its version at `base`. In YAML, everything
 * outside the prose keys must be equal: ids, prompts, answers, focus, revision, German text. In
 * MDX, everything outside the <En>, <Ru>, <Uk> and <De> halves must be equal. Exits 1 and names
 * what moved. `--allow` adds keys a wave was cleared to edit, such as `ru` for glosses.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import YAML from 'yaml';

const PROSE_KEYS = new Set(['explain', 'note', 'goal', 'checklist', 'intro']);

const args = process.argv.slice(2);
const allowAt = args.indexOf('--allow');
const prose = new Set([...PROSE_KEYS, ...(allowAt >= 0 ? args[allowAt + 1]!.split(',') : [])]);
const positional = allowAt < 0 ? args : args.filter((_, i) => i !== allowAt && i !== allowAt + 1);
const base = positional[0] ?? 'main';
const git = (...rest: string[]) =>
  execFileSync('git', rest, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** Every value outside the prose keys, as `path = value` lines. */
function facts(node: unknown, path: string, out: string[]): string[] {
  if (Array.isArray(node)) {
    node.forEach((child, i) => {
      const name =
        (child as { id?: string; de?: string } | null)?.id ?? (child as { de?: string })?.de;
      facts(child, `${path}[${typeof name === 'string' ? name : i}]`, out);
    });
  } else if (node && typeof node === 'object') {
    for (const [key, child] of Object.entries(node))
      if (!prose.has(key)) facts(child, path ? `${path}.${key}` : key, out);
  } else out.push(`${path} = ${JSON.stringify(node)}`);
  return out;
}

const outsideHalves = (text: string): string[] =>
  text.replace(/<(En|Ru|Uk|De)>[\s\S]*?<\/\1>/g, '<$1/>').split('\n');

const changed = git('diff', '--name-status', '--no-renames', base, '--', 'content')
  .split('\n')
  .filter(Boolean)
  .map((line) => line.split('\t') as [string, string]);
let problems = 0;
for (const [status, file] of changed) {
  if (status !== 'M') {
    console.log(`${file}: ${status === 'A' ? 'added' : 'deleted'}`);
    problems += 1;
    continue;
  }
  const before = git('show', `${base}:${file}`);
  const after = readFileSync(file, 'utf8');
  const read = (text: string) =>
    file.endsWith('.yaml') ? facts(YAML.parse(text), '', []) : outsideHalves(text);
  const [old, now] = [read(before), read(after)];
  const [oldSet, nowSet] = [new Set(old), new Set(now)];
  const moved = [
    ...old.filter((line) => !nowSet.has(line)).map((line) => `  - ${line}`),
    ...now.filter((line) => !oldSet.has(line)).map((line) => `  + ${line}`),
  ];
  if (!moved.length && old.length !== now.length)
    moved.push('  a repeated line was added or removed');
  if (!moved.length) continue;
  problems += 1;
  console.log(`${file}\n${moved.map((line) => line.slice(0, 220)).join('\n')}`);
}
console.log(
  `Against ${base}: ${changed.length} content files changed; ${problems} changed something besides explanations.`,
);
process.exit(problems ? 1 : 0);
