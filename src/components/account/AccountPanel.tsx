import { useEffect, useState } from 'react';
import {
  apiFetch,
  bindActiveProfile,
  compressionSupported,
  forceSync,
  forgetSession,
  getSession,
  readSyncState,
  setDeviceToken,
  unbindProfile,
  type RemoteSession,
  type SyncOutcome,
} from '../../lib/sync-remote';
import { getActiveProfile, getActiveProfileId } from '../../lib/profile';
import { isTauri } from '../../lib/syncdir';
import { pick } from '../../lib/prefs';
import { hasSeenData } from '../../lib/write-journal';
import { getAttempts, getCardStates, withReadRetry } from '../../lib/store';
import { t } from '../../lib/strings';
import { withBase } from '../../lib/url';
import { useExplainLang, useUiLang } from '../hooks';
import DeviceTokens from './DeviceTokens';
import OwnerUsers from './OwnerUsers';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  localFirst: {
    en: 'Deutsch-Atlas works without an account. Everything you do is stored in this browser first; signing in only adds a copy in the cloud so a second device can pick it up.',
    ru: 'Deutsch-Atlas работает без аккаунта. Всё, что вы делаете, сначала сохраняется в этом браузере; вход лишь добавляет копию в облаке, чтобы её подхватило второе устройство.',
    uk: 'Deutsch-Atlas працює без облікового запису. Усе, що ви робите, спершу зберігається в цьому браузері; вхід лише додає копію в хмарі, щоб її підхопив другий пристрій.',
    de: 'Deutsch-Atlas funktioniert ohne Konto. Alles wird zuerst in diesem Browser gespeichert; die Anmeldung legt nur eine Kopie in der Cloud an, damit ein zweites Gerät sie übernehmen kann.',
  },
  pending: {
    en: 'Your account exists but is waiting to be approved. Nothing is stored in the cloud yet — keep learning, everything is saved on this device and will be uploaded once the account is approved.',
    ru: 'Аккаунт создан, но ожидает одобрения. В облаке пока ничего не хранится — продолжайте заниматься: всё сохраняется на этом устройстве и будет загружено после одобрения.',
    uk: 'Обліковий запис створено, але він очікує схвалення. У хмарі поки нічого не зберігається — навчайтеся далі: усе зберігається на цьому пристрої й буде завантажено після схвалення.',
    de: 'Dein Konto besteht, wartet aber auf die Freigabe. In der Cloud liegt noch nichts — lerne ruhig weiter: alles wird auf diesem Gerät gespeichert und nach der Freigabe hochgeladen.',
  },
  blocked: {
    en: 'This account has been blocked and cannot sync. Your progress on this device is untouched.',
    ru: 'Этот аккаунт заблокирован и не может синхронизироваться. Прогресс на этом устройстве не затронут.',
    uk: 'Цей обліковий запис заблоковано, синхронізація неможлива. Прогрес на цьому пристрої не змінено.',
    de: 'Dieses Konto ist gesperrt und kann nicht synchronisieren. Dein Fortschritt auf diesem Gerät bleibt unberührt.',
  },
  unbound: {
    en: 'Connect a profile to the account. Its progress is what gets synced; the other profiles on this device stay local.',
    ru: 'Свяжите профиль с аккаунтом. Синхронизируется именно его прогресс; остальные профили на этом устройстве остаются локальными.',
    uk: "Пов'яжіть профіль з обліковим записом. Синхронізується саме його прогрес; інші профілі на цьому пристрої лишаються локальними.",
    de: 'Verbinde ein Profil mit dem Konto. Sein Fortschritt wird synchronisiert; die anderen Profile auf diesem Gerät bleiben lokal.',
  },
  otherProfile: {
    en: 'The account is connected to a different profile on this device, so nothing is being synced right now. Switch to that profile, or connect this one instead.',
    ru: 'Аккаунт связан с другим профилем на этом устройстве, поэтому сейчас ничего не синхронизируется. Переключитесь на тот профиль или свяжите этот.',
    uk: "Обліковий запис пов'язано з іншим профілем на цьому пристрої, тому зараз нічого не синхронізується. Перейдіть на той профіль або пов'яжіть цей.",
    de: 'Das Konto ist mit einem anderen Profil auf diesem Gerät verbunden, deshalb wird gerade nichts synchronisiert. Wechsle zu jenem Profil oder verbinde dieses.',
  },
  bindConfirm: {
    en: 'This profile already has progress on this device. Connecting it merges that progress with whatever the account holds — nothing is deleted, but the two histories become one. Continue?',
    ru: 'В этом профиле на устройстве уже есть прогресс. Связывание объединит его с тем, что хранится в аккаунте: ничего не удаляется, но две истории станут одной. Продолжить?',
    uk: 'У цьому профілі на пристрої вже є прогрес. Зв’язування об’єднає його з тим, що зберігається в обліковому записі: нічого не видаляється, але дві історії стануть однією. Продовжити?',
    de: 'Dieses Profil hat auf diesem Gerät bereits Fortschritt. Beim Verbinden wird er mit dem Stand des Kontos zusammengeführt — nichts wird gelöscht, aber aus zwei Verläufen wird einer. Fortfahren?',
  },
  bindChecking: {
    en: 'Checking the progress on this device…',
    ru: 'Проверяем прогресс на этом устройстве…',
    uk: 'Перевіряємо прогрес на цьому пристрої…',
    de: 'Der Fortschritt auf diesem Gerät wird geprüft …',
  },
  bindReadFailed: {
    en: 'The progress on this device could not be read, so the profile was not connected. Nothing has changed. Please try again.',
    ru: 'Не удалось прочитать прогресс на этом устройстве, поэтому профиль не связан с аккаунтом. Ничего не изменилось. Попробуйте ещё раз.',
    uk: "Не вдалося прочитати прогрес на цьому пристрої, тому профіль не пов'язано з обліковим записом. Нічого не змінилося. Спробуйте ще раз.",
    de: 'Der Fortschritt auf diesem Gerät konnte nicht gelesen werden, deshalb wurde das Profil nicht verbunden. Es hat sich nichts geändert. Bitte versuche es noch einmal.',
  },
  unsupported: {
    en: 'This browser cannot compress data, so cloud sync is unavailable here. Export and import still work.',
    ru: 'Этот браузер не умеет сжимать данные, поэтому облачная синхронизация здесь недоступна. Экспорт и импорт работают.',
    uk: 'Цей браузер не вміє стискати дані, тому хмарна синхронізація тут недоступна. Експорт та імпорт працюють.',
    de: 'Dieser Browser kann keine Daten komprimieren, deshalb ist die Cloud-Synchronisierung hier nicht verfügbar. Export und Import funktionieren weiterhin.',
  },
  signInUnavailable: {
    en: 'Sign-in is not available on this site right now. Nothing on this device is affected — keep learning and try again later.',
    ru: 'Вход на сайт сейчас недоступен. На этом устройстве ничего не изменилось — продолжайте заниматься и попробуйте войти позже.',
    uk: 'Вхід на сайт зараз недоступний. На цьому пристрої нічого не змінилося — навчайтеся далі й спробуйте увійти пізніше.',
    de: 'Die Anmeldung ist auf dieser Seite gerade nicht möglich. Auf diesem Gerät ändert sich nichts — lerne weiter und versuche es später noch einmal.',
  },
  desktopSignIn: {
    en: 'Sign in on the website first, then create a device code there and paste it below.',
    ru: 'Сначала войдите на сайте, создайте там код устройства и вставьте его ниже.',
    uk: 'Спершу увійдіть на сайті, створіть там код пристрою й вставте його нижче.',
    de: 'Melde dich zuerst auf der Website an, erstelle dort einen Gerätecode und füge ihn unten ein.',
  },
  deleteCloudConfirm: {
    en: 'Delete the copy stored in the cloud? Your progress on this device is not touched.',
    ru: 'Удалить копию, хранящуюся в облаке? Прогресс на этом устройстве не затрагивается.',
    uk: 'Видалити копію, що зберігається в хмарі? Прогрес на цьому пристрої не змінюється.',
    de: 'Die in der Cloud gespeicherte Kopie löschen? Dein Fortschritt auf diesem Gerät bleibt unberührt.',
  },
  deleteAccountConfirm: {
    en: 'Delete the account and everything stored for it? Your progress on this device is not touched. This cannot be undone.',
    ru: 'Удалить аккаунт и все его данные? Прогресс на этом устройстве не затрагивается. Отменить будет нельзя.',
    uk: 'Видалити обліковий запис і всі його дані? Прогрес на цьому пристрої не змінюється. Скасувати буде неможливо.',
    de: 'Konto und alle gespeicherten Daten löschen? Dein Fortschritt auf diesem Gerät bleibt unberührt. Das lässt sich nicht rückgängig machen.',
  },
  syncing: {
    en: 'Syncing…',
    ru: 'Синхронизация…',
    uk: 'Синхронізація…',
    de: 'Wird synchronisiert…',
  },
  syncOk: {
    en: 'Up to date.',
    ru: 'Всё синхронизировано.',
    uk: 'Усе синхронізовано.',
    de: 'Auf dem neuesten Stand.',
  },
  syncFailed: {
    en: 'Sync could not finish ({reason}). It will try again automatically.',
    ru: 'Синхронизация не завершилась ({reason}). Повтор произойдёт автоматически.',
    uk: 'Синхронізацію не завершено ({reason}). Повтор відбудеться автоматично.',
    de: 'Die Synchronisierung wurde nicht abgeschlossen ({reason}). Sie wird automatisch wiederholt.',
  },
  authError: {
    en: 'Sign-in did not complete ({reason}).',
    ru: 'Вход не завершён ({reason}).',
    uk: 'Вхід не завершено ({reason}).',
    de: 'Die Anmeldung wurde nicht abgeschlossen ({reason}).',
  },
} as const;

const PROVIDER_LABEL: Record<string, string> = { google: 'Google', github: 'GitHub' };

const STATUS_KEY = {
  pending: 'account.statusPending',
  approved: 'account.statusApproved',
  blocked: 'account.statusBlocked',
} as const;

/**
 * The account surface.
 *
 * Two things it must never do, both of which are runtime invariants elsewhere in
 * the app: create a profile implicitly (binding always names an existing one),
 * and imply that signing out costs the learner anything. Local progress is
 * untouched by everything on this page except the explicit import.
 */
export default function AccountPanel() {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [session, setSession] = useState<RemoteSession | null>(null);
  const [outcome, setOutcome] = useState<SyncOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [binding, setBinding] = useState<'idle' | 'reading' | 'failed'>('idle');
  const [boundProfile, setBoundProfile] = useState<string | undefined>(undefined);
  const [lastSync, setLastSync] = useState<number | undefined>(undefined);

  const activeProfileId = typeof window === 'undefined' ? '' : getActiveProfileId();

  useEffect(() => {
    void getSession(true).then(setSession);
    // localStorage and location are client-only, so the read has to happen here;
    // queueMicrotask defers the setState out of the effect body — the same idiom
    // the Fortschritt panel uses to restore its saved sub-tab.
    queueMicrotask(() => {
      const state = readSyncState();
      setBoundProfile(state.profileId);
      setLastSync(state.at);
      const failure = new URLSearchParams(window.location.search).get('auth');
      if (failure) setMessage(pick(lang, UI.authError).replace('{reason}', failure));
    });
    // `lang` is read once for the initial message; the effect must not re-run on a language switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function refreshLocalState() {
    const state = readSyncState();
    setBoundProfile(state.profileId);
    setLastSync(state.at);
  }

  async function runSync() {
    setBusy(true);
    setMessage(null);
    const result = await forceSync();
    setOutcome(result);
    refreshLocalState();
    setBusy(false);
  }

  async function bind(accountId: string) {
    setBinding('reading');
    let hasProgress: boolean;
    try {
      const [attempts, cards] = await withReadRetry(
        () => Promise.all([getAttempts(), getCardStates()]),
        { surface: 'konto/verbinden' },
      );
      hasProgress = attempts.length > 0 || Object.keys(cards).length > 0;
    } catch {
      setBinding('failed');
      return;
    }
    // Without a trustworthy answer nothing is connected: a stalled store that reads back empty
    // would merge two histories without the question below.
    if (!hasProgress && (hasSeenData('cards') || hasSeenData('attempts'))) {
      setBinding('failed');
      return;
    }
    setBinding('idle');
    // Only warn when there is genuinely something to merge. A fresh device is
    // the common case and does not need a dialog.
    if (hasProgress && !confirm(pick(lang, UI.bindConfirm))) return;
    bindActiveProfile(accountId);
    refreshLocalState();
    await runSync();
  }

  async function deleteCloudCopy() {
    if (!confirm(pick(lang, UI.deleteCloudConfirm))) return;
    await apiFetch('/api/sync/snapshot', { method: 'DELETE' });
    unbindProfile();
    refreshLocalState();
    setOutcome(null);
  }

  async function signOut() {
    // In the desktop app there is no session to end — the credential is the
    // device token, so signing out means disconnecting this device. Posting to
    // /api/auth/logout there would succeed and change nothing.
    if (isTauri()) {
      setDeviceToken(null);
    } else {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    }
    forgetSession();
    setSession(await getSession(true));
  }

  async function deleteAccount() {
    if (!confirm(pick(lang, UI.deleteAccountConfirm))) return;
    await apiFetch('/api/auth/account', { method: 'DELETE' });
    unbindProfile();
    forgetSession();
    refreshLocalState();
    setSession(await getSession(true));
  }

  if (!session) {
    return <p className="text-sm text-stone-400">…</p>;
  }

  const user = session.user;

  // Signed out.
  if (!session.signedIn || !user) {
    return (
      <div className="space-y-4">
        {/* Its own heading: the panel is one section of /konto, below the local copy. */}
        <h2 className="text-sm font-semibold text-stone-600 dark:text-stone-300">
          {t('account.cloudTitle', uiLang)}
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">{pick(lang, UI.localFirst)}</p>
        {isTauri() ? (
          <>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              {pick(lang, UI.desktopSignIn)}
            </p>
            <DeviceTokens lang={lang} />
          </>
        ) : session.providers.length === 0 ? (
          // No configured provider means the Worker has no OAuth secrets. Mapping
          // over the empty list rendered *nothing*, so /konto ended after the
          // paragraph above and read as a broken page — which is exactly how a
          // secrets-less deploy presents. `bun run deploy:smoke` catches the same
          // state from outside; this is what the learner sees meanwhile.
          <p className="text-sm text-stone-500 dark:text-stone-400">
            {pick(lang, UI.signInUnavailable)}
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {session.providers.map((provider) => (
              <a
                key={provider}
                href={withBase(
                  `/api/auth/${provider}/start?returnTo=${encodeURIComponent('/konto')}`,
                )}
                className="min-h-11 rounded-md bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700"
              >
                {t('account.signIn', uiLang)} · {PROVIDER_LABEL[provider] ?? provider}
              </a>
            ))}
          </div>
        )}
        {message && <p className="text-sm text-red-600 dark:text-red-400">{message}</p>}
      </div>
    );
  }

  const bound = boundProfile === activeProfileId;

  return (
    <div className="space-y-4">
      <h2 className="text-sm font-semibold text-stone-600 dark:text-stone-300">
        {t('account.cloudTitle', uiLang)}
      </h2>
      <section className="rounded-lg border border-stone-200 bg-white p-5 dark:border-stone-700 dark:bg-stone-800">
        <div className="flex flex-wrap items-baseline gap-2">
          <span className="font-semibold">{user.displayName || user.email}</span>
          <span className="rounded bg-stone-100 px-1.5 py-0.5 text-xs font-semibold dark:bg-stone-700">
            {t(STATUS_KEY[user.status], uiLang)}
          </span>
          {user.role === 'owner' && (
            <span className="text-xs text-stone-400">{t('account.owner', uiLang)}</span>
          )}
        </div>
        <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs text-stone-500 sm:grid-cols-[auto_1fr] dark:text-stone-400">
          <dt className="font-semibold">E-Mail</dt>
          <dd className="truncate">{user.email}</dd>
          <dt className="font-semibold">{t('account.accountId', uiLang)}</dt>
          {/* Shown because `bun run progress:pull --account <id>` needs it when the bucket holds more than one. */}
          <dd className="truncate font-mono">{user.id}</dd>
          <dt className="font-semibold">{t('account.boundProfile', uiLang)}</dt>
          <dd className="truncate">
            {boundProfile ? (bound ? getActiveProfile().label : boundProfile) : '—'}
          </dd>
          <dt className="font-semibold">{t('account.lastSync', uiLang)}</dt>
          <dd className="flex flex-wrap items-center gap-x-2">
            <span>
              {lastSync ? new Date(lastSync).toLocaleString('de-DE') : t('account.never', uiLang)}
            </span>
            {/* The force button, demoted to an escape hatch beside the value it
                refreshes (ADR 0007): sync is automatic, this is for certainty. */}
            {bound && user.status === 'approved' && compressionSupported() && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void runSync()}
                className="inline-flex min-h-11 items-center underline decoration-dotted underline-offset-2 hover:text-amber-600 disabled:opacity-50 sm:min-h-0"
              >
                {t('account.sync', uiLang)}
              </button>
            )}
          </dd>
        </dl>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void signOut()}
            className="min-h-11 rounded-md border border-stone-300 px-3 py-1.5 text-sm font-semibold hover:border-amber-500 dark:border-stone-600 sm:min-h-0"
          >
            {t('account.signOut', uiLang)}
          </button>
          {/* Deleting an account needs a browser session; a device token is
              deliberately not allowed to (worker/routes/auth.ts), so the button
              is absent here rather than present and refused. */}
          {!isTauri() && (
            <button
              type="button"
              onClick={() => void deleteAccount()}
              className="min-h-11 rounded-md px-3 py-1.5 text-sm font-medium text-stone-500 hover:text-red-600 dark:text-stone-400 sm:min-h-0"
            >
              {t('account.deleteAccount', uiLang)}
            </button>
          )}
        </div>
      </section>

      {user.status === 'pending' && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-700 dark:bg-amber-950">
          {pick(lang, UI.pending)}
        </p>
      )}
      {user.status === 'blocked' && (
        <p className="rounded-lg border border-stone-300 bg-stone-50 p-4 text-sm dark:border-stone-600 dark:bg-stone-900">
          {pick(lang, UI.blocked)}
        </p>
      )}

      {user.status === 'approved' && !compressionSupported() && (
        <p className="rounded-lg border border-stone-300 bg-stone-50 p-4 text-sm dark:border-stone-600 dark:bg-stone-900">
          {pick(lang, UI.unsupported)}
        </p>
      )}

      {user.status === 'approved' && compressionSupported() && (
        <section className="rounded-lg border border-stone-200 bg-white p-5 dark:border-stone-700 dark:bg-stone-800">
          {!boundProfile && (
            <p className="mb-3 text-sm text-stone-500 dark:text-stone-400">
              {pick(lang, UI.unbound)}
            </p>
          )}
          {boundProfile && !bound && (
            <p className="mb-3 text-sm text-stone-500 dark:text-stone-400">
              {pick(lang, UI.otherProfile)}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {bound ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    unbindProfile();
                    refreshLocalState();
                  }}
                  className="min-h-11 rounded-md border border-stone-300 px-3 py-1.5 text-sm font-semibold hover:border-amber-500 dark:border-stone-600 sm:min-h-0"
                >
                  {t('account.disconnect', uiLang)}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteCloudCopy()}
                  className="min-h-11 rounded-md px-3 py-1.5 text-sm font-medium text-stone-500 hover:text-red-600 dark:text-stone-400 sm:min-h-0"
                >
                  {t('account.deleteCloud', uiLang)}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy || binding === 'reading'}
                onClick={() => void bind(user.id)}
                className="min-h-11 rounded-md bg-amber-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50 sm:min-h-0"
              >
                {t('account.connect', uiLang)} · {getActiveProfile().label}
              </button>
            )}
          </div>

          {binding === 'failed' && (
            <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300">
              {pick(lang, UI.bindReadFailed)}{' '}
              <button
                type="button"
                onClick={() => void bind(user.id)}
                className="inline-flex min-h-11 items-center font-semibold underline hover:no-underline sm:min-h-0"
              >
                {t('persist.loadRetry', uiLang)}
              </button>
            </p>
          )}
          <p className="mt-3 text-sm text-stone-500 dark:text-stone-400">
            {binding === 'reading'
              ? pick(lang, UI.bindChecking)
              : busy
                ? pick(lang, UI.syncing)
                : outcome?.state === 'ok'
                  ? pick(lang, UI.syncOk)
                  : outcome && outcome.state !== 'off'
                    ? pick(lang, UI.syncFailed).replace(
                        '{reason}',
                        outcome.state === 'error' ? outcome.reason : outcome.state,
                      )
                    : ''}
          </p>
          {message && <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">{message}</p>}
        </section>
      )}

      {/* In the browser this issues codes; in the desktop app it is where one is
          pasted, and where it can be disconnected again — so it stays visible
          there whether or not a device is currently connected. */}
      {(isTauri() || user.status === 'approved') && <DeviceTokens lang={lang} />}

      {/* `via` and not `role`: a device token belongs to an owner too, but the
          admin API refuses it, so rendering the queue there would show an
          empty table and no way to act. */}
      {user.role === 'owner' && session.via !== 'token' && (
        <OwnerUsers lang={lang} selfId={user.id} />
      )}
    </div>
  );
}
