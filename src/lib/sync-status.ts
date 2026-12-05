/**
 * The cloud pull a page load starts, as state the page can see and wait for.
 *
 * Every page plans from the local store, and the one pull per load (`pullOncePerLoad`,
 * src/components/ProfileSwitcher.tsx) merges another device's work in behind it. Silent, that
 * left the learner looking at a stale due count with no sign that a sync was under way, and
 * the daily session dealt cards already reviewed elsewhere and spent the daily new-card budget
 * a second time. So the pull announces itself (`da:syncstate`, which the header indicator
 * shows), a merge that brought news says so (`da:progress-synced`, which the Heute islands
 * re-read on), and a queue builder waits for it before its first plan
 * (`whenStartupSyncSettled`) — bounded, because a slow network must not hold the session.
 *
 * Only the per-load pull is surfaced. The debounced pushes during practice stay silent: they
 * change nothing the learner is looking at.
 */
import { readSyncState } from './sync-remote';

export type StartupSyncPhase = 'idle' | 'syncing' | 'done' | 'failed';

export interface StartupSyncState {
  phase: StartupSyncPhase;
  /** the pull merged another device's snapshot, so what the page planned from is stale */
  pulled: boolean;
}

export const SYNC_STATE_EVENT = 'da:syncstate';
export const PROGRESS_SYNCED_EVENT = 'da:progress-synced';

/** How long a queue builder waits for the pull before planning from what it has. */
export const STARTUP_SYNC_WAIT_MS = 10_000;

let current: StartupSyncState = { phase: 'idle', pulled: false };
const waiters = new Set<() => void>();

export function startupSyncState(): StartupSyncState {
  return current;
}

/** Will this load pull at all? Only a profile bound to a cloud account does. */
export function startupSyncExpected(): boolean {
  return !!readSyncState().profileId;
}

const settled = (phase: StartupSyncPhase): boolean => phase === 'done' || phase === 'failed';

export function markStartupSync(phase: StartupSyncPhase, pulled = false): void {
  current = { phase, pulled };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SYNC_STATE_EVENT, { detail: current }));
    if (phase === 'done' && pulled) window.dispatchEvent(new CustomEvent(PROGRESS_SYNCED_EVENT));
  }
  if (settled(phase)) for (const resolve of waiters) resolve();
}

/**
 * Resolves once this load's pull has settled, at once when there is none to wait for, and
 * after `timeoutMs` whatever happens — it never rejects. A pull that has not started yet
 * counts as expected: the header island starts it, and may mount after the session does.
 */
export function whenStartupSyncSettled(timeoutMs = STARTUP_SYNC_WAIT_MS): Promise<void> {
  if (settled(current.phase)) return Promise.resolve();
  if (current.phase === 'idle' && !startupSyncExpected()) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      waiters.delete(finish);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    waiters.add(finish);
  });
}

/** Tests share one process: put the per-load state back. */
export function resetStartupSync(): void {
  current = { phase: 'idle', pulled: false };
  for (const resolve of waiters) resolve();
}
