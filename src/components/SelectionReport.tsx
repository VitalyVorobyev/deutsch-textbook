import { useEffect, useRef, useState } from 'react';
import { reportQuote, type LearnerReport } from '../lib/reports';
import { t } from '../lib/strings';
import { ReportForm, ReportSent } from './ReportMistake';
import { useUiLang } from './hooks';

/** What a selection is reported as, read the moment it settles (a tap elsewhere clears it). */
interface Picked {
  quote: string;
  section?: string;
  /** viewport position for the button: under the selection's last line, at its end */
  x: number;
  y: number;
}

/** Text in these is the learner's own input or the report UI itself, never page content. */
const EXCLUDED = 'input, textarea, select, [contenteditable], [data-no-report]';
/** Wait for a drag or a handle move to settle before offering the button. */
const SETTLE_MS = 300;
const BUTTON_W = 104;
const EDGE = 8;

/** The heading of the page section a node sits in: the last h1–h3 of `main` before it. */
function sectionOf(main: Element, node: Node): string | undefined {
  let found: HTMLElement | undefined;
  for (const heading of main.querySelectorAll<HTMLElement>('h1, h2, h3')) {
    if (heading.contains(node)) return heading.innerText.trim() || undefined;
    if (heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) found = heading;
    else break;
  }
  return found?.innerText.trim() || undefined;
}

function readSelection(): Picked | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const common = range.commonAncestorContainer;
  const element = common instanceof Element ? common : common.parentElement;
  const main = element?.closest('main');
  if (!element || !main || element.closest(EXCLUDED)) return null;
  const quote = reportQuote(selection.toString());
  if (!quote) return null;
  const rects = range.getClientRects();
  const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
  return { quote, section: sectionOf(main, range.startContainer), x: last.right, y: last.bottom };
}

/**
 * Select any text on a page, and a small "Anmerken" button appears under it; it opens a report
 * that quotes the selection and names its section (ADR 0027). One island per page, in the layout.
 *
 * The button sits below the selection, because the system's own menu (copy, look up) opens above
 * it on iOS and iPadOS. The selection is read when it settles, not when the button is pressed: a
 * tap on a touch screen clears it before the click arrives.
 */
export default function SelectionReport({
  save,
}: {
  /** The write; the default keeps the report in the progress store. Tests pass their own. */
  save?: (report: LearnerReport) => Promise<void>;
}) {
  const uiLang = useUiLang();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [open, setOpen] = useState<Picked | null>(null);
  const [sent, setSent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (open) return;
    const settle = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setPicked(readSelection()), SETTLE_MS);
    };
    // A scroll moves the selection under a fixed button: read it again where it is now.
    const reread = () => setPicked((p) => (p ? readSelection() : p));
    document.addEventListener('selectionchange', settle);
    window.addEventListener('scroll', reread, { passive: true });
    window.addEventListener('resize', reread);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener('selectionchange', settle);
      window.removeEventListener('scroll', reread);
      window.removeEventListener('resize', reread);
    };
  }, [open]);

  useEffect(() => {
    if (!sent) return;
    const done = setTimeout(() => {
      setSent(false);
      setOpen(null);
    }, 3000);
    return () => clearTimeout(done);
  }, [sent]);

  function close() {
    setOpen(null);
    setSent(false);
  }

  if (open) {
    return (
      <div
        data-no-report
        role="dialog"
        aria-label={t('report.selectionTitle', uiLang)}
        className="fixed inset-x-0 bottom-0 z-50 rounded-t-xl border border-stone-200 bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[26rem] sm:rounded-xl sm:pb-4 dark:border-stone-700 dark:bg-stone-800"
      >
        <p lang={uiLang} className="text-xs font-semibold text-stone-700 dark:text-stone-200">
          {t('report.selectionTitle', uiLang)}
        </p>
        <blockquote className="mt-1.5 line-clamp-3 border-l-2 border-amber-500 pl-2.5 text-sm text-stone-700 dark:text-stone-300">
          {open.quote}
        </blockquote>
        {open.section && <p className="mt-1 truncate text-[11px] text-stone-400">{open.section}</p>}
        <div className="mt-3">
          {sent ? (
            <ReportSent />
          ) : (
            <ReportForm
              target={{ kind: 'page' }}
              quote={open.quote}
              section={open.section}
              save={save}
              onCancel={close}
              onSent={() => setSent(true)}
            />
          )}
        </div>
      </div>
    );
  }

  if (!picked) return null;
  const vw = document.documentElement.clientWidth;
  const left = Math.min(Math.max(picked.x - BUTTON_W / 2, EDGE), vw - EDGE - BUTTON_W);
  const top = Math.min(picked.y + 14, window.innerHeight - 56);

  return (
    <button
      type="button"
      data-no-report
      lang={uiLang}
      // Keep a mouse selection alive through the press; on touch it is already read.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        setOpen(picked);
        setPicked(null);
        document.getSelection()?.removeAllRanges();
      }}
      style={{ left, top, width: BUTTON_W }}
      className="fixed z-50 inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-stone-800 px-3 text-xs font-semibold text-white shadow-lg hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-200"
    >
      <span aria-hidden="true">✎</span>
      {t('report.selection', uiLang)}
    </button>
  );
}
