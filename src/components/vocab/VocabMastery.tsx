import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CardDef, CardRef } from '../../lib/srs';
import { getCardStates, withReadRetry, type CardStates } from '../../lib/store';
import ProgressLoadError from '../ProgressLoadError';
import {
  deckCardRefs,
  masteryCounts,
  rollupWords,
  STRONG_INTERVAL_DAYS,
  type DeckWords,
  type MasteryCounts,
  type WordMastery,
  type WordRollup,
} from '../../lib/vocab-mastery';
import type { VocabGroups } from '../../lib/vocab-groups';
import { pick } from '../../lib/prefs';
import { keepInView } from '../../lib/siehe';
import { t } from '../../lib/strings';
import { WORD_ANCHOR, wordAnchor } from '../../lib/url';
import { useExplainLang, useUiLang } from '../hooks';
import { Tip } from '../Tip';

const ORDER: WordMastery[] = ['new', 'learning', 'established', 'strong'];
const COLORS: Record<WordMastery, string> = {
  new: 'bg-stone-200 dark:bg-stone-600',
  learning: 'bg-amber-300 dark:bg-amber-700',
  established: 'bg-sky-400 dark:bg-sky-700',
  strong: 'bg-emerald-500 dark:bg-emerald-700',
};
const LABELS: Record<WordMastery, { en: string; ru: string; uk: string; de: string }> = {
  new: { en: 'New', ru: 'Новые', uk: 'Нові', de: 'Neu' },
  learning: { en: 'Learning', ru: 'Изучаются', uk: 'Вивчаються', de: 'Im Lernen' },
  established: { en: 'Established', ru: 'Закрепляются', uk: 'Закріплюються', de: 'Gefestigt' },
  strong: { en: 'Strong', ru: 'Прочные', uk: 'Міцні', de: 'Sicher' },
};

/** What each counted status means — the rule `wordMastery` applies, worded for the learner. */
const DEFINITIONS: Record<
  Exclude<WordMastery, 'new'>,
  { en: string; ru: string; uk: string; de: string }
> = {
  learning: {
    en: 'Learning — practised, but not yet past the learning steps in every direction',
    ru: 'Изучаются — уже в работе, но ещё не прошли этап заучивания во всех направлениях',
    uk: 'Вивчаються — уже в роботі, але ще не пройшли етап заучування в усіх напрямках',
    de: 'Im Lernen — schon geübt, aber noch nicht in jeder Richtung über die Lernschritte hinaus',
  },
  established: {
    en: 'Established — in regular review in every direction, interval under {d} days',
    ru: 'Закрепляются — во всех направлениях в регулярном повторении, интервал меньше {d} дней',
    uk: 'Закріплюються — в усіх напрямках у регулярному повторенні, інтервал менше ніж {d} днів',
    de: 'Gefestigt — in jeder Richtung in der regelmäßigen Wiederholung, Abstand unter {d} Tagen',
  },
  strong: {
    en: 'Strong — in regular review in every direction, interval {d} days or more',
    ru: 'Прочные — во всех направлениях в регулярном повторении, интервал от {d} дней',
    uk: 'Міцні — в усіх напрямках у регулярному повторенні, інтервал від {d} днів',
    de: 'Sicher — in jeder Richtung in der regelmäßigen Wiederholung, Abstand ab {d} Tagen',
  },
};
const COUNTED = ['learning', 'established', 'strong'] as const;
const NUMBER_COLORS: Record<(typeof COUNTED)[number], string> = {
  learning: 'text-amber-700 dark:text-amber-400',
  established: 'text-sky-700 dark:text-sky-400',
  strong: 'text-emerald-700 dark:text-emerald-400',
};

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  legendAria: {
    en: 'Vocabulary status legend',
    ru: 'Легенда статусов слов',
    uk: 'Легенда статусів слів',
    de: 'Legende: Lernstand der Wörter',
  },
  uniqueWords: {
    en: 'These are the unique headwords in the course: two card directions count as one word.',
    ru: 'Показаны уникальные слова курса: два направления карточек считаются одним словом.',
    uk: 'Тут показано окремі слова курсу: два напрямки карток рахуються як одне слово.',
    de: 'Gezählt werden die einzelnen Wörter des Kurses: Die beiden Kartenrichtungen zählen als ein Wort.',
  },
  currentlyAuthored: {
    en: 'currently authored',
    ru: 'сейчас в курсе',
    uk: 'зараз у курсі',
    de: 'bisher im Kurs',
  },
  // A `cards: recognition` word has one card, not two, so it can never show production
  // evidence. Saying so HERE matters more than in VocabTable.astro: an unowned completion
  // deck — exactly what recognition-only entries are for — is only ever reached through
  // /vocab/[id], which renders this component and not that table.
  recognitionOnly: {
    en: 'understand only',
    ru: 'только на понимание',
    uk: 'лише на розуміння',
    de: 'nur verstehen',
  },
  recognitionOnlyWhy: {
    en: 'One card only: this word is here to be understood, not produced.',
    ru: 'Только одна карточка: это слово нужно понимать, а не воспроизводить.',
    uk: 'Лише одна картка: це слово треба розуміти, а не відтворювати.',
    de: 'Nur eine Karte: Dieses Wort sollst du verstehen, nicht selbst verwenden.',
  },
  areaTotal: {
    en: 'Words in this area',
    ru: 'Слов в этом разделе',
    uk: 'Слів у цьому розділі',
    de: 'Wörter in diesem Bereich',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

function MasteryLegend() {
  const lang = useExplainLang();
  return (
    <div
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500"
      aria-label={pick(lang, UI.legendAria)}
    >
      {ORDER.map((status) => (
        <span key={status}>
          <i className={`mr-1 inline-block h-2.5 w-2.5 rounded-full ${COLORS[status]}`} />
          {status === 'new' ? (
            pick(lang, LABELS[status])
          ) : (
            <Tip
              align="left"
              text={pick(lang, DEFINITIONS[status]).replace('{d}', String(STRONG_INTERVAL_DAYS))}
              className="underline decoration-dotted underline-offset-2"
            >
              {pick(lang, LABELS[status])}
            </Tip>
          )}
        </span>
      ))}
    </div>
  );
}

/** `undefined` states means "still reading"; `error` means the read stalled and the
    skeleton below it would otherwise stay forever. Every consumer must distinguish the
    two — a mastery bar drawn from no data is a claim that nothing is learned. */
function useStates() {
  const [states, setStates] = useState<CardStates>();
  const [error, setError] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    void withReadRetry(() => getCardStates(), { surface: 'wortschatz' }).then(
      (s) => {
        setError(false);
        setStates(s);
      },
      () => setError(true),
    );
  }, [round]);
  return {
    states,
    error,
    retry: () => {
      setError(false);
      setRound((r) => r + 1);
    },
  };
}

export function MasteryBar({
  counts,
  compact = false,
}: {
  counts: MasteryCounts;
  compact?: boolean;
}) {
  const lang = useExplainLang();
  const total = ORDER.reduce((n, status) => n + counts[status], 0);
  return (
    <div>
      <div
        className="flex h-2 overflow-hidden rounded-full bg-stone-100 dark:bg-stone-700"
        role="img"
        aria-label={ORDER.map((s) => `${pick(lang, LABELS[s])} ${counts[s]}`).join(', ')}
      >
        {ORDER.map(
          (status) =>
            counts[status] > 0 && (
              <span
                key={status}
                className={COLORS[status]}
                style={{ width: `${(counts[status] / total) * 100}%` }}
              />
            ),
        )}
      </div>
      {!compact && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-500">
          {ORDER.map((status) => (
            <span key={status}>
              <i className={`mr-1 inline-block h-2 w-2 rounded-full ${COLORS[status]}`} />
              {pick(lang, LABELS[status])} {counts[status]}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function DeckSummary({ words }: { words: WordRollup[] }) {
  const uiLang = useUiLang();
  return (
    <div className="mt-3">
      <MasteryBar counts={masteryCounts(words)} compact />
      <p className="mt-1 text-xs text-stone-400">
        {t('vocab.deckSummary', uiLang)
          .replace('{due}', String(words.filter((w) => w.due).length))
          .replace('{strong}', String(words.filter((w) => w.status === 'strong').length))}
      </p>
    </div>
  );
}

/**
 * Every deck's mastery line in the Karten page's deck list, from one island and one store read. The deck
 * cards stay static HTML; each line renders into its card's `[data-deck-summary]` slot through a
 * portal. It was one island per deck, 133 of them, each handed its deck's full built cards, and
 * the page weighed 11.1 MB. A failed read shows one error above the list, not
 * one per deck.
 */
export function DeckMasterySummaries({ decks }: { decks: DeckWords[] }) {
  const { states, error, retry } = useStates();
  const refs = useMemo(
    () => decks.map((deck) => ({ id: deck.id, cards: deckCardRefs(deck) })),
    [decks],
  );
  // client:only — the static deck cards are in the DOM before this first renders.
  const [slots] = useState(
    () =>
      new Map(
        [...document.querySelectorAll<HTMLElement>('[data-deck-summary]')].map((el) => [
          el.dataset.deckSummary!,
          el,
        ]),
      ),
  );
  if (error)
    return (
      <div className="mb-3">
        <ProgressLoadError compact onRetry={retry} />
      </div>
    );
  return (
    <>
      {refs.map(({ id, cards }) => {
        const slot = slots.get(id);
        if (!slot) return null;
        return createPortal(
          states ? (
            <DeckSummary words={rollupWords(cards, states)} />
          ) : (
            <div className="mt-3 h-2 rounded-full bg-stone-100 dark:bg-stone-700" />
          ),
          slot,
          id,
        );
      })}
    </>
  );
}

/** The hash as an element id; one that is no valid encoding names no row. */
function hashId(): string {
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return '';
  }
}

export function VocabWordTable({ cards }: { cards: CardDef[] }) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const { states, error, retry } = useStates();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<WordMastery | 'all'>('all');
  const [pos, setPos] = useState('all');
  // `#wort-…`, from the course search: the row opens and holds its place while the page above settles.
  const [target, setTarget] = useState(() => ({ id: hashId() }));
  useEffect(() => {
    const onHash = () => {
      setQuery('');
      setStatus('all');
      setPos('all');
      setTarget({ id: hashId() });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const loaded = states !== undefined;
  useEffect(() => {
    if (!loaded || !target.id.startsWith(WORD_ANCHOR)) return;
    const row = document.getElementById(target.id);
    if (!(row instanceof HTMLDetailsElement)) return;
    row.open = true;
    row.querySelector('summary')?.focus({ preventScroll: true });
    keepInView(document, row, 'center');
  }, [loaded, target]);
  const words = useMemo(() => (states ? rollupWords(cards, states) : []), [cards, states]);
  const defs = new Map(
    cards.filter((c) => c.dir === 'de-x').map((c) => [`${c.deckId}::${c.de}`, c]),
  );
  const positions = [...new Set(words.map((w) => defs.get(w.key)!.pos))].sort();
  // The headword as the card shows it (`sich gewöhnen` for the key `gewöhnen`) — printed and searched.
  const shown = (w: WordRollup) => defs.get(w.key)!.deShown ?? w.de;
  const visible = words.filter(
    (w) =>
      (status === 'all' || w.status === status) &&
      (pos === 'all' || defs.get(w.key)!.pos === pos) &&
      shown(w).toLocaleLowerCase('de').includes(query.toLocaleLowerCase('de')),
  );
  if (error) return <ProgressLoadError compact onRetry={retry} />;
  if (!states) return <p className="text-sm text-stone-400">{t('vocab.loading', uiLang)}</p>;
  return (
    <div>
      <MasteryBar counts={masteryCounts(words)} />
      <div className="mt-5 flex flex-wrap gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('vocab.search', uiLang)}
          className="min-w-48 flex-1 rounded-md border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-800"
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as WordMastery | 'all')}
          className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-800"
        >
          <option value="all">{t('vocab.allStatuses', uiLang)}</option>
          {ORDER.map((s) => (
            <option key={s} value={s}>
              {pick(lang, LABELS[s])}
            </option>
          ))}
        </select>
        <select
          value={pos}
          onChange={(e) => setPos(e.target.value)}
          className="rounded-md border border-stone-300 bg-white px-3 py-2 text-sm dark:border-stone-600 dark:bg-stone-800"
        >
          <option value="all">{t('vocab.allPos', uiLang)}</option>
          {positions.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </div>
      <div className="mt-4 divide-y divide-stone-200 rounded-lg border border-stone-200 dark:divide-stone-700 dark:border-stone-700">
        {visible.map((word) => {
          const def = defs.get(word.key)!;
          return (
            <details key={word.key} id={wordAnchor(shown(word))} className="group p-3">
              <summary className="flex cursor-pointer list-none items-center gap-3 any-pointer-coarse:-my-3 any-pointer-coarse:py-3">
                <span className={`h-2.5 w-2.5 rounded-full ${COLORS[word.status]}`} />
                <span className="font-semibold">{shown(word)}</span>
                <span className="text-sm text-stone-500">
                  {pick(lang, { en: def.en, ru: def.ru, uk: def.uk })}
                </span>
                {word.recognitionOnly && (
                  <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-stone-500 dark:bg-stone-700 dark:text-stone-300">
                    {pick(lang, UI.recognitionOnly)}
                  </span>
                )}
                {word.due && (
                  <span className="ml-auto rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                    {t('vocab.dueChip', uiLang)}
                  </span>
                )}
                <span className={word.due ? '' : 'ml-auto'}>›</span>
              </summary>
              {word.recognitionOnly && (
                <p className="mt-2 pl-5 text-xs text-stone-400">
                  {pick(lang, UI.recognitionOnlyWhy)}
                </p>
              )}
              <div className="mt-3 grid gap-2 pl-5 text-xs text-stone-500 sm:grid-cols-2">
                {(word.recognitionOnly ? (['de-x'] as const) : (['de-x', 'x-de'] as const)).map(
                  (dir) => {
                    const card = word.directions[dir].card;
                    return (
                      <div key={dir} className="rounded bg-stone-50 p-2 dark:bg-stone-900/50">
                        <b className="text-stone-700 dark:text-stone-300">
                          {t(dir === 'de-x' ? 'vocab.dirRecognize' : 'vocab.dirProduce', uiLang)}
                        </b>
                        <p className="mt-1">
                          {card
                            ? t('vocab.cardStats', uiLang)
                                .replace('{reps}', String(card.reps))
                                .replace('{days}', String(card.scheduled_days))
                                .replace('{lapses}', String(card.lapses))
                            : t('vocab.notStarted', uiLang)}
                        </p>
                        {card?.due && (
                          <p>
                            {t('vocab.dueDate', uiLang).replace(
                              '{date}',
                              new Date(card.due).toLocaleDateString('de-DE'),
                            )}
                          </p>
                        )}
                      </div>
                    );
                  },
                )}
              </div>
            </details>
          );
        })}
        {visible.length === 0 && (
          <p className="p-4 text-sm text-stone-400">{t('vocab.emptyFilter', uiLang)}</p>
        )}
      </div>
    </div>
  );
}

// Card states come in as a prop (not via useStates) so the Fortschritt import
// flow's refresh() re-renders the bars with the merged data. Group titles are
// chrome-string keys (src/lib/vocab-groups.ts), rendered here in the
// profile's UI language.
//
// Only the first group (the per-level bars) is open by default; the per-topic
// and per-POS breakdowns sit behind one <details>.
export function VocabularyProgress({
  cards,
  groups,
  states,
}: {
  cards: readonly CardRef[];
  groups: VocabGroups;
  states: CardStates;
}) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const renderGroup = (group: VocabGroups[number]) => (
    <div key={group.title} className="mt-5">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-400">
        {t(group.title, uiLang)}
        {group.title === 'filter.level' && (
          <span className="ml-2 font-normal normal-case tracking-normal">
            · {pick(lang, UI.currentlyAuthored)}
          </span>
        )}
      </h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {group.items.map((item) => {
          const ids = new Set(item.cardIds);
          const words = rollupWords(
            cards.filter((card) => ids.has(card.id)),
            states,
          );
          if (!words.length) return null;
          const counts = masteryCounts(words);
          return (
            <div key={item.id} className="rounded-md bg-stone-50 p-3 dark:bg-stone-900/50">
              <div className="mb-2 flex items-baseline justify-between gap-2 text-sm">
                <span className="min-w-0 font-medium">{item.label}</span>
                {/* learning – established – strong / total; the bar's own label reads the
                    statuses out, so a screen reader is given the total only */}
                <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-stone-400">
                  <span aria-hidden="true">
                    {COUNTED.map((status, i) => (
                      <span key={status}>
                        {i > 0 && ' – '}
                        <Tip
                          text={pick(lang, DEFINITIONS[status]).replace(
                            '{d}',
                            String(STRONG_INTERVAL_DAYS),
                          )}
                          className={NUMBER_COLORS[status]}
                        >
                          {counts[status]}
                        </Tip>
                      </span>
                    ))}
                    {' / '}
                    <Tip text={pick(lang, UI.areaTotal)}>{words.length}</Tip>
                  </span>
                  <span className="sr-only">{`${pick(lang, UI.areaTotal)}: ${words.length}`}</span>
                </span>
              </div>
              <MasteryBar counts={counts} compact />
            </div>
          );
        })}
      </div>
    </div>
  );
  const [first, ...rest] = groups;
  return (
    <section className="rounded-lg border border-stone-200 bg-white p-6 dark:border-stone-700 dark:bg-stone-800">
      <h2 className="text-sm font-semibold text-stone-600 dark:text-stone-300">
        <Tip
          align="left"
          text={pick(lang, UI.uniqueWords)}
          className="underline decoration-dotted underline-offset-2"
        >
          {t('vocab.byArea', uiLang)}
        </Tip>
      </h2>
      <div className="mt-3">
        <MasteryLegend />
      </div>
      {first && renderGroup(first)}
      {rest.length > 0 && (
        <details className="group mt-5">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-stone-500 hover:text-amber-700 dark:text-stone-400 dark:hover:text-amber-400 sm:min-h-0">
            <span aria-hidden className="text-xs transition-transform group-open:rotate-90">
              ▸
            </span>
            {t('vocab.moreBreakdowns', uiLang)}
          </summary>
          {rest.map(renderGroup)}
        </details>
      )}
    </section>
  );
}
