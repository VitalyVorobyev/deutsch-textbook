import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { pick } from '../lib/prefs';
import {
  REPORT_CATEGORIES,
  REPORT_TEXT_MAX,
  newReportId,
  reportText,
  type LearnerReport,
  type ReportCategory,
  type ReportRef,
} from '../lib/reports';
import { fileReport } from '../lib/store';
import { t, type StringKey } from '../lib/strings';
import { withoutBase } from '../lib/url';
import { useExplainLang, useUiLang } from './hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  label: {
    en: 'What is wrong here?',
    ru: 'Что здесь не так?',
    uk: 'Що тут не так?',
    de: 'Was stimmt hier nicht?',
  },
  remarkLabel: {
    en: 'Your remark',
    ru: 'Ваше замечание',
    uk: 'Ваше зауваження',
    de: 'Deine Anmerkung',
  },
  sent: {
    en: 'Thank you. The report is saved with your progress and goes out with the next sync.',
    ru: 'Спасибо! Сообщение сохранено вместе с прогрессом и уйдёт при следующей синхронизации.',
    uk: 'Дякуємо! Повідомлення збережено разом із прогресом і піде з наступною синхронізацією.',
    de: 'Danke! Die Meldung ist mit deinem Fortschritt gespeichert und geht mit der nächsten Synchronisierung mit.',
  },
  failed: {
    en: 'Could not save the report. Please try again.',
    ru: 'Не удалось сохранить сообщение. Попробуйте ещё раз.',
    uk: 'Не вдалося зберегти повідомлення. Спробуйте ще раз.',
    de: 'Die Meldung konnte nicht gespeichert werden. Bitte versuch es noch einmal.',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

const CATEGORY_LABEL: Record<ReportCategory, StringKey> = {
  mistake: 'report.mistake',
  remark: 'report.remark',
};

/** What a report names; a `page` ref without an id names the page it is filed from. */
export type ReportTarget = { kind: 'page' } | ReportRef;

export interface ReportFormProps {
  target: ReportTarget;
  /** What the learner had answered, when the report is filed from an answered item or card. */
  given?: string;
  /** The page text the learner selected, already cut by `reportQuote`, and its section heading. */
  quote?: string;
  section?: string;
  /** The write. The default keeps the report in the progress store; tests pass their own. */
  save?: (report: LearnerReport) => Promise<void>;
  onCancel: () => void;
  onSent: () => void;
}

/** The thank-you line both report surfaces show once a report is kept. */
export function ReportSent({ className = '' }: { className?: string }) {
  const lang = useExplainLang();
  return (
    <p role="status" className={`text-xs text-stone-500 dark:text-stone-400 ${className}`}>
      {pick(lang, UI.sent)}
    </p>
  );
}

/**
 * The report itself: mistake or remark, a text, Send and Cancel. A report is learner state
 * (ADR 0027): it is kept locally and leaves the device with the next snapshot sync or export, never
 * at the click. It is never an attempt and changes no SRS or evidence state.
 *
 * Every key typed in it stops here, so a session's window-level hotkeys (a flashcard's 1–2 and
 * Enter grade it) never see a keystroke meant for the report.
 */
export function ReportForm({
  target,
  given,
  quote,
  section,
  save = fileReport,
  onCancel,
  onSent,
}: ReportFormProps) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const [category, setCategory] = useState<ReportCategory>('mistake');
  const [draft, setDraft] = useState('');
  const [phase, setPhase] = useState<'open' | 'saving' | 'failed'>('open');
  const fieldId = useId();
  const text = reportText(draft);

  async function send() {
    if (!text || phase === 'saving') return;
    const path = withoutBase(window.location.pathname);
    const ref: ReportRef = 'id' in target ? target : { kind: 'page', id: path };
    const report: LearnerReport = {
      id: newReportId(),
      ts: Date.now(),
      ref,
      text,
      ...(given !== undefined && given !== '' ? { given } : {}),
      lang,
      path,
      category,
      ...(quote ? { quote } : {}),
      ...(quote && section ? { section } : {}),
    };
    setPhase('saving');
    try {
      await save(report);
      onSent();
    } catch {
      setPhase('failed');
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void send();
    }
  }

  return (
    <div className="text-left" onKeyDown={onKeyDown}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={fieldId} className="block text-xs text-stone-500 dark:text-stone-400">
          {pick(lang, category === 'remark' ? UI.remarkLabel : UI.label)}
        </label>
        <div
          role="group"
          aria-label={`${t('report.mistake', uiLang)} / ${t('report.remark', uiLang)}`}
          className="flex shrink-0 rounded-md border border-stone-300 p-0.5 dark:border-stone-600"
        >
          {REPORT_CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              lang={uiLang}
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={`min-h-11 rounded px-2 text-xs font-medium sm:min-h-0 sm:py-0.5 ${
                category === c
                  ? 'bg-stone-800 text-white dark:bg-stone-200 dark:text-stone-900'
                  : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
              }`}
            >
              {t(CATEGORY_LABEL[c], uiLang)}
            </button>
          ))}
        </div>
      </div>
      <textarea
        id={fieldId}
        autoFocus
        rows={3}
        maxLength={REPORT_TEXT_MAX}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className="mt-1.5 w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500 sm:text-sm dark:border-stone-600 dark:bg-stone-900 dark:text-stone-100"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void send()}
          disabled={!text || phase === 'saving'}
          className="min-h-11 rounded-md bg-stone-800 px-3 py-1 text-xs font-semibold text-white hover:bg-stone-700 disabled:opacity-40 dark:bg-stone-200 dark:text-stone-900 dark:hover:bg-stone-300 sm:min-h-0"
        >
          {t('report.send', uiLang)}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-11 rounded-md border border-stone-300 px-3 py-1 text-xs text-stone-600 hover:border-stone-400 dark:border-stone-600 dark:text-stone-300 sm:min-h-0"
        >
          {t('action.cancel', uiLang)}
        </button>
        {phase === 'failed' && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400">
            {pick(lang, UI.failed)}
          </p>
        )}
      </div>
    </div>
  );
}

export interface ReportMistakeProps {
  target: ReportTarget;
  given?: string;
  className?: string;
  save?: (report: LearnerReport) => Promise<void>;
}

/**
 * A quiet "report a mistake" control: a text button that opens `ReportForm` in place, and a
 * one-line confirmation after sending.
 */
export default function ReportMistake({ target, given, className = '', save }: ReportMistakeProps) {
  const uiLang = useUiLang();
  const [phase, setPhase] = useState<'closed' | 'open' | 'sent'>('closed');
  const opener = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);

  useEffect(() => {
    if (phase === 'closed' && returnFocus.current) {
      returnFocus.current = false;
      opener.current?.focus();
    }
  }, [phase]);

  if (phase === 'sent') return <ReportSent className={className} />;

  if (phase === 'closed') {
    return (
      <div className={className}>
        <button
          ref={opener}
          type="button"
          onClick={() => setPhase('open')}
          className="min-h-11 text-xs text-stone-500 underline decoration-dotted underline-offset-2 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 sm:min-h-0"
        >
          {t('report.open', uiLang)}
        </button>
      </div>
    );
  }

  return (
    <div className={className}>
      <ReportForm
        target={target}
        given={given}
        save={save}
        onCancel={() => {
          returnFocus.current = true;
          setPhase('closed');
        }}
        onSent={() => setPhase('sent')}
      />
    </div>
  );
}
