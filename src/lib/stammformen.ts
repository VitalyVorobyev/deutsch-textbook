/**
 * The principal parts of every verb the course teaches, for `/referenz/verbformen` (Stammformen).
 *
 * The forms come from the vocabulary decks, the same fields the flashcards and the Formen card
 * read: `praesens_3sg`, `praeteritum`, `partizip2` and `aux`. The schema demands `praeteritum` of
 * exactly the strong and mixed verbs (`needsPraeteritum`), so a verb without one whose Partizip II
 * is present and regular is weak, and its Präteritum follows from the rule — derived here, laid
 * out like `praesens_3sg` (`kauft ein` → `kaufte ein`, `freut sich` → `freute sich`).
 *
 * Nothing is guessed. A verb without a Partizip II gives the schema nothing to tell a strong verb
 * from a weak one, so its missing Präteritum stays empty, and so does its Perfekt: a Partizip II
 * is never derived for display. `weakPartizip` exists to see which authored forms differ from the
 * regular ones — those are the forms the page marks — and the corpus test holds it to every weak
 * verb's authored participle.
 *
 * Pure over plain inputs, so the page derives its rows at build time and the tests use fixtures.
 */
import { INSEPARABLE_PREFIXES, needsPraeteritum, separableSplit } from '@da/schema';
import { shownHeadword } from '@da/schema/headword';
import { searchKey } from './search-key';

// ---------------------------------------------------------------------------
// The weak conjugation
// ---------------------------------------------------------------------------

/** The stem the weak endings attach to: `fragen` → `frag`, `sammeln` → `sammel`, `tun` → `tu`. */
export function weakStem(infinitive: string): string | undefined {
  if (infinitive.length > 2 && infinitive.endsWith('en')) return infinitive.slice(0, -2);
  if (infinitive.length > 1 && infinitive.endsWith('n')) return infinitive.slice(0, -1);
  return undefined;
}

const VOWELS = 'aeiouäöüy';

/**
 * Whether the weak endings take a linking *e*: after a stem in -t or -d (*arbeitete*, *badete*),
 * and after -m or -n that follow another consonant the ending could not be spoken after
 * (*atmete*, *öffnete*, *rechnete*, *regnete*). After l, r, h, m and n it is not needed
 * (*filmte*, *lernte*, *wohnte*, *trennte*); the *h* of *ch* is a consonant (*zeichnete*).
 */
export function takesLinkingE(stem: string): boolean {
  if (/[td]$/.test(stem)) return true;
  if (!/[mn]$/.test(stem) || stem.length < 2) return false;
  const before = stem.charAt(stem.length - 2);
  if (VOWELS.includes(before)) return false;
  if (before === 'h') return stem.charAt(stem.length - 3) === 'c';
  return !'lrmn'.includes(before);
}

/** er/sie/es in the weak present: `macht`, `arbeitet`, `sammelt`. */
export function weakPraesens(finite: string): string | undefined {
  const stem = weakStem(finite);
  return stem === undefined ? undefined : stem + (takesLinkingE(stem) ? 'et' : 't');
}

/** er/sie/es in the weak Präteritum: `machte`, `arbeitete`, `öffnete`, `wanderte`. */
export function weakPraeteritum(finite: string): string | undefined {
  const stem = weakStem(finite);
  return stem === undefined ? undefined : stem + (takesLinkingE(stem) ? 'ete' : 'te');
}

/**
 * Whether the finite verb opens with an unstressed inseparable prefix, which keeps *ge-* out of
 * the Partizip II (*bezahlt*, *erzählt*, *verkauft*). What remains after the prefix must have a
 * vowel of its own in the stem — *beten*, *erben*, *ernten* are not *be-*, *er-* verbs — and an
 * *e* that joins the next letter into *eu* or *ei* is no prefix either (*beugen*, *geigen*).
 */
export function hasInseparablePrefix(finite: string): boolean {
  return INSEPARABLE_PREFIXES.some((prefix) => {
    if (!finite.startsWith(prefix)) return false;
    const stem = weakStem(finite.slice(prefix.length));
    if (!stem || ![...stem].some((c) => VOWELS.includes(c))) return false;
    return !(prefix.endsWith('e') && /^[iu]/.test(stem));
  });
}

/**
 * Whether the Partizip II takes *ge-*: only when the verb's first syllable carries the stress.
 * The infinitive's IPA says so directly when the verb has no separable particle (an IPA with no
 * stress mark at all says nothing). Otherwise, as behind a particle, the rule reads the spelling:
 * no *ge-* for -ieren verbs (*studiert*) and for an inseparable prefix (*vorbereitet*).
 */
export function takesGe(finite: string, ipa?: string): boolean {
  if (finite.endsWith('ieren')) return false;
  if (ipa?.includes('ˈ')) return ipa.trimStart().startsWith('ˈ');
  return !hasInseparablePrefix(finite);
}

/** The fields of a vocab entry the Stammformen read; a `VocabEntry` satisfies it. */
export interface VerbFields {
  de: string;
  pos: string;
  valence?: string;
  ipa?: string;
  praesens_3sg?: string;
  praeteritum?: string;
  partizip2?: string;
  aux?: 'haben' | 'sein' | 'haben/sein';
}

/** A verb's finite part, its particle and whether it is reflexive — or undefined if unreadable. */
function verbShape(e: VerbFields) {
  if (!e.praesens_3sg) return undefined;
  const split = separableSplit(e);
  if (!split) return undefined;
  const reflexive = e.praesens_3sg.split(' ').includes('sich');
  return { ...split, reflexive };
}

/** A form laid out like `praesens_3sg`, its first word replaced: `kauft ein` → `kaufte ein`. */
function likePraesens(praesens: string, finite: string): string {
  return [finite, ...praesens.split(' ').slice(1)].join(' ');
}

/**
 * The Präteritum the weak rule gives, laid out like `praesens_3sg`: `kaufte ein`, `freute sich`,
 * `lebte sich auseinander`. Says nothing about whether the verb IS weak.
 */
export function weakPraeteritumForm(e: VerbFields): string | undefined {
  const shape = verbShape(e);
  const finite = shape && weakPraeteritum(shape.finite);
  return shape && finite ? likePraesens(e.praesens_3sg!, finite) : undefined;
}

/**
 * The Partizip II the weak rule gives, as `partizip2` is written: `eingekauft`, `studiert`,
 * `bezahlt`, `sich gefreut`, `bekannt gemacht`. Says nothing about whether the verb IS weak.
 */
export function weakPartizip(e: VerbFields): string | undefined {
  const shape = verbShape(e);
  if (!shape) return undefined;
  const stem = weakStem(shape.finite);
  if (stem === undefined) return undefined;
  // Without a particle the finite verb is the headword's last word, and so is its IPA (`sich
  // freuen` · `zɪç ˈfʁɔɪ̯ən`); behind a particle the stress the IPA marks is the particle's.
  const ipa = shape.particle ? undefined : e.ipa?.trim().split(/\s+/).at(-1);
  const ge = takesGe(shape.finite, ipa) ? 'ge' : '';
  const core = `${ge}${stem}${takesLinkingE(stem) ? 'et' : 't'}`;
  const particled = shape.particle ? `${shape.particle}${shape.spaced ? ' ' : ''}${core}` : core;
  return shape.reflexive ? `sich ${particled}` : particled;
}

// ---------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------

/**
 * One cell, split so the page can mark the word that carries an irregular form: `lead` and
 * `tail` stay plain, `word` is marked when `changed`. `fährt` · `fuhr| ab` · `ist |gefahren`.
 */
export interface StammForm {
  lead: string;
  word: string;
  tail: string;
  changed: boolean;
}

export const formText = (f: StammForm): string => f.lead + f.word + f.tail;

export interface StammformenRow {
  /** the sort key: the infinitive without `sich` */
  key: string;
  /** the infinitive as printed: `sich gewöhnen` for the key `gewöhnen` */
  infinitive: string;
  level: string;
  en: string;
  ru: string;
  uk?: string;
  /** undefined where the decks do not say and the rule cannot: the page prints an em dash */
  praesens?: StammForm;
  praeteritum?: StammForm;
  perfekt?: StammForm;
  /** a strong or mixed verb with at least one form off the weak pattern */
  irregular: boolean;
  /** where each shown form came from, for the tests and the counts — never shown */
  source: Record<'praesens' | 'praeteritum' | 'perfekt', 'authored' | 'derived' | 'missing'>;
  /** the filter's haystack: infinitive, every form and the meanings (`search-key`) */
  search: string;
}

const AUX: Record<NonNullable<VerbFields['aux']>, string> = {
  haben: 'hat',
  sein: 'ist',
  'haben/sein': 'hat/ist',
};

/** A finite form: its first word is the verb (`fuhr ab`, `zog sich an`). */
function finiteForm(text: string, changed: boolean): StammForm {
  const space = text.indexOf(' ');
  return space < 0
    ? { lead: '', word: text, tail: '', changed }
    : { lead: '', word: text.slice(0, space), tail: text.slice(space), changed };
}

/** A Perfekt: the participle is its last word (`hat sich beworben`, `ist spazieren gegangen`). */
function perfektForm(aux: string, partizip: string, changed: boolean): StammForm {
  const space = partizip.lastIndexOf(' ');
  return {
    lead: `${aux} ${partizip.slice(0, space + 1)}`,
    word: partizip.slice(space + 1),
    tail: '',
    changed,
  };
}

/** The Stammformen row of one verb entry, taught at `level`. */
export function stammformenRow(
  entry: VerbFields & { en: string; ru: string; uk?: string },
  level: string,
): StammformenRow {
  // `—` is how a deck says a form does not exist (`möchten` has no Partizip II): no form.
  const none = (form: string | undefined) => (form === '—' ? undefined : form);
  const e = {
    ...entry,
    praesens_3sg: none(entry.praesens_3sg),
    praeteritum: none(entry.praeteritum),
    partizip2: none(entry.partizip2),
  };
  const shape = verbShape(e);
  // Strong or mixed by the data: the schema makes exactly these carry `praeteritum`. A weak verb
  // never has a form marked.
  const strongOrMixed = e.praeteritum !== undefined || needsPraeteritum(e);
  const differs = (shown: string | undefined, weak: string | undefined) =>
    strongOrMixed && shown !== undefined && weak !== undefined && shown !== weak;

  const praesensWeak = shape && weakPraesens(shape.finite);
  const praesensFinite = e.praesens_3sg?.split(' ')[0];
  const praesens =
    e.praesens_3sg !== undefined
      ? finiteForm(e.praesens_3sg, differs(praesensFinite, praesensWeak))
      : undefined;

  const praeteritumWeak = weakPraeteritumForm(e);
  // Weak by the data: a regular Partizip II and no Präteritum the schema would have demanded.
  const knownWeak = e.praeteritum === undefined && e.partizip2 !== undefined && !strongOrMixed;
  const praeteritumText = e.praeteritum ?? (knownWeak ? praeteritumWeak : undefined);
  const praeteritum =
    praeteritumText !== undefined
      ? finiteForm(praeteritumText, differs(e.praeteritum, praeteritumWeak))
      : undefined;

  const perfekt =
    e.partizip2 !== undefined
      ? perfektForm(AUX[e.aux ?? 'haben'], e.partizip2, differs(e.partizip2, weakPartizip(e)))
      : undefined;

  const infinitive = shownHeadword(e);
  const forms = [praesens, praeteritum, perfekt];
  return {
    key: e.de.replace(/^sich /, ''),
    infinitive,
    level,
    en: e.en,
    ru: e.ru,
    ...(e.uk ? { uk: e.uk } : {}),
    praesens,
    praeteritum,
    perfekt,
    irregular: forms.some((f) => f?.changed),
    source: {
      praesens: e.praesens_3sg !== undefined ? 'authored' : 'missing',
      praeteritum: e.praeteritum !== undefined ? 'authored' : praeteritum ? 'derived' : 'missing',
      perfekt: e.partizip2 !== undefined ? 'authored' : 'missing',
    },
    search: searchKey(
      [
        infinitive,
        e.praesens_3sg ?? '',
        praeteritumText ?? '',
        e.partizip2 ?? '',
        e.en,
        e.ru,
        e.uk ?? '',
      ].join(' '),
    ),
  };
}

export interface StammformenGroup {
  letter: string;
  id: string;
  rows: StammformenRow[];
}

const collator = new Intl.Collator('de');

/**
 * Every verb of every deck as one alphabetical list, grouped under its initial for the letter
 * chips. A verb taught in two decks with the same forms (`freuen` at A2 and `sich freuen` at B1
 * both print *sich freuen*) is one row, at the level that teaches it first.
 */
export function buildStammformen(
  decks: readonly {
    level: string;
    entries: readonly (VerbFields & { en: string; ru: string; uk?: string })[];
  }[],
): StammformenGroup[] {
  const byForms = new Map<string, StammformenRow>();
  for (const deck of decks)
    for (const e of deck.entries) {
      if (e.pos !== 'verb') continue;
      const row = stammformenRow(e, deck.level);
      const id = [
        row.infinitive,
        ...[row.praesens, row.praeteritum, row.perfekt].map((f) => (f ? formText(f) : '')),
      ].join('|');
      const seen = byForms.get(id);
      if (!seen || row.level < seen.level) byForms.set(id, row);
    }
  const rows = [...byForms.values()].sort(
    (a, b) => collator.compare(a.key, b.key) || collator.compare(a.infinitive, b.infinitive),
  );
  const groups: StammformenGroup[] = [];
  for (const row of rows) {
    const letter = searchKey(row.key.charAt(0)).toUpperCase();
    const last = groups.at(-1);
    if (last?.letter === letter) last.rows.push(row);
    else groups.push({ letter, id: `verben-${letter.toLowerCase()}`, rows: [row] });
  }
  return groups;
}
