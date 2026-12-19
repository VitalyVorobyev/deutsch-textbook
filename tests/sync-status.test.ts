import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  PROGRESS_SYNCED_EVENT,
  SYNC_STATE_EVENT,
  markStartupSync,
  resetStartupSync,
  startupSyncState,
  whenStartupSyncSettled,
} from '../src/lib/sync-status';
import { SYNC_STATE_KEY } from '../src/lib/sync-remote';

/** Which of two outcomes came first: the waiter, or a timer long enough to lose any race it should win. */
const settledWithin = (promise: Promise<void>, ms: number): Promise<boolean> =>
  Promise.race([promise.then(() => true), Bun.sleep(ms).then(() => false)]);

const bind = () => localStorage.setItem(SYNC_STATE_KEY, JSON.stringify({ profileId: 'p' }));

/** Tests share one process: a file that ran earlier may have left a bound profile behind, and
    every test here starts from its own statement of who is bound. */
beforeEach(() => {
  resetStartupSync();
  localStorage.clear();
});

afterEach(() => {
  resetStartupSync();
  localStorage.clear();
});

describe('waiting for the per-load cloud pull', () => {
  test('a profile bound to no account has nothing to wait for', async () => {
    expect(await settledWithin(whenStartupSyncSettled(5_000), 50)).toBe(true);
  });

  test('a bound profile waits for a pull that has not started yet, and resumes when it settles', async () => {
    bind();
    const waiting = whenStartupSyncSettled(5_000);
    expect(await settledWithin(waiting, 50)).toBe(false);
    markStartupSync('syncing');
    expect(await settledWithin(waiting, 50)).toBe(false);
    markStartupSync('done', true);
    expect(await settledWithin(waiting, 50)).toBe(true);
  });

  test('a failed pull releases the waiter too', async () => {
    bind();
    markStartupSync('syncing');
    const waiting = whenStartupSyncSettled(5_000);
    markStartupSync('failed');
    expect(await settledWithin(waiting, 50)).toBe(true);
  });

  test('a pull that never settles is waited for only until the timeout', async () => {
    bind();
    markStartupSync('syncing');
    expect(await settledWithin(whenStartupSyncSettled(30), 500)).toBe(true);
  });

  test('once settled, later callers do not wait', async () => {
    bind();
    markStartupSync('done');
    expect(await settledWithin(whenStartupSyncSettled(5_000), 50)).toBe(true);
  });
});

describe('what the pull announces', () => {
  test('a merge that brought news tells the page to re-read; a no-op merge does not', () => {
    const seen: string[] = [];
    const states: unknown[] = [];
    const onSynced = () => seen.push('synced');
    const onState = (e: Event) => states.push((e as CustomEvent).detail);
    window.addEventListener(PROGRESS_SYNCED_EVENT, onSynced);
    window.addEventListener(SYNC_STATE_EVENT, onState);
    try {
      markStartupSync('syncing');
      markStartupSync('done', false);
      expect(seen).toEqual([]);
      markStartupSync('done', true);
      expect(seen).toEqual(['synced']);
      expect(states).toEqual([
        { phase: 'syncing', pulled: false },
        { phase: 'done', pulled: false },
        { phase: 'done', pulled: true },
      ]);
      expect(startupSyncState()).toEqual({ phase: 'done', pulled: true });
    } finally {
      window.removeEventListener(PROGRESS_SYNCED_EVENT, onSynced);
      window.removeEventListener(SYNC_STATE_EVENT, onState);
    }
  });
});
