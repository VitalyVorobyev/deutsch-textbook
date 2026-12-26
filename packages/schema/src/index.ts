import { z } from 'zod';
import { CYRILLIC } from './langcheck';

/** CEFR levels covered by the atlas. */
export const LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export const levelSchema = z.enum(LEVELS);
export type Level = z.infer<typeof levelSchema>;

/**
 * The full editorial CEFR axis.
 *
 * `Level` remains the set of levels the course runtime can currently own. The
 * grammar inventory answers a different question — where a structure belongs
 * in the whole language map — and must be able to name an honest C1/C2 gap
 * without making the learner runtime pretend those course levels exist.
 */
export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const cefrLevelSchema = z.enum(CEFR_LEVELS);
export type CefrLevel = z.infer<typeof cefrLevelSchema>;

export const TOPIC_KINDS = ['grammar', 'vocab-field', 'communication', 'phonetics'] as const;
export const CURRICULUM_STRANDS = [
  'foundations',
  'grammar',
  'communication',
  'vocabulary',
] as const;
export type CurriculumStrand = (typeof CURRICULUM_STRANDS)[number];
export const topicKindSchema = z.enum(TOPIC_KINDS);
export type TopicKind = z.infer<typeof topicKindSchema>;

/** Text that exists in both core explanation languages. `uk` (translation
    waves) and `de` (German-medium halves, B1 onward) are optional and fall
    back to `en` at render time (`pick` in src/lib/prefs.ts). Parity is
    enforced per file by the validator, not per record here. */
export const bilingualSchema = z.object({
  en: z.string().min(1),
  ru: z.string().min(1),
  uk: z.string().min(1).optional(),
  de: z.string().min(1).optional(),
});
export type Bilingual = z.infer<typeof bilingualSchema>;

const slug = z.string().regex(/^[a-z0-9-]+$/, 'must be a kebab-case slug');

// ---------------------------------------------------------------------------
// Topic articles (content/topics/<level>/<id>.mdx)
// ---------------------------------------------------------------------------

/**
 * The article file carries **prose and nothing else**. Everything that used to sit in its
 * frontmatter — the titles, the level, the element lists — now lives in the sibling manifest
 * `<id>.topic.yaml` (`topicManifestSchema`, below), because it was stored in two or three places
 * and `scripts/validate.ts` existed partly to keep the copies equal.
 *
 * Strict on purpose: a leftover key is a half-finished migration, and an empty non-strict object
 * would silently accept it. The id is the filename, as it always was.
 */
export const topicArticleSchema = z.strictObject({});
export type TopicArticle = z.infer<typeof topicArticleSchema>;

// ---------------------------------------------------------------------------
// Vocabulary (content/vocab/<id>.yaml)
// ---------------------------------------------------------------------------

export const POS = [
  'noun',
  'verb',
  'adj',
  'adv',
  'prep',
  'conj',
  'pron',
  'num',
  'particle',
  'interj',
  'phrase',
] as const;
export const posSchema = z.enum(POS);

/** The German IPA inventory, in house style — see docs/authoring/lautschrift.md.
    ʁ not r, ASCII g not ɡ, no tie bars; ɑ and the nasal exist only for French
    loans (ʁɛstoˈʁɑ̃ː). The three combining marks (U+0303 nasal, U+032F
    non-syllabic, U+0329 syllabic) are standalone members of the set and written
    as escapes so they don't render glued onto the preceding letter. */
export const IPA_CHARS = /^[aɐɑbçdeəɛfghiɪjklmnŋoøœɔpʁsʃtuʊvxyʏzʒʔˈˌː\u0303\u032F\u0329 ]+$/u;

/** Combining marks may only sit on a base that can carry them. */
const IPA_MARK_BASE: Array<[string, RegExp, string]> = [
  ['̯', /[iɪuʊyʏɐeoaɔ]/, 'non-syllabic mark must follow a vowel (aɪ̯, aʊ̯, ɔʏ̯, uːɐ̯)'],
  ['̩', /[nlmŋ]/, 'syllabic mark must follow n, l, m or ŋ'],
  ['̃', /[aɑɔɛœ]/, 'nasal mark must follow a vowel'],
];

/**
 * Every hard rule of the Lautschrift house style, as human-readable problems.
 * Lives here rather than in scripts/validate.ts so `bun run build` — which checks
 * content against these schemas — enforces it too, and so the look-alike traps get
 * named: ɡ/g and ʁ/r are near-indistinguishable on screen, and a generic "bad
 * character" message costs the author minutes every time.
 */
export function ipaProblems(de: string, ipa: string | undefined): string[] {
  if (!ipa) return [];
  const at = `ipa for "${de}"`;
  const problems: string[] = [];

  if (/[[\]/()]/.test(ipa)) problems.push(`${at} must be bare — the UI adds the brackets`);
  if (ipa !== ipa.trim() || /\s{2,}/.test(ipa)) problems.push(`${at} has stray whitespace`);
  if (ipa !== ipa.normalize('NFC')) problems.push(`${at} is not NFC-normalized`);
  if (ipa === de) problems.push(`${at} is identical to the headword (generator echoed the word?)`);

  // The contract keeps the glottal stop before a word-internal stressed vowel
  // (bəˈʔantvɔʁtn̩) and drops it word-initially — but the two look identical in a
  // transcription, so the wrong one slipped through twice before this check existed.
  if (ipa.startsWith('ʔ'))
    problems.push(`${at} starts with ʔ — a word-initial glottal stop is not transcribed`);
  if (/ɡ/.test(ipa)) problems.push(`${at} uses ɡ (U+0261) — house style is ASCII g`);
  if (/[rʀ]/.test(ipa)) problems.push(`${at} uses r/ʀ — German /r/ is ʁ (ɐ̯ when vocalized)`);
  if (/͡/.test(ipa)) problems.push(`${at} uses a tie bar — write ts / pf / tʃ untied`);

  if (!IPA_CHARS.test(ipa)) {
    const bad = [...new Set(ipa)]
      .filter((c) => !IPA_CHARS.test(c))
      .map((c) => `"${c}" (U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')})`);
    problems.push(`${at} has characters outside the German set: ${bad.join(', ')}`);
  }

  const primary = (ipa.match(/ˈ/g) ?? []).length;
  if (primary === 0) problems.push(`${at} has no primary stress mark ˈ`);
  if (primary > 1 && !/\s/.test(de))
    problems.push(`${at} marks ${primary} primary stresses on one word — use ˌ for secondary`);

  for (const [mark, base, hint] of IPA_MARK_BASE) {
    for (let i = 0; i < ipa.length; i++) {
      if (ipa[i] === mark && (i === 0 || !base.test(ipa[i - 1]!))) {
        problems.push(`${at}: ${hint}`);
        break;
      }
    }
  }
  return problems;
}

/**
 * Verbs whose Präteritum is irregular although their Partizip II ends in -t: the mixed
 * verbs, the modals, and haben/wissen/tun/werden/sein. Closed — the strong verbs need no
 * list, because their Partizip II ends in -en.
 */
export const IRREGULAR_T_VERBS = [
  'bringen',
  'denken',
  'kennen',
  'nennen',
  'rennen',
  'brennen',
  'senden',
  'wenden',
  'wissen',
  'haben',
  'sein',
  'werden',
  'tun',
  'dürfen',
  'können',
  'mögen',
  'müssen',
  'sollen',
  'wollen',
] as const;

/** Inseparable prefixes, which may stack (`miss-ver-stehen`, `an-er-kennen` after its particle). */
export const INSEPARABLE_PREFIXES = [
  'miss',
  'über',
  'unter',
  'wider',
  'hinter',
  'voll',
  'durch',
  'be',
  'ge',
  'er',
  'ver',
  'zer',
  'ent',
  'emp',
] as const;

function isPrefixedForm(word: string, base: string): boolean {
  if (word === base) return true;
  return INSEPARABLE_PREFIXES.some(
    (p) => word.startsWith(p) && isPrefixedForm(word.slice(p.length), base),
  );
}

/**
 * A verb's separable particle and the finite verb behind it, read off `praesens_3sg`: every
 * token after the finite verb but `sich` is the particle (`kauft ein` → `ein` + `kaufen`,
 * `gibt bekannt` → `bekannt` + `geben`, `lebt sich auseinander` → `auseinander` + `leben`).
 * `spaced` says the infinitive writes the particle as a word of its own (`bekannt geben`).
 * Undefined when the infinitive does not begin with the particle the present tense shows — the
 * two fields disagree, and nothing built on them can be trusted.
 */
export function separableSplit(entry: {
  de: string;
  praesens_3sg?: string;
}): { particle: string; finite: string; spaced: boolean } | undefined {
  const infinitive = entry.de.replace(/^sich /, '');
  const particle = (entry.praesens_3sg ?? '')
    .split(' ')
    .slice(1)
    .filter((token) => token !== 'sich');
  if (particle.length === 0) return { particle: '', finite: infinitive, spaced: false };
  const spaced = `${particle.join(' ')} `;
  const joined = particle.join('');
  if (infinitive.startsWith(spaced))
    return { particle: particle.join(' '), finite: infinitive.slice(spaced.length), spaced: true };
  if (infinitive.startsWith(joined))
    return { particle: joined, finite: infinitive.slice(joined.length), spaced: false };
  return undefined;
}

/**
 * Whether a verb entry's Präteritum must be authored: its Partizip II ends in -en (a strong
 * verb), or its finite stem is one of `IRREGULAR_T_VERBS`, bare or behind inseparable
 * prefixes. The separable particle is read off `praesens_3sg` (`wendet an` → `wenden`), so
 * `verbringen`, `anerkennen` and `wehtun` match and `trennen` — `t` + `rennen` — does not.
 */
export function needsPraeteritum(entry: {
  de: string;
  partizip2?: string;
  praesens_3sg?: string;
}): boolean {
  if (entry.partizip2?.endsWith('en')) return true;
  const finite = separableSplit(entry)?.finite ?? entry.de.replace(/^sich /, '');
  return IRREGULAR_T_VERBS.some((base) => isPrefixedForm(finite, base));
}

/**
 * What is wrong with an entry's `forms_accept`: an alternate for a form the entry does not have
 * (no plural, `—`, no Präteritum, an aux already `haben/sein`), a plural alternate without its
 * article, an alternate equal to the main form, or any alternate on a `cards: recognition` entry,
 * which has no Formen card to accept it.
 */
function formsAcceptProblems(entry: {
  cards?: string;
  plural?: string;
  praesens_3sg?: string;
  praeteritum?: string;
  partizip2?: string;
  aux?: string;
  forms_accept?: Partial<
    Record<'plural' | 'praesens_3sg' | 'praeteritum' | 'partizip2' | 'aux', string[]>
  >;
}): string[] {
  const alternates = entry.forms_accept;
  if (!alternates) return [];
  if (entry.cards === 'recognition') {
    return ['is cards: recognition but declares forms_accept — it has no Formen card'];
  }
  const main: Record<string, string | undefined> = {
    plural: entry.plural === '—' ? undefined : entry.plural,
    praesens_3sg: entry.praesens_3sg,
    praeteritum: entry.praeteritum,
    partizip2: entry.partizip2,
    aux: entry.aux === 'haben/sein' ? undefined : entry.aux,
  };
  const problems: string[] = [];
  for (const [key, forms] of Object.entries(alternates)) {
    if (!forms) continue;
    const form = main[key];
    if (form === undefined) {
      problems.push(`has forms_accept.${key} but no ${key} of its own to stand beside`);
      continue;
    }
    for (const alt of forms) {
      if (alt === form) problems.push(`forms_accept.${key} repeats the main form "${form}"`);
      if (key === 'plural' && !alt.startsWith('die ')) {
        problems.push(`forms_accept.plural "${alt}" must carry its article, as plural does`);
      }
    }
  }
  return problems;
}

export const vocabEntrySchema = z
  .object({
    de: z.string().min(1),
    /** Lautschrift: IPA of the headword alone — no article, and bare (the UI adds
        the brackets). Generate with `bun run gen:ipa`, then review. Notation is
        checked in the superRefine below. */
    ipa: z.string().min(1).optional(),
    pos: posSchema,
    /** nouns only */
    gender: z.enum(['m', 'f', 'n']).optional(),
    /** nouns: plural form with article, e.g. "die Äpfel"; "—" if unused */
    plural: z.string().optional(),
    en: z.string().min(1),
    /**
     * Short English translation used only when a RU/UK gloss is shown beside it.
     * `en` remains the complete standalone English prompt.
     */
    en_compact: z.string().min(1).optional(),
    ru: z.string().min(1),
    /** optional Ukrainian gloss (translation waves); no `de` gloss exists —
        a German gloss of a German headword is nonsense */
    uk: z.string().min(1).optional(),
    example_de: z.string().min(1),
    example_en: z.string().min(1),
    example_ru: z.string().min(1),
    example_uk: z.string().min(1).optional(),
    /** verbs */
    partizip2: z.string().optional(),
    aux: z.enum(['haben', 'sein', 'haben/sein']).optional(),
    praesens_3sg: z.string().optional(),
    /**
     * Präteritum, er/sie form, laid out like `praesens_3sg`: the finite verb first, then
     * `sich` and the separable particle as they stand in a main clause (`fuhr ab`,
     * `zog sich an`, `gab bekannt`). Required where the form cannot be derived by the
     * weak rule — `needsPraeteritum` below — and graded by the Formen card.
     */
    praeteritum: z.string().min(1).optional(),
    /**
     * Second standard forms the Formen card must also accept, per form: `die Pizzen` beside
     * `die Pizzas`, `bäckt` beside `backt`, `sandte`/`gesandt` beside `sendete`/`gesendet`, and
     * `aux` for a verb whose Perfekt is standard with the other auxiliary too (`hat geschwommen`).
     * Only a form the entry has may carry alternates; a plural alternate has its article, as
     * `plural` does. Display is the main field's alone — the alternates appear only on the
     * Formen card's answer side, as also correct. Rare, dated and colloquial forms stay out.
     */
    forms_accept: z
      .object({
        plural: z.array(z.string().min(1)).min(1).optional(),
        praesens_3sg: z.array(z.string().min(1)).min(1).optional(),
        praeteritum: z.array(z.string().min(1)).min(1).optional(),
        partizip2: z.array(z.string().min(1)).min(1).optional(),
        aux: z
          .array(z.enum(['haben', 'sein']))
          .min(1)
          .optional(),
      })
      .strict()
      .optional(),
    /** e.g. "+ Akk", "+ Dat", "auf + Akk" */
    valence: z.string().optional(),
    /**
     * Further typed answers the EN/RU→DE production card must accept.
     *
     * `de` is three things at once: the Wortliste key (matched against the manifest
     * character for character), the answer shown on the back, and the answer the
     * learner must type. For most words those coincide. For three classes they do
     * not, and without this field the card marks correct German wrong:
     *  - a reflexive verb — the headword is `ärgern`, but the form a learner should
     *    produce is `sich ärgern`;
     *  - an adjectival noun — `die Deutsche` is one correct form of several, and
     *    `der Deutsche` / `ein Deutscher` are just as right;
     *  - anywhere the article is genuinely optional.
     * A country that takes no article is NOT solved here: it is `pos: phrase`, so no
     * article is demanded of it in the first place.
     */
    accept: z.array(z.string().min(1)).default([]),
    note: bilingualSchema.optional(),
    /**
     * How many flashcards this entry becomes.
     *
     * `both` (the default, and every entry shipped so far) makes the recognition card
     * DE→EN/RU and the production card EN/RU→DE. `recognition` makes only the first, for
     * language the learner must **understand but will never produce** — station
     * announcements, form headings, listing abbreviations, the long tail of a Wortliste.
     *
     * This exists because the two-cards-per-entry rule does not survive B1. The corpus is
     * 1931 entries → 3742 cards today (parse `content/vocab/*.yaml` and count `entries[]`
     * by `cards`; the grep this comment used to quote missed 17 decks that indent
     * differently, and undercounted by 524); `bun scripts/coverage.ts B1` says 1694
     * headwords are still missing, which at two cards each would mean ~7000 cards and
     * ~460 days of introduction at `DAILY_NEW_CARDS = 15` before anything else is added.
     * A queue that long is not a curriculum, and its tail is exactly the receptive
     * vocabulary this field describes.
     *
     * **It is defaulted, never retrofitted.** Card identity is `<deck>::<de>::<direction>`,
     * so flipping a shipped entry to `recognition` would delete the learner's SRS history
     * for its production card. Every existing entry keeps `both` and every existing card id
     * survives; this is for decks authored from here on. `wordMastery` grades a
     * one-direction word on the direction it has — otherwise a recognition-only word would
     * sit at `learning` forever, because "one direction unstarted" is how that state is
     * defined.
     */
    cards: z.enum(['recognition', 'both']).default('both'),
  })
  .superRefine((entry, ctx) => {
    const extendedGloss = (text: string | undefined): boolean =>
      !!text && (/\([^)]{8,}\)/.test(text) || /\s[—–]\s/.test(text));
    if (extendedGloss(entry.en) && [entry.ru, entry.uk].some(extendedGloss) && !entry.en_compact) {
      ctx.addIssue({
        code: 'custom',
        path: ['en_compact'],
        message:
          `"${entry.de}" repeats extended commentary in both halves — add en_compact ` +
          'for the dual-language card surface',
      });
    }
    if (entry.en_compact) {
      if (entry.en_compact.length >= entry.en.length) {
        ctx.addIssue({
          code: 'custom',
          path: ['en_compact'],
          message: `"${entry.de}" en_compact must be shorter than en`,
        });
      }
      if (CYRILLIC.test(entry.en_compact)) {
        ctx.addIssue({
          code: 'custom',
          path: ['en_compact'],
          message: `"${entry.de}" en_compact must not contain Cyrillic`,
        });
      }
    }
    // `accept` feeds exactly one consumer: the typed production card's grader
    // (`checkTypedAnswer`). On a recognition-only entry that card does not exist, so the
    // pair is a contradiction — an author who wrote both meant one of them, and silently
    // ignoring the alternatives is the failure mode `accept` was added to prevent.
    if (entry.cards === 'recognition' && entry.accept.length > 0) {
      ctx.addIssue({
        code: 'custom',
        message:
          `"${entry.de}" is cards: recognition but declares accept — accept only ever feeds ` +
          'the typed production card, which a recognition-only entry does not have',
      });
    }
    if (entry.pos === 'noun' && !entry.gender) {
      ctx.addIssue({
        code: 'custom',
        message: `noun "${entry.de}" must declare gender (m/f/n)`,
      });
    }
    for (const problem of formsAcceptProblems(entry)) {
      ctx.addIssue({ code: 'custom', path: ['forms_accept'], message: `"${entry.de}" ${problem}` });
    }
    if (entry.praeteritum !== undefined && entry.pos !== 'verb') {
      ctx.addIssue({
        code: 'custom',
        path: ['praeteritum'],
        message: `"${entry.de}" is not a verb but has praeteritum`,
      });
    }
    if (entry.pos === 'verb' && entry.praeteritum === undefined && needsPraeteritum(entry)) {
      ctx.addIssue({
        code: 'custom',
        path: ['praeteritum'],
        message:
          `verb "${entry.de}" is strong or mixed (Partizip II "${entry.partizip2 ?? ''}") and ` +
          'must declare praeteritum (er/sie form, laid out like praesens_3sg)',
      });
    }
    if (entry.pos !== 'noun' && (entry.gender || entry.plural)) {
      ctx.addIssue({
        code: 'custom',
        message: `"${entry.de}" is not a noun but has gender/plural`,
      });
    }
    // Sentence-length phrases are exempt: a full-sentence transcription is
    // useless in the table and hostile to author.
    if (entry.pos !== 'phrase' && !entry.ipa) {
      ctx.addIssue({
        code: 'custom',
        message: `"${entry.de}" is missing ipa (Lautschrift) — run \`bun run gen:ipa\``,
      });
    }
    for (const message of ipaProblems(entry.de, entry.ipa)) {
      ctx.addIssue({ code: 'custom', message });
    }
  });
export type VocabEntry = z.infer<typeof vocabEntrySchema>;

export const vocabFileSchema = z.object({
  id: slug,
  title_de: z.string().min(1),
  title_en: z.string().min(1),
  title_ru: z.string().min(1),
  title_uk: z.string().min(1).optional(),
  level: levelSchema,
  entries: z.array(vocabEntrySchema).min(1),
});
export type VocabFile = z.infer<typeof vocabFileSchema>;

// ---------------------------------------------------------------------------
// Exercises (content/exercises/<level>/<set-id>.yaml)
// ---------------------------------------------------------------------------

/** Canonical confusion tag, e.g. "haben-sein" — see the focus-tag table in docs/authoring/focus-tags.md. */
const focusTag = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'must be a kebab-case ASCII focus tag');

export const focusEvidenceSchema = z
  .object({
    /** All retained predicates must match the normalized response. */
    retained: z.array(z.string().min(1)).default([]),
    /** Any failed predicate matching the normalized response is explicit focus failure. */
    failed: z.array(z.string().min(1)).default([]),
    /** Opt-in: match case-sensitively (default: case-insensitive). For an item whose graded
      decision is a capital — `etwas Neues` against the slip `etwas neues`. */
    case_sensitive: z.boolean().optional(),
  })
  .refine((value) => value.retained.length + value.failed.length > 0, {
    message: 'focus_evidence needs at least one retained or failed predicate',
  });

/**
 * The rungs of a task set's ladder, in the order a set climbs them (ADR 0016): what the
 * recording is about, a detail in it, who said it, noticing the target form, and a typed reply.
 */
export const TASK_RUNGS = ['gist', 'detail', 'who', 'form', 'reply'] as const;
export type TaskRung = (typeof TASK_RUNGS)[number];

/** How many plays a recording allows before the answer, when nothing says otherwise. */
export const DEFAULT_MAX_REPLAYS = 3;

const itemBase = {
  id: slug,
  /** Task contract version persisted with attempts. */
  revision: z.number().int().min(1).default(1),
  /** stable curriculum outcomes this item provides evidence for */
  outcomes: z.array(slug).default([]),
  /** intentional preview of a structure taught later in the spine */
  preview: z.boolean().default(false),
  /** task instruction shown above the item, in both explanation languages */
  instruction: bilingualSchema.optional(),
  /** shown when the learner answers incorrectly */
  explain: bilingualSchema.optional(),
  /**
   * The one confusion this item drills (canonical tag from docs/authoring/focus-tags.md).
   * Attempts carry it into the progress log; weakness detection and
   * training prioritization aggregate error rates per tag.
   */
  focus: focusTag.optional(),
  /** Explicit response predicates for focused free-typed items and the cloze/order/table
      islands. Regexes run against the normalized German response (an island's: the sentence
      the learner built); unmatched wrong responses remain unknown. */
  focus_evidence: focusEvidenceSchema.optional(),
  /** CEFR skill this task is intended to practise; distinct from the learner's
      actual response mode persisted with the attempt. */
  target_mode: z
    .enum(['reading', 'writing', 'listening', 'spoken-production', 'spoken-interaction'])
    .optional(),
  /** Optional document shown for this item. It overrides the set-level stimulus. */
  stimulus: z.string().min(1).optional(),
  /** The item's rung on a task set's ladder; required in a task set, meaningless elsewhere. */
  rung: z.enum(TASK_RUNGS).optional(),
};

export const mcItemSchema = z.object({
  ...itemBase,
  type: z.literal('mc'),
  /** German sentence or question; may contain a gap written as ___ */
  prompt: z.string().min(1),
  options: z.array(z.string().min(1)).min(2),
  /** index into options — exactly one correct answer */
  correct: z.number().int().min(0),
  translation: bilingualSchema.optional(),
});

export const clozeItemSchema = z.object({
  ...itemBase,
  type: z.literal('cloze'),
  /** gaps written inline as {{answer}} or {{answer|alternative}} */
  text: z.string().min(1),
  translation: bilingualSchema.optional(),
});

export const matchItemSchema = z.object({
  ...itemBase,
  type: z.literal('match'),
  pairs: z
    .array(
      z.object({
        left: z.string().min(1),
        /** A German↔German pair keeps a plain string. A meaning-side right is a
            per-language record — never a mixed "en / ru" string, which no
            language mode can render and the parity/letter-set checks cannot
            see. The record's `en` doubles as the pair's stable identity in
            Match.tsx, so edit it as carefully as an answer. */
        right: z.union([
          z.string().min(1),
          z
            .object({
              en: z.string().min(1),
              ru: z.string().min(1),
              uk: z.string().min(1).optional(),
            })
            .strict(),
        ]),
      }),
    )
    .min(2)
    // Identity must be unique on both columns — and for the right column,
    // unique as *rendered under every language mode*, not merely as identity:
    // matching keys on the record's `en`, so two rights whose ru (or uk)
    // labels coincide would show the learner two indistinguishable buttons of
    // which one is "wrong". The uk label falls back to en exactly as pick()
    // renders it. (de mode renders en, so the en pass covers it.)
    .superRefine((pairs, ctx) => {
      const lefts = new Set<string>();
      for (const p of pairs) {
        if (lefts.has(p.left))
          ctx.addIssue({
            code: 'custom',
            message: `duplicate left "${p.left}" — pair identity must be unique`,
          });
        lefts.add(p.left);
      }
      for (const mode of ['en', 'ru', 'uk'] as const) {
        const seen = new Set<string>();
        for (const p of pairs) {
          const label =
            typeof p.right === 'string'
              ? p.right
              : mode === 'ru'
                ? p.right.ru
                : mode === 'uk'
                  ? (p.right.uk ?? p.right.en)
                  : p.right.en;
          if (seen.has(label))
            ctx.addIssue({
              code: 'custom',
              message: `duplicate right label "${label}" under ${mode} mode — rights must render distinct in every language`,
            });
          seen.add(label);
        }
      }
    }),
});

export const orderItemSchema = z.object({
  ...itemBase,
  type: z.literal('order'),
  /** tokens in the correct order; the UI shuffles them */
  words: z.array(z.string().min(1)).min(2),
  /** alternative correct sentences (full text, tokens joined by spaces) */
  accept: z.array(z.string().min(1)).default([]),
  translation: bilingualSchema.optional(),
});

export const tableItemSchema = z.object({
  ...itemBase,
  type: z.literal('table'),
  title: z.string().optional(),
  /** column headers; the row label column is implicit */
  columns: z.array(z.string().min(1)).min(1),
  rows: z
    .array(
      z.object({
        label: z.string().min(1),
        cells: z
          .array(
            z.object({
              answer: z.string().min(1),
              /** other forms that are equally correct in this cell (du-imperative `gehe` beside
                  `geh`); never typo tolerance. Graded through `acceptedCellAnswers`. */
              accept: z.array(z.string().min(1)).optional(),
              /** given cells are prefilled and not asked */
              given: z.boolean().default(false),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});

/** Verified form completion: each missing field is an independently scored part. */
export const formItemSchema = z.object({
  ...itemBase,
  type: z.literal('form'),
  title: z.string().min(1).optional(),
  /** German source information from which the missing fields must be extracted. */
  source: z.array(z.string().min(1)).min(1),
  fields: z
    .array(
      z.object({
        id: slug,
        label: z.string().min(1),
        answer: z.string().min(1),
        accept: z.array(z.string().min(1)).default([]),
        given: z.boolean().default(false),
      }),
    )
    .min(2),
});

export const translateItemSchema = z.object({
  ...itemBase,
  type: z.literal('translate'),
  /** source sentence, English version (shown when the explanation language is EN) */
  prompt_en: z.string().min(1),
  /** source sentence, Russian version (shown when the explanation language is RU) */
  prompt_ru: z.string().min(1),
  /** source sentence, Ukrainian version (optional; uk mode falls back to the EN
      prompt). There is deliberately no prompt_de: a German→German translation
      prompt is nonsense, so de mode also falls back to the EN prompt. */
  prompt_uk: z.string().min(1).optional(),
  /** preferred German teaching model; feedback may use a closer accepted rendering */
  answer: z.string().min(1),
  /** equally correct, target-preserving German renderings (e.g. another valid V2 order) */
  accept: z.array(z.string().min(1)).default([]),
  /**
   * The tokens of `answer` whose exact form this item grades — typically the verb
   * form or participle the `focus` tag is about. A near-miss on one of these is a
   * real error (`geflügen` is a wrong participle, not a typo) and is what the focus
   * tag is attributed to; a slip anywhere else is forgiven as spelling.
   *
   * Word order needs no declaration (tokens are compared positionally), and articles
   * and pronouns are protected automatically, so an item usually needs this only when
   * it grades a verb form. See `packages/grading/src/production.ts`.
   */
  key_tokens: z.array(z.string().min(1)).default([]),
});

export const listenItemSchema = z.object({
  ...itemBase,
  type: z.literal('listen'),
  /**
   * German sentence spoken aloud via browser TTS — also the canonical typed
   * answer. Keep it ≤ ~10 words at the set's level; write numbers as words
   * so what is heard and what must be typed agree. Punctuation is ignored in
   * matching; capitalization is not.
   */
  text: z.string().min(1),
  /** alternative accepted transcriptions (real spelling variants only) */
  accept: z.array(z.string().min(1)).default([]),
  translation: bilingualSchema.optional(),
});

/** Open productive writing. It creates practice evidence, never an automatic
    correctness score. The model stays hidden until the learner submits. */
export const writeItemSchema = z.object({
  ...itemBase,
  type: z.literal('write'),
  prompt: bilingualSchema,
  goal: bilingualSchema,
  requirements: z.array(bilingualSchema).min(1),
  model_answer: z.string().min(1),
  model_translation: bilingualSchema.optional(),
  min_words: z.number().int().min(1).default(8),
});

/** Open spoken production or interaction. Audio never leaves the browser and
    the completion is practice evidence, not automatically verified accuracy. */
export const speakItemSchema = z.object({
  ...itemBase,
  type: z.literal('speak'),
  mode: z.enum(['spoken-production', 'spoken-interaction']),
  prompt: bilingualSchema,
  goal: bilingualSchema,
  checklist: z.array(bilingualSchema).min(1),
  model_answer: z.string().min(1),
  model_translation: bilingualSchema.optional(),
});

const audioTurnSchema = z.object({
  speaker: z.string().min(1),
  text: z.string().min(1),
});

/**
 * The spoken script of an audio-comprehension item.
 *
 * `kind` was once a two-branch union, the second branch pointing at a bare file
 * path. It carried no item in its whole life — all 57 shipped audio items are `tts` — and the
 * moment a reviewed recording existed it was the wrong shape anyway: a file path records no
 * approval, no hashes and no provenance. `recording` on the item replaces it. The literal
 * stays so the 57 YAML files need no edit and no `revision` bump.
 */
export const audioSourceSchema = z.object({
  kind: z.literal('tts'),
  turns: z.array(audioTurnSchema).min(1),
  rate: z.number().min(0.5).max(1.2).default(0.9),
});

/** Listening comprehension rather than dictation. When no audio is available
    the UI exposes the transcript and explicitly relabels the task as reading. */
export const audioComprehensionItemSchema = z.object({
  ...itemBase,
  type: z.literal('audio-comprehension'),
  /**
   * The item's own script. Required outside a task set; inside one the item omits it, because
   * the set's `recording` is the one stimulus every item answers (`exerciseSetSchema`).
   */
  source: audioSourceSchema.optional(),
  /**
   * Optional id of a reviewed `content/listening/<level>/<id>.yaml` recording.
   *
   * `source.turns` is the script the recording was made from *and* the browser-TTS fallback,
   * and the validator holds the two equal — so the same item YAML serves both builds. The
   * desktop bundle ships the WAV and plays it; the web demo has no WAV and speaks the turns.
   * Neither build changes what the item asks or how it is scored, so adding a recording to a
   * shipped item is not a `revision` bump.
   */
  recording: slug.optional(),
  question: z.string().min(1),
  options: z.array(z.string().min(1)).min(2),
  correct: z.number().int().min(0),
  translation: bilingualSchema.optional(),
  max_replays: z.number().int().min(1).max(10).default(DEFAULT_MAX_REPLAYS),
});

export const exerciseItemSchema = z.discriminatedUnion('type', [
  mcItemSchema,
  clozeItemSchema,
  matchItemSchema,
  orderItemSchema,
  tableItemSchema,
  formItemSchema,
  translateItemSchema,
  listenItemSchema,
  writeItemSchema,
  speakItemSchema,
  audioComprehensionItemSchema,
]);
export type ExerciseItem = z.infer<typeof exerciseItemSchema>;

/**
 * Every item type the app can render, as a plain list.
 *
 * Derived from the union above rather than written out, so a new item type joins both in one
 * edit and `data/listening-plan.yaml` can never plan for a type that does not exist.
 */
export const EXERCISE_ITEM_TYPES = exerciseItemSchema.options.map(
  (option) => option.shape.type.value,
) as unknown as [string, ...string[]];

/**
 * Which item types make the learner PRODUCE German rather than choose it, and which are selection.
 *
 * These live here, with the item shapes, rather than beside the depth report that first needed
 * them — because they are facts about a type, every consumer needs them, and the depth report
 * opens `node:fs`. A React island importing the classification used to drag the filesystem into
 * the client bundle through that one re-export; Vite externalised it silently and the page kept
 * working, which is the worst way for a layering mistake to behave.
 *
 * `order` counts as neither: it hands the learner every word and asks only for the sequence, so it
 * is scaffolding for a word-order rule, not a test of one. `audio-comprehension` is on neither
 * side either — it cannot ask for production at all, exactly as in the item-mix bar.
 */
export const PRODUCTION_TYPES: ReadonlySet<string> = new Set([
  'translate',
  'cloze',
  'listen',
  'write',
  'speak',
  'table',
  'form',
]);
export const SELECTION_TYPES: ReadonlySet<string> = new Set(['mc', 'match', 'order']);

export const EXERCISE_ROLES = [
  'pretest',
  'practice',
  'drill',
  'checkpoint',
  'probe',
  'placement',
  'exam-practice',
] as const;
export const exerciseRoleSchema = z.enum(EXERCISE_ROLES);
export type ExerciseRole = z.infer<typeof exerciseRoleSchema>;

/**
 * The learner-facing job of a topic-owned teaching set.
 *
 * This is deliberately orthogonal to `role`: role controls evidence/runtime semantics, while an
 * activity explains why this particular stable file exists and how several files are presented as
 * one coherent lesson. See ADR 0002.
 */
export const LEARNING_ACTIVITIES = [
  'core',
  'extension',
  'application',
  'task',
  'remediation',
] as const;
export const learningActivitySchema = z.enum(LEARNING_ACTIVITIES);
export type LearningActivity = z.infer<typeof learningActivitySchema>;

/**
 * The one skill an `activity: task` set exercises around its stimulus (ADR 0019), in the order the
 * topic page lists them. Required on a task set and forbidden on every other.
 */
export const TASK_SKILLS = ['hoeren', 'lesen', 'schreiben', 'sprechen'] as const;
export const taskSkillSchema = z.enum(TASK_SKILLS);
export type TaskSkill = z.infer<typeof taskSkillSchema>;

/**
 * Where an artifact sits on the lesson cycle `CLAUDE.md` requires of every topic:
 * pretest → model → scaffold → fade → transfer → delayed check.
 *
 * Lives here rather than in `@da/content/elements` because a schema is imported by the browser and
 * a pure value in an fs-opening module leaks the filesystem into the client bundle — the
 * `PRODUCTION_TYPES` lesson. German, like the rest of the editorial surface.
 */
export const LESSON_STAGES = [
  'pretest',
  'modell',
  'geruest',
  'ausblenden',
  'transfer',
  'nachpruefung',
  'keine',
] as const;
export type LessonStage = (typeof LESSON_STAGES)[number];

/**
 * Roles that belong to a level, not a topic (ADR 0014): they test or rehearse the whole level, so
 * they carry no `topic:`, and their level is the directory they live in.
 */
export const LEVEL_OWNED_ROLES = ['checkpoint', 'placement', 'exam-practice'] as const;
export const isLevelOwnedRole = (role: string): boolean =>
  (LEVEL_OWNED_ROLES as readonly string[]).includes(role);

export const exerciseSetSchema = z
  .object({
    /** back-reference to the owning topic id; absent exactly for the level-owned roles */
    topic: slug.optional(),
    /** explicit learning role; controls training eligibility and evidence use */
    role: exerciseRoleSchema.default('practice'),
    /** Authored learning intent. Required for topic-owned practice and drill sets by ADR 0002. */
    stage: z.enum(LESSON_STAGES).optional(),
    /** Learner-facing purpose; presentation groups files by this value, never by filename. */
    activity: learningActivitySchema.optional(),
    /** The skill of an `activity: task` set, and of no other (ADR 0019). */
    skill: taskSkillSchema.optional(),
    /** German editorial/activity label; separate from explanation-language parity on A1/A2. */
    title_de: z.string().min(1).optional(),
    title: bilingualSchema.optional(),
    /** Reusable document kept visible while every item in this set is answered. */
    stimulus: z.string().optional(),
    /**
     * The id of a reviewed `content/listening/<level>/<id>.yaml` recording the whole set is built
     * on. A set that has one is a **task set** (ADR 0016): one player and one play budget for every
     * item, the transcript only once every item is answered, and its `audio-comprehension` items
     * carry neither `source` nor `recording` of their own. Exclusive with `stimulus`.
     */
    recording: slug.optional(),
    /** Plays of the set's recording allowed before the set is finished (default 3). */
    max_replays: z.number().int().min(1).max(10).optional(),
    /**
     * A retired set is listed by no manifest and served nowhere, but its file stays: its set and
     * item ids stay reserved, and attempts logged against it keep resolving.
     */
    retired: z.literal(true).optional(),
    /** Exact `setId::itemId` sources that arm a delayed probe family. Probe sets require it. */
    arming: z.array(z.string().min(1)).default([]),
    items: z.array(exerciseItemSchema).min(1),
  })
  .superRefine((set, ctx) => {
    if (set.recording && set.stimulus)
      ctx.addIssue({
        code: 'custom',
        path: ['recording'],
        message: 'a set is built on one stimulus — a recording or a document, not both',
      });
    if (set.max_replays !== undefined && !set.recording)
      ctx.addIssue({
        code: 'custom',
        path: ['max_replays'],
        message: 'max_replays counts plays of the set recording — this set has no recording:',
      });
    set.items.forEach((item, index) => {
      if (item.type !== 'audio-comprehension') return;
      if (set.recording && (item.source || item.recording))
        ctx.addIssue({
          code: 'custom',
          path: ['items', index],
          message: `item "${item.id}" is in a task set, which plays the set recording "${set.recording}" — remove its source: and recording:`,
        });
      if (!set.recording && !item.source)
        ctx.addIssue({
          code: 'custom',
          path: ['items', index, 'source'],
          message: `item "${item.id}" needs its source: turns — only a set with a recording: may omit them`,
        });
    });
    if (isLevelOwnedRole(set.role) && set.topic)
      ctx.addIssue({
        code: 'custom',
        path: ['topic'],
        message: `a role: ${set.role} set belongs to its level, not a topic — remove topic:`,
      });
    if (!isLevelOwnedRole(set.role) && !set.topic)
      ctx.addIssue({
        code: 'custom',
        path: ['topic'],
        message: `a role: ${set.role} set needs the topic that owns it`,
      });
    if (set.activity === 'task' && !set.skill)
      ctx.addIssue({
        code: 'custom',
        path: ['skill'],
        message: `an activity: task set names its skill: ${TASK_SKILLS.join(', ')} (ADR 0019)`,
      });
    if (set.skill && set.activity !== 'task')
      ctx.addIssue({
        code: 'custom',
        path: ['skill'],
        message: `only an activity: task set has a skill — this set is activity: ${set.activity ?? '(none)'}`,
      });
    if (set.role !== 'practice' && set.role !== 'drill') return;

    if (!set.activity) {
      ctx.addIssue({
        code: 'custom',
        path: ['activity'],
        message: 'practice/drill sets require activity (ADR 0002)',
      });
      return;
    }
    if (!set.stage) {
      ctx.addIssue({
        code: 'custom',
        path: ['stage'],
        message: 'practice/drill sets require an authored stage (ADR 0002)',
      });
    }
    if (!set.title_de && !set.title?.de) {
      ctx.addIssue({
        code: 'custom',
        path: ['title_de'],
        message: 'practice/drill sets require a German activity title (ADR 0002)',
      });
    }

    const contract: Record<LearningActivity, { role: ExerciseRole; stages: LessonStage[] }> = {
      core: { role: 'practice', stages: ['geruest'] },
      extension: { role: 'practice', stages: ['geruest', 'ausblenden'] },
      application: { role: 'practice', stages: ['transfer'] },
      task: { role: 'practice', stages: ['transfer'] },
      remediation: { role: 'drill', stages: ['ausblenden'] },
    };
    const expected = contract[set.activity];
    if (set.role !== expected.role) {
      ctx.addIssue({
        code: 'custom',
        path: ['role'],
        message: `${set.activity} requires role: ${expected.role}`,
      });
    }
    if (set.stage && !expected.stages.includes(set.stage)) {
      ctx.addIssue({
        code: 'custom',
        path: ['stage'],
        message: `${set.activity} requires stage: ${expected.stages.join(' or ')}`,
      });
    }
  });
export type ExerciseSet = z.infer<typeof exerciseSetSchema>;

// ---------------------------------------------------------------------------
// Reviewed listening artifacts (content/listening/<level>/<id>.yaml)
// ---------------------------------------------------------------------------

/**
 * One reviewed recording: the record, beside its WAV, at `content/listening/<level>/<id>.wav`.
 *
 * The audio path is derived from `level` and `id` rather than declared, so it cannot drift from
 * the file it names — and it deliberately does **not** live under `public/`, because the web
 * a learner downloads the MP3, never the WAV master. `src/integrations/audio-bundle.ts` copies
 * them into every build except a lean one (`PUBLIC_ATLAS_AUDIO_BUNDLE=0`), where the item falls
 * back to browser TTS.
 */
export const listeningArtifactSchema = z.object({
  id: slug,
  level: levelSchema,
  title: bilingualSchema,
  scenario: z.string().min(1),
  duration_seconds: z.number().int().positive(),
  speakers: z.array(z.string().min(1)).min(1).max(4),
  transcript: z.array(audioTurnSchema).min(1),
  provenance: z.string().min(1),
  /**
   * Where each transcript turn sits in the recording, one cue per turn in transcript order. The
   * learner app uses them after an answer to replay one turn and to follow the transcript.
   * `render` cues are the scene render's own placement of each take; `whisper-aligned` cues were
   * measured on the published file for recordings whose assembly kept no times (`atlas-listening
   * measure-cues`). The validator holds the two fields together and the cues inside the recording.
   */
  cue_source: z.enum(['render', 'whisper-aligned']).optional(),
  cues: z
    .array(z.object({ start_ms: z.number().int().min(0), end_ms: z.number().int().positive() }))
    .optional(),
});

/** One turn's place in a recording, in milliseconds. */
export type ListeningCue = NonNullable<z.infer<typeof listeningArtifactSchema>['cues']>[number];

/**
 * What is wrong with a listening record's cues, as sentences; empty when nothing is.
 *
 * A cue the app seeks to must name a real turn and a real stretch of the file: one per transcript
 * turn, each non-empty, in non-decreasing order of start (render cues may overlap where a scene
 * overlaps two turns, so ends are not ordered), and none past the recording. `duration_seconds`
 * is rounded, so the bound allows the second it may have been rounded down from.
 */
export function listeningCueProblems(record: {
  transcript: readonly unknown[];
  duration_seconds: number;
  cue_source?: string | undefined;
  cues?: readonly ListeningCue[] | undefined;
}): string[] {
  const { cues, cue_source: source } = record;
  if (cues === undefined && source === undefined) return [];
  if (cues === undefined || source === undefined)
    return ['cues and cue_source are written together or not at all'];
  const problems: string[] = [];
  if (cues.length !== record.transcript.length)
    problems.push(`${cues.length} cues for ${record.transcript.length} transcript turns`);
  const limit = (record.duration_seconds + 1) * 1000;
  cues.forEach((cue, index) => {
    const turn = index + 1;
    if (cue.end_ms <= cue.start_ms) problems.push(`cue ${turn} ends before it starts`);
    if (cue.end_ms > limit)
      problems.push(
        `cue ${turn} ends at ${cue.end_ms} ms, past the ${record.duration_seconds} s recording`,
      );
    const previous = cues[index - 1];
    if (previous && cue.start_ms < previous.start_ms)
      problems.push(`cue ${turn} starts before cue ${index}`);
  });
  return problems;
}

/**
 * Where a reviewed recording sits on disk. The URL it is served at is in lib/audio.ts.
 *
 * MP3, not WAV: the WAV master is what the editor approves and what Whisper QA runs on, and it
 * stays in the studio. Committing it would put ~29 MB in git history and in every desktop
 * installer for bytes no learner downloads — 64 kbps mono is about a fifth of that and the
 * assembled master is 16 kHz mono anyway. The provenance manifest pins both: the master hash
 * the approval is bound to, and the published hash of this file.
 */
export const listeningAudioPath = (level: string, id: string) =>
  `content/listening/${level.toLowerCase()}/${id}.mp3`;
export const readingAudioPath = (level: string, id: string) =>
  `content/reading-audio/${level.toLowerCase()}/${id}.mp3`;
export type ListeningArtifact = z.infer<typeof listeningArtifactSchema>;

// ---------------------------------------------------------------------------
// Editorial listening plan (data/listening-plan.yaml)
// ---------------------------------------------------------------------------

/**
 * What a planned recording is for. `listening-outcome` is evidence for a listening outcome of its
 * unit; `model-input` exists to be heard rather than tested on; `exam-practice` rehearses an
 * exam's Hören, so its outcomes are the content its items are tagged with, in any mode.
 */
export const LISTENING_PLAN_PURPOSES = [
  'listening-outcome',
  'model-input',
  'exam-practice',
] as const;

const listeningPlanArtifactFields = z.object({
  id: slug,
  wave: z.union([z.literal(1), z.literal(2)]),
  purpose: z.enum(LISTENING_PLAN_PURPOSES),
  scenario: z.string().min(1),
  outcomes: z.array(slug).min(1),
  required_vocabulary: z.array(z.string().min(1)).default([]),
  grammar_target: z.string().default(''),
  duration_seconds: z.object({
    min: z.number().int().positive(),
    max: z.number().int().positive(),
  }),
  speakers: z.object({
    min: z.number().int().min(1).max(4),
    max: z.number().int().min(1).max(4),
  }),
  register: z.string().min(1),
  /**
   * Which existing exercise item types will carry this artifact's questions.
   *
   * This was `question_kinds`, a six-member response union belonging to a `listening` item
   * type that no longer exists — single-choice was `mc`, ordering was `order`, dictation was
   * `listen`, and a parallel grading path for the same four tasks is a second place for every
   * grading rule to be forgotten. Naming a real type keeps the plan answerable against the
   * catalog: `bun run validate` rejects a value that is not an item type the app can render.
   */
  item_types: z.array(z.enum(EXERCISE_ITEM_TYPES)).min(1),
  /** How many independently scored questions the artifact should carry. Every planned
    artifact declared exactly three response kinds, so three is what that encoded. */
  questions: z.number().int().min(1).max(6).default(3),
  context_sound: z.string().min(1).nullable(),
});

type PlanArtifactFields = z.infer<typeof listeningPlanArtifactFields>;

function checkPlanArtifact(artifact: PlanArtifactFields, ctx: z.RefinementCtx) {
  if (artifact.duration_seconds.min > artifact.duration_seconds.max)
    ctx.addIssue({
      code: 'custom',
      path: ['duration_seconds'],
      message: 'min must not exceed max',
    });
  if (artifact.speakers.min > artifact.speakers.max)
    ctx.addIssue({ code: 'custom', path: ['speakers'], message: 'min must not exceed max' });
  if (artifact.wave === 1 && (!artifact.required_vocabulary.length || !artifact.grammar_target))
    ctx.addIssue({
      code: 'custom',
      message: 'Wave 1 requires vocabulary and a grammar/focus target',
    });
}

export const listeningPlanArtifactSchema =
  listeningPlanArtifactFields.superRefine(checkPlanArtifact);

/**
 * A recording an exercise set owns rather than a unit: one script of an exam practice, checkpoint,
 * placement or practice set. `serves` names the set's items that play it — several when the exam
 * asks five questions about one conversation — which is what lets the validator check that they
 * share one script.
 */
export const listeningCollectionArtifactSchema = listeningPlanArtifactFields
  .extend({
    serves: z.array(slug).min(1),
    // The course's own scenes ask at most six questions. An exam practice set asks what the exam
    // asks: B1 has seven on the conversation in Hören Teil 3 and eight on the discussion in Teil 4.
    questions: z.number().int().min(1).max(8).default(3),
  })
  .superRefine((artifact, ctx) => {
    checkPlanArtifact(artifact, ctx);
    if (artifact.questions > 6 && artifact.purpose !== 'exam-practice')
      ctx.addIssue({
        code: 'custom',
        path: ['questions'],
        message: 'only an exam-practice recording may carry more than six questions',
      });
  });

export const listeningPlanSchema = z.object({
  version: z.literal(1),
  units: z
    .array(
      z.object({
        unit: slug,
        level: levelSchema,
        artifacts: z.array(listeningPlanArtifactSchema).min(1),
      }),
    )
    .min(1),
  /**
   * Recordings that belong to an exercise set and to no unit. `collection` is the set's id under
   * `content/exercises/<level>/`; its artifacts are `ls-<collection>-01`, `-02`, … in the order
   * the set plays them, numbered on after the unit's own when the set is named after its unit.
   */
  collections: z
    .array(
      z.object({
        collection: slug,
        level: levelSchema,
        artifacts: z.array(listeningCollectionArtifactSchema).min(1),
      }),
    )
    .default([]),
});
export type ListeningPlan = z.infer<typeof listeningPlanSchema>;

// ---------------------------------------------------------------------------
// Reading texts (content/reading/<level>/<id>.yaml)
// ---------------------------------------------------------------------------

export const READING_KINDS = ['intensive', 'extensive'] as const;

export const readingSchema = z
  .object({
    /** back-reference to the owning topic id */
    topic: slug,
    title_de: z.string().min(1),
    /**
     * What the text is *for*, which decides how it is read — not merely how long it is.
     *
     * `intensive` (the default, and every reading before this field existed): ~90–130 words,
     * densely glossed, followed by comprehension questions. The learner works through it.
     *
     * `extensive`: 250–400 words at late A1, very high known-word coverage and sparse glosses,
     * read for meaning at volume. It is deliberately NOT quizzed line by line — being asked to
     * account for every sentence is what turns reading back into a test, and the whole point of
     * this track is the reading itself. A couple of gist questions are allowed; none is fine.
     */
    kind: z.enum(READING_KINDS).default('intensive'),
    /**
     * Paragraphs of German text. Inline gloss markers:
     * `[[German phrase::en gloss::ru gloss]]` (see src/lib/gloss.ts).
     */
    text: z.array(z.string().min(1)).min(1),
    /** comprehension questions shown after the text — 2–4 for intensive, 0–2 for extensive */
    questions: z.array(mcItemSchema).max(4).default([]),
    /**
     * Provenance for a reading adapted from someone else's work, mirroring
     * `visualDocumentSchema` (ADR 0009): the credit line is data on the reading,
     * rendered with it — never a YAML comment no gate can see. E.g.
     * "Nach einem gemeinfreien Werk der Brüder Grimm. Didaktische Bearbeitung
     * für Niveau A2. Historischer Originaltext: <Wikisource URL>" — URLs render
     * as links. A reading with no external source keeps both fields absent.
     */
    attribution: z.string().min(1).optional(),
    license: z.string().min(1).optional(),
    /**
     * A cast member's scene that opens this episode (`lena-1`), shown above the text (ADR 0021).
     * Only for a serial episode, and only a scene that shows nothing a question asks about; the
     * validator holds that a character record lists the scene and has read this text.
     */
    scene: slug.optional(),
  })
  .superRefine((reading, ctx) => {
    // Readings carry no sourceClass (unlike documents), so the reachable rule is
    // pairing: one field without the other is half a provenance record.
    if (!reading.attribution !== !reading.license) {
      ctx.addIssue({
        code: 'custom',
        message:
          'attribution and license come together — an adapted reading ships with both or is not adapted',
      });
    }
    // An intensive text is a task the learner works through, and its picture would be one more
    // thing to account for; a scene opens a serial episode, which is read for its story.
    if (reading.scene && reading.kind !== 'extensive') {
      ctx.addIssue({
        code: 'custom',
        path: ['scene'],
        message: 'a scene opens an extensive reading (a serial episode) only',
      });
    }
  });
export type Reading = z.infer<typeof readingSchema>;

export const readingParagraphCueSchema = z
  .object({
    paragraph_index: z.number().int().nonnegative(),
    start_ms: z.number().int().nonnegative(),
    end_ms: z.number().int().positive(),
    text_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .refine((cue) => cue.end_ms > cue.start_ms, 'cue end must follow cue start');

export const readingAudioArtifactSchema = z.object({
  id: slug,
  reading_id: z.string().min(1),
  level: levelSchema,
  style_id: slug,
  style_version: z.number().int().positive(),
  narrator_id: slug,
  narrator_version: z.number().int().positive(),
  duration_seconds: z.number().positive(),
  paragraphs: z.array(readingParagraphCueSchema).min(1),
  provenance: z.string().min(1),
});
export type ReadingAudioArtifact = z.infer<typeof readingAudioArtifactSchema>;

// ---------------------------------------------------------------------------
// Visual documents (content/documents/<level>/<id>.yaml)
// ---------------------------------------------------------------------------

/** One of several texts in a document: an ad, a forum statement, a headed rule. */
const documentPartSchema = z.strictObject({
  /** the letter an item answers with ("Anzeige c") */
  letter: z
    .string()
    .regex(/^[a-z]$/)
    .optional(),
  heading: z.string().min(1).optional(),
  /** its paragraphs */
  text: z.array(z.string().min(1)).min(1),
});

/**
 * A text shown beside its questions, in one of two forms.
 *
 * With an `asset` it is a picture, because its layout is part of what is read (a form, a
 * timetable, a store directory); `transcript` is the picture's text, line by line.
 *
 * Without one the app sets the text itself (a blog, an article, ads, rules), so that it wraps,
 * grows with the font size and is read out as text: `byline` and `title_de` stand above it, and
 * `transcript` is its paragraphs and lettered or headed parts.
 */
export const visualDocumentSchema = z
  .object({
    /** the owning topic; absent for a document only level-owned sets use, such as an exam's */
    topic: slug.optional(),
    level: levelSchema,
    title_de: z.string().min(1),
    genre: z.enum([
      'notice',
      'timetable',
      'form',
      'listing',
      'letter',
      'receipt',
      'map',
      'chat',
      'article',
    ]),
    sourceClass: z.enum(['real', 'adapted', 'simulated']),
    asset: z.string().min(1).optional(),
    description: bilingualSchema,
    /** name of the publication or blog, and the date; only for a document without an asset */
    byline: z.string().min(1).optional(),
    transcript: z
      .array(
        z.union([z.string().min(1), documentPartSchema], {
          error: 'must be a paragraph or a part { letter?, heading?, text: [paragraphs] }',
        }),
      )
      .min(1),
    attribution: z.string().min(1).optional(),
    license: z.string().min(1).optional(),
  })
  .superRefine((document, ctx) => {
    if (document.sourceClass !== 'simulated' && (!document.attribution || !document.license)) {
      ctx.addIssue({
        code: 'custom',
        message: 'real/adapted documents require attribution and license',
      });
    }
    const parts = document.transcript.filter((entry) => typeof entry !== 'string');
    if (document.asset) {
      if (document.byline !== undefined || parts.length > 0)
        ctx.addIssue({
          code: 'custom',
          message:
            'byline and parts are for a document the app sets as text; a picture has them drawn in it',
        });
      return;
    }
    if (parts.some((part) => !part.letter && !part.heading))
      ctx.addIssue({
        code: 'custom',
        path: ['transcript'],
        message: 'a part needs a letter or a heading; plain text is a paragraph',
      });
    // An item names a part by its letter, so a gap or a repeat is an item that points nowhere.
    if (
      parts.some((part) => part.letter) &&
      parts.some((part, index) => part.letter !== String.fromCharCode(97 + index))
    )
      ctx.addIssue({
        code: 'custom',
        path: ['transcript'],
        message: 'the letters of the parts must run a, b, c … over every part',
      });
    if (document.transcript.some((entry) => typeof entry === 'string' && /^[a-z]\)\s/.test(entry)))
      ctx.addIssue({
        code: 'custom',
        path: ['transcript'],
        message: 'a lettered text is a part { letter, heading, text }, not a paragraph "a) …"',
      });
  });
export type VisualDocument = z.infer<typeof visualDocumentSchema>;

// ---------------------------------------------------------------------------
// Muster decks (content/muster/<id>.yaml)
// ---------------------------------------------------------------------------

/**
 * The six kinds of authored pattern: a verb's, noun's or adjective's government (*teilnehmen an
 * + Dat*), a collocation (*eine Entscheidung treffen*), a fixed chunk for a language function
 * (*meiner Meinung nach*), a sentence transformation, whose frame shows source German and
 * gaps the clause a connector governs (*…, weil ___.*), an ending, whose frame shows a phrase in
 * the nominative and gaps the same phrase in the case the sentence needs (*ein guter Freund* →
 * *mit ___*), and a preposition of place, direction or time with its article (*___ Haken*: *an
 * den*). Each becomes one production card in the pattern family (ADR 0029), outside the
 * vocabulary: a Muster entry is never a Wortliste word, a vocab page row or an IPA target, which
 * is why it is its own collection rather than a vocab deck.
 */
export const MUSTER_KINDS = [
  'rektion',
  'kollokation',
  'redemittel',
  'umformung',
  'deklination',
  'praeposition',
] as const;
export type MusterKind = (typeof MUSTER_KINDS)[number];

/** The kinds whose frames show German to work from (`from`): required there, refused elsewhere. */
const FROM_KINDS: readonly MusterKind[] = ['umformung', 'deklination'];

/** The kinds whose entries name their own focus tags (`focus`): required there, refused elsewhere. */
const FOCUS_KINDS: readonly MusterKind[] = ['umformung', 'deklination', 'praeposition'];

/** The levels a Muster entry may carry: the course's authored levels. */
export const MUSTER_LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;

/** The gap a frame asks the learner to fill. */
export const MUSTER_GAP = '___';

/** The fewest words an `umformung` gap holds: a clause, never a single word. */
export const UMFORMUNG_MIN_WORDS = 2;

const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

const musterFrameSchema = z
  .strictObject({
    /** the German the learner works from, the card's cue: the source sentence or sentences
        (umformung), the phrase in the nominative (deklination); no other kind has it */
    from: z.string().trim().min(1).optional(),
    /** the German sentence with exactly one `___` where the pattern goes */
    de: z.string().min(1),
    /** the filling shown as the answer */
    answer: z.string().trim().min(1),
    /** every other standard filling the frame admits */
    accept: z.array(z.string().trim().min(1)).optional(),
    /** the sentence's meaning: the card's cue, beside the frame */
    en: z.string().min(1),
    ru: z.string().min(1),
    uk: z.string().min(1).optional(),
  })
  .superRefine((frame, ctx) => {
    // Any run of underscores counts as a gap, so a `____` typo is caught rather than shown.
    const gaps = frame.de.match(/_+/g) ?? [];
    if (gaps.length !== 1 || gaps[0] !== MUSTER_GAP) {
      ctx.addIssue({
        code: 'custom',
        path: ['de'],
        message: `frame "${frame.de}" must have exactly one ${MUSTER_GAP} gap (found ${gaps.length === 0 ? 'none' : gaps.map((g) => `"${g}"`).join(', ')})`,
      });
    }
    const seen = new Set<string>([frame.answer]);
    for (const alt of frame.accept ?? []) {
      if (seen.has(alt))
        ctx.addIssue({
          code: 'custom',
          path: ['accept'],
          message: `frame "${frame.de}" lists "${alt}" twice (answer and accept together)`,
        });
      seen.add(alt);
    }
  });

export const musterEntrySchema = z.strictObject({
  /** kebab-case ASCII, unique in the deck and stable: it is the key of the card id */
  id: slug,
  /** the citation form, shown on the answer side only */
  de: z.string().min(1),
  level: z.enum(MUSTER_LEVELS),
  en: z.string().min(1),
  ru: z.string().min(1),
  uk: z.string().min(1).optional(),
  /** redemittel only: the Sprachhandlung it realises, a key in data/handlungslisten/ */
  handlung: z.string().min(1).optional(),
  /** umformung, deklination and praeposition only: the registered focus tags the entry practises
      (its pacing pull) */
  focus: z.array(z.string().min(1)).min(1).optional(),
  note: bilingualSchema.optional(),
  frames: z.array(musterFrameSchema).min(2).max(3),
});
export type MusterEntry = z.infer<typeof musterEntrySchema>;

export const musterFileSchema = z
  .strictObject({
    id: slug,
    kind: z.enum(MUSTER_KINDS),
    title_de: z.string().min(1),
    title_en: z.string().min(1),
    title_ru: z.string().min(1),
    title_uk: z.string().min(1).optional(),
    entries: z.array(musterEntrySchema).min(1),
  })
  .superRefine((file, ctx) => {
    const seen = new Set<string>();
    file.entries.forEach((entry, i) => {
      if (seen.has(entry.id))
        ctx.addIssue({
          code: 'custom',
          path: ['entries', i, 'id'],
          message: `duplicate entry id "${entry.id}" (card ids must be unique)`,
        });
      seen.add(entry.id);
      if (entry.handlung !== undefined && file.kind !== 'redemittel')
        ctx.addIssue({
          code: 'custom',
          path: ['entries', i, 'handlung'],
          message: `"${entry.id}": handlung belongs to kind redemittel only, not ${file.kind}`,
        });
      const namesFocus = FOCUS_KINDS.includes(file.kind);
      if (namesFocus && entry.focus === undefined)
        ctx.addIssue({
          code: 'custom',
          path: ['entries', i, 'focus'],
          message: `"${entry.id}": an entry of kind ${file.kind} names at least one focus tag`,
        });
      if (!namesFocus && entry.focus !== undefined)
        ctx.addIssue({
          code: 'custom',
          path: ['entries', i, 'focus'],
          message: `"${entry.id}": focus belongs to ${FOCUS_KINDS.join(', ')} only, not ${file.kind}`,
        });
      const showsFrom = FROM_KINDS.includes(file.kind);
      entry.frames.forEach((frame, j) => {
        const path = ['entries', i, 'frames', j];
        if (showsFrom && frame.from === undefined)
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'from'],
            message: `"${entry.id}" frame ${j + 1}: a frame of kind ${file.kind} needs from, the German it starts from`,
          });
        if (!showsFrom && frame.from !== undefined)
          ctx.addIssue({
            code: 'custom',
            path: [...path, 'from'],
            message: `"${entry.id}" frame ${j + 1}: from belongs to ${FROM_KINDS.join(' and ')} only, not ${file.kind}`,
          });
        if (file.kind !== 'umformung') return;
        // The gap of a transformation is a clause: one word would ask a connector or a form.
        for (const filling of [frame.answer, ...(frame.accept ?? [])])
          if (wordCount(filling) < UMFORMUNG_MIN_WORDS)
            ctx.addIssue({
              code: 'custom',
              path: [...path, filling === frame.answer ? 'answer' : 'accept'],
              message: `"${entry.id}" frame ${j + 1}: the filling "${filling}" is under ${UMFORMUNG_MIN_WORDS} words; an umformung gap is the rest of a clause`,
            });
      });
    });
  });
export type MusterFile = z.infer<typeof musterFileSchema>;

// ---------------------------------------------------------------------------
// Vocabulary fields (content/wortfelder/<id>.yaml)
// ---------------------------------------------------------------------------

const vocabRefSchema = z.object({ deck: slug, de: z.string().min(1) });
const lexicalRelationSchema = z.object({
  type: z.enum(['collocation', 'contrast', 'family', 'formation', 'register']),
  de: z.string().min(1),
  explanation: bilingualSchema,
  example_de: z.string().min(1).optional(),
  example: bilingualSchema.optional(),
});
const wordFieldMemberSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('card'),
    ref: vocabRefSchema,
    role: z.enum(['active', 'chunk']),
    relations: z.array(lexicalRelationSchema).max(4).default([]),
  }),
  z.object({
    kind: z.literal('receptive'),
    de: z.string().min(1),
    en: z.string().min(1),
    ru: z.string().min(1),
    uk: z.string().min(1).optional(),
    note: bilingualSchema.optional(),
  }),
]);
export const wordFieldSchema = z.object({
  id: slug,
  topic: slug,
  level: levelSchema,
  title_de: z.string().min(1),
  title_en: z.string().min(1),
  title_ru: z.string().min(1),
  title_uk: z.string().min(1).optional(),
  members: z.array(wordFieldMemberSchema).min(1),
});
export type WordField = z.infer<typeof wordFieldSchema>;

// ---------------------------------------------------------------------------
// Cross-topic lexical networks (content/wortnetze/<id>.yaml)
// ---------------------------------------------------------------------------

const wortnetzMemberBaseSchema = z.object({
  id: slug,
  status: z.enum(['productive', 'receptive']),
  usage: bilingualSchema,
  collocations: z.array(z.string().min(1)).max(5).default([]),
  example: z.object({
    de: z.string().min(1),
    en: z.string().min(1),
    ru: z.string().min(1),
    uk: z.string().min(1),
  }),
});

const wortnetzMemberSchema = z.discriminatedUnion('kind', [
  wortnetzMemberBaseSchema.extend({
    kind: z.literal('card'),
    ref: vocabRefSchema,
  }),
  wortnetzMemberBaseSchema.extend({
    kind: z.literal('receptive'),
    de: z.string().min(1),
    gloss: bilingualSchema.extend({ uk: z.string().min(1) }),
  }),
]);

const wortnetzRelationSchema = z
  .object({
    from: slug,
    to: slug,
    /** `formation` — the meaning follows from the parts (*mitnehmen*, *die Verwendung*); `family` —
        it does not, and the word is learned as a whole (*annehmen*). The learner reads this label. */
    type: z.enum(['family', 'formation', 'meaning-contrast', 'register', 'collocation']),
    basis: z.enum(['current-meaning', 'historical', 'mnemonic']),
    explanation: bilingualSchema.extend({ uk: z.string().min(1) }),
    source_note: z.string().min(1).optional(),
  })
  .superRefine((relation, ctx) => {
    if (relation.basis === 'historical' && !relation.source_note) {
      ctx.addIssue({
        code: 'custom',
        path: ['source_note'],
        message: 'historical relations require an authoring source note',
      });
    }
  });

export const wortnetzSchema = z
  .object({
    id: slug,
    /** `family` — one base verb; `prefix` — one prefix; `meaning-contrast` — close meanings */
    kind: z.enum(['family', 'prefix', 'meaning-contrast']),
    level: levelSchema,
    title_de: z.string().min(1),
    title: bilingualSchema.extend({ uk: z.string().min(1) }),
    introduction: bilingualSchema.extend({ uk: z.string().min(1) }),
    members: z.array(wortnetzMemberSchema).min(2),
    relations: z.array(wortnetzRelationSchema).min(1),
  })
  .superRefine((network, ctx) => {
    const ids = new Set<string>();
    for (const [index, member] of network.members.entries()) {
      if (ids.has(member.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['members', index, 'id'],
          message: `duplicate member id "${member.id}"`,
        });
      }
      ids.add(member.id);
    }
    const relations = new Set<string>();
    for (const [index, relation] of network.relations.entries()) {
      if (!ids.has(relation.from)) {
        ctx.addIssue({
          code: 'custom',
          path: ['relations', index, 'from'],
          message: `unknown member "${relation.from}"`,
        });
      }
      if (!ids.has(relation.to)) {
        ctx.addIssue({
          code: 'custom',
          path: ['relations', index, 'to'],
          message: `unknown member "${relation.to}"`,
        });
      }
      const key = `${relation.from}::${relation.to}::${relation.type}`;
      if (relations.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['relations', index],
          message: `duplicate canonical relation "${key}"`,
        });
      }
      relations.add(key);
    }
  });
export type Wortnetz = z.infer<typeof wortnetzSchema>;

// ---------------------------------------------------------------------------
// Optional discovery/editorial pieces (content/discovery/<level>/<id>.mdx)
// ---------------------------------------------------------------------------

/** Same provenance contract as visualDocumentSchema: a real or adapted asset
    is someone else's work, so shipping it without attribution and license is
    not an option the schema offers. `simulated` only identifies a course-created
    source; it does not assert human authorship, originality or copyrightability. */
const discoveryImageSchema = z
  .object({
    src: z.string().min(1),
    alt: z.string().min(1),
    sourceClass: z.enum(['real', 'adapted', 'simulated']),
    attribution: z.string().min(1).optional(),
    license: z.string().min(1).optional(),
  })
  .superRefine((image, ctx) => {
    if (image.sourceClass !== 'simulated' && (!image.attribution || !image.license)) {
      ctx.addIssue({
        code: 'custom',
        message: 'real/adapted images require attribution and license',
      });
    }
  });

/** Curated external material. Links are rendered visibly online-only and are
    never load-bearing: a dead link may disappoint, but nothing breaks. */
const discoveryLinkSchema = z.object({
  url: z.url().startsWith('https://'),
  label: z.string().min(1),
  note: bilingualSchema.optional(),
});

// Strict on purpose: the retired bare `image` field must fail loudly in old
// frontmatter, not be silently stripped and leave a piece without its picture.
export const discoverySchema = z
  .object({
    id: slug,
    level: levelSchema,
    title_de: z.string().min(1),
    title_en: z.string().min(1),
    title_ru: z.string().min(1),
    title_uk: z.string().min(1).optional(),
    summary: bilingualSchema,
    /**
     * Topics this piece sits beside, so it can be reached from the lesson instead of only
     * from /entdecken. Optional and non-blocking in both directions: a piece needs no
     * topic, a topic needs no piece, and the link is one-way navigation.
     *
     * The structural gap was bigger than the content gap. Five pieces shipped with no way
     * to reach any of them except by going looking, which is a likelier reading of the one
     * "useful: no" datum than the writing was — and that datum is itself untrustworthy
     * (recorded hours before the toggles it was entered through were fixed).
     *
     * This changes NOTHING about the evidence model: opening a piece still writes no
     * attempt, no card, no `readAt` and no mastery, and the topic page renders the link as
     * an aside rather than as a step. Discoverability is not obligation.
     */
    topics: z.array(slug).default([]),
    images: z.array(discoveryImageSchema).default([]),
    links: z.array(discoveryLinkSchema).default([]),
    status: z.enum(['draft', 'reviewed']).default('draft'),
  })
  .strict();
export type Discovery = z.infer<typeof discoverySchema>;

/** A German example sentence with its translations. `de` is content (the
    sentence itself), never a German explanation half — which is why
    content/reference-data is exempt from deParityProblems. `uk` exists for
    parity satisfiability: zod strips unknown keys, so without this slot a
    reference file gaining `meaning.uk` could never satisfy the validator's
    uk-parity rule (its examples' uk would be stripped before the check). */
const referenceExampleSchema = z.object({
  de: z.string().min(1),
  en: z.string().min(1),
  ru: z.string().min(1),
  uk: z.string().min(1).optional(),
});

export const caseReferenceSchema = z.object({
  id: z.literal('cases'),
  /** Focus tags this page tabulates — the derived Referenz→topic edge (ADR 0001).
   * Tags only, never a topic id: `focusIntroducedBy` resolves them at build time,
   * and the validator rejects a tag it does not know. */
  focus: z.array(slug).default([]),
  articles: z
    .array(
      z.object({
        case: z.enum(['Nominativ', 'Akkusativ', 'Dativ', 'Genitiv']),
        masculine: z.string(),
        feminine: z.string(),
        neuter: z.string(),
        plural: z.string(),
      }),
    )
    .min(3),
  pronouns: z
    .array(z.object({ nominative: z.string(), accusative: z.string(), dative: z.string() }))
    .min(1),
  prepositions: z.object({
    accusative: z.array(z.object({ form: z.string(), example: z.string().optional() })),
    dative: z.array(z.object({ form: z.string(), example: z.string().optional() })),
    /** A two-way preposition takes both cases, so a single `example` cannot show
        what distinguishes them. `wohin` is the accusative (movement toward a
        goal) and `wo` the dative (location), authored as a minimal pair so the
        article is the only thing that moves. Both optional: the entry stays
        valid as a bare form, which is how the nine shipped before the pairs.
        They are translated where the sibling lists' bare `example` is not,
        because here the contrast rides on the verb — legen/liegen,
        stellen/stehen, setzen/sitzen — and a learner who cannot read the verb
        cannot see the distinction the row exists to draw. */
    two_way: z.array(
      z.object({
        form: z.string(),
        example: z.string().optional(),
        wohin: referenceExampleSchema.optional(),
        wo: referenceExampleSchema.optional(),
      }),
    ),
  }),
});
export type CaseReference = z.infer<typeof caseReferenceSchema>;

export const pronominalAdverbReferenceSchema = z.object({
  id: z.literal('pronominal-adverbs'),
  /** Focus tags this page tabulates — the derived Referenz→topic edge (ADR 0001).
   * Tags only, never a topic id: `focusIntroducedBy` resolves them at build time,
   * and the validator rejects a tag it does not know. */
  focus: z.array(slug).default([]),
  entries: z
    .array(
      z.object({
        preposition: z.string().min(1),
        status: z.enum(['productive', 'receptive']),
        construction: z.string().min(1),
        question: z.string().min(1),
        thing: z.string().min(1),
        person: z.string().min(1),
        example: referenceExampleSchema,
      }),
    )
    .min(1),
  temporal: z
    .array(
      z.object({
        form: z.enum(['vorher', 'zuvor', 'danach']),
        status: z.enum(['productive', 'receptive']),
        meaning: bilingualSchema,
        example: referenceExampleSchema,
      }),
    )
    .length(3),
});
export type PronominalAdverbReference = z.infer<typeof pronominalAdverbReferenceSchema>;

export const zahlenDatumZeitReferenceSchema = z.object({
  id: z.literal('zahlen-datum-zeit'),
  /** Focus tags this page tabulates — the derived Referenz→topic edge (ADR 0001).
   * Tags only, never a topic id: `focusIntroducedBy` resolves them at build time,
   * and the validator rejects a tag it does not know. */
  focus: z.array(slug).default([]),
  /** cardinal numbers: numeral → spelled-out word (German only, no gloss) */
  cardinals: z.array(z.object({ value: z.string().min(1), word: z.string().min(1) })).min(1),
  /** ordinal numbers: "1." → "erste" */
  ordinals: z.array(z.object({ value: z.string().min(1), word: z.string().min(1) })).min(1),
  /** clock times: 24-hour value, its formal reading, and the everyday one */
  clock: z
    .array(
      z.object({
        time: z.string().min(1),
        formal: z.string().min(1),
        colloquial: z.string().min(1).optional(),
      }),
    )
    .min(1),
  weekdays: z.array(z.string().min(1)).length(7),
  months: z.array(z.string().min(1)).length(12),
  /** the formation rules — bilingual, with an optional German example */
  notes: z
    .array(
      z.object({
        heading: bilingualSchema,
        body: bilingualSchema,
        example: referenceExampleSchema.optional(),
      }),
    )
    .min(1),
});
export type ZahlenDatumZeitReference = z.infer<typeof zahlenDatumZeitReferenceSchema>;

const connectorSyntaxSchema = z.enum([
  'coordinating',
  'subordinating',
  'adverbial',
  'prepositional',
  'paired',
]);

export const sentenceConnectorsReferenceSchema = z.object({
  id: z.literal('sentence-connectors'),
  /** Focus tags this page tabulates — the derived Referenz→topic edge (ADR 0001).
   * Tags only, never a topic id: `focusIntroducedBy` resolves them at build time,
   * and the validator rejects a tag it does not know. */
  focus: z.array(slug).default([]),
  relations: z
    .array(
      z.object({
        id: slug,
        title: bilingualSchema,
        cue: bilingualSchema,
        description: bilingualSchema,
        entries: z
          .array(
            z.object({
              form: z.string().min(1),
              level: levelSchema,
              syntax: connectorSyntaxSchema,
              register: z.enum(['neutral', 'spoken', 'written', 'formal']).default('neutral'),
              meaning: bilingualSchema,
              note: bilingualSchema.optional(),
              example: referenceExampleSchema,
            }),
          )
          .min(1),
      }),
    )
    .min(1),
  comparisons: z
    .array(
      z.object({
        id: slug,
        title: bilingualSchema,
        explanation: bilingualSchema,
        examples: z.array(referenceExampleSchema).min(2),
      }),
    )
    .min(1),
});
export type SentenceConnectorsReference = z.infer<typeof sentenceConnectorsReferenceSchema>;

/**
 * Letter, e-mail and message conventions (content/reference-data/briefe.yaml).
 *
 * Building blocks alone do not teach a message — layout and register are the whole
 * difficulty — so the file carries both: `sections` in the order the parts appear, and
 * `templates` that walk those same sections end to end at three registers, so the contrast
 * is readable down a column.
 *
 * `level` follows the house convention stated at the top of the file: the first Atlas stage
 * at which the form is expected *productively*. Most of the page is A2, because A2 already
 * writes to an office and to friends; the Betreff line, `Hochachtungsvoll` and `LG` are
 * marked B1 because the course never asks for them, and a reference page may show later
 * language early without making it a current-level target.
 */
export const briefeReferenceSchema = z.object({
  id: z.literal('briefe'),
  /** Focus tags this page tabulates — the derived Referenz→topic edge (ADR 0001).
   * Tags only, never a topic id: `focusIntroducedBy` resolves them at build time,
   * and the validator rejects a tag it does not know. */
  focus: z.array(slug).default([]),
  sections: z
    .array(
      z.object({
        id: slug,
        title: bilingualSchema.extend({ de: z.string().min(1) }),
        description: bilingualSchema,
        entries: z
          .array(
            z.object({
              /** the German, verbatim and with its own punctuation — including the comma that
          forces a lowercase start on the next line, which is the page's main point */
              form: z.string().min(1),
              register: z.enum(['formal', 'neutral', 'vertraut']),
              channel: z.array(z.enum(['brief', 'email', 'nachricht'])).min(1),
              level: levelSchema,
              use: bilingualSchema,
              note: bilingualSchema.optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
  templates: z
    .array(
      z.object({
        id: slug,
        title: bilingualSchema.extend({ de: z.string().min(1) }),
        situation: bilingualSchema,
        register: z.enum(['formal', 'neutral', 'vertraut']),
        channel: z.enum(['brief', 'email', 'nachricht']),
        lines: z
          .array(
            z.object({
              /** id of the section this line instantiates — validated against `sections` */
              section: slug,
              de: z.string().min(1),
              en: z.string().min(1),
              ru: z.string().min(1),
              uk: z.string().min(1).optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
});
export type BriefeReference = z.infer<typeof briefeReferenceSchema>;

/**
 * The verb system on one page (content/reference-data/zeitformen.yaml).
 *
 * The course teaches every form — Präsens at A1 through Konjunktiv II at B1 — but each in
 * its own lesson, and `/referenz/verbformen` is a *lexical* table (one row per verb). What
 * no page showed is the system: that German marks Tempus, Modus and Genus verbi on three
 * independent axes, that it has two pasts differing by medium rather than by aspect, and
 * that Konjunktiv II resembles the Präteritum because for weak verbs it *is* the same form.
 *
 * Three claims here are machine-checked rather than asserted, because a reference page is
 * exactly where an unearned level claim survives longest:
 *
 *  - every tag in `focus` is a real focus tag (`focusIntroducedBy`), and the page renders
 *    the teaching topic from that map — no topic name is ever written into the YAML;
 *  - a form's `level` may not be earlier than the first level that teaches any part of it;
 *  - a `status: productive` form must appear in a paradigm and must name at least one tag,
 *    while a `status: later` form must name none. A form the course does not teach may be
 *    shown — the house convention from `sentence-connectors.yaml` — but it may not claim to
 *    be taught.
 */
const tenseAxisSchema = z.enum(['tempus', 'modus', 'genus']);

/** productive = the course drills it · receptive = recognition only · later = shown, never claimed */
const tenseStatusSchema = z.enum(['productive', 'receptive', 'later']);

const tenseFormSchema = z.object({
  id: slug,
  /** the German name, which is what every other page and every lesson calls it */
  name_de: z.string().min(1),
  axis: tenseAxisSchema,
  /** the German formation formula, e.g. "haben/sein + Partizip II" */
  formula: z.string().min(1),
  level: levelSchema,
  status: tenseStatusSchema,
  /** what the form is *for* — never a restatement of `formula` */
  use: bilingualSchema,
  example: referenceExampleSchema,
  /** focus tags whose drills teach this form; empty only for `status: later` */
  focus: z.array(slug).default([]),
});

/**
 * One conjugation table. The columns are verbs and the rows are forms, so the *same* verbs
 * run down every row — five unrelated tables is what the learner already had.
 *
 * A cell may be `—` where the form genuinely does not exist (no ordinary imperative of
 * `können`, no Futur II of a modal), which is a fact about German rather than a gap.
 */
const tenseParadigmSchema = z.object({
  id: slug,
  caption: bilingualSchema.extend({ de: z.string().min(1) }),
  verbs: z
    .array(
      z.object({
        infinitive: z.string().min(1),
        kind: z.enum(['schwach', 'stark', 'hilfsverb', 'modalverb']),
        /** the subject the column's cells are written for, when it is not a bare pronoun */
        subject: z.string().min(1).optional(),
      }),
    )
    .min(1),
  rows: z
    .array(
      z.object({
        /** id of the `forms[]` entry this row conjugates */
        form: slug,
        /** the German person the cells are written in ("ich", "du", "es") */
        person: z.string().min(1),
        /** one cell per entry of `verbs`, in the same order */
        cells: z.array(z.string().min(1)).min(1),
      }),
    )
    .min(1),
});

export const zeitformenReferenceSchema = z
  .object({
    id: z.literal('zeitformen'),
    /** Tempus, Modus, Genus verbi — the frame the rest of the page fills in. */
    axes: z
      .array(
        z.object({
          id: tenseAxisSchema,
          title: bilingualSchema.extend({ de: z.string().min(1) }),
          description: bilingualSchema,
          /** the German names of the cells on this axis */
          values: z.array(z.string().min(1)).min(2),
        }),
      )
      .length(3),
    forms: z.array(tenseFormSchema).min(1),
    paradigms: z.array(tenseParadigmSchema).min(1),
    /** the named confusions, each with an explanation and its minimal pairs */
    comparisons: z
      .array(
        z.object({
          id: slug,
          title: bilingualSchema.extend({ de: z.string().min(1) }),
          explanation: bilingualSchema,
          examples: z.array(referenceExampleSchema).min(2),
        }),
      )
      .min(1),
  })
  .superRefine((data, ctx) => {
    const formIds = new Set(data.forms.map((form) => form.id));
    const conjugated = new Set<string>();
    for (const [p, paradigm] of data.paradigms.entries()) {
      for (const [r, row] of paradigm.rows.entries()) {
        const at = ['paradigms', p, 'rows', r] as const;
        if (!formIds.has(row.form))
          ctx.addIssue({
            code: 'custom',
            path: [...at, 'form'],
            message: `unknown form "${row.form}"`,
          });
        else conjugated.add(row.form);
        if (row.cells.length !== paradigm.verbs.length)
          ctx.addIssue({
            code: 'custom',
            path: [...at, 'cells'],
            message: `${row.cells.length} cell(s) for ${paradigm.verbs.length} verb column(s)`,
          });
      }
    }
    for (const [f, form] of data.forms.entries()) {
      const at = ['forms', f] as const;
      if (form.status === 'productive' && !conjugated.has(form.id))
        ctx.addIssue({
          code: 'custom',
          path: [...at],
          message: `"${form.id}" is productive but no paradigm conjugates it — the page promises a complete picture`,
        });
      if (form.status === 'productive' && form.focus.length === 0)
        ctx.addIssue({
          code: 'custom',
          path: [...at, 'focus'],
          message: 'a productive form must name the tags that drill it',
        });
      if (form.status === 'later' && form.focus.length > 0)
        ctx.addIssue({
          code: 'custom',
          path: [...at, 'focus'],
          message: 'a form marked "later" may not claim drilled tags',
        });
    }
  });
export type ZeitformenReference = z.infer<typeof zeitformenReferenceSchema>;

/**
 * The preposition system on one page (content/reference-data/praepositionen.yaml).
 *
 * Organised by the DECISION a learner has to make, not by the alphabet, because the
 * alphabet is exactly what makes this topic unlearnable: `in` appears in three of the
 * sections below and means something different in each. The order of the fields is the
 * order of the decisions — place type first (`place_types`), case only afterwards and only
 * for the two-way nine (`two_way`), and `zu_bei_von` as the pattern that never alternates
 * at all.
 *
 * `place_types.woher` carries the claim the page exists for: the origin column is NOT the
 * accusative column with a dative article, it is a different preposition (auf → von,
 * zu → von, in/nach → aus).
 *
 * The temporal and genitive blocks show language later than the topic that owns this page
 * — a reference page may do that, and both are marked with the level that teaches them.
 */
export const praepositionenReferenceSchema = z.object({
  id: z.literal('praepositionen'),
  /** Focus tags this page tabulates — the derived Referenz→topic edge (ADR 0001).
   * Tags only, never a topic id: `focusIntroducedBy` resolves them at build time,
   * and the validator rejects a tag it does not know. */
  focus: z.array(slug).default([]),
  /** Decision 1: the type of place chooses the preposition, before any case question. */
  place_types: z
    .array(
      z.object({
        label: z.string().min(1),
        meaning: bilingualSchema,
        wohin: z.string().min(1),
        wo: z.string().min(1),
        woher: z.string().min(1),
        /** the triple as one German chunk — how the place is meant to be learnt */
        triple: z.string().min(1),
      }),
    )
    .min(1),
  /** Decision 2: only the nine two-way prepositions let the direction pick the case. */
  two_way: z.object({
    forms: z.array(z.string().min(1)).min(1),
    test: z
      .array(
        z.object({
          question: z.string().min(1),
          case: z.enum(['Akkusativ', 'Dativ']),
          meaning: bilingualSchema,
          example: referenceExampleSchema,
        }),
      )
      .min(2),
    /** the movement ≠ accusative caveat, which the two-row test cannot state by itself */
    note: bilingualSchema,
  }),
  /** Decision 3: zu / bei / von — three prepositions, one case, no alternation. */
  zu_bei_von: z
    .array(
      z.object({
        question: z.string().min(1),
        form: z.string().min(1),
        example: referenceExampleSchema,
      }),
    )
    .min(3),
  /** The origin column in detail: inside-out (aus) against away-from (von). */
  aus_von: z
    .array(
      z.object({
        form: z.enum(['aus', 'von']),
        use: bilingualSchema,
        examples: z.array(z.string().min(1)).min(1),
      }),
    )
    .min(2),
  contractions: z
    .array(
      z.object({
        long: z.string().min(1),
        short: z.string().min(1),
        case: z.enum(['Akkusativ', 'Dativ']),
        example: z.string().min(1),
      }),
    )
    .min(1),
  /** The same prepositions used on the time axis, with the case each one governs. */
  temporal: z
    .array(
      z.object({
        form: z.string().min(1),
        case: z.string().min(1),
        use: bilingualSchema,
        example: referenceExampleSchema,
      }),
    )
    .min(1),
  /** B1 layer: the genitive prepositions, with the dative form spoken German uses. */
  genitive: z
    .array(
      z.object({
        form: z.string().min(1),
        level: levelSchema,
        meaning: bilingualSchema,
        example: referenceExampleSchema,
        note: bilingualSchema.optional(),
      }),
    )
    .min(1),
  /** Pointers into verb government, where the preposition carries no spatial meaning. */
  verb_government: z
    .array(
      z.object({
        verb: z.string().min(1),
        frame: z.string().min(1),
        question: z.string().min(1),
        level: levelSchema,
        example: referenceExampleSchema,
      }),
    )
    .min(1),
});
export type PraepositionenReference = z.infer<typeof praepositionenReferenceSchema>;

/**
 * One word and every job it does (content/reference-data/<word>.yaml), e.g. `lassen`.
 *
 * Some words are hard not because of a paradigm but because one form carries several unrelated
 * meanings, each with its own sentence pattern. A topic teaches the jobs one at a time, inside a
 * theme; this shape puts them side by side: the forms, the rules that hold for every job, and
 * the jobs themselves — each with its pattern line, an explanation per language, examples and
 * an optional warning.
 *
 * The shape is shared, so a further word is a new id in `WORD_USES_IDS`, a YAML file and a
 * three-line page over `src/components/reference/WordUses.astro`. A job the course does not
 * drill may be shown, as `status: receptive`, so the picture is complete; it never claims to be
 * taught, and the page says so beside it.
 */
export const WORD_USES_IDS = ['lassen'] as const;

const wordUseStatusSchema = z.enum(['productive', 'receptive']);

export const wordUsesReferenceSchema = z
  .object({
    id: z.enum(WORD_USES_IDS),
    /** the word as the page heading prints it */
    word: z.string().min(1),
    /** Focus tags whose drills teach this word — the derived Referenz→topic edge (ADR 0001). */
    focus: z.array(slug).default([]),
    /** one or two sentences under the heading: what the page puts together */
    intro: bilingualSchema,
    /** the principal forms, one row per German label ("Präsens", "Perfekt") */
    forms: z
      .array(
        z.object({
          label: z.string().min(1),
          form: z.string().min(1),
          note: bilingualSchema.optional(),
        }),
      )
      .default([]),
    /** rules that hold for every job, each stated once with its contrast */
    rules: z
      .array(
        z.object({
          id: slug,
          title: bilingualSchema.extend({ de: z.string().min(1) }),
          explanation: bilingualSchema,
          examples: z.array(referenceExampleSchema).min(1),
          /** German sentences that break the rule, shown struck through */
          wrong: z.array(z.string().min(1)).default([]),
        }),
      )
      .default([]),
    uses: z
      .array(
        z.object({
          id: slug,
          title: bilingualSchema.extend({ de: z.string().min(1) }),
          /** the German sentence pattern, e.g. "jemanden etwas tun lassen" */
          pattern: z.string().min(1),
          status: wordUseStatusSchema.default('productive'),
          explanation: bilingualSchema,
          examples: z.array(referenceExampleSchema).min(1),
          warning: bilingualSchema.optional(),
        }),
      )
      .min(1),
  })
  .superRefine((data, ctx) => {
    // Rules and uses share one anchor namespace on the page.
    const seen = new Set<string>();
    for (const [key, list] of [
      ['rules', data.rules],
      ['uses', data.uses],
    ] as const) {
      for (const [i, entry] of list.entries()) {
        if (seen.has(entry.id))
          ctx.addIssue({
            code: 'custom',
            path: [key, i, 'id'],
            message: `duplicate id "${entry.id}"`,
          });
        seen.add(entry.id);
      }
    }
    if (data.uses.some((use) => use.status === 'productive') && data.focus.length === 0)
      ctx.addIssue({
        code: 'custom',
        path: ['focus'],
        message: 'a page with productive uses must name the tags that drill them',
      });
  });
export type WordUsesReference = z.infer<typeof wordUsesReferenceSchema>;

/**
 * Adjective endings and participles on one page (content/reference-data/adjektivendungen.yaml).
 *
 * The course teaches the endings in four steps — after der and ein at A2, without an article at
 * B1, the comparative and the participles before a noun at B1, the system and the quantifiers at
 * B2 — and each step has its own table in its own article. This page puts them in the order of
 * the one decision behind them: does the article word already show the case-and-gender signal?
 *
 * The shape is stricter than the other reference files on purpose. A paradigm table is exactly
 * where a missing cell or an untranslated example survives unnoticed, so every table must have
 * its four cases in order and all sixteen cells, and every German example carries EN, RU and UK.
 * Each section names the focus tags that teach it; the validator holds its `level` to the first
 * level that teaches any of them (the Zeitformen rule), and `tests/adjektivendungen.test.ts`
 * re-derives every cell from the signal rule.
 */
const fullExampleSchema = referenceExampleSchema.extend({ uk: z.string().min(1) });
/** an explanation the page shows in every explanation language, German-medium included */
const fourLanguageSchema = bilingualSchema.extend({
  uk: z.string().min(1),
  de: z.string().min(1),
});
const fourTitleSchema = z.object({
  de: z.string().min(1),
  en: z.string().min(1),
  ru: z.string().min(1),
  uk: z.string().min(1),
});
/** recognition only: shown so the picture is complete, never claimed as a production target */
const adjectiveStatusSchema = z.enum(['productive', 'receptive']);

export const ADJECTIVE_CASES = ['Nominativ', 'Akkusativ', 'Dativ', 'Genitiv'] as const;
export const ADJECTIVE_GENDERS = ['m', 'f', 'n', 'pl'] as const;
export const ADJECTIVE_PARADIGMS = ['nach-der', 'nach-ein', 'ohne-artikel'] as const;

const adjectiveCellSchema = z.object(
  {
    ending: z.enum(['-e', '-en', '-er', '-es', '-em']),
    /** a short noun group showing the ending, e.g. "dem guten Wein" */
    phrase: z.string().min(1),
    /** true where the adjective itself carries the case-and-gender signal */
    signal: z.boolean().default(false),
  },
  {
    error: (issue) =>
      issue.input === undefined ? 'missing cell: a paradigm table has all 16 cells' : undefined,
  },
);

const adjectiveParadigmSchema = z.object({
  id: z.enum(ADJECTIVE_PARADIGMS),
  title: fourTitleSchema,
  level: levelSchema,
  focus: z.array(slug).min(1),
  /** the adjective every cell declines, so the phrases differ only where the ending does */
  adjective: z.string().min(1),
  explanation: fourLanguageSchema,
  /** the article words that select this table */
  words: z
    .array(
      z.object({
        de: z.string().min(1),
        level: levelSchema,
        note: fourLanguageSchema.optional(),
      }),
    )
    .min(1),
  rows: z.array(
    z.object({
      case: z.enum(ADJECTIVE_CASES),
      /** later than the table's own level where the course adds the case later (Genitiv) */
      level: levelSchema,
      cells: z.object({
        m: adjectiveCellSchema,
        f: adjectiveCellSchema,
        n: adjectiveCellSchema,
        pl: adjectiveCellSchema,
      }),
    }),
  ),
});

export const adjektivendungenReferenceSchema = z
  .object({
    id: z.literal('adjektivendungen'),
    /** Focus tags this page tabulates — the derived Referenz→topic edge (ADR 0001). */
    focus: z.array(slug).min(1),
    intro: fourLanguageSchema,
    /** Section 1: the one question all three tables answer. */
    decision: z.object({
      level: levelSchema,
      focus: z.array(slug).min(1),
      explanation: fourLanguageSchema,
      /** the definite-article forms whose last letter is the signal */
      signals: z.array(z.string().min(2)).min(1),
      /** one noun, three article situations: der gute Wein · ein guter Wein · guter Wein */
      triple: z
        .array(
          fullExampleSchema.extend({
            carrier: z.enum(['artikel', 'adjektiv']),
            note: fourLanguageSchema,
          }),
        )
        .length(3),
    }),
    /** Section 2: the three paradigms, in the order nach-der, nach-ein, ohne-artikel. */
    paradigms: z.array(adjectiveParadigmSchema).length(3),
    /** Section 3: the quick rule; its grid is derived on the page from the first two tables. */
    en_zone: z.object({
      level: levelSchema,
      focus: z.array(slug).min(1),
      explanation: fourLanguageSchema,
      /** what changes without an article word, where the quick rule stops working */
      without_article: fourLanguageSchema,
    }),
    /** Section 4: Partizip I and II before a noun. */
    participles: z.object({
      level: levelSchema,
      focus: z.array(slug).min(1),
      explanation: fourLanguageSchema,
      kinds: z
        .array(
          z.object({
            name_de: z.enum(['Partizip I', 'Partizip II']),
            formula: z.string().min(1),
            meaning: fourLanguageSchema,
            /** the relative clause behind the attribute: die Katze, die schläft */
            test: z.string().min(1),
            examples: z.array(fullExampleSchema).min(2),
            note: fourLanguageSchema.optional(),
          }),
        )
        .length(2),
      /** one participle through several cells, to show the endings are the adjective's */
      endings: z.array(z.string().min(1)).min(2),
      extended: z.object({
        level: levelSchema,
        status: adjectiveStatusSchema,
        focus: z.array(slug).min(1),
        explanation: fourLanguageSchema,
        examples: z
          .array(
            fullExampleSchema.extend({
              /** the attribute unpacked into the relative clause it stands for */
              relative: z.string().min(1),
            }),
          )
          .min(1),
      }),
    }),
    /** Section 5: comparative and superlative before a noun. */
    comparison: z.object({
      level: levelSchema,
      focus: z.array(slug).min(1),
      explanation: fourLanguageSchema,
      stems: z
        .array(
          z.object({
            base: z.string().min(1),
            komparativ: z.string().min(1),
            superlativ: z.string().min(1),
          }),
        )
        .min(2),
      examples: z.array(fullExampleSchema).min(2),
    }),
    /** Section 6: the mistakes a Russian- or English-speaking learner makes. */
    mistakes: z
      .array(
        z.object({
          level: levelSchema,
          focus: z.array(slug).min(1),
          wrong: z.string().min(1),
          right: fullExampleSchema,
          reason: fourLanguageSchema,
        }),
      )
      .min(3)
      .max(5),
  })
  .superRefine((data, ctx) => {
    for (const [p, paradigm] of data.paradigms.entries()) {
      if (paradigm.id !== ADJECTIVE_PARADIGMS[p])
        ctx.addIssue({
          code: 'custom',
          path: ['paradigms', p, 'id'],
          message: `table ${p + 1} must be "${ADJECTIVE_PARADIGMS[p]}" — the page reads them in this order`,
        });
      const cases = paradigm.rows.map((row) => row.case).join(', ');
      if (cases !== ADJECTIVE_CASES.join(', '))
        ctx.addIssue({
          code: 'custom',
          path: ['paradigms', p, 'rows'],
          message: `rows are [${cases}]; a paradigm table has the four cases ${ADJECTIVE_CASES.join(', ')} in this order, 16 cells`,
        });
    }
  });
export type AdjektivendungenReference = z.infer<typeof adjektivendungenReferenceSchema>;

/**
 * A page of grammar rules (content/reference-data/<id>.yaml), e.g. the passive or word order.
 *
 * Each section states one rule, its `limit` — where the rule stops, or how firm it is — and the
 * sentences that show it. The limit is required: a reference page is read without the article
 * around it, and a tendency printed without its limit is learned as a law. German sentences mark
 * the words the rule is about with `**…**`.
 *
 * `articles` names where the course teaches the rule, in the form of a `<Siehe>` target; the
 * validator checks each heading, and the page prints the heading as the link.
 */
export const RULE_REFERENCE_IDS = ['passiv', 'wortstellung'] as const;

const ruleRowSchema = fullExampleSchema.extend({
  label: fourTitleSchema,
  /** later than the section's own level where the course adds the case later */
  level: levelSchema.optional(),
  status: adjectiveStatusSchema.default('productive'),
  note: fourLanguageSchema.optional(),
});

/** One sentence laid out by position; the cells, joined, are the sentence. */
const ruleFieldRowSchema = z.object({
  first: z.string().default(''),
  verb: z.string().min(1),
  middle: z.string().default(''),
  end: z.string().default(''),
  mark: z.enum(['.', '?', '!']).default('.'),
  en: z.string().min(1),
  ru: z.string().min(1),
  uk: z.string().min(1),
});

export const ruleReferenceSchema = z
  .object({
    id: z.enum(RULE_REFERENCE_IDS),
    /** the page heading, in German */
    title: z.string().min(1),
    /** Focus tags of the whole page — the derived Referenz→topic edge (ADR 0001). */
    focus: z.array(slug).min(1),
    intro: fourLanguageSchema,
    sections: z
      .array(
        z.object({
          id: slug,
          title: fourTitleSchema,
          level: levelSchema,
          focus: z.array(slug).min(1),
          explanation: fourLanguageSchema,
          limit: fourLanguageSchema,
          fields: z.array(ruleFieldRowSchema).default([]),
          rows: z.array(ruleRowSchema).default([]),
          mistake: fullExampleSchema.extend({
            /** the sentence as a learner might write it; `de` is the correct one */
            wrong: z.string().min(1),
            why: fourLanguageSchema,
          }),
          articles: z.array(z.string().min(1)).min(1),
        }),
      )
      .min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (const [i, section] of data.sections.entries()) {
      if (seen.has(section.id))
        ctx.addIssue({
          code: 'custom',
          path: ['sections', i, 'id'],
          message: `duplicate id "${section.id}"`,
        });
      seen.add(section.id);
      if (section.fields.length + section.rows.length === 0)
        ctx.addIssue({
          code: 'custom',
          path: ['sections', i],
          message: 'a rule needs at least one example sentence',
        });
    }
  });
export type RuleReference = z.infer<typeof ruleReferenceSchema>;

export const referenceDataSchema = z.discriminatedUnion('id', [
  caseReferenceSchema,
  pronominalAdverbReferenceSchema,
  praepositionenReferenceSchema,
  zahlenDatumZeitReferenceSchema,
  sentenceConnectorsReferenceSchema,
  briefeReferenceSchema,
  zeitformenReferenceSchema,
  wordUsesReferenceSchema,
  adjektivendungenReferenceSchema,
  ruleReferenceSchema,
]);
export type ReferenceData = z.infer<typeof referenceDataSchema>;

// ---------------------------------------------------------------------------
// Atlas graph + curriculum spine (content/atlas.yaml)
// ---------------------------------------------------------------------------

/** A learner-facing CEFR can-do statement ("Ich kann …") with independently
    written EN and RU versions (never translations of each other). */
export const outcomeSchema = z.object({
  id: slug,
  mode: z.enum(['listening', 'reading', 'writing', 'spoken-production', 'spoken-interaction']),
  domain: z.enum(['personal', 'public', 'educational', 'professional']).optional(),
  /** the German can-do itself — under ExplainLang 'de' it doubles as the explanation */
  de: z.string().min(1),
  en: z.string().min(1),
  ru: z.string().min(1),
  uk: z.string().min(1).optional(),
  /**
   * `<source-id>:<entry-key>` into `data/handlungslisten/` — the published language function this
   * can-do realises. The same evidence channel a grammar-inventory row uses for `data/strukturenlisten/`,
   * and for the same reason: until it existed, 179 self-authored communicative goals were measured
   * against nothing but each other. Optional, and an outcome citing nothing is reported as
   * `beyond` rather than as a defect — a course legitimately teaches more than an exam tests.
   */
  claims: z.array(z.string()).optional(),
});
export type Outcome = z.infer<typeof outcomeSchema>;

export const atlasGroupSchema = z.object({
  id: slug,
  strand: z.enum(CURRICULUM_STRANDS),
  parent: slug.optional(),
  title_de: z.string().min(1),
  title_en: z.string().min(1),
  title_ru: z.string().min(1),
  // zod strips unknown keys, so without this slot a title_ru-bearing group
  // could never satisfy the validator's per-file uk-parity rule.
  title_uk: z.string().min(1).optional(),
});
export type AtlasGroup = z.infer<typeof atlasGroupSchema>;

/**
 * What a topic is made of — the list that existed nowhere.
 *
 * Every id here is a path-id (`a2/perfekt-haben-sein`), and every artifact still carries its own
 * `topic:` back-pointer. The two directions are held equal by `scripts/validate.ts`, which is what
 * makes this list **closed**: a set naming a topic that does not list it is now an error, where
 * before it was simply invisible.
 *
 * Three of these fields replace a *convention* rather than a field:
 * `primary_practice` was "the first practice set in `exercises:`", `probes` was a scan for
 * `role: probe`, and the article was not addressable at all.
 */
export const topicElementsSchema = z.object({
  /** the prose file beside this manifest; always `<id>.mdx` */
  article: z.string().min(1),
  /** 3-item diagnostic rendered above the article */
  pretest: z.string().optional(),
  /**
   * Exercise sets in the authored teaching order — deliberately one list rather than a
   * `practice:`/`drill:` split, because the scaffold→fade arc interleaves practice and drill sets.
   * The topic page groups the sets into steps by `activity` (ADR 0019: core and extension are
   * Üben, application is Anwenden, task is Aufgaben, remediation is folded at the end) and keeps
   * this order inside each step, so the list is the order within a step, not the page order
   * across steps.
   */
  exercises: z.array(z.string()).default([]),
  /**
   * The set whose completion advances the Lernpfad, so **its item list must not grow later**.
   * Declared here because "the first practice set in the array" made a reordering of the page into
   * a silent change of what completion means.
   */
  primary_practice: z.string().optional(),
  /** delayed-check families; every set in one carries `role: probe` */
  probes: z.array(z.string()).default([]),
  /** graded reading texts rendered in the Lesetext section */
  reading: z.array(z.string()).default([]),
  /** vocab decks whose entries feed this topic's flashcards */
  vocab: z.array(slug).default([]),
});
export type TopicElements = z.infer<typeof topicElementsSchema>;

/**
 * One topic, declared in one file: `content/topics/<level>/<id>.topic.yaml`, beside its article.
 *
 * It replaces the atlas `nodes:` array and the article's frontmatter, which between them stored a
 * topic's identity up to four times — `level` in the directory path, the frontmatter, the node and
 * the unit entry; `prerequisites` and `kind` twice each — and needed reconciliation checks in
 * `scripts/validate.ts` to keep the copies equal. `content/atlas.yaml` keeps what is genuinely
 * about the whole graph: `groups:` and the ordered `units:` spine.
 *
 * Titles stay flat (`title_de`, …) rather than nesting under `title:`, matching every other content
 * file — `langcheck.ts`'s uk-wave detection keys off `*_uk` fields, and a second title convention
 * would be the duplication this file exists to remove.
 */
export const topicManifestSchema = z
  .object({
    id: slug,
    level: levelSchema,
    kind: topicKindSchema,
    strand: z.enum(CURRICULUM_STRANDS),
    group: slug,
    title_de: z.string().min(1),
    title_en: z.string().min(1),
    title_ru: z.string().min(1),
    title_uk: z.string().min(1).optional(),
    tags: z.array(slug).default([]),
    prerequisites: z.array(slug).default([]),
    /** base topics this one revisits at greater depth (spiral learning). A target
      may also be a prerequisite — both meanings can apply. Must appear earlier
      in the spine. */
    deepens: z.array(slug).default([]),
    /** Useful comparison/association; symmetric, non-blocking, and unordered. */
    related: z.array(slug).default([]),
    /** 2–5 can-do statements the topic teaches, at the topic's CEFR level */
    outcomes: z.array(outcomeSchema).min(2).max(5),
    /**
     * `<source-id>:<entry-key>` into `data/themenlisten/` — the published *theme* this topic is
     * about. The third anchor dimension, and the one that answers a question neither of the others
     * can: a course can teach every structure the standard lists, cover every communicative
     * function, and never once mention Versicherungen. Optional; a topic citing nothing is reported
     * as `beyond`, not as a defect.
     */
    claims: z.array(z.string()).optional(),
    elements: topicElementsSchema,
  })
  // Strict, so a key with no meaning fails rather than vanishing. A topic declares no review
  // status: whether it is reviewed is derived from `data/review-ledger.yaml` (ADR 0014).
  .strict();
export type TopicManifest = z.infer<typeof topicManifestSchema>;

/** One curriculum unit. The file order of `units:` IS the spine order — new
    units are inserted, never renumbered. */
export const atlasUnitSchema = z.object({
  id: slug,
  level: levelSchema,
  title_de: z.string().min(1),
  title_en: z.string().min(1),
  title_ru: z.string().min(1),
  // parity satisfiability, same as atlasGroupSchema
  title_uk: z.string().min(1).optional(),
  /** topic ids in teaching order within the unit */
  topics: z.array(slug).min(1),
});
export type AtlasUnit = z.infer<typeof atlasUnitSchema>;

/**
 * What is left of `content/atlas.yaml` once every topic declares itself: the group taxonomy and
 * the ordered spine. Both are properties of the whole graph rather than of any one topic, which is
 * the line the `nodes:` array crossed — it stored 49 topics' identities a second time.
 */
export const atlasSchema = z.object({
  groups: z.array(atlasGroupSchema).min(1),
  units: z.array(atlasUnitSchema).min(1),
});
export type Atlas = z.infer<typeof atlasSchema>;

// ---------------------------------------------------------------------------
// Grading decisions (data/grading-decisions.yaml)
// ---------------------------------------------------------------------------

export const GRADING_DECISION_RULINGS = ['accept', 'constrain', 'confirm'] as const;

/**
 * One committed linguistic ruling on a rejected `translate` rendering.
 *
 * The audit's grading-review queue is derived from the attempt log and has no
 * memory, so without a committed home for rulings the same rendering returns for
 * review on every run and the queue can never drain. This file is that memory —
 * loaded by both `scripts/validate.ts` (which enforces the machine-checkable
 * claims) and `scripts/progress-audit.ts` (which applies the exclusion semantics;
 * see `packages/content/src/grading-decisions.ts`).
 */
export const gradingDecisionSchema = z.object({
  /** `<set-id>:<item-id>` of the translate item the rendering answered */
  item: z
    .string()
    .regex(/^[a-z0-9/-]+:[a-z0-9-]+$/, 'must be <set-id>:<item-id> (kebab-case path ids)'),
  /** the rendering as logged; matched via `normalizeTranslation`, so spacing and
      trailing sentence punctuation never distinguish two renderings */
  given: z.string().min(1),
  /**
   * accept    — correct, target-preserving German. Must pass today's grader
   *             (validator-enforced): either the scorer's slip-forgiveness covers
   *             it or the item's `accept` list gains it in the same change.
   * constrain — good German that bypasses the target; paired with a bilingual
   *             `instruction` constraint on the item.
   * confirm   — the rejection was linguistically right; the attempts re-enter the
   *             focus signals with attribution recomputed under today's grader.
   */
  decision: z.enum(GRADING_DECISION_RULINGS),
  /** the linguistic reason, stated so a future reviewer can re-check it */
  note: z.string().min(1),
  /** date of the ruling, YYYY-MM-DD */
  decidedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be a YYYY-MM-DD date'),
});
export type GradingDecision = z.infer<typeof gradingDecisionSchema>;

export const gradingDecisionsSchema = z.array(gradingDecisionSchema);

// ---------------------------------------------------------------------------
// Review ledger (data/review-ledger.yaml) — ADR 0014
// ---------------------------------------------------------------------------

/**
 * Who has read a material file, at which bytes. One row per file, the latest review only: `git log`
 * keeps the rest. `revision` is the git blob hash of the reviewed bytes, so a review expires the
 * moment the file changes, and the reviewed text can be read back for a diff.
 *
 * - `claude-reviewed` — Claude read the file against the authoring rules and its gates; `note`
 *   says what the owner should look at. A hand-off, not a verdict.
 * - `owner-reviewed` — the owner read it in Redaktion and accepts it as what the course should
 *   teach. Only Redaktion writes it.
 *
 * A file with no row is a draft.
 */
export const REVIEW_STATES = ['claude-reviewed', 'owner-reviewed'] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

export const LEDGER_DEFAULT_REVIEWER = 'Claude Code';

export const reviewLedgerEntrySchema = z
  .object({
    /** repo-relative path of the reviewed file */
    file: z.string().regex(/^(content|data)\/[^\s]+$/, 'must be a path under content/ or data/'),
    state: z.enum(REVIEW_STATES),
    /** git blob hash (SHA-1) of the bytes that were reviewed */
    revision: z.string().regex(/^[0-9a-f]{40}$/, 'must be a 40-hex git blob hash'),
    /** Who read it. Left out of the file when it is `LEDGER_DEFAULT_REVIEWER`. */
    by: z.string().min(1).default(LEDGER_DEFAULT_REVIEWER),
    at: z.iso.date(),
    note: z.string().min(1).optional(),
    /**
     * On a `claude-reviewed` row: the revision the owner last reviewed, carried forward when Claude
     * hands the file over again, so the owner's diff starts where the owner left off.
     */
    since: z
      .string()
      .regex(/^[0-9a-f]{40}$/)
      .optional(),
  })
  .strict()
  .refine((row) => row.state !== 'owner-reviewed' || row.by !== LEDGER_DEFAULT_REVIEWER, {
    path: ['by'],
    message: 'an owner-reviewed row names its reviewer',
  });
export type ReviewLedgerEntry = z.infer<typeof reviewLedgerEntrySchema>;

export const reviewLedgerSchema = z
  .object({
    version: z.literal(1),
    entries: z.array(reviewLedgerEntrySchema),
  })
  .strict();
export type ReviewLedger = z.infer<typeof reviewLedgerSchema>;

// ---------------------------------------------------------------------------
// The shared queue (data/redaktion-queue.yaml, ADR 0014)
// ---------------------------------------------------------------------------

/**
 * One exchange between the owner and Claude about the material: a finding, a request or a question,
 * on a file (optionally one item in it), a topic, a whole kind of material, or a page of the
 * learner app that shows no single piece of material (a learner's report from the app's footer).
 *
 * An entry is a thread, and `waiting` says whose turn it is. The owner files from Redaktion and the
 * entry waits for Claude; Claude answers with `bun run queue` and it waits for the owner; a reply
 * hands it back. A finding Claude files is Claude's own to fix and waits for Claude; a question or
 * request Claude files waits for the owner. Resolving an entry deletes it, in the pull request that resolves it: `git log`
 * keeps the conversation.
 */
export const QUEUE_TYPES = ['finding', 'request', 'question'] as const;
export const QUEUE_PARTIES = ['owner', 'claude'] as const;

export const queueTargetSchema = z
  .object({
    file: z.string().min(1).optional(),
    item: z.string().min(1).optional(),
    topic: slug.optional(),
    kind: z.string().min(1).optional(),
    page: z.string().startsWith('/').optional(),
  })
  .strict()
  .superRefine((target, ctx) => {
    const named = [target.file, target.topic, target.kind, target.page].filter(Boolean).length;
    if (named !== 1)
      ctx.addIssue({ code: 'custom', message: 'names exactly one of file, topic, kind or page' });
    if (target.item && !target.file)
      ctx.addIssue({ code: 'custom', path: ['item'], message: 'an item belongs to a file' });
  });
export type QueueTarget = z.infer<typeof queueTargetSchema>;

export const queueNoteSchema = z
  .object({
    from: z.enum(QUEUE_PARTIES),
    at: z.iso.date(),
    text: z.string().min(1),
  })
  .strict();

const queueIdSchema = z.string().regex(/^q-\d{4,}$/, 'is q- and a number, e.g. q-0007');

export const queueEntrySchema = z
  .object({
    id: queueIdSchema,
    type: z.enum(QUEUE_TYPES),
    target: queueTargetSchema,
    waiting: z.enum(QUEUE_PARTIES),
    thread: z.array(queueNoteSchema).min(1),
    /** The id of the learner's in-app report this entry was filed from (ADR 0027). */
    report: z.string().min(1).optional(),
  })
  .strict();
export type QueueEntry = z.infer<typeof queueEntrySchema>;

export const queueSchema = z
  .object({
    version: z.literal(1),
    /**
     * The highest id ever given out. A closed entry is deleted, so without it the newest id would
     * be used again for something else; and two branches that both file an entry conflict on this
     * line instead of merging two entries under one id.
     */
    last_id: queueIdSchema.optional(),
    entries: z.array(queueEntrySchema),
    /**
     * Every in-app report ever filed, open or closed (ADR 0027). A closed entry is deleted, so its
     * `report` id would go with it; this list is what keeps a report from being filed twice.
     */
    reports_filed: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type Queue = z.infer<typeof queueSchema>;

// ---------------------------------------------------------------------------
// The recurring cast (content/characters/, ADR 0016)
// ---------------------------------------------------------------------------

/**
 * Where a character fact, relation or appearance lives: a reading text, a recording, or an
 * exercise set whose scripted turns name the speaker.
 *
 * - `reading:<level>/<id>` is `content/reading/<level>/<id>.yaml`;
 * - `listening:<id>` is the recording `content/listening/<level>/<id>.yaml`;
 * - `exercise:<level>/<set>` is `content/exercises/<level>/<set>.yaml`.
 */
export const characterRefSchema = z
  .string()
  .regex(
    /^(reading:(a1|a2|b1|b2)\/[a-z0-9-]+|listening:[a-z0-9-]+|exercise:(a1|a2|b1|b2)\/[a-z0-9-]+)$/,
    'is reading:<level>/<id>, listening:<id> or exercise:<level>/<set>',
  );

export const CHARACTER_AGE_BANDS = ['child', 'young-adult', 'adult', 'older-adult'] as const;

/**
 * A character image as the site serves it: `/characters/<character-id>/<file>.webp`, a file under
 * `public/` that `bun run characters:import` writes. The validator holds that the file exists and
 * lives in the folder of the record that names it.
 */
export const characterImagePathSchema = z
  .string()
  .regex(
    /^\/characters\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/,
    'is /characters/<character-id>/<file>.webp',
  );

/**
 * A scene of a cast member: the same person in a place the serial uses (ADR 0021). It may open
 * an episode that names it, and only if it shows nothing a question asks about.
 */
export const characterSceneSchema = z
  .object({
    /** The image's file name without extension, `lena-1`; what an episode's `scene` names. */
    id: slug,
    src: characterImagePathSchema,
    /** A short German alt text: who is where, doing what. */
    alt_de: z.string().min(1),
    /** What the image shows, for the author matching it to an episode; never rendered. */
    description: z.string().min(1).optional(),
  })
  .strict();
export type CharacterScene = z.infer<typeof characterSceneSchema>;

/**
 * A person of the recurring cast. A person is content and a voice is casting: `voice` names the
 * one roster voice (`data/listening-characters.yaml`) that speaks this person and nobody else.
 * It is absent until a designed voice exists for the person.
 *
 * Every fact and relation names the shipped text that states it (`source`), because a fact
 * ships only when a task uses it. `appearances` lists every text or recording in which the
 * person's name has been checked against this record.
 */
export const characterSchema = z
  .object({
    id: slug,
    /** The name the texts use: `Lena`, `Frau Kern`. */
    name: z.string().min(1),
    voice: slug.optional(),
    age_band: z.enum(CHARACTER_AGE_BANDS),
    facts: z.array(z.object({ de: z.string().min(1), source: characterRefSchema }).strict()).min(1),
    relations: z
      .array(
        z
          .object({
            with: slug,
            /** What the other person is to this one, in German: `Nachbarin`, `Kollegin`. */
            de: z.string().min(1),
            /** How this person addresses the other, where a text shows it. */
            address: z.enum(['du', 'Sie']).optional(),
            source: characterRefSchema,
          })
          .strict(),
      )
      .default([]),
    appearances: z.array(characterRefSchema).min(1),
    /**
     * Head and shoulders: what tells this speaker apart where the course names them (ADR 0016).
     * Absent, the person is shown by name alone.
     */
    portrait: characterImagePathSchema.optional(),
    /** The same person in the serial's places; an episode may open with one (ADR 0021). */
    scenes: z.array(characterSceneSchema).default([]),
  })
  .strict();
export type Character = z.infer<typeof characterSchema>;

/**
 * Every speaker name the course uses that is not a cast member, and the cast's open debts
 * (`data/speaker-registry.yaml`). Every list may only shrink: an entry that no longer matches
 * anything is an error, so a fixed case leaves the list in the same change.
 */
export const speakerRegistrySchema = z
  .object({
    version: z.literal(1),
    /** Unnamed roles, spoken by walk-on voices: `Durchsage`, `Kundin`, `Beamter`. */
    roles: z.array(z.string().min(1)),
    /** Named speakers who are neither cast nor role yet: renamed, cast or made a role later. */
    legacy_names: z.array(z.string().min(1)),
    /** Places a cast member's name occurs that have not been checked against the record. */
    continuity_pending: z.array(
      z.object({ name: z.string().min(1), refs: z.array(characterRefSchema).min(1) }).strict(),
    ),
    /** Recordings whose casting breaks a cast member's voice, until they are re-recorded. */
    recast_pending: z.array(z.string().regex(/^[a-z0-9-]+$/)),
  })
  .strict();
export type SpeakerRegistry = z.infer<typeof speakerRegistrySchema>;
