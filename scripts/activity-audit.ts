/**
 * Reproducible inventory for ADR 0002.
 *
 * This reports architecture and review queues; it never turns activity counts into a quality
 * score. Use `--json` when another tool needs the data, and `--shape` for the topic-shape section
 * alone (it is also the last section of the full report).
 */
import { LEARNING_ACTIVITIES, type LearningActivity } from '@da/schema';
import { contentGraph } from '@da/content/graph';
import { CORE_ITEMS } from '@da/content/profile';
import type { LearningMedium } from '@da/content/elements';
import {
  SHAPE_BANDS,
  SHAPE_RULES,
  shapeByLevel,
  topicShape,
  type FiveNumber,
  type ShapeSet,
} from '@da/content/topic-shape';

const graph = contentGraph();
const teaching = graph.elements.filter((element) => element.activity);
const media: LearningMedium[] = ['mixed', 'listening', 'document'];
const count = (predicate: (element: (typeof teaching)[number]) => boolean) =>
  teaching.filter(predicate).length;

const shapes = [...graph.topics.values()].map((topic) => {
  const sets: ShapeSet[] = (graph.elementsByTopic.get(topic.id) ?? [])
    .filter((element) => element.activity)
    .flatMap((element) => {
      const set = graph.sets.get(element.id.split('#')[0]!)?.data;
      return set && !set.retired ? [set] : [];
    });
  return topicShape({ id: topic.id, level: topic.data.level, sets });
});

const printShape = () => {
  const levels = shapeByLevel(shapes);
  const range = (f: FiveNumber) =>
    f.n === 0
      ? 'n=0'
      : `n=${f.n}  min ${f.min}  q1 ${f.q1}  median ${f.median}  q3 ${f.q3}  max ${f.max}`;
  console.log('\nThemenform (Bänder: SHAPE_BANDS in packages/content/src/topic-shape.ts)');
  console.log(`  Bänder ${JSON.stringify(SHAPE_BANDS)}`);
  console.log('\n  Regel konform / Themen');
  for (const level of levels)
    console.log(
      `  ${level.level} (${level.topics} Themen)\n` +
        SHAPE_RULES.map(
          (rule) =>
            `    ${rule.padEnd(20)} ${level.topics - level.deviating[rule]}/${level.topics}`,
        ).join('\n') +
        `\n    Hören-Aufgaben: ${level.hoerenOnLadder} auf der Aufnahme-Leiter, ${level.hoerenOlder} ältere`,
    );
  console.log('\n  Verteilungen');
  for (const level of levels) {
    console.log(`  ${level.level}`);
    console.log(`    Aufgaben je Thema    ${range(level.total)}`);
    console.log(`    Anwendungs-Set       ${range(level.application)}`);
    console.log(`    Wiederholen-Sets     ${range(level.remediation)}`);
  }
  const deviating = shapes.filter((shape) => shape.deviations.length > 0);
  console.log(`\n  Themen mit Abweichung (${deviating.length} von ${shapes.length})`);
  for (const shape of deviating)
    console.log(
      `  ${shape.level} ${shape.id}: ${shape.total} Aufgaben · ${shape.deviations.join(', ')}`,
    );
};

if (process.argv.includes('--shape')) {
  printShape();
  process.exit(0);
}

const topics = [...graph.topics.values()].map((topic) => {
  const elements = (graph.elementsByTopic.get(topic.id) ?? []).filter(
    (element) => element.activity,
  );
  const core = elements.find((element) => element.activity === 'core');
  return {
    id: topic.id,
    level: topic.data.level,
    title: topic.data.title_de,
    sets: elements.length,
    items: elements.reduce((sum, element) => sum + element.depth.items, 0),
    activities: Object.fromEntries(
      LEARNING_ACTIVITIES.map((activity) => [
        activity,
        elements.filter((element) => element.activity === activity).length,
      ]),
    ) as Record<LearningActivity, number>,
    coreItems: core?.depth.items ?? 0,
    productiveApplication: elements.some(
      (element) => element.activity === 'application' && element.touches.includes('produktion'),
    ),
  };
});

const report = {
  sets: teaching.length,
  byActivity: Object.fromEntries(
    LEARNING_ACTIVITIES.map((activity) => [
      activity,
      count((element) => element.activity === activity),
    ]),
  ),
  byMedium: Object.fromEntries(
    media.map((medium) => [medium, count((element) => element.medium === medium)]),
  ),
  review: {
    coreOutsideBand: topics.filter(
      (topic) => topic.coreItems < CORE_ITEMS.min || topic.coreItems > CORE_ITEMS.max,
    ),
    withoutProductiveApplication: topics.filter((topic) => !topic.productiveApplication),
    denseTopics: topics.filter((topic) => topic.sets >= 5),
  },
  topics,
};

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
  process.exit(0);
}

console.log('Lernaktivitäten');
console.log(`  ${report.sets} Sets · ${topics.length} Themen`);
console.log(
  `  ${LEARNING_ACTIVITIES.map((activity) => `${activity} ${report.byActivity[activity]}`).join(' · ')}`,
);
console.log(`  ${media.map((medium) => `${medium} ${report.byMedium[medium]}`).join(' · ')}`);

const section = (
  title: string,
  rows: typeof topics,
  detail: (topic: (typeof topics)[number]) => string,
) => {
  console.log(`\n${title} (${rows.length})`);
  for (const topic of rows) console.log(`  ${topic.level} ${topic.id}: ${detail(topic)}`);
};

section(
  `Grundübung außerhalb ${CORE_ITEMS.min}–${CORE_ITEMS.max}`,
  report.review.coreOutsideBand,
  (topic) => `${topic.coreItems} Aufgaben`,
);
section(
  'Ohne produktive Anwendung',
  report.review.withoutProductiveApplication,
  () => 'kein produktiver Abruf im neuen Kontext',
);
section(
  'Dichte Themen (redaktionell prüfen, kein Fehler)',
  report.review.denseTopics,
  (topic) =>
    `${topic.sets} Sets · ${topic.items} Aufgaben · ` +
    LEARNING_ACTIVITIES.map((activity) => `${activity} ${topic.activities[activity]}`).join(', '),
);

printShape();
