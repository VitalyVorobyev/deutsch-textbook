/**
 * The course search: one field over topics, words, reference pages and reading texts.
 *
 * Opened from the header button or by keyboard (src/layouts/Base.astro), which is also when this
 * module and the index are fetched — no page pays for the search until it is used. A native modal
 * `<dialog>` supplies the focus trap, Escape and the return of the focus to where it was.
 *
 * Results are plain links in the Tab order; the arrow keys move along them, and Enter in the field
 * opens the first.
 */
import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { fetchCorpus } from '../../lib/corpus-client';
import { pick, pickLang } from '../../lib/prefs';
import {
  prepareIndex,
  search,
  type PreparedIndex,
  type SearchHit,
  type SearchIndex,
  type SearchKind,
} from '../../lib/search';
import { t, type StringKey } from '../../lib/strings';
import { withBase } from '../../lib/url';
import { useExplainLang, useUiLang } from '../hooks';

const UI = {
  hint: {
    en: 'A German word or its meaning, a grammar term, a title. You can type ae, oe, ue and ss for ä, ö, ü and ß.',
    ru: 'Немецкое слово или его перевод, грамматический термин, название. Вместо ä, ö, ü и ß можно писать ae, oe, ue и ss.',
    uk: 'Німецьке слово або його переклад, граматичний термін, назва. Замість ä, ö, ü та ß можна писати ae, oe, ue та ss.',
    de: 'Ein deutsches Wort oder seine Bedeutung, ein Grammatikbegriff, ein Titel. Für ä, ö, ü und ß kannst du auch ae, oe, ue und ss schreiben.',
  },
  nothing: {
    en: 'Try only the beginning of the word, or its basic form.',
    ru: 'Попробуйте ввести только начало слова или его начальную форму.',
    uk: 'Спробуйте ввести лише початок слова або його початкову форму.',
    de: 'Versuch es nur mit dem Wortanfang oder mit der Grundform.',
  },
  failed: {
    en: 'The search could not be loaded.',
    ru: 'Не удалось загрузить поиск.',
    uk: 'Не вдалося завантажити пошук.',
    de: 'Die Suche konnte nicht geladen werden.',
  },
};

const GROUP_TITLE: Record<SearchKind, StringKey> = {
  topic: 'nav.themen',
  word: 'search.words',
  reference: 'nav.referenz',
  reading: 'nav.lesetexte',
};

/** Hits shown per kind at first, and how many more each press of „Mehr zeigen“ adds. */
const FIRST = 5;
const MORE = 20;

const prepared = new WeakMap<SearchIndex, PreparedIndex>();
function prepare(index: SearchIndex): PreparedIndex {
  const known = prepared.get(index);
  if (known) return known;
  const fresh = prepareIndex(index);
  prepared.set(index, fresh);
  return fresh;
}

export default function SearchDialog({ url, onClose }: { url: string; onClose: () => void }) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState<PreparedIndex | 'failed' | null>(null);
  const [round, setRound] = useState(0);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState<Partial<Record<SearchKind, number>>>({});

  useEffect(() => {
    dialog.current?.showModal();
    input.current?.focus();
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchCorpus<SearchIndex>(url).then(
      (loaded) => {
        if (!cancelled) setIndex(prepare(loaded));
      },
      () => {
        if (!cancelled) setIndex('failed');
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url, round]);

  const deferred = useDeferredValue(query);
  const ready = index !== null && index !== 'failed';
  const groups = useMemo(() => (ready ? search(index, deferred) : []), [ready, index, deferred]);
  const total = groups.reduce((sum, group) => sum + group.hits.length, 0);
  const asked = deferred.trim() !== '';

  const links = () => [...dialog.current!.querySelectorAll<HTMLAnchorElement>('a[data-hit]')];

  function onKeyDown(event: KeyboardEvent) {
    // The page behind listens on `window` for grading keys; nothing typed here is meant for it.
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && event.target === input.current) {
      event.preventDefault();
      // Not the deferred results of an earlier keystroke.
      if (query === deferred) links()[0]?.click();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const stops: HTMLElement[] = [input.current!, ...links()];
    const at = stops.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    const next = stops[at + (event.key === 'ArrowDown' ? 1 : -1)];
    next?.focus();
    next?.scrollIntoView({ block: 'nearest' });
  }

  let body: ReactNode;
  if (index === 'failed') {
    body = (
      <p role="alert" className="py-3 text-sm text-red-700 dark:text-red-300">
        <span lang={lang}>{pick(lang, UI.failed)}</span>{' '}
        <button
          type="button"
          onClick={() => {
            setIndex(null);
            setRound((n) => n + 1);
          }}
          className="min-h-11 font-semibold underline hover:no-underline"
        >
          <span lang={uiLang}>{t('persist.loadRetry', uiLang)}</span>
        </button>
      </p>
    );
  } else if (!asked) {
    body = (
      <>
        <p lang={lang} className="py-3 text-sm text-stone-500 dark:text-stone-400">
          {pick(lang, UI.hint)}
        </p>
        <a
          href={withBase('/entdecken/lesetexte')}
          className="inline-flex min-h-11 items-center text-sm font-medium text-amber-700 hover:underline dark:text-amber-400"
        >
          <span lang={uiLang}>{t('reading.all', uiLang)}&nbsp;→</span>
        </a>
      </>
    );
  } else {
    body = (
      <>
        {groups.map(({ kind, hits }) => {
          const count = shown[kind] ?? FIRST;
          const rest = hits.length - count;
          return (
            <section key={kind} aria-labelledby={`search-${kind}`} className="mb-4">
              <h2
                id={`search-${kind}`}
                lang={uiLang}
                className="pt-2 text-xs font-bold uppercase tracking-wide text-amber-700 dark:text-amber-400"
              >
                {t(GROUP_TITLE[kind], uiLang)}{' '}
                <span className="font-normal text-stone-500 dark:text-stone-400">
                  {hits.length}
                </span>
              </h2>
              <ul>
                {hits.slice(0, count).map((hit) => (
                  <li key={hit.href}>
                    <Hit hit={hit} onFollow={() => dialog.current?.close()} />
                  </li>
                ))}
              </ul>
              {rest > 0 && (
                <button
                  type="button"
                  lang={uiLang}
                  onClick={() => setShown({ ...shown, [kind]: count + MORE })}
                  className="min-h-11 text-sm font-medium text-stone-600 underline decoration-dotted hover:text-amber-700 dark:text-stone-300 dark:hover:text-amber-400"
                >
                  {t('search.more', uiLang).replace('{n}', String(rest))}
                </button>
              )}
            </section>
          );
        })}
        {ready && total === 0 && (
          <p lang={lang} className="py-1 text-sm text-stone-500 dark:text-stone-400">
            {pick(lang, UI.nothing)}
          </p>
        )}
      </>
    );
  }

  return (
    <dialog
      ref={dialog}
      lang={uiLang}
      aria-label={t('search.open', uiLang)}
      onClose={onClose}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        // The dialog's own box is filled by its content, so a click on the element is the backdrop.
        if (event.target === dialog.current) dialog.current.close();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-stone-50 p-0 text-stone-900 backdrop:bg-stone-900/50 sm:mx-auto sm:mt-[8vh] sm:h-auto sm:max-h-[80vh] sm:max-w-2xl sm:rounded-xl sm:border sm:border-stone-200 dark:bg-stone-900 dark:text-stone-100 dark:sm:border-stone-700"
    >
      <div className="flex h-full max-h-[inherit] flex-col pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2 border-b border-stone-200 px-4 py-2 dark:border-stone-700">
          <input
            ref={input}
            // Not `type="search"`: there the first Escape only empties the field in some browsers.
            type="text"
            role="searchbox"
            inputMode="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setShown({});
            }}
            aria-label={t('search.open', uiLang)}
            placeholder={t('search.placeholder', uiLang)}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            className="min-h-11 min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-3 text-base dark:border-stone-600 dark:bg-stone-800"
          />
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label={t('search.close', uiLang)}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100"
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <p role="status" className="pt-2 text-xs text-stone-500 dark:text-stone-400">
            {asked &&
              (ready
                ? total === 0
                  ? t('search.none', uiLang)
                  : t('search.count', uiLang).replace('{n}', String(total))
                : index === null && t('search.loading', uiLang))}
          </p>
          {body}
        </div>
      </div>
    </dialog>
  );
}

function Hit({ hit, onFollow }: { hit: SearchHit; onFollow: () => void }) {
  const lang = useExplainLang();
  const gloss = pick(lang, hit.gloss);
  const { line } = hit;
  return (
    <a
      data-hit
      href={withBase(hit.href)}
      onClick={(event) => {
        // A target on this very page loads nothing, so the dialog has to go by itself.
        if (!event.metaKey && !event.ctrlKey && !event.shiftKey) onFollow();
      }}
      className="-mx-2 flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-stone-100 focus-visible:bg-stone-100 dark:hover:bg-stone-800 dark:focus-visible:bg-stone-800"
    >
      <span className="min-w-0 flex-1">
        <span lang="de" className="font-semibold">
          {hit.title}
        </span>{' '}
        {hit.under && (
          <span lang="de" className="block text-sm text-stone-500 dark:text-stone-400">
            {hit.under}
          </span>
        )}
        {gloss && (
          <span
            lang={pickLang(lang, hit.gloss)}
            className={`text-sm text-stone-500 dark:text-stone-400 ${hit.kind === 'word' ? 'ml-2' : 'line-clamp-2'}`}
          >
            {gloss}
          </span>
        )}
        {line && (
          <span
            lang={typeof line === 'string' ? 'de' : pickLang(lang, line)}
            className="line-clamp-2 text-sm text-stone-600 dark:text-stone-300"
          >
            {typeof line === 'string' ? line : pick(lang, line)}
          </span>
        )}
      </span>
      {hit.level && (
        <span className="shrink-0 text-xs font-semibold text-stone-500 dark:text-stone-400">
          {hit.level}
        </span>
      )}
    </a>
  );
}
