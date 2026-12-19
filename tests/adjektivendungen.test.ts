/**
 * The three adjective paradigms on /referenz/adjektivendungen, re-derived from the one rule the
 * page teaches: the noun group shows its signal once; if the article word shows it, the adjective
 * is weak (-e in the five nominative/accusative singular cells, -en elsewhere), and if nothing
 * shows it, the adjective takes the definite article's ending — except the masculine and neuter
 * genitive, where the noun's -s carries it and the adjective is -en.
 *
 * A reference table is the place a wrong cell survives longest, so every cell's ending, its
 * `signal` mark and the article word, adjective and noun form inside its phrase are computed here
 * independently of the YAML and compared.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { ADJECTIVE_CASES, ADJECTIVE_GENDERS, adjektivendungenReferenceSchema } from '@da/schema';

type Case = (typeof ADJECTIVE_CASES)[number];
type Gender = (typeof ADJECTIVE_GENDERS)[number];

const data = adjektivendungenReferenceSchema.parse(
  YAML.parse(
    readFileSync(
      join(import.meta.dir, '..', 'content/reference-data/adjektivendungen.yaml'),
      'utf8',
    ),
  ),
);

/** The definite article, whose last letter is the signal. */
const DER: Record<Case, Record<Gender, string>> = {
  Nominativ: { m: 'der', f: 'die', n: 'das', pl: 'die' },
  Akkusativ: { m: 'den', f: 'die', n: 'das', pl: 'die' },
  Dativ: { m: 'dem', f: 'der', n: 'dem', pl: 'den' },
  Genitiv: { m: 'des', f: 'der', n: 'des', pl: 'der' },
};
/** ein in the singular, kein in the plural (ein has none). */
const EIN: Record<Case, Record<Gender, string>> = {
  Nominativ: { m: 'ein', f: 'eine', n: 'ein', pl: 'keine' },
  Akkusativ: { m: 'einen', f: 'eine', n: 'ein', pl: 'keine' },
  Dativ: { m: 'einem', f: 'einer', n: 'einem', pl: 'keinen' },
  Genitiv: { m: 'eines', f: 'einer', n: 'eines', pl: 'keiner' },
};
/** The strong ending is the definite article minus its d-: der → -er, die → -e, das → -es. */
const strong = (c: Case, g: Gender) =>
  `-${DER[c][g].slice(1).replace(/^ie$/, 'e').replace(/^as$/, 'es')}`;

function derive(
  table: string,
  c: Case,
  g: Gender,
): { ending: string; signal: boolean; article?: string } {
  const article = table === 'nach-der' ? DER[c][g] : table === 'nach-ein' ? EIN[c][g] : undefined;
  // Does the article word show the signal? Only if it has an ending: bare "ein" does not.
  const articleShows = article !== undefined && article !== 'ein';
  if (articleShows) {
    const fiveCells = g !== 'pl' && (c === 'Nominativ' || (c === 'Akkusativ' && g !== 'm'));
    return { ending: fiveCells ? '-e' : '-en', signal: false, article };
  }
  if (article === undefined && c === 'Genitiv' && (g === 'm' || g === 'n'))
    return { ending: '-en', signal: false };
  return { ending: strong(c, g), signal: true, article };
}

const NOUN: Record<Gender, { base: string; dativ?: string; genitiv?: string }> = {
  m: { base: 'Wein', genitiv: 'Weins' },
  f: { base: 'Suppe' },
  n: { base: 'Brot', genitiv: 'Brotes' },
  pl: { base: 'Äpfel', dativ: 'Äpfeln' },
};

describe('adjective endings reference', () => {
  test('the strong endings are the definite article’s', () => {
    expect(
      ADJECTIVE_CASES.map((c) => ADJECTIVE_GENDERS.map((g) => strong(c, g)).join(' ')),
    ).toEqual(['-er -e -es -e', '-en -e -es -e', '-em -er -em -en', '-es -er -es -er']);
  });

  for (const paradigm of data.paradigms) {
    test(`every cell of "${paradigm.id}" follows the signal rule`, () => {
      for (const row of paradigm.rows) {
        for (const g of ADJECTIVE_GENDERS) {
          const cell = row.cells[g];
          const expected = derive(paradigm.id, row.case, g);
          const where = `${paradigm.id} ${row.case} ${g}`;
          expect({ where, ending: cell.ending, signal: cell.signal }).toEqual({
            where,
            ending: expected.ending,
            signal: expected.signal,
          });
          const noun =
            row.case === 'Dativ'
              ? (NOUN[g].dativ ?? NOUN[g].base)
              : row.case === 'Genitiv'
                ? (NOUN[g].genitiv ?? NOUN[g].base)
                : NOUN[g].base;
          const words = [
            expected.article,
            `${paradigm.adjective}${expected.ending.slice(1)}`,
            noun,
          ].filter(Boolean);
          expect({ where, phrase: cell.phrase }).toEqual({ where, phrase: words.join(' ') });
        }
      }
    });
  }

  test('the triple shows one noun in the three article situations', () => {
    const [der, ein, none] = data.decision.triple;
    expect([der!.de, ein!.de, none!.de]).toEqual([
      data.paradigms[0]!.rows[0]!.cells.m.phrase,
      data.paradigms[1]!.rows[0]!.cells.m.phrase,
      data.paradigms[2]!.rows[0]!.cells.m.phrase,
    ]);
    expect(data.decision.triple.map((t) => t.carrier)).toEqual(['artikel', 'adjektiv', 'adjektiv']);
  });
});
