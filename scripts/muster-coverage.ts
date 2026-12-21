#!/usr/bin/env bun
/**
 * How far the pattern cards reach: Formen (generated from vocabulary), Rektion and Redemittel
 * (authored, measured against the vocabulary and the DTZ Handlungen list), Kollokation and Umformung
 * (counted, no denominator). Report-only; the exit status is always 0. There is no composite
 * score: the rows answer different questions.
 *
 *   bun scripts/muster-coverage.ts [--json]
 *
 * Rules and blind spots are in `packages/content/src/muster-coverage.ts`.
 */
import { buildDeck } from '../src/lib/srs';
import { musterCoverage, type Cell } from '@da/content/muster-coverage';
import type { Level } from '@da/schema';

const report = musterCoverage((entry, deckId) =>
  buildDeck(deckId, [entry]).some((card) => card.dir === 'formen'),
);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

const fmt = (c: Cell) => (c.d === undefined ? String(c.n) : `${c.n}/${c.d}`);
const labelWidth = Math.max(...report.rows.map((r) => r.label.length));
const colWidth = 9;
const head = ['', ...report.levels, 'total'].map((h, i) =>
  i === 0 ? h.padEnd(labelWidth) : h.padStart(colWidth),
);
console.log(head.join(' '));
for (const r of report.rows)
  console.log(
    [
      r.label.padEnd(labelWidth),
      ...report.levels.map((l: Level) => fmt(r.cells[l]).padStart(colWidth)),
      fmt(r.total).padStart(colWidth),
    ].join(' '),
  );

const list = (title: string, lines: string[], count = lines.length) => {
  console.log(`\n${title} (${count})`);
  for (const line of lines) console.log(`  ${line}`);
};
const byLevel = <T extends { level: Level }>(items: T[], text: (t: T) => string) =>
  report.levels.flatMap((l) => {
    const at = items.filter((i) => i.level === l);
    return at.length ? [`${l}: ${at.map(text).join(' · ')}`] : [];
  });

list(
  'Rektion · vocabulary entries with no rektion Muster entry (authoring to-do)',
  byLevel(report.rektionUnmatched, (p) => `${p.de} [${p.prepositions.join('/')}]`),
  report.rektionUnmatched.length,
);
list(
  'Rektion · Muster entries that match no vocabulary entry',
  report.musterUnmatched.map((m) => `${m.level} ${m.id}: ${m.de}`),
);
list(
  'Rektion · Muster entries governing a bare case (outside the denominator)',
  report.musterCaseOnly.map((m) => `${m.level} ${m.id}: ${m.de}`),
);
list(
  'Redemittel · Handlungen no redemittel entry realises',
  report.handlungenMissing.map((h) => `${h.level} ${h.key}: ${h.de}`),
);
if (report.handlungenUnknown.length)
  list('Redemittel · handlung keys the DTZ list does not name', report.handlungenUnknown);
console.log(`\nRedemittel entries naming no Handlung: ${report.redemittelWithoutHandlung}`);
console.log(
  'Kollokation and Umformung have no outside list to divide by: their rows are counts, not coverage.',
);
