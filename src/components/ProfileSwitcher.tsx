import { useEffect, useId, useRef, useState } from 'react';
import {
  listProfiles,
  getActiveProfileId,
  startProfile,
  switchProfile,
  deleteProfile,
  resolveProfileState,
  type Profile,
} from '../lib/profile';
import {
  EXPLAIN_LANGS,
  getDailyNewCards,
  getDailyNewPatternCards,
  pick,
  setDailyNewCards,
  setDailyNewPatternCards,
  setExplainLang,
} from '../lib/prefs';
import {
  DAILY_NEW_CARD_CHOICES,
  PATTERN_DAILY_NEW_CARD_CHOICES,
  type DailyNewCards,
  type PatternDailyNewCards,
} from '../lib/daily-new-cards';
import { getSession, readSyncState, type RemoteSession } from '../lib/sync-remote';
import { flushRemoteSync } from '../lib/autosync';
import { markStartupSync, startupSyncExpected } from '../lib/sync-status';
import { t, type StringKey } from '../lib/strings';
import { withBase } from '../lib/url';
import { useExplainLang, useStartupSync, useUiLang } from './hooks';
import { HelpTip } from './Tip';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md).
    `{label}` is replaced by the caller. */
const UI = {
  switchProfile: {
    en: 'Switch learner profile',
    ru: 'Сменить профиль',
    uk: 'Змінити профіль',
    de: 'Profil wechseln',
  },
  deleteConfirm: {
    en: 'Delete profile “{label}” and all its progress?',
    ru: 'Удалить профиль «{label}» и весь его прогресс?',
    uk: 'Видалити профіль «{label}» і весь його прогрес?',
    de: 'Profil „{label}“ mit seinem ganzen Lernstand löschen?',
  },
  profile: { en: 'Profile', ru: 'Профиль', uk: 'Профіль', de: 'Profil' },
  deleteProfile: {
    en: 'Delete profile',
    ru: 'Удалить профиль',
    uk: 'Видалити профіль',
    de: 'Profil löschen',
  },
  learningLanguage: {
    en: 'Learning language',
    ru: 'Язык обучения',
    uk: 'Мова навчання',
    de: 'Lernsprache',
  },
  name: { en: 'Name', ru: 'Имя', uk: 'Ім’я', de: 'Name' },
  add: { en: 'Add', ru: 'Добавить', uk: 'Додати', de: 'Hinzufügen' },
  newProfile: { en: 'New profile', ru: 'Новый профиль', uk: 'Новий профіль', de: 'Neues Profil' },
  account: { en: 'Account', ru: 'Аккаунт', uk: 'Обліковий запис', de: 'Konto' },
  syncedAgo: {
    en: 'Synced {when}',
    ru: 'Синхронизировано {when}',
    uk: 'Синхронізовано {when}',
    de: 'Synchronisiert {when}',
  },
  justNow: { en: 'just now', ru: 'только что', uk: 'щойно', de: 'gerade eben' },
  minAgo: { en: '{n} min ago', ru: '{n} мин назад', uk: '{n} хв тому', de: 'vor {n} Min.' },
  hoursAgo: { en: '{n} h ago', ru: '{n} ч назад', uk: '{n} год тому', de: 'vor {n} Std.' },
  daysAgo: { en: '{n} d ago', ru: '{n} дн назад', uk: '{n} дн. тому', de: 'vor {n} T.' },
  syncPending: {
    en: 'Awaiting approval — everything stays on this device',
    ru: 'Ожидает одобрения — всё хранится на этом устройстве',
    uk: 'Очікує схвалення — усе зберігається на цьому пристрої',
    de: 'Wartet auf Freigabe — alles bleibt auf diesem Gerät',
  },
  syncBlocked: {
    en: 'Account blocked — not syncing',
    ru: 'Аккаунт заблокирован — без синхронизации',
    uk: 'Обліковий запис заблоковано — синхронізації немає',
    de: 'Konto gesperrt — keine Synchronisierung',
  },
  syncUnbound: {
    en: 'Cloud sync not connected',
    ru: 'Облачная синхронизация не подключена',
    uk: 'Синхронізацію з хмарою не під’єднано',
    de: 'Cloud-Synchronisierung nicht verbunden',
  },
  syncOtherProfile: {
    en: 'Syncing a different profile',
    ru: 'Синхронизируется другой профиль',
    uk: 'Синхронізується інший профіль',
    de: 'Ein anderes Profil wird synchronisiert',
  },
  syncNever: {
    en: 'Not synced yet',
    ru: 'Ещё не синхронизировано',
    uk: 'Ще не синхронізовано',
    de: 'Noch nicht synchronisiert',
  },
  newCardsPerDay: {
    en: 'New cards per day',
    ru: 'Новых карточек в день',
    uk: 'Нових карток на день',
    de: 'Neue Karten pro Tag',
  },
  newCardsHint: {
    en: 'Each new card keeps coming back for months: twice the new cards, about twice the reviews.',
    ru: 'Каждая новая карточка возвращается на повторение месяцами: вдвое больше новых — примерно вдвое больше повторений.',
    uk: 'Кожна нова картка повертається на повторення місяцями: удвічі більше нових — приблизно вдвічі більше повторень.',
    de: 'Jede neue Karte kommt monatelang wieder: doppelt so viele neue, etwa doppelt so viele Wiederholungen.',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/**
 * The sync state the profile menu can show without a single network request
 * (ADR 0007): pending/blocked come from the session the menu already fetches
 * on open, everything else from the locally persisted sync state. No error
 * variant on purpose — outcomes are not persisted, and a *stale* "synced N ago"
 * is the honest outage signal ADR 0007 wants the learner to see.
 */
export type SyncMenuStatus =
  | { kind: 'hidden' }
  | { kind: 'pending' }
  | { kind: 'blocked' }
  | { kind: 'unbound' }
  | { kind: 'other-profile' }
  | { kind: 'never' }
  | { kind: 'synced'; at: number };

export function syncMenuStatus(
  session: RemoteSession | null,
  state: { profileId?: string; at?: number },
  activeProfileId: string,
): SyncMenuStatus {
  if (!session?.signedIn || !session.user) return { kind: 'hidden' };
  if (session.user.status === 'pending') return { kind: 'pending' };
  if (session.user.status === 'blocked') return { kind: 'blocked' };
  if (!state.profileId) return { kind: 'unbound' };
  if (state.profileId !== activeProfileId) return { kind: 'other-profile' };
  if (!state.at) return { kind: 'never' };
  return { kind: 'synced', at: state.at };
}

/**
 * The one cloud pull per page load.
 *
 * `scheduleAutoSync` only fires on a *write*, so a device that is only reading
 * would never learn that another device had written. This component is mounted
 * once in the header of every page (src/layouts/Base.astro), which makes it the
 * one place a per-load sync can live without a second global island. The
 * module-level flag survives React's development double-mount; the floor inside
 * `flushRemoteSync` handles everything else.
 */
let pulledThisLoad = false;

function pullOncePerLoad(): void {
  if (pulledThisLoad) return;
  pulledThisLoad = true;
  // Bound profile only: an unbound or signed-out install must not make a request.
  if (!startupSyncExpected()) return;
  // Announced, so the header can say a sync is running and the queue builders can wait for
  // it (src/lib/sync-status.ts). Only an error counts as failed: `off`, `pending` and
  // `blocked` are settled states with nothing more to come.
  markStartupSync('syncing');
  void flushRemoteSync().then((outcome) =>
    markStartupSync(
      outcome?.state === 'error' ? 'failed' : 'done',
      outcome?.state === 'ok' && outcome.pulled,
    ),
  );
}

/**
 * One family's daily new-card budget in the profile menu: its name, then its choices as a radio
 * row. Words and Formen & Muster render through this one control, so the two read as siblings.
 */
function BudgetChoice<N extends number>({
  label,
  uiLang,
  choices,
  value,
  describedBy,
  onChoose,
}: {
  label: StringKey;
  uiLang: ReturnType<typeof useUiLang>;
  choices: readonly N[];
  value: N | undefined;
  describedBy: string;
  onChoose: (n: N) => void;
}) {
  return (
    <div className="px-2 pb-1">
      <p lang={uiLang} className="pb-0.5 text-[11px] text-stone-500 dark:text-stone-400">
        {t(label, uiLang)}
      </p>
      <div
        className="flex gap-1"
        role="radiogroup"
        aria-label={t(label, uiLang)}
        aria-describedby={describedBy}
      >
        {choices.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            onClick={() => onChoose(n)}
            className={`flex-1 rounded px-1 py-1 text-xs font-semibold tabular-nums ${
              n === value
                ? 'bg-amber-600 text-white'
                : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-700'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

/** How long the header keeps the offline note up after a failed pull. */
const OFFLINE_NOTE_MS = 6_000;

/** Header dropdown to switch, create, and delete local learner profiles,
    and the per-profile learning-language (explanation) setting — the one
    language selector; the chrome is pinned German (src/lib/prefs.ts). */
export default function ProfileSwitcher() {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [open, setOpen] = useState(false);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [activeId, setActiveId] = useState('');
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [session, setSession] = useState<RemoteSession | null>(null);
  // Snapshot per open: localStorage and the clock are impure, so both are read
  // in the effect below, never during render.
  const [menuSync, setMenuSync] = useState<SyncMenuStatus>({ kind: 'hidden' });
  const [now, setNow] = useState(0);
  const [newCards, setNewCards] = useState<DailyNewCards>();
  const [newPatternCards, setNewPatternCards] = useState<PatternDailyNewCards>();
  const newCardsHintId = useId();
  const ref = useRef<HTMLDivElement>(null);
  const startupSync = useStartupSync();
  const [offlineNoteGone, setOfflineNoteGone] = useState(false);
  useEffect(() => {
    if (startupSync.phase !== 'failed') return;
    const timer = window.setTimeout(() => setOfflineNoteGone(true), OFFLINE_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [startupSync.phase]);

  useEffect(() => {
    // Wait for the first-run/legacy decision — it may seed the registry.
    void resolveProfileState().then(() => {
      setProfiles(listProfiles());
      setActiveId(getActiveProfileId());
      pullOncePerLoad();
    });
  }, []);

  // Only asked for when the menu opens: an account label nobody is looking at
  // is not worth a request on every page view.
  useEffect(() => {
    if (open && !session) void getSession().then(setSession);
  }, [open, session]);

  // queueMicrotask defers the setState out of the effect body — the same idiom
  // the Fortschritt panel uses for its saved-view restore. No reset on close:
  // the whole menu unmounts, and reopening recomputes.
  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setNow(Date.now());
      setMenuSync(syncMenuStatus(session, readSyncState(), activeId));
      setNewCards(getDailyNewCards());
      setNewPatternCards(getDailyNewPatternCards());
    });
  }, [open, session, activeId]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  const active = profiles.find((p) => p.id === activeId);

  function relWhen(at: number): string {
    const mins = Math.floor((now - at) / 60_000);
    if (mins < 1) return pick(lang, UI.justNow);
    if (mins < 60) return pick(lang, UI.minAgo).replace('{n}', String(mins));
    const hours = Math.floor(mins / 60);
    if (hours < 24) return pick(lang, UI.hoursAgo).replace('{n}', String(hours));
    return pick(lang, UI.daysAgo).replace('{n}', String(Math.floor(hours / 24)));
  }

  function syncStatusText(status: SyncMenuStatus): string | null {
    switch (status.kind) {
      case 'pending':
        return pick(lang, UI.syncPending);
      case 'blocked':
        return pick(lang, UI.syncBlocked);
      case 'unbound':
        return pick(lang, UI.syncUnbound);
      case 'other-profile':
        return pick(lang, UI.syncOtherProfile);
      case 'never':
        return pick(lang, UI.syncNever);
      case 'synced':
        return pick(lang, UI.syncedAgo).replace('{when}', relWhen(status.at));
      default:
        return null;
    }
  }

  function handleCreate() {
    const label = newLabel.trim();
    if (!label) return;
    void startProfile(label); // stamps the new database with its identity, then reloads
  }

  function handleDelete(id: string, label: string) {
    const ok = confirm(pick(lang, UI.deleteConfirm).replace('{label}', label));
    if (!ok) return;
    deleteProfile(id); // reloads if the active profile was deleted
    setProfiles(listProfiles());
  }

  const syncNote =
    startupSync.phase === 'syncing'
      ? t('sync.inProgress', uiLang)
      : startupSync.phase === 'failed' && !offlineNoteGone
        ? t('sync.offline', uiLang)
        : null;

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      {/* Always mounted, so a screen reader hears the note appear (a live region that is
          inserted together with its text is often not announced). */}
      <span
        role="status"
        className="flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400"
        title={syncNote ?? undefined}
      >
        {startupSync.phase === 'syncing' && (
          <span
            aria-hidden
            className="h-3 w-3 animate-spin rounded-full border-2 border-stone-300 border-t-amber-600 dark:border-stone-600 dark:border-t-amber-400"
          />
        )}
        {syncNote && <span className="sr-only sm:not-sr-only">{syncNote}</span>}
      </span>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 items-center gap-1.5 rounded-md border border-stone-300 px-2.5 py-1.5 sm:min-h-0 text-xs font-semibold dark:border-stone-600 sm:px-2 sm:py-1"
        aria-haspopup="menu"
        aria-expanded={open}
        title={pick(lang, UI.switchProfile)}
      >
        <span aria-hidden>👤</span>
        {/* Below 640px the header is one row, and the name is what does not fit: it stays in
            the accessibility tree and in the open menu. */}
        <span className="sr-only sm:not-sr-only sm:max-w-24 sm:truncate">
          {active?.label ?? '…'}
        </span>
        <span aria-hidden className="text-stone-400">
          ▾
        </span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 w-56 rounded-md border border-stone-200 bg-white p-1 shadow-lg dark:border-stone-700 dark:bg-stone-800"
        >
          <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
            {pick(lang, UI.profile)}
          </p>
          {profiles.map((p) => (
            <div key={p.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => (p.id === activeId ? setOpen(false) : switchProfile(p.id))}
                className={`flex-1 rounded px-2 py-1.5 text-left text-sm ${
                  p.id === activeId
                    ? 'font-semibold text-amber-700 dark:text-amber-400'
                    : 'hover:bg-stone-100 dark:hover:bg-stone-700'
                }`}
              >
                {p.id === activeId ? '✓ ' : ''}
                {p.label}
              </button>
              {profiles.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleDelete(p.id, p.label)}
                  className="rounded px-1.5 py-1 text-xs text-stone-400 hover:text-red-600"
                  title={pick(lang, UI.deleteProfile)}
                >
                  ✕
                </button>
              )}
            </div>
          ))}

          <div className="mt-1 border-t border-stone-200 pt-1 dark:border-stone-700">
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              {pick(lang, UI.account)}
            </p>
            <a
              href={withBase('/konto')}
              className="block rounded px-2 py-1.5 any-pointer-coarse:py-3 text-sm hover:bg-stone-100 dark:hover:bg-stone-700"
            >
              {session?.signedIn && session.user ? (
                <span className="block truncate">{session.user.email}</span>
              ) : (
                <span className="text-stone-600 dark:text-stone-300">
                  {t('account.signIn', uiLang)}
                </span>
              )}
            </a>
            {menuSync.kind !== 'hidden' && (
              <p className="px-2 pb-1 text-[11px] leading-snug text-stone-400">
                {syncStatusText(menuSync)}
              </p>
            )}
          </div>

          <div className="mt-1 border-t border-stone-200 pt-1 dark:border-stone-700">
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
              {pick(lang, UI.learningLanguage)}
            </p>
            <div
              className="flex gap-1 px-2 pb-1"
              role="group"
              aria-label={pick(lang, UI.learningLanguage)}
            >
              {EXPLAIN_LANGS.map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setExplainLang(l)}
                  className={`flex-1 rounded px-1.5 py-1 text-xs font-semibold uppercase ${
                    l === lang
                      ? 'bg-amber-600 text-white'
                      : 'text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-700'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-1 border-t border-stone-200 pt-1 dark:border-stone-700">
            <div className="flex items-center gap-2 px-2 py-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                {pick(lang, UI.newCardsPerDay)}
              </p>
              <HelpTip label={pick(lang, UI.newCardsPerDay)}>{pick(lang, UI.newCardsHint)}</HelpTip>
            </div>
            <BudgetChoice
              label="karten.words"
              uiLang={uiLang}
              choices={DAILY_NEW_CARD_CHOICES}
              value={newCards}
              describedBy={newCardsHintId}
              onChoose={(n) => {
                setDailyNewCards(n);
                setNewCards(n);
              }}
            />
            <BudgetChoice
              label="karten.patterns"
              uiLang={uiLang}
              choices={PATTERN_DAILY_NEW_CARD_CHOICES}
              value={newPatternCards}
              describedBy={newCardsHintId}
              onChoose={(n) => {
                setDailyNewPatternCards(n);
                setNewPatternCards(n);
              }}
            />
            {/* Read by the choices' aria-describedby; sighted learners open the "?" above. */}
            <p id={newCardsHintId} className="sr-only">
              {pick(lang, UI.newCardsHint)}
            </p>
          </div>

          <div className="mt-1 border-t border-stone-200 pt-1 dark:border-stone-700">
            {adding ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCreate();
                }}
                className="flex items-center gap-1 p-1"
              >
                <input
                  autoFocus
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder={pick(lang, UI.name)}
                  className="min-w-0 flex-1 rounded border border-stone-300 px-2 py-1 text-sm dark:border-stone-600 dark:bg-stone-900"
                />
                <button
                  type="submit"
                  className="rounded bg-amber-600 px-2 py-1 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  {pick(lang, UI.add)}
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="w-full rounded px-2 py-1.5 text-left text-sm text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-700"
              >
                + {pick(lang, UI.newProfile)}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
