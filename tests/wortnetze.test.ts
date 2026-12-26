import { describe, expect, test } from 'bun:test';
import { wortnetzSchema, type Wortnetz } from '@da/schema';
import { relationLabelKey, wortnetzContexts } from '../src/lib/srs';
import { wortnetzCardRefProblems } from '../src/lib/wortnetze';

function text() {
  return { en: 'English', ru: 'Русский', uk: 'Українська' };
}

function example() {
  return {
    de: 'Ich benutze das.',
    en: 'I use it.',
    ru: 'Я это использую.',
    uk: 'Я це використовую.',
  };
}

type MutableTestNetwork = {
  members: Array<{ id: string; gloss?: { uk?: string } }>;
  relations: Array<{ to: string; basis: string }>;
};

function network(over: Record<string, unknown> = {}): unknown {
  return {
    id: 'test-netz',
    kind: 'meaning-contrast',
    level: 'A2',
    title_de: 'Testnetz',
    title: text(),
    introduction: text(),
    members: [
      {
        kind: 'card',
        id: 'benutzen',
        status: 'productive',
        ref: { deck: 'handlungen', de: 'benutzen' },
        usage: text(),
        collocations: ['etwas benutzen'],
        example: example(),
      },
      {
        kind: 'receptive',
        id: 'verwenden',
        status: 'receptive',
        de: 'verwenden',
        gloss: text(),
        usage: text(),
        collocations: [],
        example: { ...example(), de: 'Ich verwende das.' },
      },
    ],
    relations: [
      {
        from: 'benutzen',
        to: 'verwenden',
        type: 'meaning-contrast',
        basis: 'current-meaning',
        explanation: text(),
      },
    ],
    ...over,
  };
}

describe('wortnetz schema', () => {
  test('accepts a mixed card and receptive network', () => {
    expect(wortnetzSchema.parse(network()).id).toBe('test-netz');
  });

  test('rejects duplicate member ids and unresolved relation targets', () => {
    const value = network() as MutableTestNetwork;
    value.members[1].id = 'benutzen';
    value.relations[0].to = 'missing';
    const result = wortnetzSchema.safeParse(value);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toContain(
        'duplicate member id "benutzen"',
      );
      expect(result.error.issues.map((issue) => issue.message)).toContain(
        'unknown member "missing"',
      );
    }
  });

  test('accepts a network of one prefix', () => {
    expect(wortnetzSchema.parse(network({ kind: 'prefix' })).kind).toBe('prefix');
  });

  test('rejects a missing Ukrainian half', () => {
    const value = network() as MutableTestNetwork;
    delete value.members[1]!.gloss!.uk;
    expect(wortnetzSchema.safeParse(value).success).toBe(false);
  });

  test('requires a source note for historical claims', () => {
    const value = network() as MutableTestNetwork;
    value.relations[0].basis = 'historical';
    const result = wortnetzSchema.safeParse(value);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toContain(
        'historical relations require an authoring source note',
      );
    }
  });
});

describe('wortnetz catalog integration', () => {
  const parsed = wortnetzSchema.parse(network()) as Wortnetz;

  test('reports unknown decks and headwords', () => {
    expect(wortnetzCardRefProblems(parsed, new Map())).toEqual([
      'card member "benutzen" references unknown deck "handlungen"',
    ]);
    expect(wortnetzCardRefProblems(parsed, new Map([['handlungen', new Set(['machen'])]]))).toEqual(
      ['card member "benutzen" references missing headword "benutzen" in deck "handlungen"'],
    );
  });

  test('adds context only to existing card refs', () => {
    const contexts = wortnetzContexts([parsed]);
    expect(Object.keys(contexts)).toEqual(['handlungen::benutzen']);
    expect(contexts['handlungen::benutzen']).toEqual([
      expect.objectContaining({ type: 'meaning-contrast', de: 'verwenden' }),
    ]);
  });

  describe('a family relation explains the derived word, so its card shows it too', () => {
    const card = (id: string, de = id) => ({
      kind: 'card',
      id,
      status: 'productive',
      ref: { deck: 'verben', de },
      usage: text(),
      collocations: [],
      example: { ...example(), de: `Beispiel ${de}.` },
    });
    const relation = (from: string, to: string, type: string, basis = 'current-meaning') => ({
      from,
      to,
      type,
      basis,
      explanation: { ...text(), en: `${from} > ${to}` },
    });
    const family = (relations: unknown[]) =>
      wortnetzSchema.parse(
        network({
          kind: 'family',
          members: [card('nehmen'), card('abnehmen'), card('zunehmen')],
          relations,
        }),
      ) as Wortnetz;

    test('both ends carry a family relation, each naming the other word', () => {
      const contexts = wortnetzContexts([family([relation('nehmen', 'abnehmen', 'family')])]);
      expect(contexts['verben::nehmen']?.map((c) => c.de)).toEqual(['abnehmen']);
      expect(contexts['verben::abnehmen']).toEqual([
        expect.objectContaining({
          type: 'family',
          de: 'nehmen',
          en: 'nehmen > abnehmen',
          exampleDe: 'Beispiel nehmen.',
        }),
      ]);
    });

    test('the relation that explains the card comes before the ones it only starts', () => {
      const contexts = wortnetzContexts([
        family([
          relation('abnehmen', 'zunehmen', 'meaning-contrast'),
          relation('nehmen', 'abnehmen', 'formation'),
        ]),
      ]);
      expect(contexts['verben::abnehmen']?.map((c) => c.de)).toEqual(['nehmen', 'zunehmen']);
    });

    test('a meaning contrast stays on the card it starts from', () => {
      const contexts = wortnetzContexts([
        family([relation('abnehmen', 'zunehmen', 'meaning-contrast')]),
      ]);
      expect(Object.keys(contexts)).toEqual(['verben::abnehmen']);
    });

    test('the label says how far the parts explain the word', () => {
      expect(relationLabelKey('formation')).toBe('relation.formation');
      expect(relationLabelKey('formation', 'mnemonic')).toBe('relation.mnemonic');
      expect(relationLabelKey('family')).toBe('relation.family');
    });
  });
});
