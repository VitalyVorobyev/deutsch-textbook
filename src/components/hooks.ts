import { useEffect, useState, useSyncExternalStore } from 'react';
import { getExplainLang, type ExplainLang } from '../lib/prefs';
import {
  PROGRESS_SYNCED_EVENT,
  SYNC_STATE_EVENT,
  startupSyncState,
  type StartupSyncState,
} from '../lib/sync-status';
import type { UiLang } from '../lib/strings';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('da:langchange', onChange);
  return () => window.removeEventListener('da:langchange', onChange);
}

/** Current explanation language, kept in sync with the header toggle.
    The <html data-explain-lang> attribute is the store (setExplainLang updates
    it before dispatching 'da:langchange'), so the toggle is a plain
    external-store subscription — no state to sync in an effect. */
export function useExplainLang(): ExplainLang {
  return useSyncExternalStore(subscribe, getExplainLang, () => 'en');
}

/** The chrome language, pinned to German (resolveUiLang in src/lib/prefs.ts
    has the rationale). Kept as a hook so the ~35 `t(key, useUiLang())` call
    sites — and a future un-pinning — stay one-line changes. */
export function useUiLang(): UiLang {
  return 'de';
}

function subscribeStartupSync(onChange: () => void): () => void {
  window.addEventListener(SYNC_STATE_EVENT, onChange);
  return () => window.removeEventListener(SYNC_STATE_EVENT, onChange);
}

const IDLE_SYNC: StartupSyncState = { phase: 'idle', pulled: false };

/** This page load's cloud pull, for the header indicator (src/lib/sync-status.ts). */
export function useStartupSync(): StartupSyncState {
  return useSyncExternalStore(subscribeStartupSync, startupSyncState, () => IDLE_SYNC);
}

/**
 * A counter that moves each time a cloud pull merged another device's progress in. Put it in a
 * read effect's dependencies and the surface re-reads instead of showing the stale numbers it
 * planned from before the merge landed.
 */
export function useProgressSyncRound(): number {
  const [round, setRound] = useState(0);
  useEffect(() => {
    const onSynced = () => setRound((n) => n + 1);
    window.addEventListener(PROGRESS_SYNCED_EVENT, onSynced);
    return () => window.removeEventListener(PROGRESS_SYNCED_EVENT, onSynced);
  }, []);
  return round;
}
