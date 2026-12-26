/**
 * Every check a push needs, with the exit code each one really gave.
 *
 *   bun run gates          # the checks this branch needs
 *   bun run gates --all    # every check there is
 *
 * validate, check, lint, fmt:check and the tests always run. The diff against the merge base with
 * origin/main, uncommitted and untracked files included, decides about the rest: the site build and
 * its page weights, Tonwerk's UI, Tonwerk's engine. Never more than three processes at once,
 * because other sessions share the machine.
 *
 * Exits 1 when any check failed or could not run: a check that did not run proves nothing.
 */
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const LIMIT = 3;
const TAIL_LINES = 40;
const ENGINE = join('apps', 'tonwerk', 'engine');

export interface Check {
  name: string;
  command: string[];
  cwd?: string;
  env?: Record<string, string>;
  /** Starts only after this check has ended, whatever its result: the two write the same files. */
  after?: string;
  /** Runs only when this check has passed: it reads what that one wrote. */
  needs?: string;
  /** Why the check cannot run here. */
  unavailable?: string;
}

export interface CheckResult {
  name: string;
  status: 'passed' | 'failed' | 'not run';
  exitCode?: number;
  seconds?: number;
  log?: string;
  reason?: string;
}

/** The files `bun test tests/` collects: Bun's own naming rule, applied to the paths under tests/. */
export const isTestFile = (path: string): boolean =>
  /^tests\/.*[._](test|spec)\.[cm]?[jt]sx?$/.test(path);

// What the built site is made of. Markdown is documentation in every one of these directories
// (pages are .mdx), and the two ledgers are read by the editorial tools alone.
const SITE =
  /^(?:(?:src|packages|content|public)\/|data\/(?!review-ledger\.yaml|redaktion-queue\.yaml)|(?:astro\.config\.mjs|tsconfig\.json|bun\.lock|scripts\/page-weight\.ts)$)/;
// Tonwerk's UI imports the scene schema from packages/schema.
const TONWERK_UI = /^(?:apps\/tonwerk\/ui\/|packages\/schema\/|bun\.lock$)/;
const TONWERK_ENGINE = /^apps\/tonwerk\/engine\//;
// What the engine's corpus tests read outside the engine: they convert every published recording and
// reading, count them, and compare the generated scene schema byte for byte.
const ENGINE_CORPUS =
  /^(?:tests\/corpus-counts\.json$|content\/(?:reading|listening|exercises)\/|data\/(?:audio-provenance\/|listening-)|packages\/schema\/)/;

export interface Workspace {
  root: string;
  testFiles: readonly string[];
  /** The engine's Python interpreter, or undefined when this machine has none. */
  python: string | undefined;
}

export function planChecks(changed: readonly string[], all: boolean, workspace: Workspace) {
  const { root, testFiles, python } = workspace;
  if (!testFiles.length) throw new Error('No test files found under tests/.');
  const touches = (pattern: RegExp) =>
    all || changed.some((path) => pattern.test(path) && !path.endsWith('.md'));
  const script = (name: string): Check => ({ name, command: ['bun', 'run', name] });

  const checks: Check[] = [script('check')];
  // The leading ./ makes Bun read each argument as a path, not as a filter over all names.
  for (const part of [0, 1]) {
    const files = testFiles.filter((_, i) => i % 2 === part);
    if (files.length)
      checks.push({
        name: `test:${part + 1}`,
        command: ['bun', 'test', ...files.map((file) => `./${file}`)],
      });
  }
  checks.push(script('validate'), script('lint'), script('fmt:check'));
  if (touches(SITE)) {
    // Both generate .astro/.
    checks.push({ ...script('build'), after: 'check' });
    checks.push({
      name: 'page-weight',
      command: ['bun', 'scripts/page-weight.ts'],
      needs: 'build',
    });
  }
  if (touches(TONWERK_UI)) checks.push(script('tonwerk:check'), script('tonwerk:test'));

  const cwd = join(root, ENGINE);
  // The environment holds an editable install of the main checkout. PYTHONPATH and MYPYPATH put this
  // worktree's sources before it.
  const env = { PYTHONPATH: join(cwd, 'src'), MYPYPATH: join(cwd, 'src') };
  const engine = (name: string, ...args: string[]): Check => ({
    name: `engine:${name}`,
    command: [python ?? 'python', '-m', ...args],
    cwd,
    env,
    ...(python
      ? {}
      : { unavailable: `no Python environment at ${ENGINE}/.venv in the main checkout` }),
  });
  if (touches(TONWERK_ENGINE))
    checks.push(
      engine('ruff', 'ruff', 'check', '.'),
      engine('mypy', 'mypy'),
      engine('pytest', 'pytest'),
    );
  else if (touches(ENGINE_CORPUS))
    checks.push(
      engine('corpus', 'pytest', 'tests/test_scene_convert.py', 'tests/test_scene_schema.py'),
    );
  return checks;
}

/** Runs the checks in order, `limit` at a time; a check waiting for another lets later ones pass. */
export async function runChecks(
  checks: readonly Check[],
  run: (check: Check) => Promise<CheckResult>,
  onResult: (result: CheckResult) => void = () => {},
  limit = LIMIT,
): Promise<CheckResult[]> {
  const waiting = new Set(checks);
  const running = new Map<string, Promise<void>>();
  const done = new Map<string, CheckResult>();
  const finish = (result: CheckResult) => {
    done.set(result.name, result);
    onResult(result);
  };
  while (waiting.size) {
    const before = waiting.size;
    for (const check of waiting) {
      const dependency = check.needs ?? check.after;
      if (dependency && !done.has(dependency)) continue;
      const blocked =
        check.unavailable ??
        (check.needs && done.get(check.needs)!.status !== 'passed'
          ? `${check.needs} did not pass`
          : undefined);
      if (blocked) {
        waiting.delete(check);
        finish({ name: check.name, status: 'not run', reason: blocked });
      } else if (running.size < limit) {
        waiting.delete(check);
        running.set(
          check.name,
          run(check)
            .catch((error): CheckResult => ({
              name: check.name,
              status: 'not run',
              reason: error instanceof Error ? error.message : String(error),
            }))
            .then((result) => {
              running.delete(check.name);
              finish(result);
            }),
        );
      }
    }
    if (running.size) await Promise.race(running.values());
    else if (waiting.size === before)
      throw new Error(`Nothing can start: ${[...waiting].map(({ name }) => name).join(', ')}`);
  }
  await Promise.all(running.values());
  return checks.map((check) => done.get(check.name)!);
}

export const gatesExitCode = (results: readonly CheckResult[]): 0 | 1 =>
  results.length > 0 && results.every((result) => result.status === 'passed') ? 0 : 1;

export function resultLine({ name, status, exitCode, seconds, log, reason }: CheckResult): string {
  const head = `${status.toUpperCase().padEnd(8)}${name.padEnd(15)}`;
  if (status === 'not run') return `${head}${reason}`;
  return `${head}exit ${String(exitCode).padEnd(4)}${seconds!.toFixed(1).padStart(6)} s  ${log}`;
}

const git = (root: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

/** Every path that differs from the merge base with origin/main: committed, uncommitted, untracked. */
export function changedFiles(root: string): string[] {
  const base = git(root, 'merge-base', 'HEAD', 'origin/main').trim();
  return [
    ...git(root, 'diff', '--name-only', '--no-renames', '-z', base).split('\0'),
    ...git(root, 'ls-files', '--others', '--exclude-standard', '-z').split('\0'),
  ].filter(Boolean);
}

/** The engine's environment is several GB, so there is one, in the main checkout. */
function enginePython(root: string): string | undefined {
  const common = git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir').trim();
  const python = join(dirname(common), ENGINE, '.venv', 'bin', 'python');
  return existsSync(python) ? python : undefined;
}

function spawnCheck(root: string, logs: string) {
  return async (check: Check): Promise<CheckResult> => {
    const log = join(logs, `${check.name.replaceAll(':', '-')}.log`);
    const output = openSync(log, 'w');
    const start = performance.now();
    try {
      const child = Bun.spawn(check.command, {
        cwd: check.cwd ?? root,
        env: { ...process.env, ...check.env },
        stdin: 'ignore',
        stdout: output,
        stderr: output,
      });
      const exitCode = await child.exited;
      return {
        name: check.name,
        status: exitCode === 0 ? 'passed' : 'failed',
        exitCode,
        seconds: (performance.now() - start) / 1000,
        log,
      };
    } finally {
      closeSync(output);
    }
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== '--all');
  if (unknown.length) {
    console.error(`Unknown argument: ${unknown.join(' ')}`);
    process.exit(2);
  }
  const root = join(import.meta.dir, '..');
  const testFiles = [...new Bun.Glob('tests/**/*').scanSync({ cwd: root })]
    .map((path) => path.replaceAll('\\', '/'))
    .filter(isTestFile)
    .toSorted();
  const checks = planChecks(changedFiles(root), args.includes('--all'), {
    root,
    testFiles,
    python: enginePython(root),
  });
  const logs = mkdtempSync(join(tmpdir(), 'atlas-gates-'));
  console.log(`${checks.length} checks, ${testFiles.length} test files.`);
  const results = await runChecks(checks, spawnCheck(root, logs), (result) =>
    console.log(resultLine(result)),
  );
  for (const { name, status, log } of results) {
    if (status !== 'failed') continue;
    const tail = readFileSync(log!, 'utf8').trimEnd().split('\n').slice(-TAIL_LINES);
    console.log(`\n--- ${name}: the last lines of ${log}\n${tail.join('\n')}`);
  }
  const bad = results.filter((result) => result.status !== 'passed');
  console.log(
    bad.length
      ? `\nGates did not pass: ${bad.map(({ name, status }) => `${name} (${status})`).join(', ')}.`
      : `\nAll ${results.length} checks passed.`,
  );
  process.exitCode = gatesExitCode(results);
}
