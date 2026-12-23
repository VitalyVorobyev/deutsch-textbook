import { useId } from 'react';
import type { VisualDocument } from '@da/schema';
import { withBase } from '../../lib/url';
import { pick } from '../../lib/prefs';
import { t } from '../../lib/strings';
import { useExplainLang, useUiLang } from '../hooks';

/** Explanation-language strings — one hoisted record per file (docs/adrs/0005-explanation-languages.md). */
const UI = {
  openFull: {
    en: 'Open document at full size',
    ru: 'Открыть документ крупно',
    uk: 'Відкрити документ у повному розмірі',
    de: 'Dokument in voller Größe öffnen',
  },
  textVersion: {
    en: 'Text version of the document',
    ru: 'Текстовая версия документа',
    uk: 'Текстова версія документа',
    de: 'Textfassung des Dokuments',
  },
} as const satisfies Record<string, { en: string; ru: string; uk: string; de: string }>;

/** The two columns of a document and its questions: a text needs the wider one, a picture does not. */
export const stimulusGrid = (document?: VisualDocument): string =>
  document && !document.asset
    ? 'grid gap-5 lg:grid-cols-[1.15fr_0.85fr]'
    : 'grid gap-5 lg:grid-cols-[minmax(18rem,0.85fr)_1.15fr]';

/**
 * A document the app sets as text. It scrolls inside its own box: on a phone the box is half the
 * screen, so the question under a long text stays in reach, and from `lg` on it is what the
 * sticky column beside the questions can show at once. A scrolling box needs a name and a place
 * in the tab order, or the keyboard cannot move it.
 */
function DocumentText({ document }: { document: VisualDocument }) {
  const headingId = useId();
  const paragraphs = 'max-w-[65ch] leading-relaxed';
  return (
    <div
      role="region"
      aria-labelledby={headingId}
      tabIndex={0}
      lang="de"
      className="max-h-[50dvh] space-y-3 overflow-y-auto overscroll-contain rounded-b-lg border-t border-stone-200 bg-white p-3 focus-visible:outline-2 focus-visible:outline-amber-500 sm:p-4 lg:max-h-[calc(100dvh-13rem)] dark:border-stone-700 dark:bg-stone-950"
    >
      <header>
        {document.byline && (
          <p className="text-sm text-stone-500 dark:text-stone-400">{document.byline}</p>
        )}
        <h3 id={headingId} className="text-lg font-bold leading-snug">
          {document.title_de}
        </h3>
      </header>
      {document.transcript.map((entry, index) =>
        typeof entry === 'string' ? (
          <p key={index} className={paragraphs}>
            {entry}
          </p>
        ) : (
          <section
            key={index}
            className={
              entry.letter ? 'rounded-md border border-stone-300 p-3 dark:border-stone-600' : ''
            }
          >
            <h4 className="font-semibold">
              {entry.letter && (
                <span className="mr-2 inline-block min-w-7 rounded bg-stone-800 px-1.5 text-center text-white dark:bg-stone-200 dark:text-stone-900">
                  {entry.letter}
                </span>
              )}
              {entry.heading}
            </h4>
            {entry.text.map((paragraph, i) => (
              <p key={i} className={`mt-1 ${paragraphs}`}>
                {paragraph}
              </p>
            ))}
          </section>
        ),
      )}
    </div>
  );
}

export default function DocumentStimulus({ document }: { document: VisualDocument }) {
  const lang = useExplainLang();
  const uiLang = useUiLang();
  const description = pick(lang, document.description);
  return (
    <figure
      className={`rounded-lg border border-stone-300 bg-stone-50 dark:border-stone-600 dark:bg-stone-900/50 ${
        // A text fills the frame to its edge: on a phone every inset is a word less per line.
        document.asset ? 'p-3' : ''
      }`}
    >
      <figcaption className={document.asset ? 'mb-2' : 'px-3 py-2 sm:px-4'}>
        <span className="block text-xs font-semibold uppercase tracking-wide text-stone-400">
          {t('document.everyday', uiLang)} · {t(`document.genre.${document.genre}`, uiLang)}
        </span>
        {document.asset && (
          <strong lang="de" className="block">
            {document.title_de}
          </strong>
        )}
        <span className="text-sm text-stone-500">{description}</span>
      </figcaption>
      {document.asset ? (
        <>
          <a
            href={withBase(document.asset)}
            target="_blank"
            rel="noreferrer"
            className="block rounded border border-stone-200 bg-white p-2 focus-visible:outline-2 focus-visible:outline-amber-500 dark:border-stone-700 dark:bg-stone-950"
            aria-label={pick(lang, UI.openFull)}
          >
            <img
              src={withBase(document.asset)}
              alt={description}
              className="mx-auto h-auto max-h-[34rem] w-full object-contain"
            />
          </a>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-medium any-pointer-coarse:py-3 text-amber-700 dark:text-amber-300">
              {pick(lang, UI.textVersion)}
            </summary>
            <div
              lang="de"
              className="mt-2 space-y-1 border-l-2 border-stone-300 pl-3 dark:border-stone-600"
            >
              {document.transcript.map((line, index) => (
                <p key={index}>{typeof line === 'string' ? line : null}</p>
              ))}
            </div>
          </details>
        </>
      ) : (
        <DocumentText key={document.title_de} document={document} />
      )}
    </figure>
  );
}
