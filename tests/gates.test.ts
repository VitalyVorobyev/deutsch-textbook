import { describe, expect, test } from 'bun:test';
import {
  gatesExitCode,
  isTestFile,
  planChecks,
  resultLine,
  runChecks,
  type Check,
  type CheckResult,
} from '../scripts/gates';

const workspace = {
  root: '/repo',
  testFiles: ['tests/a.test.ts', 'tests/b.test.tsx', 'tests/c.test.ts'],
  python: '/main/python',
};
const names = (changed: string[], all = false) =>
  planChecks(changed, all, workspace).map((check) => check.name);
const always = ['check', 'test:1', 'test:2', 'validate', 'lint', 'fmt:check'];
const check = (name: string, rest: Partial<Check> = {}): Check => ({ name, command: [], ...rest });
const passed = (name: string): CheckResult => ({ name, status: 'passed', exitCode: 0, seconds: 1 });
const failed = (name: string): CheckResult => ({ name, status: 'failed', exitCode: 1, seconds: 1 });

describe('which checks run', () => {
  test('a change nothing is built from needs only the checks that always run', () => {
    expect(names(['scripts/queue.ts', 'docs/team.md'])).toEqual(always);
  });

  test('documentation inside a source directory builds nothing', () => {
    expect(names(['src/CLAUDE.md', 'apps/tonwerk/engine/README.md'])).toEqual(always);
  });

  test('pages, components, packages and content need the build and the page weights', () => {
    for (const path of [
      'src/pages/index.astro',
      'packages/ui/src/tokens.css',
      'content/atlas.yaml',
    ])
      expect(names([path])).toEqual([...always, 'build', 'page-weight']);
  });

  test("Tonwerk's two halves bring their own checks", () => {
    expect(names(['apps/tonwerk/ui/src/App.tsx'])).toEqual([
      ...always,
      'tonwerk:check',
      'tonwerk:test',
    ]);
    expect(names(['apps/tonwerk/engine/src/x.py'])).toEqual([
      ...always,
      'engine:ruff',
      'engine:mypy',
      'engine:pytest',
    ]);
  });

  test('material the engine counts needs its corpus tests', () => {
    for (const path of ['tests/corpus-counts.json', 'content/reading/a1/x.yaml'])
      expect(names([path])).toContain('engine:corpus');
  });

  test('--all runs every check, whatever changed', () => {
    expect(names([], true)).toEqual([
      ...always,
      'build',
      'page-weight',
      'tonwerk:check',
      'tonwerk:test',
      'engine:ruff',
      'engine:mypy',
      'engine:pytest',
    ]);
  });

  test('the two test parts hold every test file exactly once', () => {
    const parts = planChecks([], false, workspace).filter((c) => c.name.startsWith('test:'));
    expect(parts.flatMap((part) => part.command.slice(2)).toSorted()).toEqual(
      workspace.testFiles.map((file) => `./${file}`),
    );
    expect(() => planChecks([], false, { ...workspace, testFiles: [] })).toThrow();
  });

  test('test files are the ones Bun collects', () => {
    expect(isTestFile('tests/a.test.ts')).toBe(true);
    expect(isTestFile('tests/deep/a.test.tsx')).toBe(true);
    expect(isTestFile('tests/setup-dom.ts')).toBe(false);
    expect(isTestFile('apps/tonwerk/ui/src/a.test.tsx')).toBe(false);
  });
});

describe('what counts as passed', () => {
  test('one failed check fails the run, wherever it stands', () => {
    expect(gatesExitCode([failed('first'), passed('last')])).toBe(1);
    expect(gatesExitCode([passed('first'), failed('last')])).toBe(1);
    expect(gatesExitCode([passed('first'), passed('last')])).toBe(0);
    expect(gatesExitCode([])).toBe(1);
  });

  test('an engine check without an environment is not run, and fails the run', async () => {
    const checks = planChecks(['apps/tonwerk/engine/src/x.py'], false, {
      ...workspace,
      python: undefined,
    });
    const results = await runChecks(checks, async (c) => passed(c.name));
    const engine = results.filter((result) => result.name.startsWith('engine:'));
    expect(engine.map((result) => result.status)).toEqual(['not run', 'not run', 'not run']);
    expect(resultLine(engine[0]!)).toStartWith('NOT RUN');
    expect(gatesExitCode(results)).toBe(1);
  });

  test('a check that cannot start is not run', async () => {
    const results = await runChecks([check('a')], () => Promise.reject(new Error('no such file')));
    expect(results).toEqual([{ name: 'a', status: 'not run', reason: 'no such file' }]);
  });

  test('a check whose input failed does not run, and one that only waits does', async () => {
    const results = await runChecks(
      [check('weight', { needs: 'build' }), check('late', { after: 'build' }), check('build')],
      async (c) => (c.name === 'build' ? failed(c.name) : passed(c.name)),
    );
    expect(results.map((result) => result.status)).toEqual(['not run', 'passed', 'failed']);
  });

  test('a dependency nobody runs is an error, not an endless wait', () => {
    expect(runChecks([check('a', { needs: 'gone' })], async (c) => passed(c.name))).rejects.toThrow(
      'Nothing can start: a',
    );
  });

  test('never more than three at once, and the results keep the order of the checks', async () => {
    let running = 0;
    let most = 0;
    const checks = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => check(name));
    const results = await runChecks(checks, async (c) => {
      running += 1;
      most = Math.max(most, running);
      await Bun.sleep(c.name === 'a' ? 15 : 3);
      running -= 1;
      return passed(c.name);
    });
    expect(most).toBe(3);
    expect(results.map((result) => result.name)).toEqual(checks.map((c) => c.name));
  });
});
