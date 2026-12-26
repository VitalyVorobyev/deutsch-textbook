/**
 * What `/about` claims about B2. The page is the learner's only account of how far a level is, so
 * "all units published" is held against the units the contract names. An `.astro` file has no renderer
 * in this suite: the data is tested here, and the page's source for using it.
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getCurriculum } from '@da/content/curriculum';
import { b2UnitsBeyondContract, contractedB2Units } from '@da/content/unit-contract';

const about = readFileSync(join(import.meta.dir, '../src/pages/about.astro'), 'utf8');
const cards = about.match(/<article[\s\S]*?<\/article>/g)!;
const card = cards.find((text) => /<h3[^>]*>\s*B2 —/.test(text));
const { units, nodes } = getCurriculum();
const live = units.filter((unit) => unit.level === 'B2').map((unit) => unit.id);

test('every B2 unit the contract document names is published, and no other', () => {
  const planned = [...contractedB2Units(), ...b2UnitsBeyondContract()].map((unit) => unit.id);
  expect(new Set(planned).size).toBe(planned.length);
  expect([...live].sort()).toEqual([...planned].sort());
});

test('a published B2 unit has every part the page promises', () => {
  for (const { id, elements } of nodes.filter((node) => node.level === 'B2'))
    for (const part of ['pretest', 'reading', 'exercises', 'probes', 'vocab'] as const)
      expect([id, part, (elements[part] ?? []).length > 0]).toEqual([id, part, true]);
});

test('the B2 card is there, says all units are published, and types no figure by hand', () => {
  expect(card).toBeDefined();
  for (const words of [
    'all units published',
    'все уроки опубликованы',
    'усі уроки опубліковано',
    'alle Einheiten veröffentlicht',
  ])
    expect(card).toContain(words);
  const typed = card!
    .replace(/class="[^"]*"/g, '')
    .replace(/<\/?\w+[^>]*>/g, ' ')
    .replace(/\b[AB][12]\b|checkpointB2|publishedB2/g, '')
    .match(/\d+/g);
  expect(typed).toBeNull();
});

test('every level with a published unit has its card', () => {
  const levels = [...new Set(units.map((unit) => unit.level))];
  expect(cards.map((text) => /<h3[^>]*>\s*(\w\d)/.exec(text)![1])).toEqual(levels);
});
