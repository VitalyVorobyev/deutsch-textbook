/**
 * The rule pages (/referenz/passiv, /referenz/wortstellung) hold sentences written for the page, so
 * nothing else would notice one that contradicts the rule printed above it. What can be derived
 * from the rule is derived here: where the marked verb forms stand, that a marked word exists in
 * every example, and that a mistake differs from its correction.
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { RULE_REFERENCE_IDS, ruleReferenceSchema } from '@da/schema';

const load = (id: string) =>
  ruleReferenceSchema.parse(
    YAML.parse(
      readFileSync(join(import.meta.dir, '..', `content/reference-data/${id}.yaml`), 'utf8'),
    ),
  );
const pages = new Map(RULE_REFERENCE_IDS.map((id) => [id, load(id)]));
const plain = (de: string) => de.replaceAll('**', '');
const section = (page: (typeof RULE_REFERENCE_IDS)[number], id: string) => {
  const found = pages.get(page)!.sections.find((s) => s.id === id);
  if (!found) throw new Error(`${page} has no section "${id}"`);
  return found;
};

for (const [id, page] of pages) {
  describe(id, () => {
    test('every example marks the words its rule is about, in pairs', () => {
      const unmarked = page.sections
        .flatMap((s) => [...s.rows, s.mistake])
        .map((row) => row.de)
        .filter((de) => de.split('**').length < 3 || de.split('**').length % 2 === 0);
      expect(unmarked).toEqual([]);
    });

    test('a mistake is not its own correction, and neither is an example of the rule', () => {
      const examples = new Set(page.sections.flatMap((s) => s.rows.map((row) => plain(row.de))));
      for (const { mistake } of page.sections) {
        expect(mistake.wrong).not.toBe(plain(mistake.de));
        expect(examples.has(mistake.wrong)).toBe(false);
      }
    });

    test('every section tag is on the page, and the page has no tag without a section', () => {
      expect([...new Set(page.sections.flatMap((s) => s.focus))].toSorted()).toEqual(
        page.focus.toSorted(),
      );
    });
  });
}

describe('word order the rules fix', () => {
  test('in a subordinate clause the marked verb forms are the last words', () => {
    const clauses = section('wortstellung', 'nebensatz').rows.filter(
      (r) => !r.de.startsWith('Wenn '),
    );
    expect(clauses.length).toBeGreaterThan(3);
    for (const { de } of clauses)
      expect(de).toMatch(/, (?:weil|dass|wann|der) [^*]+\*\*[^*]+\*\*[.?]$/);
  });

  test('a clause in position 1 is followed by the verb at once', () => {
    const first = section('wortstellung', 'nebensatz').rows.filter((r) => r.de.startsWith('Wenn '));
    expect(first).toHaveLength(1);
    expect(first[0]!.de).toMatch(/, \*\*/);
  });

  test('with a modal verb the passive ends in Partizip II + werden, and in a clause the modal follows', () => {
    for (const { de } of section('passiv', 'modalverb').rows) {
      const sub = /, dass /.test(de);
      expect(de).toMatch(sub ? /\S+t werden muss\*\*\.$/ : /\S+(?:t|en) werden\*\*\.$/);
    }
  });

  test('the Perfekt passive has worden, never geworden', () => {
    for (const s of pages.get('passiv')!.sections)
      for (const { de } of s.rows) expect(de).not.toContain('geworden');
  });
});
