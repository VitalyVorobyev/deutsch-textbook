import { beforeEach, describe, expect, test } from 'bun:test';

import {
  LANG_KEY,
  cardMeaning,
  langKeyFor,
  getExplainLang,
  isExplainLang,
  pick,
  pickLang,
  pickSecond,
  resolveExplainLang,
  setExplainLang,
  type ExplainText,
} from '../src/lib/prefs';
import { PROFILE_KEY, PROFILES_KEY } from '../src/lib/profile';
import { glossFieldParity, parseGlosses } from '@da/schema/gloss';
import {
  deParityProblems,
  hasDeExplanation,
  hasUkField,
  langFieldProblems,
  mdxLangProblems,
  ukParityProblems,
} from '@da/schema/langcheck';
import {
  bilingualSchema,
  matchItemSchema,
  outcomeSchema,
  pronominalAdverbReferenceSchema,
  sentenceConnectorsReferenceSchema,
  topicManifestSchema,
  translateItemSchema,
  vocabEntrySchema,
  type VocabEntry,
  type WordField,
} from '@da/schema';
import { buildDeck, wordFieldContexts } from '../src/lib/srs';
import { ukHalfCoverage } from '@da/content/coverage';
import type { TopicNode } from '../src/lib/mastery';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.explainLang;
});

function registerActiveProfile(id: string) {
  localStorage.setItem(PROFILES_KEY, JSON.stringify([{ id, label: id }]));
  localStorage.setItem(PROFILE_KEY, id);
}

describe('pick over the four explanation languages', () => {
  const full = { en: 'E', ru: 'R', uk: 'U', de: 'D' };
  const core = { en: 'E', ru: 'R' };

  test('en and ru behave exactly as before', () => {
    expect(pick('en', core)).toBe('E');
    expect(pick('ru', core)).toBe('R');
    expect(pick('en', full)).toBe('E');
    expect(pick('ru', full)).toBe('R');
  });

  test('uk and de return their half when authored', () => {
    expect(pick('uk', full)).toBe('U');
    expect(pick('de', full)).toBe('D');
  });

  test('uk and de fall back to en when the half is absent', () => {
    expect(pick('uk', core)).toBe('E');
    expect(pick('de', core)).toBe('E');
  });

  test('undefined text is the empty string in every language', () => {
    expect(pick('en', undefined)).toBe('');
    expect(pick('uk', undefined)).toBe('');
    expect(pick('de', undefined)).toBe('');
  });

  test('pickSecond picks the second half of a card meaning side', () => {
    const gloss = { ru: 'вокзал', uk: 'вокзал (uk)' };
    const ruOnly = { ru: 'вокзал' };
    // ru shows the Russian gloss; en shows nothing — an EN-mode learner is
    // never assumed to read Russian or Ukrainian (owner ruling)
    expect(pickSecond('ru', gloss)).toBe('вокзал');
    expect(pickSecond('en', gloss)).toBeUndefined();
    // uk shows the Ukrainian gloss only where authored — never RU for a UK reader
    expect(pickSecond('uk', gloss)).toBe('вокзал (uk)');
    expect(pickSecond('uk', ruOnly)).toBeUndefined();
    // a card's meaning side is never German
    expect(pickSecond('de', gloss)).toBeUndefined();
    expect(pickSecond('en', undefined)).toBeUndefined();
  });

  test('the meaning-side composition: `en · second`, or EN alone with no separator', () => {
    const card = {
      en: 'train station (a railway station, not a bus stop)',
      enCompact: 'train station',
      ru: 'вокзал (железнодорожный, не автобусная остановка)',
    };
    // ru keeps its dual view; en is EN alone — never assumed to read Russian
    expect(cardMeaning('ru', card)).toBe(
      'train station · вокзал (железнодорожный, не автобусная остановка)',
    );
    expect(cardMeaning('en', card)).toBe('train station (a railway station, not a bus stop)');
    expect(cardMeaning('uk', { ...card, uk: 'вокзал (uk)' })).toBe('train station · вокзал (uk)');
    // no uk gloss → EN alone, never `en · en` and never RU
    expect(cardMeaning('uk', card)).toBe('train station (a railway station, not a bus stop)');
    expect(cardMeaning('de', { ...card, uk: 'вокзал (uk)' })).toBe(
      'train station (a railway station, not a bus stop)',
    );
  });

  test('vocabulary compact gloss contract rejects missing, long, and Cyrillic forms', () => {
    const base = {
      de: 'Bahnhof',
      pos: 'phrase' as const,
      en: 'train station (a railway station, not a bus stop)',
      ru: 'вокзал (железнодорожный, не автобусная остановка)',
      example_de: 'Der Bahnhof ist neu.',
      example_en: 'The station is new.',
      example_ru: 'Вокзал новый.',
    };
    expect(vocabEntrySchema.parse({ ...base, en_compact: 'train station' }).en_compact).toBe(
      'train station',
    );
    expect(vocabEntrySchema.safeParse(base).success).toBe(false);
    expect(vocabEntrySchema.safeParse({ ...base, en_compact: base.en }).success).toBe(false);
    expect(vocabEntrySchema.safeParse({ ...base, en_compact: 'вокзал' }).success).toBe(false);
  });

  test('pickLang names the language pick actually resolved to (for lang attributes)', () => {
    expect(pickLang('en', full)).toBe('en');
    expect(pickLang('ru', full)).toBe('ru');
    expect(pickLang('uk', full)).toBe('uk');
    expect(pickLang('de', full)).toBe('de');
    // fallbacks: the shown text is English, so the attribute must say so
    expect(pickLang('uk', core)).toBe('en');
    expect(pickLang('de', core)).toBe('en');
    expect(pickLang('uk', undefined)).toBe('en');
    // lockstep with pick(): whatever pick returns, pickLang names its language
    for (const lang of ['en', 'ru', 'uk', 'de'] as const) {
      for (const text of [full, core] as ExplainText[]) {
        expect(pick(lang, text)).toBe(text[pickLang(lang, text)] ?? '');
      }
    }
  });
});

describe('explain-language preference with uk/de', () => {
  test('isExplainLang admits exactly the four values', () => {
    for (const v of ['en', 'ru', 'uk', 'de']) expect(isExplainLang(v)).toBe(true);
    expect(isExplainLang('ua')).toBe(false);
    expect(isExplainLang(null)).toBe(false);
  });

  test('a stored uk/de profile choice round-trips', () => {
    registerActiveProfile('olha');
    setExplainLang('uk');
    expect(document.documentElement.dataset.explainLang).toBe('uk');
    expect(getExplainLang()).toBe('uk');
    expect(localStorage.getItem(langKeyFor('olha'))).toBe('uk');
    expect(resolveExplainLang('olha')).toBe('uk');
    setExplainLang('de');
    expect(resolveExplainLang('olha')).toBe('de');
  });

  test('garbage on the root attribute or in storage resolves to en / null', () => {
    document.documentElement.dataset.explainLang = 'xx';
    expect(getExplainLang()).toBe('en');
    localStorage.setItem(langKeyFor('vitaly'), 'xx');
    expect(resolveExplainLang('vitaly')).toBeNull();
  });

  test('the legacy device key stays en/ru-only: a hand-edited uk there is never copied forward', () => {
    localStorage.setItem(LANG_KEY, 'uk');
    expect(resolveExplainLang('vitaly')).toBeNull();
    expect(localStorage.getItem(langKeyFor('vitaly'))).toBeNull();
    // ...while a real legacy value still migrates.
    localStorage.setItem(LANG_KEY, 'ru');
    expect(resolveExplainLang('vitaly')).toBe('ru');
    expect(localStorage.getItem(langKeyFor('vitaly'))).toBe('ru');
  });
});

describe('parseGlosses with an optional fourth field', () => {
  test('a 3-field gloss parses exactly as before, uk undefined', () => {
    const { segments, errors } = parseGlosses(
      'Er hat [[den Termin::the appointment::встречу]] verpasst.',
    );
    expect(errors).toEqual([]);
    expect(segments).toEqual([
      { kind: 'text', text: 'Er hat ' },
      { kind: 'gloss', gloss: { de: 'den Termin', en: 'the appointment', ru: 'встречу' } },
      { kind: 'text', text: ' verpasst.' },
    ]);
  });

  test('a 4-field gloss carries uk', () => {
    const { segments, errors } = parseGlosses('[[der Zug::the train::поезд::потяг]]');
    expect(errors).toEqual([]);
    expect(segments).toEqual([
      { kind: 'gloss', gloss: { de: 'der Zug', en: 'the train', ru: 'поезд', uk: 'потяг' } },
    ]);
  });

  test('2 and 5 fields are malformed', () => {
    expect(parseGlosses('[[nur::only]]').errors).toHaveLength(1);
    expect(parseGlosses('[[a::b::c::d::e]]').errors).toHaveLength(1);
  });

  test('an empty fourth field is malformed, not silently 3-field', () => {
    expect(parseGlosses('[[a::b::c::]]').errors).toHaveLength(1);
  });

  test('glossFieldParity flags a reading that mixes the two shapes', () => {
    const mixed = glossFieldParity(['[[a::b::c]]', '[[d::e::f::g]]']);
    expect(mixed).toEqual({ withUk: 1, withoutUk: 1, mixed: true });
    expect(glossFieldParity(['[[a::b::c]] und [[x::y::z]]']).mixed).toBe(false);
    expect(glossFieldParity(['[[a::b::c::d]]']).mixed).toBe(false);
    expect(glossFieldParity(['kein Gloss']).mixed).toBe(false);
  });
});

describe('langFieldProblems (letter-set purity)', () => {
  test('Ukrainian-only letters in a ru field fail', () => {
    expect(langFieldProblems({ ru: 'привіт' })).toHaveLength(1);
    expect(langFieldProblems({ items: [{ prompt_ru: 'Довідка' }] })).toHaveLength(1);
  });

  test('Russian-only letters in a uk field fail', () => {
    expect(langFieldProblems({ uk: 'привэт' })).toHaveLength(1);
    expect(langFieldProblems({ example_uk: 'ёлка' })).toHaveLength(1);
  });

  test('Cyrillic in de and en fields fails (the relocated EN rule included)', () => {
    expect(langFieldProblems({ de: 'дом' })).toHaveLength(1);
    expect(langFieldProblems({ en: 'дом' })).toHaveLength(1);
    expect(langFieldProblems({ title_en: 'ещё' })).toHaveLength(1);
  });

  test('clean multilingual content passes', () => {
    expect(
      langFieldProblems({
        de: 'die Wohnung',
        en: 'the flat',
        ru: 'квартира (жильё)',
        uk: 'квартира (житло)',
        nested: [{ example_ru: 'объём', example_uk: 'обсяг' }],
      }),
    ).toEqual([]);
  });
});

describe('ukParityProblems', () => {
  test('a file with no uk fields owes nothing', () => {
    expect(ukParityProblems({ title_ru: 'Тема', items: [{ ru: 'да' }] })).toEqual([]);
  });

  test('any uk field makes every ru field owe a sibling', () => {
    const halfDone = {
      title_ru: 'Тема',
      title_uk: 'Тема',
      items: [{ prompt_ru: 'Переведите', prompt_uk: 'Перекладіть' }, { prompt_ru: 'Ещё раз' }],
    };
    const problems = ukParityProblems(halfDone);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('items[1].prompt_ru');
    expect(problems[0]).toContain('prompt_uk');
  });

  test('full parity is silent', () => {
    expect(
      ukParityProblems({ title_ru: 'Тема', title_uk: 'Тема', note: { ru: 'да', uk: 'так' } }),
    ).toEqual([]);
  });

  test('forceUk bridges uk content the walker cannot see (4-field glosses)', () => {
    const reading = { title_ru: 'Текст' };
    expect(ukParityProblems(reading)).toEqual([]);
    expect(ukParityProblems(reading, { forceUk: true })).toHaveLength(1);
  });

  test('hasUkField sees nested uk strings and nothing else', () => {
    expect(hasUkField({ a: [{ uk: 'так' }] })).toBe(true);
    expect(hasUkField({ a: [{ ru: 'да' }], uklike: 'no' })).toBe(false);
  });
});

describe('deParityProblems', () => {
  test('fires on a half-de file, naming the de-less records', () => {
    const half = {
      explain: { en: 'e', ru: 'r', de: 'd' },
      instruction: { en: 'e', ru: 'r' },
    };
    const problems = deParityProblems(half);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('instruction');
  });

  test('silent when no record or every record carries de', () => {
    expect(deParityProblems({ a: { en: 'e', ru: 'r' }, b: { en: 'e', ru: 'r' } })).toEqual([]);
    expect(
      deParityProblems({
        a: { en: 'e', ru: 'r', de: 'd' },
        b: { en: 'e', ru: 'r', uk: 'u', de: 'd' },
      }),
    ).toEqual([]);
  });

  test('outcome-shaped records are structurally excluded — their de is the German can-do', () => {
    const node = {
      outcomes: [{ id: 'x', mode: 'reading', de: 'Ich kann …', en: 'I can …', ru: 'Я могу …' }],
      explain: { en: 'e', ru: 'r' },
    };
    expect(deParityProblems(node)).toEqual([]);
  });

  // `translation` and `model_translation` are shape-identical to an explanation record
  // and are not one: they render the item's own German into the explanation languages.
  // Without the path exemption a de-carrying B1 set is unsatisfiable — every item would
  // demand a `de` translation of German, which is the source text repeated.
  test('a rendering path never demands a de half, so a de set with translations is satisfiable', () => {
    const item = {
      items: [
        {
          translation: { en: 'I went.', ru: 'Я пошёл.', uk: 'Я пішов.' },
          explain: { en: 'e', ru: 'r', de: 'd' },
        },
        {
          model_translation: { en: 'Yesterday …', ru: 'Вчера …', uk: 'Учора …' },
          explain: { en: 'e', ru: 'r', de: 'd' },
        },
      ],
    };
    expect(deParityProblems(item)).toEqual([]);
    // …and it is not merely tolerated: a rendering cannot arm the parity scope either,
    // or a `de` typo'd onto a translation would demand `de` across the whole file.
    expect(hasDeExplanation({ items: [{ translation: { en: 'e', ru: 'r', de: 'd' } }] })).toBe(
      false,
    );
    expect(hasDeExplanation(item)).toBe(true);
  });

  // The exemption is de-only. A uk rendering of a German sentence is exactly what a
  // Ukrainian reader needs, so uk parity must still see these paths.
  test('uk parity still reaches translations — the exemption is de-only', () => {
    const node = {
      items: [
        { translation: { en: 'I went.', ru: 'Я пошёл.', uk: 'Я пішов.' } },
        { translation: { en: 'I stayed.', ru: 'Я остался.' } },
      ],
    };
    const problems = ukParityProblems(node);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('items[1].translation');
  });
});

describe('mdxLangProblems', () => {
  const clean = `<Bilingual><En>The case (der Kasus).</En><Ru>Падеж (der Kasus).</Ru></Bilingual>`;

  test('a clean en/ru body reports nothing', () => {
    const r = mdxLangProblems(clean);
    expect(r.balance).toEqual([]);
    expect(r.letters).toEqual([]);
    expect(r.parity).toEqual([]);
  });

  test('unbalanced <Uk>/<De> tags are reported', () => {
    expect(mdxLangProblems('<Uk>так').balance).toHaveLength(1);
    expect(mdxLangProblems('<De>Also …').balance).toHaveLength(1);
  });

  test('wrong-alphabet leaks inside blocks are errors', () => {
    expect(mdxLangProblems('<Uk>привэт</Uk>').letters).toHaveLength(1);
    expect(mdxLangProblems('<Ru>привіт</Ru>').letters).toHaveLength(1);
    expect(mdxLangProblems('<De>дом</De>').letters).toHaveLength(1);
    expect(mdxLangProblems('<En>дом</En>').letters).toHaveLength(1);
  });

  test('frontmatter uk and body <Uk> bridge into one parity scope (the MDX file rule)', () => {
    const ukLessBody = '<Bilingual><En>a</En><Ru>б</Ru></Bilingual>';
    // title_uk alone (forceUk) demands a <Uk> half in every Bilingual block …
    const forced = mdxLangProblems(ukLessBody, { forceUk: true });
    expect(forced.parity).toHaveLength(1);
    expect(forced.parity[0]).toContain('uk in its frontmatter');
    // … and is satisfied only by a body that carries the uk half
    expect(
      mdxLangProblems('<Bilingual><En>a</En><Ru>б</Ru><Uk>в</Uk></Bilingual>', { forceUk: true })
        .parity,
    ).toEqual([]);
    expect(mdxLangProblems(ukLessBody).parity).toEqual([]);
    // the reverse direction: a <Uk> body forces frontmatter parity via the
    // ukParityProblems forceUk the validator passes (body.includes('<Uk>'))
    expect(ukParityProblems({ title_ru: 'Тема' }, { forceUk: true })).toHaveLength(1);
  });

  test('any <Uk> in a body demands one in every <Bilingual> block (same for <De>)', () => {
    const half =
      '<Bilingual><En>a</En><Ru>б</Ru><Uk>в</Uk></Bilingual>\n' +
      '<Bilingual><En>c</En><Ru>г</Ru></Bilingual>';
    const r = mdxLangProblems(half);
    expect(r.parity).toHaveLength(1);
    expect(r.parity[0]).toContain('block 2');

    const halfDe =
      '<Bilingual><En>a</En><Ru>б</Ru><De>x</De></Bilingual>\n' +
      '<Bilingual><En>c</En><Ru>г</Ru></Bilingual>';
    expect(mdxLangProblems(halfDe).parity).toHaveLength(1);
  });
});

describe('schema widening', () => {
  test('match rights: German stays a plain string, a meaning side is a per-language record', () => {
    const base = { id: 'm1', type: 'match', outcomes: [] };
    const german = matchItemSchema.parse({
      ...base,
      pairs: [
        { left: 'der', right: 'den' },
        { left: 'ein', right: 'einen' },
      ],
    });
    expect(german.pairs[0]!.right).toBe('den');
    const meaning = matchItemSchema.parse({
      ...base,
      pairs: [
        { left: 'können', right: { en: 'ability', ru: 'умение' } },
        { left: 'dürfen', right: { en: 'permission', ru: 'разрешение', uk: 'дозвіл' } },
      ],
    });
    expect(meaning.pairs[1]!.right).toEqual({ en: 'permission', ru: 'разрешение', uk: 'дозвіл' });
    // A record right must be complete (en + ru) and closed — no stray keys, no de.
    expect(
      matchItemSchema.safeParse({
        ...base,
        pairs: [
          { left: 'x', right: { en: 'a' } },
          { left: 'y', right: 'z' },
        ],
      }).success,
    ).toBe(false);
    expect(
      matchItemSchema.safeParse({
        ...base,
        pairs: [
          { left: 'x', right: { en: 'a', ru: 'б', de: 'c' } },
          { left: 'y', right: 'z' },
        ],
      }).success,
    ).toBe(false);
  });

  test('match pair identities must be unique on both columns', () => {
    const base = { id: 'm1', type: 'match', outcomes: [] };
    // Two record rights sharing en collapse to one UI identity — rejected.
    expect(
      matchItemSchema.safeParse({
        ...base,
        pairs: [
          { left: 'du', right: { en: 'you', ru: 'ты' } },
          { left: 'Sie', right: { en: 'you', ru: 'вы' } },
        ],
      }).success,
    ).toBe(false);
    expect(
      matchItemSchema.safeParse({
        ...base,
        pairs: [
          { left: 'der', right: 'den' },
          { left: 'der', right: 'dem' },
        ],
      }).success,
    ).toBe(false);
    // Distinct en identities but colliding ru labels: in ru mode the learner
    // sees two identical buttons while matching still keys on en — rejected.
    expect(
      matchItemSchema.safeParse({
        ...base,
        pairs: [
          { left: 'mögen', right: { en: 'liking', ru: 'нравится' } },
          { left: 'gern', right: { en: 'gladly', ru: 'нравится' } },
        ],
      }).success,
    ).toBe(false);
    // A missing uk falls back to en at render time — a collision through the
    // fallback is a collision.
    expect(
      matchItemSchema.safeParse({
        ...base,
        pairs: [
          { left: 'a', right: { en: 'x', ru: 'р1' } },
          { left: 'b', right: { en: 'y', ru: 'р2', uk: 'x' } },
        ],
      }).success,
    ).toBe(false);
  });

  test('a record match right never enters de parity', () => {
    // Shape-identical to an explanation record, but the strict schema forbids de —
    // counting it would make de parity unsatisfiable for a B1 set with record rights.
    const file = {
      items: [
        {
          id: 'm',
          type: 'match',
          pairs: [{ left: 'können', right: { en: 'ability', ru: 'умение' } }],
          explain: { en: 'e', ru: 'р', de: 'd' },
        },
      ],
    };
    expect(deParityProblems(file)).toEqual([]);
  });

  test('a record match right is visible to the parity walker', () => {
    // The point of the record shape: a uk-carrying file whose match right lacks uk fails
    // parity — the slash-hack string ("ability / умение") was invisible to this check.
    const file = {
      title: { en: 'T', ru: 'Т', uk: 'Т' },
      items: [
        {
          id: 'm',
          type: 'match',
          pairs: [{ left: 'können', right: { en: 'ability', ru: 'умение' } }],
        },
      ],
    };
    expect(ukParityProblems(file).length).toBeGreaterThan(0);
    const done = {
      ...file,
      items: [
        {
          id: 'm',
          type: 'match',
          pairs: [{ left: 'können', right: { en: 'ability', ru: 'умение', uk: 'вміння' } }],
        },
      ],
    };
    expect(ukParityProblems(done)).toEqual([]);
  });

  test('bilingualSchema accepts the optional halves and rejects empty ones', () => {
    expect(bilingualSchema.parse({ en: 'e', ru: 'r', uk: 'u', de: 'd' })).toEqual({
      en: 'e',
      ru: 'r',
      uk: 'u',
      de: 'd',
    });
    expect(bilingualSchema.parse({ en: 'e', ru: 'r' })).toEqual({ en: 'e', ru: 'r' });
    expect(bilingualSchema.safeParse({ en: 'e', ru: 'r', uk: '' }).success).toBe(false);
    expect(bilingualSchema.safeParse({ en: 'e', ru: 'r', de: '' }).success).toBe(false);
  });

  test('translate items may carry prompt_uk, and the prompt pick serves it', () => {
    const item = translateItemSchema.parse({
      id: 'probe-1',
      type: 'translate',
      prompt_en: 'I am tired.',
      prompt_ru: 'Я устал.',
      prompt_uk: 'Я втомився.',
      answer: 'Ich bin müde.',
    });
    expect(item.prompt_uk).toBe('Я втомився.');
    // the record Translate.tsx builds for its prompt line
    const prompt = { en: item.prompt_en, ru: item.prompt_ru, uk: item.prompt_uk };
    expect(pick('uk', prompt)).toBe('Я втомився.');
    // no prompt_de exists by design — 'de' mode falls back to the EN prompt
    expect(pick('de', prompt)).toBe('I am tired.');
  });

  test('topics and outcomes may carry uk titles/halves', () => {
    const topic = topicManifestSchema.parse({
      id: 'akkusativ',
      title_de: 'Akkusativ',
      title_en: 'The accusative',
      title_ru: 'Аккузатив',
      title_uk: 'Знахідний відмінок',
      level: 'A1',
      kind: 'grammar',
      strand: 'grammar',
      group: 'kasus',
      // Every field the assertion depends on is stated here, including the ones it only needs to
      // satisfy the schema: a fixture that borrows defaults from live content turns a content fix
      // into a red test.
      outcomes: [
        { id: 'akk-a', mode: 'writing', de: 'a', en: 'a', ru: 'а' },
        { id: 'akk-b', mode: 'writing', de: 'b', en: 'b', ru: 'б' },
      ],
      elements: { article: 'akkusativ.mdx' },
    });
    expect(topic.title_uk).toBe('Знахідний відмінок');

    const outcome = outcomeSchema.parse({
      id: 'akk-artikel',
      mode: 'writing',
      de: 'Ich kann den Akkusativ benutzen.',
      en: 'I can use the accusative.',
      ru: 'Я могу использовать аккузатив.',
      uk: 'Я можу вживати знахідний відмінок.',
    });
    expect(outcome.uk).toContain('відмінок');
  });
});

describe('uk reaches the runtime surfaces', () => {
  const entry: VocabEntry = {
    de: 'Bahnhof',
    ipa: 'ˈbaːnhoːf',
    pos: 'noun',
    gender: 'm',
    plural: 'die Bahnhöfe',
    en: 'train station (a railway station, not a bus stop)',
    en_compact: 'train station',
    ru: 'вокзал',
    uk: 'вокзал',
    example_de: 'Der Bahnhof ist neu.',
    example_en: 'The station is new.',
    example_ru: 'Вокзал новый.',
    example_uk: 'Вокзал новий.',
    accept: [],
  };

  test('buildDeck carries uk/exampleUk into every card of the entry', () => {
    // recognition, production, and the Formen card (a plural), whose front shows the gloss too
    const cards = buildDeck('reisen', [entry]);
    expect(cards.map((card) => card.dir)).toEqual(['de-x', 'x-de', 'formen']);
    for (const card of cards) {
      expect(card.uk).toBe('вокзал');
      expect(card.enCompact).toBe('train station');
      expect(card.exampleUk).toBe('Вокзал новий.');
    }
  });

  test('display-only language fields never enter card identity', () => {
    // The dual meaning side (`${en} · ${pickSecond(...)}`) is display-only:
    // identity stays <deck>::<de>::<direction>, no gloss language, so no SRS
    // history resets when a wave adds uk or a learner switches ExplainLang.
    const withUk = buildDeck('reisen', [entry]).map((c) => c.id);
    const withoutUk = buildDeck('reisen', [{ ...entry, uk: undefined, example_uk: undefined }]).map(
      (c) => c.id,
    );
    const withoutCompact = buildDeck('reisen', [{ ...entry, en_compact: undefined }]).map(
      (c) => c.id,
    );
    expect(withUk).toEqual([
      'reisen::Bahnhof::de-x',
      'reisen::Bahnhof::x-de',
      'reisen::Bahnhof::formen',
    ]);
    expect(withoutUk).toEqual(withUk);
    expect(withoutCompact).toEqual(withUk);
  });

  test('wordFieldContexts carries the relation explanation/example uk halves', () => {
    const field: WordField = {
      id: 'reisen-feld',
      topic: 'reisen',
      level: 'A1',
      title_de: 'Reisen',
      title_en: 'Travel',
      title_ru: 'Путешествия',
      members: [
        {
          kind: 'card',
          ref: { deck: 'reisen', de: 'Bahnhof' },
          role: 'active',
          relations: [
            {
              type: 'collocation',
              de: 'am Bahnhof',
              explanation: {
                en: 'at the station',
                ru: 'на вокзале',
                uk: 'на вокзалі',
                de: 'ein fester Ausdruck des Ortes',
              },
              example_de: 'Wir treffen uns am Bahnhof.',
              example: {
                en: 'We meet at the station.',
                ru: 'Встречаемся на вокзале.',
                uk: 'Зустрічаємось на вокзалі.',
              },
            },
          ],
        },
      ],
    };
    const context = wordFieldContexts([field])['reisen::Bahnhof']![0]!;
    expect(context.uk).toBe('на вокзалі');
    expect(context.exampleUk).toBe('Зустрічаємось на вокзалі.');
    // the German explanation half cannot ride the `de` key (that is the phrase
    // itself), so it travels as explanationDe — the flashcard context pick
    // reads { …, de: context.explanationDe }
    expect(context.de).toBe('am Bahnhof');
    expect(context.explanationDe).toBe('ein fester Ausdruck des Ortes');
    expect(
      pick('de', { en: context.en, ru: context.ru, uk: context.uk, de: context.explanationDe }),
    ).toBe('ein fester Ausdruck des Ortes');
  });

  test('Fortschritt outcome labels carry all four halves — de is the can-do itself', () => {
    const outcome = outcomeSchema.parse({
      id: 'termin-vereinbaren',
      mode: 'spoken-interaction',
      de: 'Ich kann einen Termin vereinbaren.',
      en: 'I can arrange an appointment.',
      ru: 'Я могу договориться о встрече.',
      uk: 'Я можу домовитися про зустріч.',
    });
    // the record progress.astro builds for CheckpointResults' pick()
    const label = { en: outcome.en, ru: outcome.ru, uk: outcome.uk, de: outcome.de };
    expect(pick('de', label)).toBe('Ich kann einen Termin vereinbaren.');
    expect(pick('uk', label)).toBe('Я можу домовитися про зустріч.');
    expect(pick('uk', { ...label, uk: undefined })).toBe('I can arrange an appointment.');
    expect(pick('ru', label)).toBe('Я могу договориться о встрече.');
  });

  test('reference examples keep uk through the schema, so reference uk-parity is satisfiable', () => {
    const reference = {
      id: 'pronominal-adverbs',
      entries: [
        {
          preposition: 'auf',
          status: 'productive',
          construction: 'warten auf',
          question: 'Worauf?',
          thing: 'darauf',
          person: 'auf wen',
          example: {
            de: 'Ich warte darauf.',
            en: 'I am waiting for it.',
            ru: 'Я жду этого.',
            uk: 'Я чекаю на це.',
          },
        },
      ],
      temporal: (['vorher', 'zuvor', 'danach'] as const).map((form) => ({
        form,
        status: 'productive',
        meaning: { en: 'before/after', ru: 'до/после', uk: 'до/після' },
        example: {
          de: 'Vorher esse ich.',
          en: 'I eat before.',
          ru: 'Сначала я ем.',
          uk: 'Спершу я їм.',
        },
      })),
    };
    // the P2 regression: zod used to strip example.uk, so parity on the PARSED
    // data was permanently unsatisfiable once any meaning.uk existed
    const parsed = pronominalAdverbReferenceSchema.parse(reference);
    expect(parsed.entries[0]!.example.uk).toBe('Я чекаю на це.');
    expect(ukParityProblems(parsed)).toEqual([]);

    // half-authored: meaning has uk, an example does not — parity must fail
    const half = pronominalAdverbReferenceSchema.parse({
      ...reference,
      entries: [
        {
          ...reference.entries[0]!,
          example: { de: 'Ich warte darauf.', en: 'I am waiting for it.', ru: 'Я жду этого.' },
        },
      ],
    });
    const problems = ukParityProblems(half);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join('\n')).toContain('entries[0].example.ru');
  });

  test('connector references preserve Atlas levels, syntax and translated examples', () => {
    const parsed = sentenceConnectorsReferenceSchema.parse({
      id: 'sentence-connectors',
      relations: [
        {
          id: 'result',
          title: { en: 'Result', ru: 'Следствие' },
          cue: { en: 'What follows?', ru: 'Что следует?' },
          description: { en: 'Points to a consequence.', ru: 'Указывает на следствие.' },
          entries: [
            {
              form: 'deshalb',
              level: 'A2',
              syntax: 'adverbial',
              meaning: { en: 'therefore', ru: 'поэтому', de: 'Folge' },
              example: {
                de: 'Ich bin krank. Deshalb bleibe ich zu Hause.',
                en: 'I am ill. Therefore, I am staying at home.',
                ru: 'Я болен. Поэтому остаюсь дома.',
                uk: 'Я хворію. Тому залишаюся вдома.',
              },
            },
          ],
        },
      ],
      comparisons: [
        {
          id: 'result-concession',
          title: { en: 'deshalb or trotzdem?', ru: 'deshalb или trotzdem?' },
          explanation: { en: 'Expected versus unexpected.', ru: 'Ожидаемое и неожиданное.' },
          examples: [
            { de: 'Deshalb bleibe ich.', en: 'Therefore I stay.', ru: 'Поэтому я остаюсь.' },
            { de: 'Trotzdem gehe ich.', en: 'I go all the same.', ru: 'Я всё равно иду.' },
          ],
        },
      ],
    });

    expect(parsed.relations[0]!.entries[0]).toMatchObject({
      form: 'deshalb',
      level: 'A2',
      syntax: 'adverbial',
      register: 'neutral',
    });
    expect(parsed.relations[0]!.entries[0]!.example.ru).toContain('Поэтому');
    expect(parsed.relations[0]!.entries[0]!.example.uk).toContain('Тому');
    expect(parsed.relations[0]!.entries[0]!.meaning.de).toBe('Folge');
  });

  test('ukHalfCoverage counts ru-bearing files, uk-carrying files, per-node atlas honestly', () => {
    const root = mkdtempSync(join(tmpdir(), 'uk-coverage-'));
    const content = join(root, 'content');
    mkdirSync(join(content, 'vocab'), { recursive: true });
    mkdirSync(join(content, 'topics', 'a1'), { recursive: true });
    // ru-bearing, no uk half
    writeFileSync(join(content, 'vocab', 'a.yaml'), 'title_ru: Тема\nentries:\n  - ru: да\n');
    // ru-bearing, carries the uk half (per-file parity is validator-enforced, so any uk counts)
    writeFileSync(join(content, 'vocab', 'b.yaml'), 'title_ru: Тема\ntitle_uk: Тема\n');
    // not ru-bearing — not in the denominator
    writeFileSync(join(content, 'vocab', 'c.yaml'), 'id: nothing-ru\n');
    // atlas has per-NODE parity: one uk-carrying node must not count the file
    writeFileSync(
      join(content, 'atlas.yaml'),
      'nodes:\n  - outcomes:\n      - ru: могу\n        uk: можу\n  - outcomes:\n      - ru: могу\n',
    );
    // mdx: Russian lives in the body, so <Ru> alone puts the file in the denominator
    writeFileSync(
      join(content, 'topics', 'a1', 'x.mdx'),
      '---\ntitle_ru: Тема\n---\n<Bilingual><En>a</En><Ru>б</Ru></Bilingual>\n',
    );
    // an mdx file counts only when EVERY ru-bearing side carries the uk half:
    // title_uk with a uk-less body must not count (the frontmatter/body hole)
    writeFileSync(
      join(content, 'topics', 'a1', 'y.mdx'),
      '---\ntitle_ru: Тема\ntitle_uk: Тема\n---\n<Bilingual><En>a</En><Ru>б</Ru></Bilingual>\n',
    );
    // …and the reverse: a uk-carrying body under a uk-less frontmatter
    writeFileSync(
      join(content, 'topics', 'a1', 'w.mdx'),
      '---\ntitle_ru: Тема\n---\n<Bilingual><En>a</En><Ru>б</Ru><Uk>в</Uk></Bilingual>\n',
    );
    // the uk half on both sides
    writeFileSync(
      join(content, 'topics', 'a1', 'z.mdx'),
      '---\ntitle_ru: Тема\ntitle_uk: Тема\n---\n<Bilingual><En>a</En><Ru>б</Ru><Uk>в</Uk></Bilingual>\n',
    );
    const { authored, total } = ukHalfCoverage(root);
    expect(total).toBe(7); // a.yaml, b.yaml, atlas.yaml, x/y/w/z.mdx — not c.yaml
    expect(authored).toBe(2); // b.yaml and z.mdx only

    // the fully uk-carrying atlas counts
    writeFileSync(
      join(content, 'atlas.yaml'),
      'nodes:\n  - outcomes:\n      - ru: могу\n        uk: можу\n',
    );
    expect(ukHalfCoverage(root).authored).toBe(3);
  });

  /**
   * The corpus tripwire, not a second mechanism test — the fixture above proves the
   * counting, and it is exactly what a fixture cannot tell you: whether any real file
   * is missing its half.
   *
   * It exists because two files got through. `sentence-connectors.yaml` and `briefe.yaml`
   * both landed after the Ukrainian waves closed, carried 241 `ru` fields with no `uk`
   * sibling, and validated cleanly for two months — per-file uk parity
   * only fires once a file carries *some* uk, so a file with none is silently conformant
   * and `/about` just quietly reported 371/373. That is the right behaviour mid-wave and
   * the wrong behaviour now that every level in the repo is at parity.
   *
   * So this is a ratchet in the house sense (see tests/grammar-coverage.test.ts): closing a
   * gap means the number moves in the same commit. If you are adding a ru-bearing file and
   * this fails, the fix is the uk half, not a lower expectation.
   */
  test('every ru-bearing content file in the repo carries its uk half', () => {
    const { authored, total } = ukHalfCoverage();
    expect(total).toBeGreaterThan(300); // guard against a walker that silently found nothing
    expect(authored).toBe(total);
  });

  /**
   * The same ratchet one layer out, over `src/` instead of `content/`.
   *
   * The content ratchet above says nothing about rendering code, and the Über figure it
   * feeds counts content files only — so "the Ukrainian half is complete" was true of
   * everything authored and false of every page that hardcodes its own prose. `/about`
   * carried 19 `.lang-ru` spans and zero `.lang-uk`, which is the page that *states* the
   * course's completeness. The EN fallback made it honest rather than broken (no
   * `.lang-uk` sibling → the `:has()` rule in global.css leaves EN visible), which is
   * exactly why nothing ever surfaced it.
   *
   * Counting spans, not translating them: this cannot tell Ukrainian from Russian pasted
   * into a uk span — `langFieldProblems` does that job for authored fields, and nothing
   * does it here. What it can do is make a missing half impossible to add silently.
   *
   * It matches `class` attributes and checks ORDER, not per-file totals. The first cut of
   * this test compared raw `lang-ru`/`lang-uk` substring counts per file, and shipped two
   * defects of its own: prose mentioning `.lang-uk` in a code comment (`VocabTable.astro`,
   * `WordField.astro`) bought a file slack against its own gaps, and a file could satisfy
   * equal totals while pairing the spans with the wrong neighbours. It passed
   * `WordField.astro`, which was genuinely missing the uk half of its footnote — the exact
   * gap this exists to catch. Adjacency in source order is a proxy for the direct-sibling
   * relationship `global.css` requires (`parent:has(> .lang-uk) > .lang-en`); it is not a
   * DOM proof, and a determined author could still split a pair across two parents.
   *
   * A trailing `lang-de` after the `uk` is fine — chrome `de` is deliberately out of scope,
   * so only the ru→uk edge is enforced.
   *
   * Excluded, because they define the mechanism rather than use it: `Ru.astro`/`Uk.astro`
   * (the paired component definitions, one class each) and `global.css` (the selectors).
   */
  const LANG_CLASS = /class(?::list)?=\s*(?:"[^"]*"|'[^']*'|\{[^}]*\})/g;

  /** The language classes one file applies, in source order. */
  function langSequence(src: string): string[] {
    const seq: string[] = [];
    for (const [attr] of src.matchAll(LANG_CLASS)) {
      for (const lang of ['en', 'ru', 'uk', 'de']) {
        if (new RegExp(`\\blang-${lang}\\b`).test(attr)) seq.push(lang);
      }
    }
    return seq;
  }

  test('langSequence reads class attributes, not prose that mentions one', () => {
    // the shape that defeated the substring version: a comment naming the class it omits
    const commented = `{/* .lang-uk spans are conditional */}
      <span class="lang-en">a</span><span class="lang-ru">б</span>`;
    expect(langSequence(commented)).toEqual(['en', 'ru']);
    // multi-class and conditional spans still count — both are authored markup
    const real = `<span class="block text-xs lang-en">a</span><span class="lang-ru">б</span>
      {x.uk && <span class="lang-uk">в</span>}`;
    expect(langSequence(real)).toEqual(['en', 'ru', 'uk']);
  });

  test('every lang-ru span in src/ is immediately followed by a lang-uk span', async () => {
    const { Glob } = await import('bun');
    const EXCLUDED = ['src/components/Ru.astro', 'src/components/Uk.astro'];
    const gaps: string[] = [];
    let seen = 0;
    for await (const rel of new Glob('src/**/*.{astro,tsx}').scan('.')) {
      const path = rel.replaceAll('\\', '/');
      if (EXCLUDED.includes(path)) continue;
      const seq = langSequence(readFileSync(path, 'utf8'));
      seq.forEach((lang, i) => {
        if (lang !== 'ru') return;
        seen += 1;
        if (seq[i + 1] !== 'uk')
          gaps.push(`${path}: lang-ru #${i} followed by ${seq[i + 1] ?? 'nothing'}`);
      });
    }
    expect(seen).toBeGreaterThan(50); // guard against a glob that silently matched nothing
    expect(gaps).toEqual([]);
  });

  test('TopicNode carries title_uk and title picks fall back to en without it', () => {
    const node: TopicNode = {
      id: 'akkusativ',
      path: '/topics/a1/akkusativ',
      level: 'A1',
      kind: 'grammar',
      title_de: 'Akkusativ',
      title_en: 'The accusative',
      title_ru: 'Аккузатив',
      title_uk: 'Знахідний відмінок',
      prerequisites: [],
      exerciseSets: [],
      vocabIds: [],
      readingIds: [],
    };
    // the record every topic-title surface builds (NextTopic, TopicDetail, OverviewTable, CurriculumPath)
    const title = { en: node.title_en, ru: node.title_ru, uk: node.title_uk };
    expect(pick('uk', title)).toBe('Знахідний відмінок');
    expect(pick('uk', { ...title, uk: undefined })).toBe('The accusative');
  });
});

/**
 * The frontmatter↔body parity bridge, for BOTH optional halves.
 *
 * `docs/adrs/0005-explanation-languages.md` and the comment in `scripts/validate.ts` both say frontmatter and
 * body are one parity scope. That was true of `uk` only: `mdxLangProblems` hardcoded its
 * force to `tag === 'Uk'`, and `deParityProblems` never saw the body at all. So a file
 * could ship a fully German-medium article under an English-only summary card, or the
 * reverse, and validation was silent — a `de` reader would then get German prose with an
 * English card, or an English article after a German card.
 *
 * Found by the first content in the repo to use `de` (content/discovery/b1/sonntagsruhe.mdx),
 * which is exactly what that pilot was for. Both directions were reproduced passing before
 * the fix.
 */
describe('de parity bridges frontmatter and body, like uk', () => {
  const block = (halves: string) => `<Bilingual>${halves}</Bilingual>`;
  const enRu = '<En>Rest</En><Ru>Отдых</Ru>';

  test('a body carrying <De> forces de on the frontmatter records', () => {
    const frontmatter = { summary: { en: 'Rest', ru: 'Отдых' } };
    expect(deParityProblems(frontmatter)).toEqual([]); // no de anywhere → nothing to enforce
    const problems = deParityProblems(frontmatter, { forceDe: true });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('a <De> half in its body');
  });

  test('frontmatter carrying de forces a <De> half in every block', () => {
    const body = `${block(`${enRu}<De>Ruhe</De>`)}\n${block(enRu)}`;
    expect(mdxLangProblems(body, { forceDe: true }).parity).toHaveLength(1);
    // …and the message names the frontmatter as the carrier, not a stray body tag.
    const noDeAnywhere = `${block(enRu)}\n${block(enRu)}`;
    expect(mdxLangProblems(noDeAnywhere, { forceDe: true }).parity[0]).toContain(
      'de in its frontmatter',
    );
  });

  test('with neither, nothing is demanded — the halves stay optional', () => {
    const body = `${block(enRu)}\n${block(enRu)}`;
    expect(mdxLangProblems(body).parity).toEqual([]);
    expect(deParityProblems({ summary: { en: 'Rest', ru: 'Отдых' } })).toEqual([]);
  });

  /**
   * The trigger is an explanation record carrying `de`, NOT any `*_de` key — because
   * `title_de` is the German NAME of the thing and every content file has one. Using the
   * broad test (the way the uk bridge legitimately can, since `title_uk` really is a
   * translation) demanded a `<De>` half in every block of every file in the repo, and the
   * A1 Ampelmännchen piece failed instantly. That is how this was caught.
   */
  test('title_de alone is German content, not a German explanation half', () => {
    expect(hasDeExplanation({ title_de: 'Das Ampelmännchen', summary: { en: 'a', ru: 'б' } })).toBe(
      false,
    );
    expect(hasDeExplanation({ title_de: 'x', summary: { en: 'a', ru: 'б', de: 'c' } })).toBe(true);
  });
});
