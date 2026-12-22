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
 */

/**
 * The text before a position ends a sentence — or a colon, after which German capitalizes a
 * full sentence and lower-cases a fragment, so a learner cannot know which the author chose. A
 * quote or a dialogue dash may stand between the boundary and the position.
 */
export const OPENS_SENTENCE = /(?:^|[.!?…:])[\s"'„“”»«‚‘’()[\]–—-]*$/u;

interface Variant {
  forms: readonly [split: string, joined: string];
  /**
   * The split form also has a literal reading the joined one cannot spell — *auf Grund laufen*,
   * *in Frage 3*, *auf Seiten 3 und 4*, *mit Hilfe* with nothing after it. The split form is then
   * taken where the item writes the joined one, and not the reverse.
   */
  splitIsAmbiguous?: true;
}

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
  VARIANTS.flatMap((variant) =>
    variant.forms.map((form, side) => [form, { variant, side: side as 0 | 1 }] as const),
  ),
);

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Any listed form as a whole word, its first letter in either case, after the character before it. */
const FORM_RE = new RegExp(
  `(^|[^\\p{L}\\p{N}-])(${[...BY_FORM.keys()]
    .map((form) => `[${upperFirst(form)[0]}${form[0]}]${form.slice(1).replace(' ', '\\s+')}`)
    .join('|')})(?![\\p{L}\\p{N}-])`,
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
    return hit && { ...hit, capital };
  };

  const written = new Set<string>();
  for (const m of like.matchAll(FORM_RE)) {
    const hit = lookup(m[2]!, like.slice(0, m.index + m[1]!.length));
    if (hit) written.add(hit.variant.forms[hit.side]);
  }
  if (written.size === 0) return text;

  return text.replace(FORM_RE, (whole, lead: string, form: string, offset: number) => {
    const hit = lookup(form, text.slice(0, offset + lead.length));
    if (!hit) return whole;
    const { variant, side, capital } = hit;
    const other = variant.forms[side === 0 ? 1 : 0];
    if (written.has(variant.forms[side]) || !written.has(other)) return whole;
    if (side === 1 && variant.splitIsAmbiguous) return whole;
    return lead + (capital ? upperFirst(other) : other);
  });
}
