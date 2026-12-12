/**
 * The mistakes of one finished run of an own exam-format module: each item answered wrong, with
 * what the learner gave, the right answer and the item's explanation — the same `Feedback` box the
 * exercise showed when it was answered.
 *
 * The text or the recording the task was about is one click away and rendered by the same
 * components the exercise uses: `DocumentStimulus` for a reading task, `RecordingPlayer` with its
 * transcript open for a listening one. Consecutive mistakes on one text share one of them.
 *
 * The items are read from the set as it is today. A mistake answered on an older revision of its
 * item says so, and one whose item has left the set shows only what was given.
 */
import { useState, type ReactNode } from 'react';
import type { z } from 'zod';
import { answerMatches } from '@da/grading/cloze';
import type {
  ExerciseItem,
  ExerciseSet as ExerciseSetData,
  VisualDocument,
  formItemSchema,
} from '@da/schema';
import { runMistakes, type OwnExamRun, type RunMistake } from '../../lib/exam-runs';
import { teile } from '../../lib/exam-practice';
import { useExplainLang } from '../hooks';
import DocumentStimulus from '../exercises/DocumentStimulus';
import { itemScript } from '../exercises/AudioComprehension';
import { RecordingPlayer } from '../exercises/RecordingPlayer';
import { Feedback } from '../exercises/shared';

type FormItem = z.infer<typeof formItemSchema>;

/** The text a mistake's task was about, as a key that consecutive mistakes can share. */
function stimulusKey(item: ExerciseItem | undefined): string | null {
  if (!item) return null;
  if (item.stimulus) return `doc:${item.stimulus}`;
  if (item.type === 'audio-comprehension') return `audio:${item.recording ?? item.id}`;
  return null;
}

/** A form's given answer, `field=value / field=value`, read back into its fields. */
function formValues(given: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const part of given.split(' / ')) {
    const at = part.indexOf('=');
    if (at > 0) values.set(part.slice(0, at), part.slice(at + 1));
  }
  return values;
}

function Given({ children }: { children: ReactNode }) {
  return (
    <p lang="de" className="mt-2 text-sm">
      <span className="text-stone-500 dark:text-stone-400">Deine Antwort: </span>
      <s className="decoration-red-400">{children}</s>
    </p>
  );
}

function FormMistake({ item, given }: { item: FormItem; given: string }) {
  const lang = useExplainLang();
  const values = formValues(given);
  const wrong = item.fields.filter(
    (field) =>
      !field.given && !answerMatches(values.get(field.id) ?? '', [field.answer, ...field.accept]),
  );
  return (
    <>
      {item.title && (
        <p lang="de" className="font-medium">
          {item.title}
        </p>
      )}
      <ul lang="de" className="mt-2 space-y-1 text-sm">
        {wrong.map((field) => (
          <li key={field.id}>
            <span className="text-stone-500 dark:text-stone-400">{field.label}: </span>
            <s className="decoration-red-400">{values.get(field.id) || '—'}</s>
          </li>
        ))}
      </ul>
      <Feedback
        correct={false}
        correctAnswer={wrong.map((field) => `${field.label}: ${field.answer}`).join(' · ')}
        explain={item.explain}
        lang={lang}
      />
    </>
  );
}

function MistakeBody({ entry }: { entry: RunMistake<ExerciseItem> }) {
  const lang = useExplainLang();
  const { item, mistake } = entry;
  const given = mistake.given.trim() || '—';
  if (!item) {
    return (
      <>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          Diese Aufgabe gibt es im Übungssatz nicht mehr.
        </p>
        <Given>{given}</Given>
      </>
    );
  }
  if (item.type === 'form') return <FormMistake item={item} given={mistake.given} />;
  const question =
    item.type === 'mc' ? item.prompt : item.type === 'audio-comprehension' ? item.question : null;
  const correctAnswer =
    item.type === 'mc' || item.type === 'audio-comprehension'
      ? item.options[item.correct]
      : undefined;
  return (
    <>
      {question && (
        <p lang="de" className="font-medium">
          {question}
        </p>
      )}
      <Given>{given}</Given>
      <Feedback correct={false} correctAnswer={correctAnswer} explain={item.explain} lang={lang} />
    </>
  );
}

/** The document or recording a group of mistakes is about, mounted only when asked for. */
function Stimulus({
  item,
  documents,
}: {
  item: ExerciseItem;
  documents: Record<string, VisualDocument>;
}) {
  const lang = useExplainLang();
  const [open, setOpen] = useState(false);
  const document = item.stimulus ? documents[item.stimulus] : undefined;
  const script = item.type === 'audio-comprehension' ? itemScript(item) : null;
  if (!document && !script) return null;
  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="min-h-11 text-sm font-medium text-stone-600 underline decoration-stone-300 underline-offset-2 hover:text-amber-700 dark:text-stone-300 dark:decoration-stone-600 dark:hover:text-amber-400"
      >
        {document
          ? open
            ? 'Text ausblenden'
            : 'Text ansehen'
          : open
            ? 'Hörtext ausblenden'
            : 'Hörtext anhören und lesen'}
      </button>
      {open && (
        <div className="mt-2">
          {document ? (
            <DocumentStimulus document={document} />
          ) : (
            script && (
              <RecordingPlayer
                script={script}
                maxReplays={item.type === 'audio-comprehension' ? item.max_replays : 1}
                revealed
                lang={lang}
              />
            )
          )}
        </div>
      )}
    </div>
  );
}

interface Group {
  key: string;
  teil: number | null;
  entries: RunMistake<ExerciseItem>[];
}

/** Mistakes in set order, consecutive ones on one text in one group. */
function groupMistakes(set: ExerciseSetData, mistakes: RunMistake<ExerciseItem>[]): Group[] {
  const teilOf = new Map<string, number>();
  for (const teil of teile(set.items) ?? [])
    for (const item of set.items.slice(teil.von, teil.bis)) teilOf.set(item.id, teil.teil);
  const groups: Group[] = [];
  for (const entry of mistakes) {
    const key = stimulusKey(entry.item) ?? `item:${entry.mistake.itemId}`;
    const last = groups.at(-1);
    if (last && last.key === key) last.entries.push(entry);
    else groups.push({ key, teil: teilOf.get(entry.mistake.itemId) ?? null, entries: [entry] });
  }
  return groups;
}

export default function RunMistakes({
  set,
  run,
  documents,
}: {
  set: ExerciseSetData;
  run: OwnExamRun;
  documents: Record<string, VisualDocument>;
}) {
  const mistakes = runMistakes<ExerciseItem>(run, set.items);
  if (mistakes.length === 0) {
    return (
      <p lang="de" className="text-sm text-stone-600 dark:text-stone-300">
        {run.scoreMax > 0
          ? 'In diesem Durchgang war jede bewertete Aufgabe richtig.'
          : 'Dieser Teil hat nur offene Aufgaben: sie werden mit der Musterlösung verglichen, nicht bewertet.'}
      </p>
    );
  }
  return (
    <ol className="space-y-4">
      {groupMistakes(set, mistakes).map((group) => (
        <li
          key={`${group.key}-${group.entries[0]!.mistake.itemId}`}
          className="rounded-lg border border-stone-200 bg-white p-4 dark:border-stone-700 dark:bg-stone-800"
        >
          {group.teil !== null && (
            <p lang="de" className="text-xs font-semibold uppercase tracking-wide text-stone-400">
              Teil {group.teil}
            </p>
          )}
          {group.entries[0]!.item && (
            <Stimulus item={group.entries[0]!.item} documents={documents} />
          )}
          <ul className="mt-2 divide-y divide-stone-100 dark:divide-stone-700/60">
            {group.entries.map((entry) => (
              <li key={entry.mistake.itemId} className="py-3 first:pt-1 last:pb-0">
                {entry.changed && (
                  <p lang="de" className="mb-1 text-xs text-amber-700 dark:text-amber-400">
                    Die Aufgabe wurde seitdem überarbeitet.
                  </p>
                )}
                <MistakeBody entry={entry} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
