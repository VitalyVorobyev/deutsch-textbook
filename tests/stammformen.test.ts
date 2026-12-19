/**
 * The Stammformen reference (`/referenz/verbformen`, src/lib/stammformen.ts).
 *
 * Fixtures prove each rule of the weak conjugation and of the row builder; the corpus block holds
 * invariants only — every authored form shown as authored, every derived form agreeing with what
 * the decks say about the same verb — and pins no count.
 */
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { needsPraeteritum } from '@da/schema';
import { shownHeadword } from '@da/schema/headword';
import {
  buildStammformen,
  formText,
  stammformenRow,
  takesLinkingE,
  weakPartizip,
  weakPraesens,
  weakPraeteritum,
  weakPraeteritumForm,
  type VerbFields,
} from '../src/lib/stammformen';
import { matchesQuery } from '../src/lib/search-key';

const verb = (fields: Omit<VerbFields, 'pos'>) => ({
  pos: 'verb',
  en: 'gloss',
  ru: 'глосса',
  ...fields,
});

describe('the weak Präteritum', () => {
  test('a stem in -t or -d takes -ete', () => {
    expect(weakPraeteritum('arbeiten')).toBe('arbeitete');
    expect(weakPraeteritum('baden')).toBe('badete');
    expect(weakPraeteritum('heiraten')).toBe('heiratete');
  });

  test('-m or -n after another consonant takes -ete; after l, r, h, m, n it does not', () => {
    expect(weakPraeteritum('öffnen')).toBe('öffnete');
    expect(weakPraeteritum('atmen')).toBe('atmete');
    expect(weakPraeteritum('rechnen')).toBe('rechnete');
    expect(weakPraeteritum('zeichnen')).toBe('zeichnete');
    expect(weakPraeteritum('regnen')).toBe('regnete');
    expect(weakPraeteritum('lernen')).toBe('lernte');
    expect(weakPraeteritum('filmen')).toBe('filmte');
    expect(weakPraeteritum('wohnen')).toBe('wohnte');
    expect(weakPraeteritum('trennen')).toBe('trennte');
    expect(takesLinkingE('wohn')).toBe(false);
  });

  test('-eln and -ern verbs keep their e and add -te', () => {
    expect(weakPraeteritum('sammeln')).toBe('sammelte');
    expect(weakPraeteritum('wandern')).toBe('wanderte');
    expect(weakPraesens('sammeln')).toBe('sammelt');
  });

  test('-ieren verbs and inseparable prefixes conjugate like any weak verb', () => {
    expect(weakPraeteritum('studieren')).toBe('studierte');
    expect(weakPraeteritum('bezahlen')).toBe('bezahlte');
  });

  test('a separable or reflexive verb is laid out like its present', () => {
    expect(weakPraeteritumForm(verb({ de: 'einkaufen', praesens_3sg: 'kauft ein' }))).toBe(
      'kaufte ein',
    );
    expect(weakPraeteritumForm(verb({ de: 'sich freuen', praesens_3sg: 'freut sich' }))).toBe(
      'freute sich',
    );
    expect(weakPraeteritumForm(verb({ de: 'sich anmelden', praesens_3sg: 'meldet sich an' }))).toBe(
      'meldete sich an',
    );
  });
});

describe('the weak Partizip II', () => {
  test('ge- + stem + (e)t', () => {
    expect(weakPartizip(verb({ de: 'machen', praesens_3sg: 'macht', ipa: 'ˈmaxn̩' }))).toBe(
      'gemacht',
    );
    expect(weakPartizip(verb({ de: 'arbeiten', praesens_3sg: 'arbeitet' }))).toBe('gearbeitet');
    expect(weakPartizip(verb({ de: 'wandern', praesens_3sg: 'wandert' }))).toBe('gewandert');
  });

  test('-ieren verbs take no ge-', () => {
    expect(weakPartizip(verb({ de: 'studieren', praesens_3sg: 'studiert' }))).toBe('studiert');
  });

  test('inseparable prefixes take no ge-', () => {
    for (const [de, prs, p2] of [
      ['bezahlen', 'bezahlt', 'bezahlt'],
      ['gehören', 'gehört', 'gehört'],
      ['erzählen', 'erzählt', 'erzählt'],
      ['verkaufen', 'verkauft', 'verkauft'],
      ['zerstören', 'zerstört', 'zerstört'],
      ['entdecken', 'entdeckt', 'entdeckt'],
      ['missachten', 'missachtet', 'missachtet'],
    ])
      expect(weakPartizip(verb({ de: de!, praesens_3sg: prs }))).toBe(p2!);
  });

  test('a look-alike prefix is no prefix: by the IPA where it marks stress, else by the spelling', () => {
    expect(weakPartizip(verb({ de: 'beten', praesens_3sg: 'betet', ipa: 'ˈbeːtn̩' }))).toBe(
      'gebetet',
    );
    expect(weakPartizip(verb({ de: 'beten', praesens_3sg: 'betet' }))).toBe('gebetet');
    expect(weakPartizip(verb({ de: 'ernten', praesens_3sg: 'erntet' }))).toBe('geerntet');
    expect(weakPartizip(verb({ de: 'vorbeugen', praesens_3sg: 'beugt vor' }))).toBe('vorgebeugt');
    // An unstressed first syllable without a prefix: no ge- either.
    expect(
      weakPartizip(verb({ de: 'trompeten', praesens_3sg: 'trompetet', ipa: 'tʁɔmˈpeːtn̩' })),
    ).toBe('trompetet');
  });

  test('a separable particle goes before ge-, joined or spaced as the infinitive writes it', () => {
    expect(weakPartizip(verb({ de: 'einkaufen', praesens_3sg: 'kauft ein' }))).toBe('eingekauft');
    expect(weakPartizip(verb({ de: 'vorbereiten', praesens_3sg: 'bereitet vor' }))).toBe(
      'vorbereitet',
    );
    expect(weakPartizip(verb({ de: 'bekannt machen', praesens_3sg: 'macht bekannt' }))).toBe(
      'bekannt gemacht',
    );
  });

  test('a reflexive verb carries sich, and the IPA read is the verb’s, not the pronoun’s', () => {
    expect(
      weakPartizip(verb({ de: 'sich freuen', praesens_3sg: 'freut sich', ipa: 'zɪç ˈfʁɔɪ̯ən' })),
    ).toBe('sich gefreut');
    expect(
      weakPartizip(verb({ de: 'gewöhnen', praesens_3sg: 'gewöhnt sich', ipa: 'ɡəˈvøːnən' })),
    ).toBe('sich gewöhnt');
  });
});

describe('a Stammformen row', () => {
  test('a weak verb: Präteritum derived, Perfekt as authored, nothing marked', () => {
    const row = stammformenRow(
      verb({ de: 'einkaufen', praesens_3sg: 'kauft ein', partizip2: 'eingekauft', aux: 'haben' }),
      'A1',
    );
    expect(row.praesens && formText(row.praesens)).toBe('kauft ein');
    expect(row.praeteritum && formText(row.praeteritum)).toBe('kaufte ein');
    expect(row.perfekt && formText(row.perfekt)).toBe('hat eingekauft');
    expect(row.source).toEqual({
      praesens: 'authored',
      praeteritum: 'derived',
      perfekt: 'authored',
    });
    expect(row.irregular).toBe(false);
  });

  test('a reflexive verb prints sich in every form', () => {
    const row = stammformenRow(
      verb({
        de: 'sich freuen',
        praesens_3sg: 'freut sich',
        partizip2: 'sich gefreut',
        aux: 'haben',
      }),
      'A2',
    );
    expect(row.infinitive).toBe('sich freuen');
    expect(row.key).toBe('freuen');
    expect(row.praeteritum && formText(row.praeteritum)).toBe('freute sich');
    expect(row.perfekt && formText(row.perfekt)).toBe('hat sich gefreut');
  });

  test('sein only when the data says so; haben/sein prints both', () => {
    const base = { de: 'reisen', praesens_3sg: 'reist', partizip2: 'gereist' } as const;
    expect(formText(stammformenRow(verb({ ...base, aux: 'sein' }), 'A1').perfekt!)).toBe(
      'ist gereist',
    );
    expect(formText(stammformenRow(verb({ ...base }), 'A1').perfekt!)).toBe('hat gereist');
    expect(formText(stammformenRow(verb({ ...base, aux: 'haben/sein' }), 'A1').perfekt!)).toBe(
      'hat/ist gereist',
    );
  });

  test('a strong verb: authored forms, the changed words marked, the rest plain', () => {
    const row = stammformenRow(
      verb({
        de: 'abfahren',
        praesens_3sg: 'fährt ab',
        praeteritum: 'fuhr ab',
        partizip2: 'abgefahren',
        aux: 'sein',
      }),
      'A1',
    );
    expect(row.praesens).toEqual({ lead: '', word: 'fährt', tail: ' ab', changed: true });
    expect(row.praeteritum).toEqual({ lead: '', word: 'fuhr', tail: ' ab', changed: true });
    expect(row.perfekt).toEqual({ lead: 'ist ', word: 'abgefahren', tail: '', changed: true });
    expect(row.irregular).toBe(true);
    const kommen = stammformenRow(
      verb({
        de: 'kommen',
        praesens_3sg: 'kommt',
        praeteritum: 'kam',
        partizip2: 'gekommen',
        aux: 'sein',
      }),
      'A1',
    );
    expect(kommen.praesens?.changed).toBe(false);
  });

  test('an authored Präteritum that follows the weak rule is not marked', () => {
    const row = stammformenRow(
      verb({ de: 'senden', praesens_3sg: 'sendet', praeteritum: 'sendete', partizip2: 'gesendet' }),
      'A1',
    );
    expect(row.irregular).toBe(false);
  });

  test('no Partizip II and no Präteritum: the class is unknown, so both cells stay empty', () => {
    const row = stammformenRow(verb({ de: 'schwimmen', praesens_3sg: 'schwimmt' }), 'A1');
    expect(row.praesens && formText(row.praesens)).toBe('schwimmt');
    expect(row.praeteritum).toBeUndefined();
    expect(row.perfekt).toBeUndefined();
    expect(row.source).toEqual({
      praesens: 'authored',
      praeteritum: 'missing',
      perfekt: 'missing',
    });
    // `—` is a deck's way of saying a form does not exist.
    const moechten = stammformenRow(
      verb({ de: 'möchten', praesens_3sg: 'möchte', partizip2: '—', aux: 'haben' }),
      'A1',
    );
    expect(moechten.praeteritum).toBeUndefined();
    expect(moechten.perfekt).toBeUndefined();
  });

  test('the search key finds a verb by any of its forms and its meaning', () => {
    const row = stammformenRow(
      verb({
        de: 'fahren',
        praesens_3sg: 'fährt',
        praeteritum: 'fuhr',
        partizip2: 'gefahren',
        aux: 'sein',
        en: 'to drive',
      }),
      'A1',
    );
    for (const q of ['fahr', 'fuhr', 'fahrt', 'gefahren', 'drive'])
      expect(matchesQuery(row.search, q)).toBe(true);
    expect(matchesQuery(row.search, 'ist')).toBe(false);
  });
});

describe('the list', () => {
  const groups = buildStammformen([
    {
      level: 'B1',
      entries: [
        verb({
          de: 'sich freuen',
          praesens_3sg: 'freut sich',
          partizip2: 'sich gefreut',
          aux: 'haben',
          en: 'B1 gloss',
        }),
        verb({ de: 'ändern', praesens_3sg: 'ändert', partizip2: 'geändert', aux: 'haben' }),
      ],
    },
    {
      level: 'A2',
      entries: [
        verb({
          de: 'freuen',
          valence: 'sich + über',
          praesens_3sg: 'freut sich',
          partizip2: 'sich gefreut',
          aux: 'haben',
          en: 'A2 gloss',
        }),
        verb({
          de: 'antworten',
          praesens_3sg: 'antwortet',
          partizip2: 'geantwortet',
          aux: 'haben',
        }),
        { pos: 'noun', de: 'Antwort', en: 'answer', ru: 'ответ' },
      ],
    },
  ]);
  const rows = groups.flatMap((g) => g.rows);

  test('one row per verb and forms, at the level that teaches it first; nouns stay out', () => {
    expect(rows.map((r) => r.infinitive)).toEqual(['ändern', 'antworten', 'sich freuen']);
    expect(rows.find((r) => r.key === 'freuen')).toMatchObject({ level: 'A2', en: 'A2 gloss' });
  });

  test('sorted without sich, an umlaut under its base letter', () => {
    expect(groups.map((g) => [g.letter, g.id])).toEqual([
      ['A', 'verben-a'],
      ['F', 'verben-f'],
    ]);
  });
});

describe('the corpus', () => {
  const dir = join(import.meta.dir, '..', 'content', 'vocab');
  const decks = readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .map(
      (f) =>
        parse(readFileSync(join(dir, f), 'utf8')) as {
          level: string;
          entries: (VerbFields & { en: string; ru: string })[];
        },
    );
  const verbs = decks.flatMap((d) => d.entries.filter((e) => e.pos === 'verb'));
  const rows = buildStammformen(decks).flatMap((g) => g.rows);
  const isWeak = (e: VerbFields) =>
    e.praeteritum === undefined &&
    e.partizip2 !== undefined &&
    e.partizip2 !== '—' &&
    !needsPraeteritum(e);

  // A row is found again by what it prints: its infinitive and its present.
  const rowKey = (infinitive: string, praesens: string | undefined) => `${infinitive}|${praesens}`;
  const byShown = new Map(
    rows.map((r) => [rowKey(r.infinitive, r.praesens && formText(r.praesens)), r]),
  );
  const rowOf = (e: VerbFields) => byShown.get(rowKey(shownHeadword(e), e.praesens_3sg));

  test('every authored Präteritum is shown exactly as authored', () => {
    for (const e of verbs.filter((v) => v.praeteritum)) {
      const row = rowOf(e);
      expect(row?.praeteritum && formText(row.praeteritum), e.de).toBe(e.praeteritum);
    }
  });

  test('the weak rule agrees with every weak verb’s authored present and Partizip II', () => {
    for (const e of verbs.filter(isWeak)) {
      // stem + (e)t → stem + (e)te: the present already shows whether the linking e is needed
      expect(weakPraeteritumForm(e)?.split(' ')[0], e.de).toBe(`${e.praesens_3sg!.split(' ')[0]}e`);
      expect(weakPartizip(e), e.de).toBe(e.partizip2);
    }
  });

  test('a derived form is whole: no undefined, no doubled word, laid out like the present', () => {
    for (const row of rows.filter((r) => r.source.praeteritum === 'derived')) {
      const text = formText(row.praeteritum!);
      expect(text).not.toContain('undefined');
      expect(text.split(' ').filter((w, i, all) => all.indexOf(w) !== i)).toEqual([]);
      expect(row.praeteritum!.tail).toBe(row.praesens!.tail);
    }
  });

  test('a weak verb is never marked, and every marked verb is one the decks call strong or mixed', () => {
    for (const e of verbs.filter(isWeak)) expect(rowOf(e)?.irregular, e.de).toBe(false);
    for (const row of rows.filter((r) => r.irregular))
      expect(row.source.praeteritum, row.key).toBe('authored');
  });
});
