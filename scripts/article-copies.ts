/**
 * Items whose expected German sentence stands word for word in the article of their own topic, for
 * `scripts/giveaway-audit.ts`. A learner can answer such an item from the page just read instead of
 * building the sentence, and the score cannot tell the two apart.
 *
 * Whole sentences are compared, normalised as the grader normalises them and without case. Words
 * and fragments are not: `der` or `am Montag` is in every article.
 */
import type { ExerciseItem } from '@da/schema';
import { normalizeSentence, normalizeTranslation, parseCloze } from '@da/grading/cloze';

/** Shorter sentences (`Ja, gern.`, `Wie geht’s?`) recur everywhere and show nothing. */
const MIN_WORDS = 3;
/** Marks the parts the learner supplies, so that only the sentences holding one are compared. */
const ASKED = '\uE000';
const GAP = /_{2,}|…/;

const key = (sentence: string): string =>
  normalizeTranslation(sentence.replaceAll(ASKED, '')).toLowerCase();

/** The sentences of a German text. Both sides go through this, so its cuts only have to agree. */
function sentences(text: string): string[] {
  return text
    .replace(/\s*\([^()]*\)/g, ' ') // the cue beside a gap
    .split(/(?<=[^\s\d][.!?…]["“”»«']*)\s+|\s+[—–-]\s+|\s*[→·❌✅]\s*|\n/u)
    .map((part) => part.trim().replace(/^(?:[\p{L}\d]+ ?){1,3}:\s+/u, '')) // `Lena: `, `Zum Beispiel: `
    .filter((part) => key(part).split(' ').length >= MIN_WORDS);
}

/** Every sentence an article shows, running text, table cells and examples in italics alike. */
export function articleSentences(mdx: string): Set<string> {
  const blocks: string[] = [];
  let paragraph: string[] = [];
  const close = () => {
    if (paragraph.length) blocks.push(paragraph.join(' '));
    paragraph = [];
  };
  for (const raw of mdx.replace(/<[^>]*>/g, '\n\n').split('\n')) {
    const line = raw.trim();
    if (!line || /^(?:[-*+] |\d+\. |#|\||>)/.test(line)) close();
    // A word-order table spreads one sentence over the cells of a row.
    if (line.startsWith('|')) blocks.push(...line.split('|'), line.replaceAll('|', ' '));
    else if (line) paragraph.push(line.replace(/^(?:[-*+] |\d+\. |#+ |> )/, ''));
  }
  close();
  const found = new Set<string>();
  for (const block of blocks) {
    const text = block.replaceAll('**', '');
    const examples = [...text.matchAll(/\*([^*]+)\*/g)].map((match) => match[1]!);
    for (const part of [text.replaceAll('*', ''), ...examples])
      for (const sentence of sentences(part)) found.add(key(sentence));
  }
  return found;
}

/**
 * What an item asks for: one entry per answer, holding its accepted variants, each as a German text
 * in which `ASKED` marks what the learner supplies.
 */
function expectedTexts(item: ExerciseItem): string[][] {
  const whole = (texts: readonly string[]) => [texts.map((text) => mark(text))];
  const mark = (text: string) =>
    sentences(text)
      .map((sentence) => ASKED + sentence)
      .join('\n');
  const fill = (template: string, answer: string) => template.replace(GAP, ASKED + answer);
  switch (item.type) {
    case 'translate':
      return whole([item.answer, ...item.accept]);
    case 'listen':
      return whole([item.text, ...item.accept]);
    case 'order':
      return whole([normalizeSentence(item.words), ...item.accept]);
    case 'cloze': {
      const parts = parseCloze(item.text);
      const variants = Math.max(...parts.map((p) => (p.type === 'gap' ? p.answers.length : 0)));
      return [
        Array.from({ length: variants }, (_, n) =>
          parts
            .map((p) => (p.type === 'text' ? p.value : ASKED + (p.answers[n] ?? p.answers[0])))
            .join(''),
        ),
      ];
    }
    case 'mc': {
      const right = item.options[item.correct]!;
      return GAP.test(item.prompt) ? [[fill(item.prompt, right)]] : whole([right]);
    }
    case 'audio-comprehension':
      return whole([item.options[item.correct]!]);
    case 'table':
      // One entry per asked cell. The sentence frame is the row label or the column header, when
      // either leaves a gap; a cell without one counts only if it is a sentence itself.
      return item.rows.flatMap((row) =>
        row.cells.flatMap((cell, column) => {
          if (cell.given) return [];
          const frame = [row.label.split('→').at(-1)!, item.columns[column] ?? ''].find((text) =>
            GAP.test(text),
          );
          if (frame)
            return [[cell.answer, ...(cell.accept ?? [])].map((answer) => fill(frame, answer))];
          return /[.!?]$/.test(cell.answer) ? whole([cell.answer]) : [];
        }),
      );
    // Matching asks for pairs and a form for single facts; writing and speaking are open.
    case 'match':
    case 'form':
    case 'write':
    case 'speak':
      return [];
  }
}

export interface ArticleCopy {
  /** The asked sentences that stand in the article. */
  found: string[];
  /** How many sentences the item asks for. */
  asked: number;
}

/** The sentences of `item`'s answer that `article` shows, or undefined when it shows none. */
export function articleCopy(
  item: ExerciseItem,
  article: ReadonlySet<string>,
): ArticleCopy | undefined {
  const total: ArticleCopy = { found: [], asked: 0 };
  for (const variants of expectedTexts(item)) {
    // The variant that is copied most: one accepted wording in the article is enough.
    let best: ArticleCopy = { found: [], asked: 0 };
    for (const text of variants) {
      const asked = sentences(text).filter((sentence) => sentence.includes(ASKED));
      const found = asked.filter((sentence) => article.has(key(sentence)));
      if (!best.asked || found.length / asked.length > best.found.length / best.asked)
        best = { found, asked: asked.length };
    }
    total.found.push(
      ...best.found.map((sentence) =>
        sentence.replaceAll(ASKED, '').replace(/^[\s—–„“"]+|[\s“”"]+$/gu, ''),
      ),
    );
    total.asked += best.asked;
  }
  return total.found.length ? total : undefined;
}
