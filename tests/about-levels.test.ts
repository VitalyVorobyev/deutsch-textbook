/**
 * What `/about` claims about an unfinished level. The page is the learner's only account of how far
 * a level is, so B2 is stated as published units against contracted ones, both read from their
 * sources. An `.astro` file has no renderer in this suite: the data is tested here, and the page's
 * source for using it.
 */
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getCurriculum } from '@da/content/curriculum';
import { contractedB2Units } from '@da/content/unit-contract';

const about = readFileSync(join(import.meta.dir, '../src/pages/about.astro'), 'utf8');
const cards = about.match(/<article[\s\S]*?<\/article>/g)!;
const card = cards.find((text) => /<h3[^>]*>\s*B2 —/.test(text));
const { units, nodes } = getCurriculum();
const live = units.filter((unit) => unit.level === 'B2').map((unit) => unit.id);

test('the contract names every published B2 unit, and more than are published', () => {
  const planned = contractedB2Units().map((unit) => unit.id);
  expect(new Set(planned).size).toBe(planned.length);
  expect(live.filter((id) => !planned.includes(id))).toEqual([]);
  // Once this fails the level is no longer „im Aufbau“, and the card's heading has to change.
  expect(live.length).toBeLessThan(planned.length);
});

test('a published B2 unit has every part the page promises', () => {
  for (const { id, elements } of nodes.filter((node) => node.level === 'B2'))
    for (const part of ['pretest', 'reading', 'exercises', 'probes', 'vocab'] as const)
      expect([id, part, (elements[part] ?? []).length > 0]).toEqual([id, part, true]);
});

test('the B2 card is there, says it is unfinished, and types no figure by hand', () => {
  expect(card).toBeDefined();
  for (const words of ['in progress', 'в работе', 'у роботі', 'im Aufbau'])
    expect(card).toContain(words);
  const typed = card!
    .replace(/class="[^"]*"/g, '')
    .replace(/<\/?\w+[^>]*>/g, ' ')
    .replace(/\b[AB][12]\b|checkpointB2|publishedB2|plannedB2|openB2|length > 0/g, '')
    .match(/\d+/g);
  expect(typed).toBeNull();
});

test('every level with a published unit has its card', () => {
  const levels = [...new Set(units.map((unit) => unit.level))];
  expect(cards.map((text) => /<h3[^>]*>\s*(\w\d)/.exec(text)![1])).toEqual(levels);
});
