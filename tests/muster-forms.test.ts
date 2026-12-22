/**
 * The shape rules of the two form kinds (ADR 0034): a Deklination filling is its phrase in another
 * case, a Präposition filling is a preposition with its article. The rules on explicit phrases,
 * then `scripts/validate.ts` over a copy of the corpus with broken decks planted, because the
 * script cannot be imported. No assertion reads a shipped Muster deck.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import YAML from 'yaml';
import { deklinationProblem, gapPreposition, praepositionProblems } from '@da/content/muster-forms';

describe('deklinationProblem', () => {
  const problem = (from: string, filling: string, citation = 'Dativ', opensSentence = false) =>
    deklinationProblem({ from, filling, citation, opensSentence });

  test('the phrase in another case passes', () => {
    for (const [from, filling] of [
      ['ein guter Freund', 'einem guten Freund'],
      ['ein guter Freund', 'eines guten Freundes'],
      ['das gestohlene Fahrrad', 'dem gestohlenen Fahrrad'],
      ['ein besserer Platz', 'einen besseren Platz'],
      ['die kleinen Kinder', 'den kleinen Kindern'],
      ['der neue Nachbar', 'des neuen Nachbarn'],
      ['ein volles Glas', 'eines vollen Glases'],
      ['der volle Bus', 'des vollen Busses'],
      ['frischer Fisch', 'frischem Fisch'],
      ['unser alter Lehrer', 'unserem alten Lehrer'],
      ['eure neue Wohnung', 'eurer neuen Wohnung'],
      ['ein Angestellter', 'einem Angestellten'],
      ['ein solches Problem', 'einem solchen Problem'],
      ['ein sehr altes Haus', 'einem sehr alten Haus'],
    ] as const)
      expect(problem(from, filling)).toBeUndefined();
  });

  test('a part of the phrase, or more than the phrase, is refused', () => {
    expect(problem('ein guter Freund', 'guten Freund')).toContain('the gap is the whole phrase');
    expect(problem('ein guter Freund', 'mit einem guten Freund')).toContain('and nothing else');
  });

  test('a new word is refused, and so is a plural that changes the noun', () => {
    expect(problem('ein guter Freund', 'einem alten Freund')).toContain('no form of "guter"');
    expect(problem('ein guter Freund', 'einem guten Kollegen')).toContain('no form of "Freund"');
    expect(problem('der gute Freund', 'die guten Freunde')).toContain('no form of "Freund"');
    expect(problem('die kleinen Kinder', 'des kleinen Kindes')).toContain('no form of "Kinder"');
    // an adjective without an ending is no form of an inflected one
    expect(problem('ein guter Freund', 'einem gut Freund')).toContain('no form of "guter"');
  });

  test('another article word is refused, the polite Ihr included; two article words too', () => {
    expect(problem('ein guter Freund', 'dem guten Freund')).toContain('the article word');
    expect(problem('ihr neues Auto', 'Ihrem neuen Auto')).toContain('the article word');
    expect(problem('alle meine Freunde', 'allen meinen Freunden')).toContain('more than one');
  });

  test('a capital at the start of a sentence is the frame’s, not a new word', () => {
    expect(problem('ein guter Freund', 'Einem guten Freund', 'Dativ', true)).toBeUndefined();
    expect(problem('ein guter Freund', 'Einem guten Freund', 'Dativ', false)).toBeDefined();
  });

  test('an unchanged phrase passes only in a nominative or an accusative that looks like it', () => {
    const unchanged = (phrase: string, citation: string) => problem(phrase, phrase, citation);
    expect(unchanged('das neue Auto', 'der + Adjektiv, Dativ Neutrum')).toContain('unchanged');
    expect(unchanged('das neue Auto', 'dem neuen Auto')).toContain('unchanged');
    expect(unchanged('das neue Auto', 'der + Adjektiv, Akkusativ Neutrum')).toBeUndefined();
    expect(unchanged('eine neue Idee', 'ein + Adjektiv + Akk')).toBeUndefined();
    expect(unchanged('der neue Chef', 'der + Adjektiv, Nominativ')).toBeUndefined();
    // the masculine accusative never looks like the nominative
    for (const phrase of ['der neue Chef', 'ein neuer Chef', 'Ihr neuer Chef', 'starker Kaffee'])
      expect(unchanged(phrase, 'Akkusativ Maskulin')).toContain('unchanged');
  });
});

describe('the preposition gap', () => {
  test('a preposition with its article, or alone, names the preposition', () => {
    expect(
      ['an den', 'im', 'nach', 'seit einem', 'bis zu', 'bis zum', 'bis', 'Am'].map(gapPreposition),
    ).toEqual(['an', 'in', 'nach', 'seit', 'bis zu', 'bis zu', 'bis', 'an']);
  });

  test('any other word in the gap is refused', () => {
    for (const filling of ['an den Haken', 'in meiner', 'im dem', 'den', 'morgen', 'bis der'])
      expect(praepositionProblems([filling])).toEqual([
        `the filling "${filling}" is not a preposition with at most its article (der or ein)`,
      ]);
  });

  test('a frame admits at most three prepositions; a contraction is the same preposition', () => {
    expect(praepositionProblems(['am', 'an dem', 'beim', 'bei dem', 'vor dem'])).toEqual([]);
    expect(praepositionProblems(['am', 'beim', 'vor dem', 'hinter dem']).join()).toContain(
      'admits 4 prepositions (an, bei, vor, hinter)',
    );
  });
});

describe('bun run validate', () => {
  const REPO = resolve(import.meta.dir, '..');
  let root = '';
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'da-muster-forms-'));
    const link = (from: string, to: string, except: string) => {
      for (const name of readdirSync(from))
        if (name !== except) symlinkSync(join(from, name), join(to, name));
    };
    link(REPO, root, 'content');
    mkdirSync(join(root, 'content/muster'), { recursive: true });
    link(join(REPO, 'content'), join(root, 'content'), 'muster');
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  const deck = (id: string, kind: string, entries: object[]) =>
    writeFileSync(
      join(root, 'content/muster', `${id}.yaml`),
      YAML.stringify({
        id,
        kind,
        title_de: 'Test',
        title_en: 'Test',
        title_ru: 'Тест',
        entries: entries.map((entry) => ({ level: 'A2', en: 'gloss', ru: 'глосса', ...entry })),
      }),
    );
  const frame = (de: string, answer: string, rest: object = {}) => ({
    de,
    answer,
    en: 'meaning',
    ru: 'значение',
    ...rest,
  });

  test('each rule of the two kinds fails on the frame that breaks it, and on no sound one', () => {
    const from = { from: 'ein guter Freund' };
    const sound = frame('Ich fahre mit ___ in den Urlaub.', 'einem guten Freund', from);
    const place = frame('Häng die Jacke bitte ___ Haken.', 'an den');
    deck('muster-form', 'deklination', [
      {
        id: 'dativ',
        de: 'ein + Adjektiv, Dativ: einem guten Freund',
        focus: ['adjektiv-unbestimmt'],
        frames: [
          sound,
          // the gap opens the sentence, so its capital is the frame's
          frame('___ habe ich alles erzählt.', 'Einem guten Freund', from),
          frame('Ich spreche mit ___.', 'dem guten Freund', from),
        ],
      },
      {
        id: 'gleich',
        de: 'ein + Adjektiv, Dativ: einem guten Freund',
        focus: ['partizip-adjektiv'],
        frames: [sound, frame('Das ist ___.', 'ein guter Freund', from)],
      },
    ]);
    deck('muster-ort', 'praeposition', [
      {
        id: 'richtung',
        de: 'an + Akk (Richtung)',
        focus: ['wo-wohin'],
        frames: [
          place,
          frame('Häng das Bild ___.', 'an die Wand'),
          frame('Er steht ___ Tür.', 'an der', { accept: ['vor der', 'hinter der', 'neben der'] }),
        ],
      },
      {
        id: 'tag',
        de: 'an + Dat (Tag)',
        focus: ['kein-solcher-tag'],
        frames: [place, frame('Wir kommen ___ Montag.', 'am')],
      },
    ]);
    const run = Bun.spawnSync(['bun', join(REPO, 'scripts/validate.ts')], {
      env: { ...process.env, DEUTSCH_ATLAS_ROOT: root },
    });
    const output = run.stdout.toString() + run.stderr.toString();
    const lines = output.split('\n').filter((line) => /muster-(form|ort)\.yaml/.test(line));
    const expected = [
      ['"dativ"', 'frame 3', 'the article word never changes'],
      ['"gleich"', 'frame 2', 'is the phrase in from unchanged'],
      ['"gleich"', 'focus "partizip-adjektiv" is introduced at B1'],
      ['"richtung"', 'frame 2', 'is not a preposition with at most its article'],
      ['"richtung"', 'frame 3', 'admits 4 prepositions'],
      ['"tag"', 'focus "kein-solcher-tag" is not in focusIntroducedBy'],
    ];
    for (const parts of expected)
      expect(lines.filter((line) => parts.every((part) => line.includes(part)))).toHaveLength(1);
    expect(lines).toHaveLength(expected.length);
    expect(run.exitCode).toBe(1);
  }, 60_000);
});
