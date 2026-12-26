/**
 * Ships finished local branches, one pull request after the other.
 *
 *   bun run ship <branch>:<body-file> …      # rebase, gates, push, PR, CI, merge, for each in order
 *   bun run ship --dry-run <branch>:<body-file> …
 *   bun run ship --stacked-on <ref> <branch>:<body-file> …
 *
 * The body file starts with `# <PR title>`; the rest is the PR body.
 *
 * Every branch is rebased in a worktree of its own, on a detached HEAD, so the local branch never
 * moves and may stay checked out in an agent's worktree. A branch may be stacked on an earlier one
 * of the same call: once that one is squash-merged, only the commits after its tip are rebased. When
 * a call stopped halfway, `--stacked-on` names the merged branch the first remaining one was cut from.
 *
 * It stops at the first problem, exits 1, and says what shipped and what did not. `--dry-run` goes as
 * far as the gates and changes nothing on GitHub; there a later branch is rebased on the result of
 * the one before it, which is what main would hold by then.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { COUNTS_FILE } from './corpus-counts';
import {
  fetchPullRequest,
  pullRequestGateProblems,
  type PullRequestGateInput,
} from './pr-review-gate';

const MAIN = 'main';
const POLL_MS = 20_000;
/** For GitHub to notice the push and start its checks. */
const START_LIMIT_MS = 10 * 60_000;
/** For the checks to finish. */
const CI_LIMIT_MS = 45 * 60_000;

export interface Shipment {
  branch: string;
  title: string;
  body: string;
}

export interface OpenPullRequest {
  number: number;
  branch: string;
  base: string;
}

/** The state of one pull request's CI: the gate's input, and whether each workflow run has ended. */
export interface CiState {
  pr: PullRequestGateInput;
  runsCompleted: boolean[];
}

/** A branch rebased in a worktree of its own. */
export interface Prepared {
  head: string;
  gates: () => boolean;
  remove: () => void;
}

export interface ShipOps {
  log: (line: string) => void;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  defaultBranch: () => string;
  /** The commit a local branch or any other ref points at; throws when there is none. */
  resolve: (ref: string) => string;
  isAncestor: (ancestor: string, commit: string) => boolean;
  /** Fetches origin and returns the tip of origin/main. */
  fetchMain: () => string;
  prepare: (branch: string, tip: string, onto: string, oldBase: string | undefined) => Prepared;
  /** Open pull requests of the person who is signed in; those of bots are not among them. */
  openPullRequests: () => OpenPullRequest[];
  /** The tip of the branch on GitHub, or undefined when it does not exist there. */
  remoteHead: (branch: string) => string | undefined;
  /** The commit this command last pushed to the branch. */
  lastPushed: (branch: string) => string | undefined;
  /** `expected` is the remote tip the push may replace; undefined when the branch must not exist. */
  push: (branch: string, head: string, expected: string | undefined) => void;
  createPullRequest: (shipment: Shipment) => number;
  ci: (number: number, head: string) => CiState;
  merge: (number: number, head: string) => void;
  pullRequestState: (number: number) => { state: string; mergeCommit?: string };
  deleteRemoteBranch: (branch: string, head: string) => void;
}

export interface ShipResult {
  shipped: string[];
  left: string[];
  problem?: string;
}

/** A reason to stop, as opposed to a defect in this script. */
export class Stop extends Error {}

const message = (error: unknown): string =>
  error instanceof Error ? error.message.trim() : String(error);

export function parseBody(text: string, where: string): Pick<Shipment, 'title' | 'body'> {
  const [first = '', ...rest] = text.split(/\r?\n/);
  const title = /^# +(\S.*?)\s*$/.exec(first)?.[1];
  const body = rest.join('\n').trim();
  if (!title) throw new Stop(`${where}: the first line must be "# <PR title>".`);
  if (!body) throw new Stop(`${where}: there is no PR body below the title.`);
  return { title, body };
}

export interface ShipArgs {
  dryRun: boolean;
  stackedOn?: string;
  targets: Array<{ branch: string; bodyFile: string }>;
}

export function parseShipArgs(args: readonly string[]): ShipArgs {
  const parsed: ShipArgs = { dryRun: false, targets: [] };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--dry-run') parsed.dryRun = true;
    else if (arg === '--stacked-on') {
      const ref = args[++i];
      if (!ref || ref.startsWith('-')) throw new Stop('--stacked-on needs a branch or a commit.');
      parsed.stackedOn = ref;
    } else if (arg.startsWith('-')) throw new Stop(`Unknown argument: ${arg}`);
    else {
      const colon = arg.indexOf(':');
      const [branch, bodyFile] = [arg.slice(0, colon), arg.slice(colon + 1)];
      if (colon < 0 || !bodyFile) throw new Stop(`Expected <branch>:<body-file>, got: ${arg}`);
      parsed.targets.push({ branch, bodyFile });
    }
  }
  if (!parsed.targets.length) throw new Stop('Nothing to ship: name <branch>:<body-file>.');
  return parsed;
}

/** This command force-pushes, so it takes only a plain name of a branch nobody deploys from. */
export function assertShippable(branch: string, defaultBranch: string): void {
  if (!branch.trim()) throw new Stop('The branch name is empty.');
  if (branch === MAIN || branch === defaultBranch)
    throw new Stop(`${branch} is the branch pull requests merge into; it is never pushed.`);
  if (!/^[\w][\w./-]*$/.test(branch) || branch === 'HEAD' || branch.startsWith('refs/'))
    throw new Stop(`"${branch}" is not a plain branch name.`);
}

/** Where CI stands on `head`. GitHub reports nothing for a while after a push: that is "not yet". */
export function ciProgress({ pr, runsCompleted }: CiState, head: string) {
  if (pr.headRefOid !== head) return 'starting';
  if (!pr.statusCheckRollup.length || !runsCompleted.length) return 'starting';
  // A job that waits for another has no check of its own until it starts, so a list of finished
  // checks can still grow. The workflow run ends only with its last job.
  const pending = pr.statusCheckRollup.some((check) =>
    check.state ? ['PENDING', 'EXPECTED'].includes(check.state) : check.status !== 'COMPLETED',
  );
  return pending || runsCompleted.includes(false) ? 'running' : 'settled';
}

/** Waits until every check on `head` has ended, and returns the pull request as it is then. */
async function waitForCi(ops: ShipOps, number: number, head: string) {
  const start = ops.now();
  for (;;) {
    let problem: string;
    let limit = START_LIMIT_MS;
    try {
      const state = ops.ci(number, head);
      const progress = ciProgress(state, head);
      if (progress === 'settled') return state.pr;
      if (progress === 'running') limit = CI_LIMIT_MS;
      problem =
        progress === 'running'
          ? 'its checks have not finished'
          : state.pr.headRefOid === head
            ? 'no checks are reported'
            : `its head is ${state.pr.headRefOid}, not the pushed ${head}`;
    } catch (error) {
      // One unanswered request in a wait this long is not a result.
      limit = CI_LIMIT_MS;
      problem = `GitHub did not answer: ${message(error)}`;
    }
    const waited = ops.now() - start;
    if (waited >= limit)
      throw new Stop(
        `#${number}: after ${Math.round(waited / 60_000)} minutes ${problem}. Not merged.`,
      );
    await ops.sleep(POLL_MS);
  }
}

async function confirmMerged(ops: ShipOps, number: number): Promise<string | undefined> {
  let state = '';
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt) await ops.sleep(3_000);
    const pr = ops.pullRequestState(number);
    if (pr.state === 'MERGED') return pr.mergeCommit;
    state = pr.state;
  }
  throw new Stop(`#${number} was not merged: its state is ${state}.`);
}

/** origin/main, once it contains `commit`: a merge can reach a fetch a moment late. */
async function fetchMainWith(ops: ShipOps, commit: string | undefined): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    if (attempt) await ops.sleep(3_000);
    const main = ops.fetchMain();
    if (!commit || ops.isAncestor(commit, main)) return main;
  }
  throw new Stop(`origin/${MAIN} does not contain ${commit}, which was just merged.`);
}

function assertOnlyPullRequest(ops: ShipOps, branch: string): OpenPullRequest | undefined {
  const open = ops.openPullRequests();
  const others = open.filter((pr) => pr.branch !== branch);
  if (others.length)
    throw new Stop(
      `One pull request is open at a time, and ${others.map((pr) => `#${pr.number} (${pr.branch})`).join(', ')} is open.`,
    );
  const own = open.find((pr) => pr.branch === branch);
  if (own && own.base !== MAIN) throw new Stop(`#${own.number} merges into ${own.base}.`);
  return own;
}

/** The order of the steps and every decision between them. All effects go through `ops`. */
export async function ship(
  shipments: readonly Shipment[],
  ops: ShipOps,
  { dryRun = false, stackedOn }: { dryRun?: boolean; stackedOn?: string } = {},
): Promise<ShipResult> {
  const shipped: string[] = [];
  let tips: string[] = [];
  try {
    const defaultBranch = ops.defaultBranch();
    for (const { branch } of shipments) assertShippable(branch, defaultBranch);
    if (new Set(shipments.map(({ branch }) => branch)).size !== shipments.length)
      throw new Stop('A branch is named twice.');
    // Read once, before anything runs: a branch's place in the stack is where it is now.
    tips = shipments.map(({ branch }) => ops.resolve(`refs/heads/${branch}`));
    const merged = stackedOn === undefined ? [] : [ops.resolve(stackedOn)];
    if (merged.length && !ops.isAncestor(merged[0]!, tips[0]!))
      throw new Stop(`${shipments[0]!.branch} was not cut from ${stackedOn}.`);

    let mergeCommit: string | undefined;
    let dryRunHead: string | undefined;
    for (const [i, shipment] of shipments.entries()) {
      const { branch } = shipment;
      const tip = tips[i]!;
      ops.log(`\n== ${branch}`);
      assertOnlyPullRequest(ops, branch);
      const main = await fetchMainWith(ops, mergeCommit);
      const onto = dryRunHead ?? main;

      const remote = ops.remoteHead(branch);
      if (remote && remote !== ops.lastPushed(branch) && !ops.isAncestor(remote, tip))
        throw new Stop(
          `${branch} is at ${remote} on GitHub, which is neither in the local branch nor pushed by this command. Pushing would lose it.`,
        );

      const oldBase = merged.findLast((earlier) => ops.isAncestor(earlier, tip));
      const prepared = ops.prepare(branch, tip, onto, oldBase);
      try {
        if (prepared.head === onto) throw new Stop(`${branch} changes nothing on ${MAIN}.`);
        if (!prepared.gates()) throw new Stop(`${branch}: the gates did not pass. Not pushed.`);
        const own = assertOnlyPullRequest(ops, branch);
        if (dryRun) {
          ops.log(
            [
              `Would push ${prepared.head} to ${branch} (${remote ? `replacing ${remote}` : 'new on GitHub'}).`,
              own ? `Would reuse #${own.number}.` : `Would open "${shipment.title}".`,
              'Would wait for CI and the review gate, squash-merge that commit and delete the branch.',
            ].join('\n'),
          );
          dryRunHead = prepared.head;
          merged.push(tip);
          continue;
        }
        ops.push(branch, prepared.head, remote);
      } finally {
        prepared.remove();
      }

      const { head } = prepared;
      const own = assertOnlyPullRequest(ops, branch);
      const number = own?.number ?? ops.createPullRequest(shipment);
      ops.log(
        own
          ? `#${number} is open already; its title and body stay as they are.`
          : `Opened #${number}.`,
      );
      ops.log(`Waiting for the checks on ${head}.`);
      const problems = pullRequestGateProblems(await waitForCi(ops, number, head));
      if (problems.length) throw new Stop(`#${number} is not merged: ${problems.join('; ')}.`);

      let mergeError: unknown;
      try {
        ops.merge(number, head);
      } catch (error) {
        mergeError = error; // The request can fail after GitHub has merged: the state decides.
      }
      try {
        mergeCommit = await confirmMerged(ops, number);
      } catch (error) {
        throw mergeError === undefined
          ? error
          : new Stop(`${message(error)}\n${message(mergeError)}`);
      }
      shipped.push(branch);
      merged.push(tip);
      ops.log(`Merged #${number}.`);
      ops.deleteRemoteBranch(branch, head);
    }
    return { shipped, left: [] };
  } catch (error) {
    const left = shipments.slice(shipped.length).map(({ branch }) => branch);
    const [last, next] = [tips[shipped.length - 1], tips[shipped.length]];
    if (last && next && ops.isAncestor(last, next))
      ops.log(`${left[0]} was cut from ${shipped.at(-1)}: ship it with --stacked-on ${last}.`);
    return { shipped, left, problem: message(error) };
  }
}

export interface Git {
  /** Output of a command that must succeed. */
  (...args: string[]): string;
  /** The same for a command that may fail. */
  attempt: (...args: string[]) => { ok: boolean; output: string };
}

export function gitIn(cwd: string): Git {
  const options = { cwd, encoding: 'utf8' as const, maxBuffer: 64 * 1024 * 1024 };
  const git = (...args: string[]) =>
    execFileSync('git', args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  return Object.assign(git, {
    attempt: (...args: string[]) => {
      const { status, stdout, stderr } = spawnSync('git', args, options);
      return { ok: status === 0, output: `${stdout}${stderr}`.trim() };
    },
  });
}

/**
 * Rebases the checked-out commit and says whether the corpus totals have to be counted again.
 *
 * They do after a conflict in their file, and also when both sides changed it without one: two
 * branches that each add one set both write the same new total, and git merges that cleanly into a
 * number that is one too low. Any other conflict aborts the rebase.
 */
export function rebase(git: Git, onto: string, oldBase?: string): { recount: boolean } {
  const tip = git('rev-parse', 'HEAD');
  const base = oldBase ?? git('merge-base', tip, onto);
  const counted = (commit: string) =>
    !git.attempt('diff', '--quiet', base, commit, '--', COUNTS_FILE).ok;
  const recount = counted(tip) && counted(onto);

  // Without the flag, a user setting could move the local branches the rebased commits belong to.
  let step = git.attempt(
    'rebase',
    '--no-update-refs',
    ...(oldBase ? ['--onto', onto, oldBase] : [onto]),
  );
  let conflicted = false;
  while (!step.ok) {
    const files = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
    if (files.length !== 1 || files[0] !== COUNTS_FILE) {
      git.attempt('rebase', '--abort');
      throw new Stop(
        files.length
          ? `The rebase stopped on conflicts in ${files.join(', ')}.`
          : `The rebase failed:\n${step.output}`,
      );
    }
    conflicted = true;
    // In a rebase "ours" is the new base. The recount starts from its totals.
    git('checkout', '--ours', '--', COUNTS_FILE);
    git('add', '--', COUNTS_FILE);
    step = git.attempt('-c', 'core.editor=true', 'rebase', '--continue');
  }
  return { recount: recount || conflicted };
}

/** Replaces the branch on GitHub only if it is still at `expected`, or still absent. */
export function pushBranch(git: Git, branch: string, head: string, expected?: string): void {
  const target = `refs/heads/${branch}`;
  git('push', `--force-with-lease=${target}:${expected ?? ''}`, 'origin', `${head}:${target}`);
}

/** Deletes the branch on GitHub only if it is still at `head`. */
export function deleteBranch(git: Git, branch: string, head: string): void {
  const target = `refs/heads/${branch}`;
  git('push', `--force-with-lease=${target}:${head}`, 'origin', `:${target}`);
}

export function realOps(): ShipOps {
  const root = join(import.meta.dir, '..');
  const git = gitIn(root);
  const checkout = dirname(git('rev-parse', '--path-format=absolute', '--git-common-dir'));
  const gh = (args: string[], input?: string): string =>
    execFileSync('gh', args, {
      cwd: root,
      encoding: 'utf8',
      input: input ?? '',
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
  const ghJson = <T>(args: string[]): T => JSON.parse(gh(args)) as T;
  const optional = (ref: string): string | undefined => {
    const { ok, output } = git.attempt('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
    return ok ? output : undefined;
  };
  const pushedRef = (branch: string) => `refs/ship/${branch}`;

  return {
    log: (line) => console.log(line),
    now: () => Date.now(),
    sleep: (ms) => Bun.sleep(ms),
    defaultBranch: () =>
      ghJson<{ defaultBranchRef: { name: string } }>(['repo', 'view', '--json', 'defaultBranchRef'])
        .defaultBranchRef.name,
    resolve: (ref) => {
      const commit = optional(ref);
      if (!commit) throw new Stop(`There is no ${ref.replace(/^refs\/heads\//, 'local branch ')}.`);
      return commit;
    },
    isAncestor: (ancestor, commit) =>
      git.attempt('merge-base', '--is-ancestor', ancestor, commit).ok,
    fetchMain: () => {
      git('fetch', '--quiet', 'origin');
      return git('rev-parse', `refs/remotes/origin/${MAIN}`);
    },
    prepare: (branch, tip, onto, oldBase) => {
      const path = join(
        checkout,
        '.claude',
        'worktrees',
        `ship-${branch.replaceAll('/', '-')}-${process.pid}`,
      );
      git('worktree', 'add', '--quiet', '--detach', path, tip);
      const remove = () => {
        const { ok, output } = git.attempt('worktree', 'remove', '--force', path);
        if (!ok) console.error(`Could not remove the worktree ${path}: ${output}`);
      };
      try {
        console.log(`Rebasing in ${path}`);
        const inside = gitIn(path);
        const { recount } = rebase(inside, onto, oldBase);
        const install = spawnSync('bun', ['install', '--frozen-lockfile'], {
          cwd: path,
          encoding: 'utf8',
        });
        if (install.status !== 0) throw new Stop(`bun install failed:\n${install.stderr}`);
        if (recount) {
          console.log('Main and the branch both changed the corpus totals: counting again.');
          const counted = spawnSync('bun', ['run', 'counts'], { cwd: path, stdio: 'inherit' });
          if (counted.status !== 0) throw new Stop('The recount was refused.');
          if (!inside.attempt('diff', '--quiet', '--', COUNTS_FILE).ok)
            inside('commit', '--quiet', '-m', 'Corpus totals after the rebase', '--', COUNTS_FILE);
        }
        return {
          head: inside('rev-parse', 'HEAD'),
          gates: () =>
            spawnSync('bun', ['run', 'gates'], { cwd: path, stdio: 'inherit' }).status === 0,
          remove,
        };
      } catch (error) {
        remove();
        throw error;
      }
    },
    openPullRequests: () =>
      ghJson<
        Array<{
          number: number;
          headRefName: string;
          baseRefName: string;
          author: { is_bot?: boolean };
        }>
      >([
        'pr',
        'list',
        '--state',
        'open',
        '--author',
        '@me',
        '--limit',
        '100',
        '--json',
        'number,headRefName,baseRefName,author',
      ])
        .filter((pr) => !pr.author.is_bot)
        .map((pr) => ({ number: pr.number, branch: pr.headRefName, base: pr.baseRefName })),
    remoteHead: (branch) =>
      git('ls-remote', 'origin', `refs/heads/${branch}`).split(/\s/)[0] || undefined,
    lastPushed: (branch) => optional(pushedRef(branch)),
    push: (branch, head, expected) => {
      assertShippable(branch, MAIN);
      pushBranch(git, branch, head, expected);
      git('update-ref', pushedRef(branch), head);
    },
    createPullRequest: ({ branch, title, body }) => {
      const url = gh(
        ['pr', 'create', '--base', MAIN, '--head', branch, '--title', title, '--body-file', '-'],
        body,
      );
      const number = Number(/\/pull\/(\d+)\s*$/.exec(url)?.[1]);
      if (!number) throw new Stop(`gh pr create printed no pull request: ${url}`);
      return number;
    },
    ci: (number, head) => ({
      pr: fetchPullRequest(number),
      runsCompleted: ghJson<Array<{ status: string }>>([
        'run',
        'list',
        '--commit',
        head,
        '--json',
        'status',
      ]).map((run) => run.status === 'completed'),
    }),
    merge: (number, head) => {
      gh(['pr', 'merge', String(number), '--squash', '--match-head-commit', head]);
    },
    pullRequestState: (number) => {
      const pr = ghJson<{ state: string; mergeCommit: { oid: string } | null }>([
        'pr',
        'view',
        String(number),
        '--json',
        'state,mergeCommit',
      ]);
      return { state: pr.state, mergeCommit: pr.mergeCommit?.oid };
    },
    deleteRemoteBranch: (branch, head) => {
      deleteBranch(git, branch, head);
      git('update-ref', '-d', pushedRef(branch));
    },
  };
}

if (import.meta.main) {
  try {
    const { dryRun, stackedOn, targets } = parseShipArgs(process.argv.slice(2));
    const shipments = targets.map(({ branch, bodyFile }) => ({
      branch,
      ...parseBody(readFileSync(bodyFile, 'utf8'), bodyFile),
    }));
    const { shipped, left, problem } = await ship(shipments, realOps(), { dryRun, stackedOn });
    if (problem) console.error(`\nStopped: ${problem}`);
    if (dryRun) console.log('\nDry run: nothing was pushed, opened or merged.');
    else console.log(`\nShipped: ${shipped.join(', ') || 'nothing'}.`);
    if (left.length) console.log(`Not shipped: ${left.join(', ')}.`);
    if (problem) process.exitCode = 1;
  } catch (error) {
    console.error(message(error));
    process.exitCode = 2;
  }
}
