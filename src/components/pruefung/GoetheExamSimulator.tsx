/**
 * The Goethe exam simulator island (`/pruefung/<level>`), showing that level's official sets.
 *
 * It owns four screens — set picker, mode picker, run, result — plus the one state that
 * matters most here: **absence**. The official materials never enter the repository
 * (ADR 0009), so a build made anywhere but the owner's machine serves no manifest at all.
 * That is the normal case, not an error case: the island says plainly that the materials are
 * not on this device and where goethe.de offers them; how they are put on a device is in
 * docs/architecture/exam-trainer.md. No spinner theatre, no player with nothing behind it.
 *
 * The only writes are finished runs and their self-assessment (`useExamRuns`), kept in the
 * profile store and synced with the snapshot (ADR 0028) as what the learner produced and the
 * scores — never a task or a key. Exam results are calibration, never mastery: nothing here
 * touches attempts, the SRS, mastery, tiers or probes.
 *
 * A past run opens on the same result screen a fresh one does, with every item beside the key,
 * as long as the materials are on the device. Without them the level page still lists the runs
 * synced from elsewhere, with their scores, and says why their items cannot be shown.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  EXAM_MANIFEST_URL,
  moduleFreeMax,
  parseExamManifest,
  type ExamManifest,
  type ExamModuleId,
  type ExamRunRecord,
  type ExamSetSpec,
} from '../../lib/exam-sim';
import {
  goetheRun,
  goetheRunsOf,
  goetheRunsOfLevel,
  importLegacyExamHistory,
  withSelfScore,
  type ExamRun,
  type GoetheExamRun,
} from '../../lib/exam-runs';
import { pick } from '../../lib/prefs';
import { getActiveProfileId } from '../../lib/profile';
import { officialPracticeUrl } from '../../lib/pruefung';
import { logExamRuns } from '../../lib/store';
import { withBase } from '../../lib/url';
import { useExplainLang } from '../hooks';
import ProgressLoadError from '../ProgressLoadError';
import ExamFullRun from './ExamFullRun';
import ExamPractice from './ExamPractice';
import ExamResult from './ExamResult';
import ExamRunner from './ExamRunner';
import {
  formatDay,
  formatRunScore,
  moduleKind,
  runnableModules,
  writtenModules,
  CARD,
  LevelBadge,
  MODE_SHORT,
  MODULE_LABEL,
  PRIMARY_BUTTON,
  QUIET_BUTTON,
  type ExamMode,
} from './shared';
import { useExamRuns } from './useExamRuns';

/** Explanation-language strings (docs/adrs/0005-explanation-languages.md). */
const UI = {
  absent: {
    en: 'The official sets open here only where their files have been stored on the device. The Goethe-Institut offers them free of charge on its website. The course’s own practice sets on this page work everywhere.',
    ru: 'Официальные комплекты открываются здесь только там, где их файлы сохранены на устройстве. Гёте-Институт предлагает их бесплатно на своём сайте. Собственные задания курса на этой странице работают везде.',
    uk: 'Офіційні комплекти відкриваються тут лише там, де їхні файли збережено на пристрої. Ґете-Інститут пропонує їх безкоштовно на своєму сайті. Власні завдання курсу на цій сторінці працюють усюди.',
    de: 'Die offiziellen Übungssätze öffnen sich hier nur, wenn ihre Dateien auf dem Gerät gespeichert sind. Das Goethe-Institut bietet sie auf seiner Website kostenlos an. Die eigenen Übungen des Kurses auf dieser Seite funktionieren überall.',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

type Load =
  | { status: 'loading' }
  | { status: 'absent' }
  | { status: 'ready'; manifest: ExamManifest };

type Screen =
  | { kind: 'picker' }
  | { kind: 'setup'; setId: string; module?: ExamModuleId }
  | { kind: 'run'; setId: string; module: ExamModuleId; mode: ExamMode }
  | { kind: 'practice'; setId: string; module: ExamModuleId }
  | { kind: 'fullrun'; setId: string }
  | {
      kind: 'result';
      setId: string;
      module: ExamModuleId;
      /** The run on screen, by id: the kept list is its one copy, so a self-assessment shows. */
      runId: string;
      timedOut: boolean;
    };

/**
 * Runs kept on a device without the materials: their scores and dates. Their items cannot be
 * shown here — the key exists only beside the materials — and the list says so rather than
 * offering a review it cannot give.
 */
function AbsentRuns({ runs }: { runs: GoetheExamRun[] }) {
  return (
    <div className="mt-4 border-t border-stone-200 pt-3 dark:border-stone-700">
      <p className="text-xs text-stone-500 dark:text-stone-400">
        Die einzelnen Aufgaben lassen sich nur dort ansehen, wo die Materialien liegen.
      </p>
      <table className="mt-2 w-full text-sm">
        <tbody>
          {[...runs].reverse().map((run) => (
            <tr key={run.id} className="text-stone-600 dark:text-stone-300">
              <td className="py-1 pr-3">{formatDay(run.finishedAt)}</td>
              <td className="py-1 pr-3">
                {run.setTitle ?? run.setId} · {MODULE_LABEL[run.module]}
              </td>
              <td className="py-1 pr-3">{MODE_SHORT[run.mode]}</td>
              <td className="py-1 tabular-nums">{formatRunScore(run)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The absence state; a level's kept runs open from a toggle in its title row, so a card with
 * history is no taller than one without until the learner asks for the list. */
function AbsenceCard({ runs, level }: { runs: GoetheExamRun[]; level?: string }) {
  const lang = useExplainLang();
  const [open, setOpen] = useState(false);
  return (
    <div lang="de" className={`${CARD} p-6`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p className="font-medium">
          Die offiziellen Materialien sind auf diesem Gerät nicht vorhanden.
        </p>
        {runs.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((was) => !was)}
            className="min-h-11 text-sm font-medium text-stone-600 hover:text-amber-700 dark:text-stone-300 dark:hover:text-amber-400 sm:min-h-0"
          >
            Frühere Durchgänge ({runs.length}) {open ? '▴' : '▾'}
          </button>
        )}
      </div>
      <p lang={lang} className="mt-2 text-sm text-stone-500 dark:text-stone-400">
        {pick(lang, UI.absent)}
      </p>
      {level && (
        <a
          href={officialPracticeUrl(level)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 hover:underline dark:text-sky-400"
        >
          Offizielle Übungssätze auf goethe.de ↗
        </a>
      )}
      {open && runs.length > 0 && <AbsentRuns runs={runs} />}
    </div>
  );
}

/** The newest run of each module, by module — what the set card names beside the module. */
function lastRuns(runs: readonly ExamRun[], setId: string): Map<ExamModuleId, GoetheExamRun> {
  const last = new Map<ExamModuleId, GoetheExamRun>();
  for (const run of runs)
    if (run.kind === 'goethe' && run.setId === setId) last.set(run.module, run);
  return last;
}

function SetCard({
  set,
  runs,
  onChoose,
}: {
  set: ExamSetSpec;
  runs: readonly ExamRun[];
  onChoose: () => void;
}) {
  const last = lastRuns(runs, set.id);
  return (
    <button
      type="button"
      onClick={onChoose}
      className={`${CARD} block w-full p-5 text-left hover:border-amber-500 dark:hover:border-amber-500`}
    >
      <span className="flex flex-wrap items-center gap-2">
        <LevelBadge level={set.level} />
        <span className="font-semibold">{set.title}</span>
      </span>
      <span className="mt-2 flex flex-wrap gap-2">
        {runnableModules(set).map((module) => {
          const run = last.get(module.module);
          return (
            <span
              key={module.module}
              className="rounded-full border border-stone-200 px-2.5 py-0.5 text-xs text-stone-500 dark:border-stone-600 dark:text-stone-400"
            >
              {MODULE_LABEL[module.module]} · {module.timeLimitMin} Min.
              {run && (
                <span className="tabular-nums text-stone-700 dark:text-stone-200">
                  {' '}
                  · zuletzt {formatRunScore(run)}
                </span>
              )}
            </span>
          );
        })}
      </span>
    </button>
  );
}

export default function GoetheExamSimulator({
  level,
  materials = true,
}: {
  level?: string;
  /** false when this build serves no exam materials, so nothing is asked for */
  materials?: boolean;
} = {}) {
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const { runs: kept, failed, retry, keep, show } = useExamRuns('pruefung');
  const history = kept ?? [];
  const [screen, setScreen] = useState<Screen>({ kind: 'picker' });
  // Bumped on every start, so "Noch einmal üben" on the same set+module remounts the runner
  // instead of reusing a component whose sheet is already filled in.
  const [runNonce, setRunNonce] = useState(0);

  useEffect(() => {
    let live = true;
    const settle = (next: Load) => {
      if (live) setLoad(next);
    };
    const answer: Promise<unknown> = materials
      ? fetch(withBase(EXAM_MANIFEST_URL)).then((response) =>
          response.ok ? response.json() : null,
        )
      : Promise.resolve(null);
    answer
      .then((value) => {
        const manifest = parseExamManifest(value);
        // The history this device kept before runs were synced moves into the active profile
        // once, named with its set's level and title wherever the manifest still has the set.
        const facts = new Map(manifest?.sets.map((set) => [set.id, set]) ?? []);
        void importLegacyExamHistory(
          typeof localStorage === 'undefined' ? null : localStorage,
          getActiveProfileId(),
          (setId) => {
            const set = facts.get(setId);
            return set ? { level: set.level, title: set.title } : undefined;
          },
          logExamRuns,
        ).then((imported) => {
          if (live && imported.length > 0) show(imported);
        });
        // A manifest whose sets all lack runnable modules is the absence state too: there is
        // nothing to sit, and a picker with no working card would be worse than saying so.
        // Only this page's level: a level page with no sets of its own says so, whatever else
        // is on the device.
        const sets = manifest
          ? manifest.sets.filter(
              (set) => runnableModules(set).length > 0 && (!level || set.level === level),
            )
          : [];
        settle(
          manifest && sets.length > 0
            ? { status: 'ready', manifest: { ...manifest, sets } }
            : { status: 'absent' },
        );
      })
      .catch(() => settle({ status: 'absent' }));
    return () => {
      live = false;
    };
  }, [level, materials, show]);

  // A sitting owns the page: anything the page shows beside the simulator (the A1 practice
  // sets) hides while a module or the full run is on screen — `[data-exam-aside]` in the page.
  const sitting = screen.kind === 'run' || screen.kind === 'fullrun';
  useEffect(() => {
    const root = document.documentElement;
    if (sitting) root.dataset.examRun = '';
    else delete root.dataset.examRun;
    return () => {
      delete root.dataset.examRun;
    };
  }, [sitting]);

  /** Keep a finished module run, named with its set's level and title, and return the kept run. */
  const record = useCallback(
    (set: ExamSetSpec, record: ExamRunRecord): GoetheExamRun => {
      const run = goetheRun(record, { level: set.level, title: set.title });
      keep(run);
      return run;
    },
    [keep],
  );

  const applySelfScore = useCallback(
    (run: GoetheExamRun, selfScore: number, selfScoreMax: number): GoetheExamRun => {
      const patched = withSelfScore(run, selfScore, selfScoreMax);
      keep(patched);
      return patched;
    },
    [keep],
  );

  const loadError = failed && <ProgressLoadError compact onRetry={retry} />;

  if (load.status === 'loading') {
    return (
      <p lang="de" className="text-sm text-stone-500 dark:text-stone-400">
        Lade…
      </p>
    );
  }
  if (load.status === 'absent') {
    return (
      <>
        {loadError}
        <AbsenceCard runs={goetheRunsOfLevel(history, level)} level={level} />
      </>
    );
  }

  const sets = load.manifest.sets;
  const picker = (
    <>
      {loadError}
      <SetPicker
        sets={sets}
        runs={history}
        onChoose={(id) => setScreen({ kind: 'setup', setId: id })}
      />
    </>
  );
  const activeSet =
    screen.kind === 'picker' ? undefined : sets.find((set) => set.id === screen.setId);
  // A screen naming a set or module the manifest no longer has (a re-ingest between visits)
  // falls back to the picker rather than rendering half a session.
  if (screen.kind !== 'picker' && !activeSet) return picker;

  if (screen.kind === 'run' && activeSet) {
    const module = activeSet.modules.find((entry) => entry.module === screen.module);
    if (module) {
      return (
        <ExamRunner
          key={`${activeSet.id}:${module.module}:${screen.mode}:${runNonce}`}
          set={activeSet}
          module={module}
          mode={screen.mode}
          onFinish={(finished, timedOut) => {
            const run = record(activeSet, finished);
            setScreen({
              kind: 'result',
              setId: run.setId,
              module: run.module,
              runId: run.id,
              timedOut,
            });
          }}
        />
      );
    }
  }

  if (screen.kind === 'practice' && activeSet) {
    const module = activeSet.modules.find((entry) => entry.module === screen.module);
    if (module) {
      return (
        <ExamPractice
          set={activeSet}
          module={module}
          onBack={() => setScreen({ kind: 'setup', setId: activeSet.id, module: module.module })}
        />
      );
    }
  }

  if (screen.kind === 'fullrun' && activeSet) {
    const modules = writtenModules(activeSet);
    if (modules.length > 0) {
      return (
        <ExamFullRun
          set={activeSet}
          modules={modules}
          onRecord={(finished) => record(activeSet, finished)}
          onSelfScore={applySelfScore}
          onExit={() => setScreen({ kind: 'picker' })}
        />
      );
    }
  }

  if (screen.kind === 'result' && activeSet) {
    const module = activeSet.modules.find((entry) => entry.module === screen.module);
    const all = goetheRunsOf(history, activeSet.id, screen.module);
    const at = all.findIndex((entry) => entry.id === screen.runId);
    const run = all[at];
    if (module && run) {
      return (
        <ExamResult
          set={activeSet}
          module={module}
          run={run}
          timedOut={screen.timedOut}
          earlier={all.slice(0, at)}
          onOpen={(earlier) => setScreen({ ...screen, runId: earlier.id, timedOut: false })}
          onSelfScore={
            moduleFreeMax(module) > 0 ? (score, max) => applySelfScore(run, score, max) : undefined
          }
          onAgain={() => setScreen({ kind: 'setup', setId: activeSet.id, module: module.module })}
          onOverview={() => setScreen({ kind: 'picker' })}
        />
      );
    }
  }

  if (screen.kind === 'setup' && activeSet) {
    const modules = runnableModules(activeSet);
    const writtenFull = writtenModules(activeSet);
    // One module means there is nothing to choose; the chip still shows which one it is.
    const selected = screen.module ?? (modules.length === 1 ? modules[0]?.module : undefined);
    const active = modules.find((module) => module.module === selected);
    const priors = active ? goetheRunsOf(history, activeSet.id, active.module) : [];
    const last = priors[priors.length - 1];

    return (
      <section lang="de" className="space-y-4">
        <div className={`${CARD} p-5`}>
          <div className="flex flex-wrap items-center gap-2">
            <LevelBadge level={activeSet.level} />
            <h2 className="font-semibold">{activeSet.title}</h2>
          </div>

          <h3 className="mt-5 text-sm font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
            Modul
          </h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {modules.map((module) => {
              const picked = module.module === selected;
              return (
                <button
                  key={module.module}
                  type="button"
                  aria-pressed={picked}
                  onClick={() =>
                    setScreen({ kind: 'setup', setId: activeSet.id, module: module.module })
                  }
                  className={`min-h-11 rounded-full border px-4 text-sm font-medium ${
                    picked
                      ? 'border-amber-600 bg-amber-600 text-white'
                      : 'border-stone-300 text-stone-600 hover:border-amber-500 dark:border-stone-600 dark:text-stone-300'
                  }`}
                >
                  {MODULE_LABEL[module.module]} · {module.timeLimitMin} Min.
                </button>
              );
            })}
          </div>

          {active && moduleKind(active) === 'practice' && (
            <>
              <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                Üben
              </h3>
              <p className="mt-2 text-sm text-stone-600 dark:text-stone-300">
                Die echte Prüfung ist eine Gruppenprüfung mit zwei Prüfenden — hier gibt es die
                Aufgabenkarten zum Üben, ohne Bewertung und ohne Verlauf.
              </p>
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() =>
                    setScreen({ kind: 'practice', setId: activeSet.id, module: active.module })
                  }
                  className={PRIMARY_BUTTON}
                >
                  Aufgabenkarten ansehen & üben
                </button>
              </div>
            </>
          )}

          {active && moduleKind(active) === 'scored' && (
            <>
              <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                Modus
              </h3>
              {last && (
                <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  Zuletzt bearbeitet am {formatDay(last.finishedAt)}, Ergebnis{' '}
                  {formatRunScore(last)}. Eine Wiederholung misst auch das Gedächtnis für die
                  Aufgaben, nicht nur die Kompetenz.
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setRunNonce((n) => n + 1);
                    setScreen({
                      kind: 'run',
                      setId: activeSet.id,
                      module: active.module,
                      mode: 'pruefung',
                    });
                  }}
                  className={PRIMARY_BUTTON}
                >
                  Prüfungsmodus · {active.timeLimitMin} Min.
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunNonce((n) => n + 1);
                    setScreen({
                      kind: 'run',
                      setId: activeSet.id,
                      module: active.module,
                      mode: 'ueben',
                    });
                  }}
                  className={QUIET_BUTTON}
                >
                  Üben · ohne Zeit
                </button>
              </div>
              <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                Im Prüfungsmodus läuft die Uhr und die Aufnahme läuft einmal durch. Beim Üben wird
                jede Antwort sofort aufgelöst.
              </p>
              {priors.length > 0 && (
                <>
                  <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                    Verlauf
                  </h3>
                  <RunList
                    runs={priors}
                    onOpen={(run) =>
                      setScreen({
                        kind: 'result',
                        setId: activeSet.id,
                        module: run.module,
                        runId: run.id,
                        timedOut: false,
                      })
                    }
                  />
                </>
              )}
            </>
          )}

          {writtenFull.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
                Ganze schriftliche Prüfung
              </h3>
              <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                Hören → Lesen → Schreiben nacheinander im Prüfungsmodus — Ergebnis erst am Ende, wie
                in der Prüfung.
              </p>
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setScreen({ kind: 'fullrun', setId: activeSet.id })}
                  className={QUIET_BUTTON}
                >
                  Komplett starten · ca.{' '}
                  {writtenFull.reduce((sum, module) => sum + module.timeLimitMin, 0)} Min.
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            onClick={() => setScreen({ kind: 'picker' })}
            className={`mt-6 ${QUIET_BUTTON}`}
          >
            Zurück zur Übersicht
          </button>
        </div>
      </section>
    );
  }

  return picker;
}

/** A module's runs, newest first, each opening its result screen again. */
function RunList({
  runs,
  onOpen,
}: {
  runs: GoetheExamRun[];
  onOpen: (run: GoetheExamRun) => void;
}) {
  return (
    <ul className="mt-2 divide-y divide-stone-100 text-sm dark:divide-stone-700/60">
      {[...runs].reverse().map((run) => (
        <li key={run.id}>
          <button
            type="button"
            onClick={() => onOpen(run)}
            className="flex min-h-11 w-full items-center justify-between gap-3 text-left hover:text-amber-700 dark:hover:text-amber-400"
          >
            <span>
              {formatDay(run.finishedAt)}
              <span className="text-stone-500 dark:text-stone-400"> · {MODE_SHORT[run.mode]}</span>
            </span>
            <span className="tabular-nums">
              {formatRunScore(run)} <span aria-hidden="true">→</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function SetPicker({
  sets,
  runs,
  onChoose,
}: {
  sets: ExamSetSpec[];
  runs: readonly ExamRun[];
  onChoose: (setId: string) => void;
}) {
  return (
    <section lang="de" className="space-y-3">
      <h2 className="text-sm font-bold uppercase tracking-wide text-stone-500 dark:text-stone-400">
        Prüfungssatz wählen
      </h2>
      {sets.map((set) => (
        <SetCard key={set.id} set={set} runs={runs} onChoose={() => onChoose(set.id)} />
      ))}
    </section>
  );
}
