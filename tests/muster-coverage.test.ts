/**
 * The pattern-card coverage instrument: the matcher rules and the arithmetic, on explicit
 * fixtures. Nothing here reads the live corpus except the one test that the graph loads
 * content/muster/ at all.
 */
import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Level, VocabEntry } from '@da/schema';
import { contentGraph } from '@da/content/graph';
import {
  computeCoverage,
  headLemma,
  parseRektion,
  prepositionsIn,
  type CoverageInput,
} from '@da/content/muster-coverage';

const vocab = (e: Partial<VocabEntry> & Pick<VocabEntry, 'de' | 'pos'>): VocabEntry =>
  ({
    en: 'g',
    ru: 'г',
    example_de: 'Satz.',
    example_en: 'S.',
    example_ru: 'П.',
    accept: [],
    cards: 'both',
    ...e,
  }) as VocabEntry;

const frame = { de: 'Wir ___ .', answer: 'a', en: 'e', ru: 'r' };
const muster = (id: string, de: string, level: Level, handlung?: string) => ({
  id,
  de,
  level,
  handlung,
  frames: [frame, frame] as never,
});

/** A card exists exactly for entries that author a Präteritum or a plural and are not recognition. */
const hasFormenCard: CoverageInput['hasFormenCard'] = (e) =>
  e.cards !== 'recognition' && (!!e.praeteritum || (!!e.plural && e.plural !== '—'));

describe('prepositions in a valence or citation', () => {
  test('finds a preposition only where it governs a case', () => {
    expect(prepositionsIn('auf + Akk')).toEqual(['auf']);
    expect(prepositionsIn('sich + Akk; über + Akk; bei + Dat')).toEqual(['über', 'bei']);
    expect(prepositionsIn('an / unter + Dat')).toEqual(['an', 'unter']);
    expect(prepositionsIn('um/gegen/für + Akk')).toEqual(['um', 'gegen', 'für']);
    expect(prepositionsIn('+ Akk (sich vorbereiten auf + Akk)')).toEqual(['auf']);
  });
  test('a bare case, an infinitive clause and a reflexive alone name none', () => {
    expect(prepositionsIn('+ Akk')).toEqual([]);
    expect(prepositionsIn('+ Dat + Akk')).toEqual([]);
    expect(prepositionsIn('sich + Akk; zu + Infinitiv')).toEqual([]);
    expect(prepositionsIn('sich beeilen')).toEqual([]);
  });
  test('the head lemma drops sich and case', () => {
    expect(headLemma('sich Freuen')).toBe('freuen');
    expect(parseRektion('sich bewerben um + Akk, bei + Dat')).toEqual({
      head: 'bewerben',
      prepositions: ['um', 'bei'],
    });
    expect(parseRektion('Angst vor + Dat').head).toBe('angst');
    expect(parseRektion('helfen + Dat')).toEqual({ head: 'helfen', prepositions: [] });
  });
});

describe('computeCoverage', () => {
  const input: CoverageInput = {
    vocab: [
      {
        id: 'a2',
        level: 'A2',
        entries: [
          vocab({ de: 'sich freuen', pos: 'verb', valence: 'auf + Akk / über + Akk' }),
          vocab({ de: 'warten', pos: 'verb', valence: 'auf + Akk' }),
          vocab({ de: 'helfen', pos: 'verb', valence: '+ Dat', praeteritum: 'half' }),
          vocab({ de: 'gehen', pos: 'verb', praeteritum: 'ging' }),
          vocab({ de: 'Tisch', pos: 'noun', plural: 'die Tische' }),
          vocab({ de: 'Auto', pos: 'noun', plural: '—' }),
          vocab({ de: 'mit', pos: 'prep', valence: 'mit + Dat' }),
        ],
      },
      {
        id: 'b1',
        level: 'B1',
        entries: [
          vocab({ de: 'sprechen', pos: 'verb', praeteritum: 'sprach', cards: 'recognition' }),
          vocab({ de: 'klicken', pos: 'verb', valence: 'auf + Akk' }),
          vocab({ de: 'Haus', pos: 'noun', plural: 'die Häuser', cards: 'recognition' }),
        ],
      },
    ],
    muster: [
      {
        id: 'rek',
        kind: 'rektion',
        entries: [
          muster('freuen-ueber', 'sich freuen über + Akk', 'A2'),
          muster('helfen', 'helfen + Dat', 'A2'),
          muster('stolz', 'stolz auf + Akk', 'B1'),
        ],
      },
      { id: 'kol', kind: 'kollokation', entries: [muster('k', 'einen Termin machen', 'A2')] },
      {
        id: 'umf',
        kind: 'umformung',
        entries: [muster('u1', '…, weil …', 'A2'), muster('u2', '…, obwohl …', 'B1')],
      },
      {
        id: 'dek',
        kind: 'deklination',
        entries: [muster('d1', 'ein + Adjektiv, Dativ maskulin: einem guten Freund', 'A2')],
      },
      {
        id: 'prae',
        kind: 'praeposition',
        entries: [muster('p1', 'an + Akk (Richtung): an den Haken', 'B2')],
      },
      {
        id: 'red',
        kind: 'redemittel',
        entries: [
          muster('r1', 'Sollen wir …?', 'A2', 'vorschlag-machen'),
          muster('r2', 'Darf ich …?', 'B1', 'unbekannt'),
        ],
      },
    ],
    handlungen: [
      { key: 'vorschlag-machen', level: 'A2', de: 'Vorschlag' },
      { key: 'bestellen', level: 'A2', de: 'Bestellung' },
    ],
    hasFormenCard,
  };
  const report = computeCoverage(input);
  const rowOf = (id: string) => report.rows.find((r) => r.id === id)!;

  test('Formen counts a verb card against verbs with a Präteritum, and names the exclusions', () => {
    expect(rowOf('formen-verben').cells.A2).toEqual({ n: 2, d: 2 });
    expect(rowOf('formen-verben').cells.B1).toEqual({ n: 0, d: 1 });
    expect(rowOf('formen-verben-ausgeschlossen').total).toEqual({ n: 1 });
  });
  test('Formen counts a noun against nouns with a real plural, never the dash', () => {
    expect(rowOf('formen-nomen').cells.A2).toEqual({ n: 1, d: 1 });
    expect(rowOf('formen-nomen').cells.B1).toEqual({ n: 0, d: 1 });
    expect(rowOf('formen-nomen-ausgeschlossen').total).toEqual({ n: 1 });
  });
  test('Rektion matches head lemma plus a shared preposition; a bare case is outside', () => {
    // freuen (auf/über) is covered by the über entry; warten and klicken have none; the
    // preposition `mit` and `helfen + Dat` are not governed prepositions.
    expect(rowOf('rektion').cells.A2).toEqual({ n: 1, d: 2 });
    expect(rowOf('rektion').cells.B1).toEqual({ n: 0, d: 1 });
    expect(report.rektionUnmatched.map((p) => p.de)).toEqual(['warten', 'klicken']);
    expect(report.musterUnmatched.map((m) => m.id)).toEqual(['stolz']);
    expect(report.musterCaseOnly.map((m) => m.id)).toEqual(['helfen']);
  });
  test('Redemittel counts distinct Handlungen, lists the missing, flags an unknown key', () => {
    expect(rowOf('redemittel').total).toEqual({ n: 1, d: 2 });
    expect(report.handlungenMissing.map((h) => h.key)).toEqual(['bestellen']);
    expect(report.handlungenUnknown).toEqual(['unbekannt']);
  });
  test('entries per kind include the empty cells; Kollokation is counted and never divided', () => {
    expect(report.musterEntries.rektion).toEqual({ A1: 0, A2: 2, B1: 1, B2: 0 });
    expect(report.musterEntries.kollokation.A2).toBe(1);
    expect(report.kollokationFrames.A2).toBe(2);
    expect(rowOf('muster-kollokation').total.d).toBeUndefined();
    expect(report.musterEntries.umformung).toEqual({ A1: 0, A2: 1, B1: 1, B2: 0 });
    expect(rowOf('muster-umformung').total).toEqual({ n: 2 });
    expect(rowOf('muster-umformung').label).toContain('no denominator');
    expect(report.musterEntries.deklination).toEqual({ A1: 0, A2: 1, B1: 0, B2: 0 });
    expect(rowOf('muster-deklination').label).toContain('no denominator');
    expect(report.musterEntries.praeposition).toEqual({ A1: 0, A2: 0, B1: 0, B2: 1 });
    expect(rowOf('muster-praeposition').label).toContain('no denominator');
  });
  test('an entry that loses its card moves the figure', () => {
    const without = computeCoverage({ ...input, hasFormenCard: () => false });
    expect(without.rows.find((r) => r.id === 'formen-verben')!.cells.A2.n).toBe(0);
  });
});

describe('the graph', () => {
  const deck = (id: string, extra = '') => `id: ${id}
kind: rektion
title_de: T
title_en: T
title_ru: Т
entries:
  - id: warten-auf
    de: "warten auf + Akk"
    level: A2
    en: wait
    ru: ждать
    frames:
      - { de: "Wir warten ___ Bus.", answer: "auf den", en: e, ru: р }
      - { de: "Ich warte ___ dich.", answer: "auf", en: e, ru: р }
${extra}`;

  test('loads a Muster deck, surfaces a malformed one as a note and lists the deck as an element', () => {
    const root = mkdtempSync(join(tmpdir(), 'muster-graph-'));
    try {
      mkdirSync(join(root, 'content', 'muster'), { recursive: true });
      writeFileSync(join(root, 'content', 'muster', 'good.yaml'), deck('good'));
      writeFileSync(join(root, 'content', 'muster', 'bad.yaml'), 'id: bad\nkind: nonsense\n');
      const graph = contentGraph(root);
      expect([...graph.muster.keys()].sort()).toEqual(['bad', 'good']);
      expect(graph.muster.get('good')!.file).toBe('content/muster/good.yaml');
      expect(graph.notes.some((n) => n.includes('bad.yaml'))).toBe(true);
      const element = graph.elements.find((e) => e.kind === 'muster')!;
      expect(graph.elements.filter((e) => e.kind === 'muster')).toHaveLength(1);
      expect(element).toMatchObject({ id: 'good#muster', level: 'A2', stage: 'keine' });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
