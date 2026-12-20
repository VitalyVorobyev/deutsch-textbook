/**
 * The client's sync loop, driven against the **real Worker**.
 *
 * `globalThis.fetch` is routed into `worker/index.ts` over the D1/R2 fakes, and
 * only `src/lib/store.ts` is replaced — with an in-memory store that merges
 * using the real `src/lib/snapshot-merge.ts`. So the round trip under test is
 * the shipping one: gzip, conditional PUT, 412, pull, merge, retry.
 *
 * This exists because the conflict path is the one place where a plausible
 * implementation loses a learner's day of work, and no server-side test can see
 * it: every request in the losing sequence is individually correct.
 */
import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import {
  mergeAttempts,
  mergeCards,
  mergeFeedback,
  mergeSessions,
  mergeTopics,
} from '../src/lib/snapshot-merge';
import type { Attempt, ProgressSnapshot } from '../src/lib/store';
import { EMPTY_LID_STATE, mergeLid } from '../src/lib/lid';
import worker from '../worker/index';
import { makeEnv, seedUser } from './worker-fakes';

const ORIGIN = 'https://deutsch.vitavision.dev';

// ---------------------------------------------------------------------------
// An in-memory stand-in for the IndexedDB store
// ---------------------------------------------------------------------------

function emptySnapshot(): ProgressSnapshot {
  return {
    version: 12,
    exportedAt: new Date(0).toISOString(),
    attempts: [],
    cards: {},
    sessions: [],
    topics: {},
    feedback: {},
    lid: { cards: {}, answers: [], exams: [] },
    reports: [],
    examRuns: [],
    discoveryRead: {},
  };
}

let local: ProgressSnapshot = emptySnapshot();

function attempt(id: string, ts: number): Attempt {
  return {
    setId: 'a1/artikel',
    itemId: id,
    itemType: 'cloze',
    itemRevision: 1,
    correct: true,
    given: 'der',
    ts,
  };
}

/**
 * The real module, captured before the mock replaces it.
 *
 * `mock.module` is **process-global and never torn down**: every file bun loads
 * after this one sees the replacement. So the mock must be a patch, not a
 * substitute — spreading `realStore` keeps `localDateString` genuine, and that
 * one export decides day bucketing in `mastery`, `srs`, `trends`, `resume` and
 * the Heatmap. Stubbing it to a constant collapsed "two distinct days" into one
 * and turned `topicTier` from `mastered` into `practiced` in
 * tests/mastery.test.ts — 21 files further down the run, with nothing pointing
 * back to here. It passed locally and failed on CI, because the leak is only
 * visible when this file is loaded *before* the first importer of the real one,
 * and that ordering is the filesystem's to decide.
 */
const realStore = await import('../src/lib/store');
// Captured as values BEFORE mock.module: the namespace is live-bound, so reading these off
// `realStore` afterwards would return the stubs and the afterAll delegation would recurse.
const realExportSnapshot = realStore.exportSnapshot;
const realMergeSnapshot = realStore.mergeSnapshot;

const exportSnapshot = mock(async (profile?: string): Promise<ProgressSnapshot> => ({
  ...local,
  profile,
  exportedAt: new Date().toISOString(),
}));
const mergeSnapshot = mock(async (incoming: unknown) => {
  const snapshot = incoming as ProgressSnapshot;
  local = {
    ...local,
    attempts: mergeAttempts(local.attempts, snapshot.attempts),
    cards: mergeCards(local.cards, snapshot.cards),
    sessions: mergeSessions(local.sessions, snapshot.sessions),
    topics: mergeTopics(local.topics, snapshot.topics),
    feedback: mergeFeedback(local.feedback, snapshot.feedback),
    lid: mergeLid(local.lid, snapshot.lid ?? EMPTY_LID_STATE),
  };
});

mock.module('../src/lib/store', () => ({
  ...realStore,
  exportSnapshot,
  mergeSnapshot,
  // No `localDateString` override: the real one supplies today's date for the
  // per-day R2 copy, which is what the Worker validates and what ships.
}));

// The stubs stay in the registry after this file, so a later file testing the real merge
// (progress-transition, lid-progress) would merge into `local` above instead. Delegate back
// once this suite is done — the pattern probe-step and flashcard-grade-optimistic use.
afterAll(() => {
  exportSnapshot.mockImplementation(realExportSnapshot);
  mergeSnapshot.mockImplementation(realMergeSnapshot);
});

// Imported after the mock so the dynamic import inside syncNow resolves to it.
const { bindActiveProfile, forgetSession, readSyncState, syncNow, SYNC_STATE_KEY } =
  await import('../src/lib/sync-remote');

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

let env: never;
let cookie = '';

/** Runs after each routed response — the seam the race test uses to interleave a second device. */
let afterResponse: ((method: string) => Promise<void>) | null = null;

/** Route the client's same-origin fetch into the Worker, carrying the session cookie. */
function routeFetchToWorker(): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const request = new Request(new URL(path, ORIGIN), init);
    // happy-dom drops Cookie/Origin from a Request init (see worker-fakes.ts).
    request.headers.set('cookie', cookie);
    request.headers.set('origin', ORIGIN);
    const response = await worker.fetch(request, env);
    await afterResponse?.((init?.method ?? 'GET').toUpperCase());
    return response;
  }) as typeof fetch;
}

/** A second device writing straight through the API, against whatever etag is current. */
async function otherDeviceWrites(snapshot: ProgressSnapshot): Promise<void> {
  const head = new Request(`${ORIGIN}/api/sync/snapshot`);
  head.headers.set('cookie', cookie);
  const current = await worker.fetch(head, env);
  const etag = current.headers.get('etag');

  const gz = new Blob([JSON.stringify(snapshot)])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const put = new Request(`${ORIGIN}/api/sync/snapshot`, {
    method: 'PUT',
    body: await new Response(gz).arrayBuffer(),
  });
  put.headers.set('cookie', cookie);
  put.headers.set('origin', ORIGIN);
  if (etag) put.headers.set('if-match', etag);
  else put.headers.set('if-none-match', '*');
  const result = await worker.fetch(put, env);
  if (result.status !== 204) throw new Error(`other device write failed: ${result.status}`);
}

beforeEach(async () => {
  afterResponse = null;
  local = emptySnapshot();
  localStorage.clear();
  localStorage.setItem('da:profiles', JSON.stringify([{ id: 'vitaly', label: 'Vitaly' }]));
  localStorage.setItem('da:profile', 'vitaly');
  env = makeEnv();
  const seeded = await seedUser(env, { email: 'lerner@example.com' });
  cookie = seeded.cookie;
  forgetSession();
  routeFetchToWorker();
  bindActiveProfile(seeded.userId);
});

/** What the account currently holds, decoded — the assertion the learner cares about. */
async function remoteSnapshot(): Promise<ProgressSnapshot> {
  const response = await worker.fetch(
    (() => {
      const request = new Request(`${ORIGIN}/api/sync/snapshot`);
      request.headers.set('cookie', cookie);
      return request;
    })(),
    env,
  );
  const stream = new Blob([await response.arrayBuffer()])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text()) as ProgressSnapshot;
}

const ids = (snapshot: { attempts: Attempt[] }) => snapshot.attempts.map((a) => a.itemId).sort();

// ---------------------------------------------------------------------------

/**
 * Guards the mock above against sliding back into a substitute. It lives here
 * rather than in a file of its own because the leak is only observable after
 * this file has run, and which file runs next is not ours to decide.
 */
test('the store mock is a patch, not a substitute', async () => {
  const { localDateString } = await import('../src/lib/store');
  expect(localDateString(new Date(2026, 0, 1))).toBe('2026-01-01');
});

describe('syncNow', () => {
  test('a first sync uploads what this device holds', async () => {
    local.attempts = [attempt('a', 1)];

    const outcome = await syncNow();
    expect(outcome).toMatchObject({ state: 'ok', pushed: true });
    expect(ids(await remoteSnapshot())).toEqual(['a']);
    expect(readSyncState().etag).toBeTruthy();
  });

  test('an unchanged device does not re-upload', async () => {
    local.attempts = [attempt('a', 1)];
    await syncNow();

    const second = await syncNow();
    expect(second).toMatchObject({ state: 'ok', pushed: false, pulled: false });
  });

  test('a device with no local history pulls the account state', async () => {
    local.attempts = [attempt('a', 1)];
    await syncNow();

    // A second device: same account, empty local store, no etag.
    local = emptySnapshot();
    localStorage.removeItem(SYNC_STATE_KEY);
    bindActiveProfile((await import('../src/lib/sync-remote')).readSyncState().accountId ?? '');
    localStorage.setItem(
      SYNC_STATE_KEY,
      JSON.stringify({ accountId: undefined, profileId: 'vitaly' }),
    );

    const outcome = await syncNow();
    expect(outcome).toMatchObject({ state: 'ok', pulled: true });
    expect(ids(local)).toEqual(['a']);
  });

  test('a write that lands before our pull is merged', async () => {
    local.attempts = [attempt('mine-1', 1)];
    await syncNow();

    await otherDeviceWrites({
      ...emptySnapshot(),
      attempts: [attempt('mine-1', 1), attempt('theirs', 2)],
    });

    local.attempts = [...local.attempts, attempt('mine-2', 3)];
    expect(await syncNow()).toMatchObject({ state: 'ok', pulled: true, pushed: true });
    expect(ids(await remoteSnapshot())).toEqual(['mine-1', 'mine-2', 'theirs']);
    expect(ids(local)).toEqual(['mine-1', 'mine-2', 'theirs']);
  });

  /**
   * The regression this file exists for: a write that lands **between** our pull
   * and our push.
   *
   * Our GET is a 304 — nothing had changed when we asked — so our PUT carries a
   * now-stale `If-Match` and loses with 412. The tempting fix is to adopt the
   * etag the 412 hands back and retry. That retry succeeds, and it silently
   * deletes the other device's day: the second pull is a 304 against the *new*
   * etag, so the merge never happens and our body overwrites theirs.
   *
   * The race is forced rather than hoped for — an accidental interleaving is not
   * a test.
   */
  test('a write that lands mid-sync is merged, not overwritten', async () => {
    local.attempts = [attempt('mine-1', 1)];
    await syncNow();

    local.attempts = [...local.attempts, attempt('mine-2', 3)];

    // Fire the other device's write immediately after our first GET returns.
    let raced = false;
    afterResponse = async (method) => {
      if (raced || method !== 'GET') return;
      raced = true;
      await otherDeviceWrites({
        ...emptySnapshot(),
        attempts: [attempt('mine-1', 1), attempt('theirs', 2)],
      });
    };

    const outcome = await syncNow();
    afterResponse = null;

    expect(raced).toBe(true);
    expect(outcome).toMatchObject({ state: 'ok', pushed: true });
    // Nothing lost in either direction.
    expect(ids(await remoteSnapshot())).toEqual(['mine-1', 'mine-2', 'theirs']);
    expect(ids(local)).toEqual(['mine-1', 'mine-2', 'theirs']);
  });

  /**
   * Offline is not a failure state — it is the ordinary state of a laptop on a
   * train. Two things must hold: the attempt is kept locally, and coming back
   * online must not need a restart.
   *
   * The second one is the trap. `getSession` memoizes per page load, and in the
   * desktop shell a "page load" lasts as long as the app is open — so caching a
   * probe that merely failed to complete would stop the device syncing for the
   * rest of the session.
   */
  test('offline reports an error and recovers on its own when the network returns', async () => {
    local.attempts = [attempt('a', 1)];

    const online = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    const offline = await syncNow();
    expect(offline.state).not.toBe('ok');
    // The learner's work is untouched; nothing was dropped to make the sync fit.
    expect(ids(local)).toEqual(['a']);

    globalThis.fetch = online;
    // No forgetSession(), no reload: exactly what a returning connection looks like.
    expect(await syncNow()).toMatchObject({ state: 'ok', pushed: true });
    expect(ids(await remoteSnapshot())).toEqual(['a']);
  });

  test('a pending account reports pending and uploads nothing', async () => {
    env = makeEnv();
    const pending = await seedUser(env, { status: 'pending' });
    cookie = pending.cookie;
    forgetSession();
    localStorage.removeItem(SYNC_STATE_KEY);
    bindActiveProfile(pending.userId);
    local.attempts = [attempt('a', 1)];

    expect(await syncNow()).toEqual({ state: 'pending' });
  });

  test('an unbound profile syncs nothing at all', async () => {
    localStorage.removeItem(SYNC_STATE_KEY);
    local.attempts = [attempt('a', 1)];
    expect(await syncNow()).toEqual({ state: 'off', reason: 'unbound' });
  });

  test('a profile bound to a different local profile does not sync', async () => {
    localStorage.setItem('da:profile', 'jemand-anders');
    expect(await syncNow()).toEqual({ state: 'off', reason: 'unbound' });
  });

  test('a 5xx on the session probe reports an error, is never cached as signed-out, and the next sync recovers', async () => {
    // A transient server failure on /api/auth/session used to be
    // memoized as SIGNED_OUT for the whole page view — and a desktop "page view"
    // lasts as long as the app is open, so a whole session silently never synced.
    local.attempts = [attempt('a', 1)];
    const healthy = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (path.includes('/api/auth/session')) {
        return new Response('<html>bad gateway</html>', { status: 502 });
      }
      return healthy(input as RequestInfo, init);
    }) as typeof fetch;

    const during = await syncNow();
    expect(during).toEqual({ state: 'error', reason: 'session-probe' });

    globalThis.fetch = healthy;
    // No forgetSession(), no reload — the failure must not have been cached.
    expect(await syncNow()).toMatchObject({ state: 'ok', pushed: true });
    expect(ids(await remoteSnapshot())).toEqual(['a']);
  });
});

describe('classifySessionResponse', () => {
  test('definitive answers: parseable 2xx is a session, 401/404 are signed out', async () => {
    const { classifySessionResponse } = await import('../src/lib/sync-remote');
    expect(classifySessionResponse(200, { signedIn: true, providers: [] })).toBe('session');
    expect(classifySessionResponse(200, { signedIn: false, providers: [] })).toBe('session');
    expect(classifySessionResponse(401, null)).toBe('signed-out');
    // Astro's dev 404: no Worker here means no session — the deliberate
    // no-environment-flag design.
    expect(classifySessionResponse(404, null)).toBe('signed-out');
  });

  test('everything else is transient and must never be cached', async () => {
    const { classifySessionResponse } = await import('../src/lib/sync-remote');
    expect(classifySessionResponse(500, null)).toBe('transient');
    expect(classifySessionResponse(502, null)).toBe('transient');
    expect(classifySessionResponse(403, null)).toBe('transient');
    // A 2xx that is not the session JSON is a misrouted origin, not an account fact.
    expect(classifySessionResponse(200, null)).toBe('transient');
    expect(classifySessionResponse(200, { hello: 'world' })).toBe('transient');
  });
});
