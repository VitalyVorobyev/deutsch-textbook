import { t } from '../lib/strings';
import { useStartupSync, useUiLang } from './hooks';

/**
 * The placeholder a queue builder shows before its first plan. While this load's cloud pull is
 * running the builder is waiting for it (src/lib/sync-status.ts), and the placeholder says so
 * rather than leaving an ellipsis that looks like a hang.
 */
export default function LoadingNote() {
  const uiLang = useUiLang();
  const sync = useStartupSync();
  return (
    <p className="text-sm text-stone-500 dark:text-stone-400">
      {sync.phase === 'syncing' ? <span lang={uiLang}>{t('sync.inProgress', uiLang)}</span> : '…'}
    </p>
  );
}
