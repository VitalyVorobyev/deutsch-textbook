import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { PullRequestGateInput } from '../scripts/pr-review-gate';
import {
  assertShippable,
  deleteBranch,
  gitIn,
  parseBody,
  parseShipArgs,
  pushBranch,
  rebase,
  ship,
  type CiState,
  type Git,
  type OpenPullRequest,
  type Shipment,
  type ShipOps,
} from '../scripts/ship';

const shipment = (branch: string): Shipment => ({ branch, title: `Ship ${branch}`, body: 'Why.' });
const green: PullRequestGateInput['statusCheckRollup'] = [
  { name: 'check', status: 'COMPLETED', conclusion: 'SUCCESS' },
  { name: 'windows', status: 'COMPLETED', conclusion: 'SKIPPED' },
];

interface World {
  gates?: (branch: string) => boolean;
  /** The checks on the pushed commit, by how often they have been read. */
  checks?: (read: number) => PullRequestGateInput['statusCheckRollup'];
  runsCompleted?: (read: number) => boolean[];
  prHead?: (pushed: string) => string;
  pr?: Partial<PullRequestGateInput>;
  open?: OpenPullRequest[];
  remote?: string;
  lastPushed?: string;
  /** `child: parent` pairs: which tip was cut from which. */
  ancestors?: Record<string, string>;
  mergeWorks?: boolean;
}

/** GitHub and git as `ship` sees them, with every call that changes something in `events`. */
function world(w: World = {}) {
  const events: string[] = [];
  const log: string[] = [];
  const state = { clock: 0, reads: 0, pushed: '', branch: '', merged: false };
  const open = [...(w.open ?? [])];
  const ops: ShipOps = {
    log: (line) => log.push(line),
    now: () => state.clock,
    sleep: async (ms) => {
      state.clock += ms;
    },
    defaultBranch: () => 'main',
    resolve: (ref) => `tip:${ref.replace('refs/heads/', '')}`,
    isAncestor: (ancestor, commit) =>
      ancestor === commit ||
      w.ancestors?.[commit] === ancestor ||
      commit === `main+${ancestor.replace('squash:', '')}`,
    fetchMain: () => (state.merged ? `main+${state.branch}` : 'main'),
    prepare: (branch, tip, onto, oldBase) => {
      events.push(`rebase ${tip} onto ${onto}${oldBase ? ` from ${oldBase}` : ''}`);
      return {
        head: `rebased:${branch}`,
        gates: () => {
          events.push(`gates ${branch}`);
          return w.gates?.(branch) ?? true;
        },
        remove: () => events.push(`remove worktree of ${branch}`),
      };
    },
    openPullRequests: () => open,
    remoteHead: () => w.remote,
    lastPushed: () => w.lastPushed,
    push: (branch, head, expected) => {
      Object.assign(state, { pushed: head, branch, merged: false, reads: 0 });
      events.push(`push ${head} to ${branch} replacing ${expected ?? 'nothing'}`);
    },
    createPullRequest: ({ branch }) => {
      events.push(`open ${branch}`);
      return 7;
    },
    ci: (): CiState => {
      const read = state.reads++;
      return {
        pr: {
          isDraft: false,
          headRefOid: w.prHead?.(state.pushed) ?? state.pushed,
          statusCheckRollup: w.checks?.(read) ?? green,
          opinionatedReviews: [],
          threads: [],
          ...w.pr,
        },
        runsCompleted: w.runsCompleted?.(read) ?? [true],
      };
    },
    merge: (number, head) => {
      events.push(`merge #${number} at ${head}`);
      state.merged = w.mergeWorks ?? true;
    },
    pullRequestState: () =>
      state.merged ? { state: 'MERGED', mergeCommit: `squash:${state.branch}` } : { state: 'OPEN' },
    deleteRemoteBranch: (branch) => events.push(`delete ${branch}`),
  };
  return { ops, events, log, did: (verb: string) => events.some((e) => e.startsWith(verb)) };
}

describe('ship: the order of the steps', () => {
  test('one branch, from the rebase to the deleted remote branch', async () => {
    const { ops, events } = world();
    expect(await ship([shipment('a')], ops)).toEqual({ shipped: ['a'], left: [] });
    expect(events).toEqual([
      'rebase tip:a onto main',
      'gates a',
      'push rebased:a to a replacing nothing',
      'remove worktree of a',
      'open a',
      'merge #7 at rebased:a',
      'delete a',
    ]);
  });

  test('a stacked branch is rebased from the tip of the one before it, an independent one is not', async () => {
    const { ops, events } = world({ ancestors: { 'tip:b': 'tip:a' } });
    await ship([shipment('a'), shipment('b'), shipment('c')], ops);
    expect(events.filter((event) => event.startsWith('rebase'))).toEqual([
      'rebase tip:a onto main',
      'rebase tip:b onto main+a from tip:a',
      'rebase tip:c onto main+b',
    ]);
  });

  test('--stacked-on gives the first branch its old base, and only if it was cut from there', async () => {
    const stacked = world({ ancestors: { 'tip:b': 'tip:a' } });
    await ship([shipment('b')], stacked.ops, { stackedOn: 'a' });
    expect(stacked.events[0]).toBe('rebase tip:b onto main from tip:a');

    const other = world();
    const { problem } = await ship([shipment('b')], other.ops, { stackedOn: 'a' });
    expect(problem).toContain('was not cut from a');
    expect(other.events).toEqual([]);
  });

  test('a dry run ends after the gates, with each branch on top of the one before', async () => {
    const { ops, events } = world({ ancestors: { 'tip:b': 'tip:a' } });
    const result = await ship([shipment('a'), shipment('b')], ops, { dryRun: true });
    expect(result).toEqual({ shipped: [], left: [] });
    expect(events).toEqual([
      'rebase tip:a onto main',
      'gates a',
      'remove worktree of a',
      'rebase tip:b onto rebased:a from tip:a',
      'gates b',
      'remove worktree of b',
    ]);
  });

  test('an open pull request of the branch is reused', async () => {
    const { ops, did, events } = world({ open: [{ number: 3, branch: 'a', base: 'main' }] });
    expect((await ship([shipment('a')], ops)).shipped).toEqual(['a']);
    expect(did('open')).toBe(false);
    expect(events).toContain('merge #3 at rebased:a');
  });
});

describe('ship: what stops it before the push', () => {
  test('a failed gate, and the branches after it stay unshipped', async () => {
    const { ops, did, events, log } = world({
      gates: (branch) => branch !== 'b',
      ancestors: { 'tip:b': 'tip:a' },
    });
    const result = await ship([shipment('a'), shipment('b'), shipment('c')], ops);
    expect(result.shipped).toEqual(['a']);
    expect(result.left).toEqual(['b', 'c']);
    expect(result.problem).toContain('b: the gates did not pass');
    expect(did('push rebased:b')).toBe(false);
    expect(events.at(-1)).toBe('remove worktree of b');
    expect(log.at(-1)).toContain('--stacked-on tip:a');
  });

  test('another open pull request', async () => {
    const { ops, events } = world({ open: [{ number: 3, branch: 'other', base: 'main' }] });
    expect((await ship([shipment('a')], ops)).problem).toContain('#3 (other)');
    expect(events).toEqual([]);
  });

  test('a remote branch with commits nobody here has', async () => {
    const lost = world({ remote: 'theirs' });
    expect((await ship([shipment('a')], lost.ops)).problem).toContain('Pushing would lose it');
    expect(lost.events).toEqual([]);

    const own = world({ remote: 'earlier', lastPushed: 'earlier' });
    await ship([shipment('a')], own.ops);
    expect(own.events).toContain('push rebased:a to a replacing earlier');
  });

  test('main, the default branch and anything that is not a plain name', async () => {
    for (const bad of [
      'main',
      'trunk',
      '',
      ' ',
      'HEAD',
      '-f',
      'refs/heads/main',
      '+main',
      'a:main',
    ])
      expect(() => assertShippable(bad, 'trunk'), bad).toThrow();
    expect(() => assertShippable('b2/reisen-1.2', 'trunk')).not.toThrow();
    const { ops, events } = world();
    expect((await ship([shipment('a'), shipment('main')], ops)).shipped).toEqual([]);
    expect(events).toEqual([]);
  });
});

describe('ship: what stops it before the merge', () => {
  const stops = async (w: World, problem: string) => {
    const { ops, did } = world(w);
    const result = await ship([shipment('a')], ops);
    expect(did('push')).toBe(true);
    expect(did('merge')).toBe(false);
    expect(did('delete')).toBe(false);
    expect(result.shipped).toEqual([]);
    expect(result.problem).toContain(problem);
  };

  test('checks that never appear', () =>
    stops({ checks: () => [], runsCompleted: () => [] }, 'no checks are reported'));

  test('checks that never finish', () =>
    stops(
      { checks: () => [{ name: 'check', status: 'IN_PROGRESS' }], runsCompleted: () => [false] },
      'have not finished',
    ));

  test('a check outside the workflow that is still pending', () =>
    stops({ checks: () => [...green, { context: 'deploy', state: 'PENDING' }] }, 'not finished'));

  test('finished checks in a run that is still going: a later job has none yet', () =>
    stops({ runsCompleted: () => [false] }, 'have not finished'));

  test('a failed check', () =>
    stops(
      { checks: () => [...green, { name: 'engine', status: 'COMPLETED', conclusion: 'FAILURE' }] },
      'CI check "engine" is not successful',
    ));

  test('a head that is not the pushed commit', () =>
    stops({ prHead: () => 'somebody-elses' }, 'its head is somebody-elses'));

  test('an unresolved review thread', () =>
    stops(
      { pr: { threads: [{ isResolved: false, isOutdated: false, path: 'x.ts', line: 1 }] } },
      'unresolved review thread at x.ts:1',
    ));

  test('no checks just after the push means not yet, and the merge follows when they are green', async () => {
    const { ops, events } = world({
      checks: (read) => (read < 2 ? [] : read < 4 ? [{ name: 'check', status: 'QUEUED' }] : green),
      runsCompleted: (read) => (read < 2 ? [] : [read >= 4]),
    });
    expect((await ship([shipment('a')], ops)).shipped).toEqual(['a']);
    expect(events).toContain('merge #7 at rebased:a');
  });

  test('a merge GitHub did not carry out ships nothing and deletes nothing', async () => {
    const { ops, did } = world({ mergeWorks: false });
    const result = await ship([shipment('a')], ops);
    expect(result.shipped).toEqual([]);
    expect(result.problem).toContain('its state is OPEN');
    expect(did('delete')).toBe(false);
  });
});

describe('ship: arguments', () => {
  test('branches with their body files, and the options', () => {
    expect(parseShipArgs(['--dry-run', 'a:/tmp/a.md', '--stacked-on', 'z', 'b:b.md'])).toEqual({
      dryRun: true,
      stackedOn: 'z',
      targets: [
        { branch: 'a', bodyFile: '/tmp/a.md' },
        { branch: 'b', bodyFile: 'b.md' },
      ],
    });
    for (const bad of [[], ['a'], ['a:'], ['--force', 'a:a.md'], ['a:a.md', '--stacked-on']])
      expect(() => parseShipArgs(bad)).toThrow();
  });

  test('the first line of the body file is the title', () => {
    expect(parseBody('# A title\n\nWhat changed.\n', 'a.md')).toEqual({
      title: 'A title',
      body: 'What changed.',
    });
    expect(() => parseBody('A title\n\nWhat changed.', 'a.md')).toThrow('a.md: the first line');
    expect(() => parseBody('# A title\n', 'a.md')).toThrow('no PR body');
  });
});

describe('ship: git', () => {
  const made: string[] = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const COUNTS = 'tests/corpus-counts.json';
  /** A repository with one commit on main, its totals at 1. */
  function repository(): { git: Git; commit: (files: Record<string, string>) => string } {
    const dir = mkdtempSync(join(tmpdir(), 'ship-test-'));
    made.push(dir);
    const git = gitIn(dir);
    git('init', '--quiet', '--initial-branch=main');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.invalid');
    git('config', 'commit.gpgsign', 'false');
    const commit = (files: Record<string, string>) => {
      for (const [file, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, file)), { recursive: true });
        writeFileSync(join(dir, file), text);
      }
      git('add', '--all');
      git('commit', '--quiet', '-m', Object.keys(files).join(' '));
      return git('rev-parse', 'HEAD');
    };
    commit({ [COUNTS]: '1\n', 'a.txt': 'a\n' });
    return { git, commit };
  }

  test('a stacked branch keeps only its own commits after the squash-merge of its base', () => {
    const { git, commit } = repository();
    git('checkout', '--quiet', '-b', 'first');
    commit({ 'a.txt': 'one\n' });
    const first = commit({ 'a.txt': 'two\n' });
    git('checkout', '--quiet', '-b', 'second');
    const second = commit({ 'b.txt': 'b\n' });
    git('checkout', '--quiet', 'main');
    const main = commit({ 'a.txt': 'two\n' });

    git('checkout', '--quiet', '--detach', second);
    expect(rebase(git, main, first)).toEqual({ recount: false });
    expect(git('log', '--format=%s', `${main}..HEAD`)).toBe('b.txt');
    expect(git('rev-parse', 'second')).toBe(second);
  });

  test('a conflict in the totals alone starts from the totals of main and asks for a recount', () => {
    const { git, commit } = repository();
    git('checkout', '--quiet', '-b', 'branch');
    commit({ [COUNTS]: '2\n', 'b.txt': 'b\n' });
    commit({ [COUNTS]: '3\n' });
    git('checkout', '--quiet', 'main');
    const main = commit({ [COUNTS]: '5\n' });
    git('checkout', '--quiet', '--detach', 'branch');
    expect(rebase(git, main)).toEqual({ recount: true });
    expect(git('show', `HEAD:${COUNTS}`)).toBe('5');
    expect(git('show', 'HEAD:b.txt')).toBe('b');
  });

  test('the same new total on both sides merges without a conflict and is still recounted', () => {
    const { git, commit } = repository();
    git('checkout', '--quiet', '-b', 'branch');
    commit({ [COUNTS]: '2\n', 'b.txt': 'b\n' });
    git('checkout', '--quiet', 'main');
    const main = commit({ [COUNTS]: '2\n', 'c.txt': 'c\n' });
    git('checkout', '--quiet', '--detach', 'branch');
    expect(rebase(git, main)).toEqual({ recount: true });
  });

  test('any other conflict aborts the rebase and names the files', () => {
    const { git, commit } = repository();
    git('checkout', '--quiet', '-b', 'branch');
    const tip = commit({ 'a.txt': 'branch\n', [COUNTS]: '2\n' });
    git('checkout', '--quiet', 'main');
    const main = commit({ 'a.txt': 'main\n', [COUNTS]: '3\n' });
    git('checkout', '--quiet', '--detach', tip);
    expect(() => rebase(git, main)).toThrow('conflicts in a.txt, tests/corpus-counts.json');
    expect(git('rev-parse', 'HEAD')).toBe(tip);
    expect(git('status', '--porcelain')).toBe('');
  });

  test('a push and a deletion go through only while the remote branch is where it was', () => {
    const { git, commit } = repository();
    const remote = mkdtempSync(join(tmpdir(), 'ship-remote-'));
    made.push(remote);
    gitIn(remote)('init', '--quiet', '--bare');
    git('remote', 'add', 'origin', remote);
    const first = git('rev-parse', 'HEAD');
    const second = commit({ 'a.txt': 'two\n' });
    const at = () => git('ls-remote', 'origin', 'refs/heads/b').split(/\s/)[0];

    pushBranch(git, 'b', first);
    expect(at()).toBe(first);
    expect(() => pushBranch(git, 'b', second)).toThrow('stale info');
    expect(() => pushBranch(git, 'b', second, second)).toThrow('stale info');
    pushBranch(git, 'b', second, first);
    expect(at()).toBe(second);
    expect(() => deleteBranch(git, 'b', first)).toThrow('stale info');
    deleteBranch(git, 'b', second);
    expect(at()).toBe('');
  });
});
