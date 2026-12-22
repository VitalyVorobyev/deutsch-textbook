/**
 * Words German spells two ways, both correct and ranked equal: the closed list behind the rule
 * that a learner is not marked wrong for the spelling an item happens not to list.
 *
 * Source: Rat für deutsche Rechtschreibung, Amtliches Regelwerk, § 39 E3 and the word list. A pair
 * belongs here only when the official list gives both forms as free variants of one word.
 *
 * The comparison is made against one accepted rendering at a time, by rewriting the learner's
 * text to the form that rendering uses (`respellLike`) — never by folding both sides to a third
 * form. A text with no listed form comes back untouched, so every other verdict, slip and
 * attribution stays what it was, and an item's `key_tokens` keep matching the words its author
 * wrote.
 *
 * A whole cardinal in figures and in words (`9`, `neun`) is the same kind of pair and is read the
 * same way, in a sentence only: a gap or a cell may be asking for the word.
 */

/**
 * The text before a position ends a sentence — or a colon, after which German capitalizes a
 * full sentence and lower-cases a fragment, so a learner cannot know which the author chose. A
 * quote or a dialogue dash may stand between the boundary and the position.
 */
export const OPENS_SENTENCE = /(?:^|[.!?…:])[\s"'„“”»«‚‘’()[\]–—-]*$/u;

interface Variant {
  /** the split and the joined spelling, or a number in words and in figures */
  forms: readonly [string, string];
  /**
   * The split form also has a literal reading the joined one cannot spell — *auf Grund laufen*,
   * *in Frage 3*, *auf Seiten 3 und 4*, *mit Hilfe* with nothing after it. The split form is then
   * taken where the item writes the joined one, and not the reverse.
   */
  splitIsAmbiguous?: true;
}

const UNITS =
  'null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn'.split(
    ' ',
  );
const TENS = 'zwanzig dreißig vierzig fünfzig sechzig siebzig achtzig neunzig'.split(' ');

function cardinal(n: number): string {
  if (n === 100) return 'hundert';
  if (n < 20) return UNITS[n]!;
  const unit = n % 10;
  const tens = TENS[Math.floor(n / 10) - 2]!;
  return unit === 0 ? tens : `${unit === 1 ? 'ein' : UNITS[unit]}und${tens}`;
}

/** The cardinals 0–100, words first. 1 is `ein`, and only before *Uhr*: elsewhere it is an article. */
const NUMBERS: readonly Variant[] = Array.from({ length: 101 }, (_, n) => ({
  forms: [n === 1 ? 'ein' : cardinal(n), String(n)] as const,
}));

const VARIANTS: readonly Variant[] = [
  { forms: ['zu Hause', 'zuhause'] },
  { forms: ['nach Hause', 'nachhause'] },
  { forms: ['noch mal', 'nochmal'] },
  { forms: ['so dass', 'sodass'] },
  { forms: ['zu Gunsten', 'zugunsten'] },
  { forms: ['zu Grunde', 'zugrunde'] },
  { forms: ['im Stande', 'imstande'] },
  { forms: ['auf Grund', 'aufgrund'], splitIsAmbiguous: true },
  { forms: ['auf Seiten', 'aufseiten'], splitIsAmbiguous: true },
  { forms: ['an Stelle', 'anstelle'], splitIsAmbiguous: true },
  { forms: ['in Frage', 'infrage'], splitIsAmbiguous: true },
  { forms: ['mit Hilfe', 'mithilfe'], splitIsAmbiguous: true },
];

const BY_FORM = new Map(
  [...VARIANTS, ...NUMBERS].flatMap((variant) =>
    variant.forms.map((form, side) => [form, { variant, side: side as 0 | 1 }] as const),
  ),
);

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const isFigure = (form: string) => /^\d/.test(form);

/**
 * Any listed form as a whole word, its first letter in either case, after the character before it.
 * A figure inside `9:30`, `2,5` or `3-mal` is not a whole word.
 */
const FORM_RE = new RegExp(
  `(^|[^\\p{L}\\p{N}.,:-])(${[...BY_FORM.keys()]
    .map((form) => {
      const either = `[${upperFirst(form)[0]}${form[0]}]${form.slice(1).replace(' ', '\\s+')}`;
      return form === 'ein' || form === '1' ? `${either}(?=\\s+Uhr(?!\\p{L}))` : either;
    })
    .join('|')})(?![\\p{L}\\p{N}-]|[.,:]\\d)`,
  'gu',
);

/**
 * `text` with every listed word written the way `like` writes it.
 *
 * A capitalized form counts only at a sentence head, where the position demands the capital:
 * mid-sentence *Zuhause* is the noun, a different word from *zuhause*. `fragment` says the text is
 * a gap or a cell rather than a sentence, so its first word stands at no head of its own.
 */
export function respellLike(
  text: string,
  like: string,
  { fragment = false }: { fragment?: boolean } = {},
): string {
  const lookup = (form: string, before: string) => {
    const capital = form !== lowerFirst(form);
    if (capital && (fragment || !OPENS_SENTENCE.test(before))) return undefined;
    const hit = BY_FORM.get(lowerFirst(form).replace(/\s+/g, ' '));
    if (!hit || (fragment && isFigure(hit.variant.forms[1]))) return undefined;
    return { ...hit, capital: capital || (isFigure(form) && OPENS_SENTENCE.test(before)) };
  };

  const written = new Set<string>();
  // `3.` is an ordinal wherever a word may follow it (*am 3. Mai*), so *drei* is never read as it.
  const ordinals = new Set<string>();
  for (const m of like.matchAll(FORM_RE)) {
    const end = m.index + m[0].length;
    const hit = lookup(m[2]!, like.slice(0, end - m[2]!.length));
    if (!hit) continue;
    const form = hit.variant.forms[hit.side];
    written.add(form);
    if (isFigure(form) && like[end] === '.') ordinals.add(form);
  }
  if (written.size === 0) return text;

  return text.replace(FORM_RE, (whole, lead: string, form: string, offset: number) => {
    const hit = lookup(form, text.slice(0, offset + lead.length));
    if (!hit) return whole;
    const { variant, side, capital } = hit;
    const other = variant.forms[side === 0 ? 1 : 0];
    if (written.has(variant.forms[side]) || !written.has(other) || ordinals.has(other))
      return whole;
    if (side === 1 && variant.splitIsAmbiguous) return whole;
    return lead + (capital ? upperFirst(other) : other);
  });
}
