/**
 * How much material the corpus holds, written to `tests/corpus-counts.json`.
 *
 *   bun run counts                 # recount and write; prints every change old → new
 *   bun run counts --allow-drop    # the same, when material was removed or moved on purpose
 *   bun run counts --check         # write nothing, exit 1 when the file is not what the corpus gives
 *
 * The totals are tripwires, not statistics. A loader that silently drops a directory (a glob that
 * stops matching, a level nobody thought of, a renamed schema field) leaves every other check
 * green, and only a total that went down shows it. So this command never lowers one by itself: it
 * names the drop, writes nothing and exits 1. Pass `--allow-drop` only after you have found the
 * change that removed the material.
 *
 * A total belongs here only if adding material changes it. A number that states a rule or a
 * decision stays in its test, beside the reason for it.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import YAML from 'yaml';
import { LEARNING_ACTIVITIES } from '@da/schema';
import { contentGraph } from '@da/content/graph';
import { languageCoverage } from '@da/content/preview';
import { inventory } from './listening-inventory';

/** With `/` on every system: `ship` compares it with the paths git prints. */
export const COUNTS_FILE = 'tests/corpus-counts.json';

export type Counts = { [name: string]: number | Record<string, number> };

/** Occurrences of each value, in alphabetical order, so that the file does not depend on walk order. */
function tally(values: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const value of values.toSorted()) counts[value] = (counts[value] ?? 0) + 1;
  return counts;
}

/**
 * The recordings the engine can convert back into scenes, by the rule of
 * `published_dialogue_ids` in `apps/tonwerk/engine/src/listening_studio/scene/convert.py`: a
 * version 1 manifest, or none.
 */
function convertibleDialogues(root: string, artifactFiles: string[]): number {
  return artifactFiles.filter((file) => {
    const { provenance } = YAML.parse(readFileSync(join(root, file), 'utf8')) as {
      provenance?: string;
    };
    if (!provenance) return true;
    const manifest = JSON.parse(readFileSync(join(root, provenance), 'utf8')) as {
      version?: number;
    };
    return (manifest.version ?? 1) === 1;
  }).length;
}

export function corpusCounts(root: string): Counts {
  const graph = contentGraph(root);
  const teaching = graph.elements.filter((element) => element.activity);
  const stages = tally(graph.elements.map((element) => element.stage));
  const exams = inventory(root).filter((row) => row.collection?.startsWith('pruefung-'));
  const decks = [...graph.vocab.keys()];
  return {
    topics: graph.topics.size,
    a2SpineTopics: graph.spineOrder.filter((id) => graph.topics.get(id)?.data.level === 'A2')
      .length,
    units: graph.units.length,
    outcomes: graph.outcomes.size,
    grammarPoints: graph.inventory.length,
    sets: graph.sets.size,
    readings: graph.readings.size,
    vocab: graph.vocab.size,
    decksWithTopic: graph.deckOwners.size,
    decksWithoutTopic: decks.filter((id) => !graph.deckOwners.has(id)).length,
    listening: graph.listening.size,
    convertibleDialogues: convertibleDialogues(
      root,
      [...graph.listening.values()].map((artifact) => artifact.file),
    ),
    examRecordings: exams.length,
    a2ExamRecordingsPublished: exams.filter(
      (row) => row.collection!.startsWith('pruefung-a2-') && row.status === 'published',
    ).length,
    documents: graph.documents.size,
    discovery: graph.discovery.size,
    wortfelder: graph.wortfelder.size,
    wortnetze: graph.wortnetze.size,
    muster: graph.muster.size,
    germanArticles: [...graph.topics.values()].filter((topic) =>
      languageCoverage(
        topic.id,
        topic.article,
        readFileSync(join(root, topic.article), 'utf8'),
      ).languages.some((entry) => entry.language === 'de' && entry.status === 'complete'),
    ).length,
    elements: graph.elements.length,
    elementKinds: tally(graph.elements.map((element) => element.kind)),
    elementStages: {
      geruest: stages.geruest ?? 0,
      nachpruefung: stages.nachpruefung ?? 0,
      transfer: stages.transfer ?? 0,
    },
    teachingSets: teaching.length,
    activities: Object.fromEntries(
      LEARNING_ACTIVITIES.map((activity) => [
        activity,
        teaching.filter((element) => element.activity === activity).length,
      ]),
    ),
  };
}

export interface CountChange {
  name: string;
  from: number;
  to: number;
}

const flat = (counts: Counts): Map<string, number> =>
  new Map(
    Object.entries(counts).flatMap(([name, value]) =>
      typeof value === 'number'
        ? [[name, value] as const]
        : Object.entries(value).map(([key, n]) => [`${name}.${key}`, n] as const),
    ),
  );

/** Every total that differs. One that is missing on either side counts as 0, so a kind that
    disappears from the corpus is a drop like any other. */
export function compareCounts(before: Counts, after: Counts): CountChange[] {
  const [old, now] = [flat(before), flat(after)];
  return [...new Set([...old.keys(), ...now.keys()])]
    .map((name) => ({ name, from: old.get(name) ?? 0, to: now.get(name) ?? 0 }))
    .filter((change) => change.from !== change.to);
}

export interface CountsOutcome {
  lines: string[];
  write: boolean;
  exitCode: 0 | 1;
}

/** What to print, whether to write, and the exit code. */
export function decideCounts(
  changes: readonly CountChange[],
  { check = false, allowDrop = false }: { check?: boolean; allowDrop?: boolean } = {},
): CountsOutcome {
  const lines = changes.map(({ name, from, to }) => `${name}: ${from} → ${to}`);
  if (!changes.length) return { lines: ['No total changed.'], write: false, exitCode: 0 };
  if (check) {
    lines.push(`${COUNTS_FILE} is not what the corpus gives. Run \`bun run counts\`.`);
    return { lines, write: false, exitCode: 1 };
  }
  const drops = changes.filter(({ from, to }) => to < from).map(({ name }) => name);
  if (drops.length && !allowDrop) {
    lines.push(
      `Nothing written: ${drops.join(', ')} went down. Either material was removed, or the loader ` +
        'no longer sees it. Find out which, then pass --allow-drop.',
    );
    return { lines, write: false, exitCode: 1 };
  }
  return { lines, write: true, exitCode: 0 };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const unknown = args.filter((arg) => arg !== '--check' && arg !== '--allow-drop');
  if (unknown.length) {
    console.error(`Unknown argument: ${unknown.join(' ')}`);
    process.exit(2);
  }
  const root = join(import.meta.dir, '..');
  const file = join(root, COUNTS_FILE);
  const counted = corpusCounts(root);
  const outcome = decideCounts(
    compareCounts(JSON.parse(readFileSync(file, 'utf8')) as Counts, counted),
    { check: args.includes('--check'), allowDrop: args.includes('--allow-drop') },
  );
  console.log(outcome.lines.join('\n'));
  if (outcome.write) {
    writeFileSync(file, `${JSON.stringify(counted, null, 2)}\n`);
    console.log(`Wrote ${relative(process.cwd(), file)}. Read each change before you commit it.`);
  }
  process.exitCode = outcome.exitCode;
}
