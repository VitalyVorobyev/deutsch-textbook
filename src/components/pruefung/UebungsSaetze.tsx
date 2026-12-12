/**
 * The course's own exam-format sets on a level page, arranged the way the exam is: a card per
 * Übungssatz, its modules in exam order, and one module open at a time, its progress grouped by
 * Teil.
 *
 * **One module is on screen, not all of them.** Every set used to be live at once, one stacked
 * under the next, so the page was a long column of half-started tasks with nothing to say which
 * belonged together. The open module is named in the URL fragment, so a reload, a shared link
 * and the browser's Back button all land where the learner was — and so is a past run opened for
 * its mistakes (`#<module>/<startedAt>`).
 *
 * Each module is the ordinary `ExerciseSet`, which logs its attempts and keeps today's place
 * exactly as it does everywhere else. The one write of its own is a finished run (ADR 0028): when
 * the last item of a round is answered, the round becomes a run — its score and what was given on
 * every item it got wrong — kept with the profile and synced. The answers themselves are already
 * attempts, so a run counts nothing twice and feeds no mastery.
 */
import { useEffect, useRef, useState } from 'react';
import type { ExerciseSet as ExerciseSetData, VisualDocument } from '@da/schema';
import { modulAnker, teile, type Uebungssatz } from '../../lib/exam-practice';
import { ownRun, ownRunsOf, type OwnExamRun } from '../../lib/exam-runs';
import { loadResume } from '../../lib/resume';
import { formatScore } from '../../lib/scoring';
import ExerciseSet from '../exercises/ExerciseSet';
import ProgressLoadError from '../ProgressLoadError';
import RunMistakes from './RunMistakes';
import { CARD, formatDay, MODULE_LABEL } from './shared';
import { useExamRuns } from './useExamRuns';

interface Props {
  saetze: Uebungssatz<ExerciseSetData>[];
  documents: Record<string, VisualDocument>;
}

/** How far today's run of a module got, from the state `ExerciseSet` keeps for it. */
function heute(setId: string, items: ExerciseSetData['items']): number {
  const saved = loadResume<{ answered?: { itemId?: unknown }[] }>(`exset:${setId}`);
  const answered = saved?.answered;
  if (!Array.isArray(answered) || answered.length > items.length) return 0;
  // A run saved against other items is stale, and ExerciseSet will start it over.
  return answered.every((a, i) => a.itemId === items[i]?.id) ? answered.length : 0;
}

function aufgaben(n: number): string {
  return n === 1 ? '1 Aufgabe' : `${n} Aufgaben`;
}

function fehler(n: number): string {
  return n === 1 ? '1 Fehler' : `${n} Fehler`;
}

const satzTitel = (nummer: number | null) => (nummer === null ? 'Übungen' : `Übungssatz ${nummer}`);

/** A run's score as the set's own result card counts it; a module of open tasks only has none. */
const punkte = (run: OwnExamRun): string | null =>
  run.scoreMax > 0 ? `${formatScore(run.score, 'de')}/${run.scoreMax}` : null;

const isToday = (ms: number): boolean => new Date(ms).toDateString() === new Date().toDateString();

/** The fragment of one past run of a module. */
const laufAnker = (run: OwnExamRun): string => `${modulAnker(run.setId)}/${run.startedAt}`;

function useAnker(): string {
  const [anker, setAnker] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    const folgen = () => setAnker(window.location.hash.slice(1));
    window.addEventListener('hashchange', folgen);
    return () => window.removeEventListener('hashchange', folgen);
  }, []);
  return anker;
}

/** The past runs of the open module, newest first, each opening its mistakes. */
function Verlauf({ runs }: { runs: OwnExamRun[] }) {
  if (runs.length === 0) return null;
  return (
    <section className={`${CARD} p-4`} aria-labelledby="uebung-verlauf">
      <h3
        id="uebung-verlauf"
        className="text-sm font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400"
      >
        Verlauf
      </h3>
      <ul className="mt-2 divide-y divide-stone-100 text-sm dark:divide-stone-700/60">
        {runs.map((run) => {
          const score = punkte(run);
          return (
            <li key={run.id}>
              <a
                href={`#${laufAnker(run)}`}
                className="flex min-h-11 items-center justify-between gap-3 hover:text-amber-700 dark:hover:text-amber-400"
              >
                <span>
                  {formatDay(run.finishedAt)}
                  {score && <span className="ml-3 font-semibold tabular-nums">{score}</span>}
                </span>
                <span className="text-stone-500 dark:text-stone-400">
                  {run.mistakes.length > 0
                    ? `${fehler(run.mistakes.length)} ansehen`
                    : score
                      ? 'ohne Fehler'
                      : 'offene Aufgaben'}{' '}
                  <span aria-hidden="true">→</span>
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default function UebungsSaetze({ saetze, documents }: Props) {
  const anker = useAnker();
  const [modulTeil, laufTeil] = anker.split('/');
  const offen = saetze
    .flatMap((satz) => satz.module.map((modul) => ({ satz, modul })))
    .find(({ modul }) => modulAnker(modul.setId) === modulTeil);
  const ansicht = useRef<HTMLDivElement>(null);
  const { runs, failed, retry, keep } = useExamRuns('pruefung/uebungen');

  // A module opened from a card should start at its top, not wherever the picker was scrolled.
  const offenId = offen ? anker : undefined;
  useEffect(() => {
    if (offenId) ansicht.current?.scrollIntoView({ block: 'start' });
  }, [offenId]);

  const loadError = failed && <ProgressLoadError compact onRetry={retry} />;

  if (offen) {
    const { satz, modul } = offen;
    const eigene = ownRunsOf(runs ?? [], modul.setId);
    const lauf = laufTeil ? eigene.find((run) => String(run.startedAt) === laufTeil) : undefined;
    return (
      <div ref={ansicht} className="scroll-mt-20 space-y-4" lang="de">
        <nav
          className="flex flex-wrap items-center gap-x-4 gap-y-2"
          aria-label={satzTitel(satz.nummer)}
        >
          <a
            href="#practice"
            className="text-sm text-stone-500 hover:text-amber-700 dark:text-stone-400 dark:hover:text-amber-400"
          >
            ← Alle Übungssätze
          </a>
          <span className="text-sm font-semibold">{satzTitel(satz.nummer)}</span>
          <ul className="flex flex-wrap gap-1">
            {satz.module.map((m) => {
              const aktiv = m.setId === modul.setId;
              return (
                <li key={m.setId}>
                  <a
                    href={`#${modulAnker(m.setId)}`}
                    aria-current={aktiv ? 'page' : undefined}
                    className={`rounded-full border px-3 py-1 text-sm ${
                      aktiv
                        ? 'border-amber-600 bg-amber-600 font-semibold text-white'
                        : 'border-stone-300 text-stone-600 hover:border-amber-500 dark:border-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {MODULE_LABEL[m.modul]}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        {loadError}
        {laufTeil !== undefined ? (
          <section className="space-y-4" aria-labelledby="uebung-durchgang">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h3 id="uebung-durchgang" className="text-lg font-bold">
                {lauf
                  ? `Durchgang vom ${formatDay(lauf.finishedAt)}`
                  : runs === null && !failed
                    ? 'Lade…'
                    : 'Diesen Durchgang gibt es hier nicht.'}
                {lauf && punkte(lauf) && (
                  <span className="ml-3 tabular-nums text-stone-500 dark:text-stone-400">
                    {punkte(lauf)}
                  </span>
                )}
              </h3>
              <a
                href={`#${modulAnker(modul.setId)}`}
                className="text-sm text-stone-500 hover:text-amber-700 dark:text-stone-400 dark:hover:text-amber-400"
              >
                ← Zurück zu {MODULE_LABEL[modul.modul]}
              </a>
            </div>
            {lauf && <RunMistakes set={modul.set} run={lauf} documents={documents} />}
          </section>
        ) : (
          <>
            <ExerciseSet
              key={modul.setId}
              setId={modul.setId}
              set={modul.set}
              documents={documents}
              teile={teile(modul.set.items)}
              onFinished={(answered) => keep(ownRun(modul.setId, answered, Date.now()))}
            />
            <Verlauf runs={eigene} />
          </>
        )}
      </div>
    );
  }

  return (
    <>
      {loadError}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" lang="de">
        {saetze.map((satz) => (
          <section
            key={satz.nummer ?? 'ohne'}
            className={`${CARD} p-4`}
            aria-label={satzTitel(satz.nummer)}
          >
            <h3 className="font-semibold">{satzTitel(satz.nummer)}</h3>
            <ul className="mt-3 space-y-2">
              {satz.module.map((modul) => {
                const items = modul.set.items;
                const teilListe = teile(items);
                const geschafft = heute(modul.setId, items);
                const zuletzt = ownRunsOf(runs ?? [], modul.setId)[0];
                const unterwegs = geschafft > 0 && geschafft < items.length;
                return (
                  <li key={modul.setId}>
                    <a
                      href={`#${modulAnker(modul.setId)}`}
                      className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-stone-200 px-3 py-2 hover:border-amber-500 dark:border-stone-600 dark:hover:border-amber-500"
                    >
                      <span>
                        <span className="block font-medium">{MODULE_LABEL[modul.modul]}</span>
                        <span className="block text-xs text-stone-500 dark:text-stone-400">
                          {aufgaben(items.length)}
                          {teilListe && teilListe.length > 1 ? ` · ${teilListe.length} Teile` : ''}
                        </span>
                      </span>
                      {/* Today's unfinished round first: it is where the learner left off. Else
                          the last finished run, in the two lines the row already has. */}
                      {unterwegs ? (
                        <span className="shrink-0 text-xs text-amber-700 dark:text-amber-400">
                          heute {geschafft}/{items.length}
                        </span>
                      ) : zuletzt ? (
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-semibold tabular-nums">
                            {punkte(zuletzt) ?? 'geübt'}
                          </span>
                          <span className="block text-xs text-stone-500 dark:text-stone-400">
                            {isToday(zuletzt.finishedAt) ? 'heute' : formatDay(zuletzt.finishedAt)}
                          </span>
                        </span>
                      ) : (
                        geschafft === items.length && (
                          <span className="shrink-0 text-xs font-semibold text-green-700 dark:text-green-400">
                            heute erledigt
                          </span>
                        )
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
