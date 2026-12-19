/**
 * Topic shape — how a topic's exercise sets compare with the structure every topic is meant to
 * have. Report-only: nothing here fails a gate. The bands are named constants so they can be
 * tuned against the distributions this module also produces, rather than defended in prose.
 *
 * Pure — no filesystem. A caller hands it each topic's teaching sets (those with an `activity`);
 * pretests and probes are not teaching sets and never reach it.
 */
import type { ExerciseSet, Level, TaskSkill } from '@da/schema';
import { LEVELS } from '@da/schema';
import { applicationIntruders } from './exercise-steps';

/** Every threshold of the standard, in one place. Bounds are inclusive. */
export const SHAPE_BANDS = {
  core: { min: 8, max: 15 },
  maxExtension: 1,
  applicationSets: 1,
  application: { min: 5, max: 12 },
  applicationTranslate: 2,
  applicationWrite: 1,
  maxRemediationSets: 2,
  maxRemediationItems: 18,
  total: { min: 25, max: 45 },
  /** Schreiben is expected from this level upward. */
  schreibenFrom: 'A2' as Level,
} as const;

export const SHAPE_RULES = [
  'core',
  'extension',
  'application-count',
  'application-size',
  'application-written',
  'task-hoeren',
  'task-sprechen',
  'task-schreiben',
  'task-lesen',
  'remediation',
  'total',
] as const;
export type ShapeRule = (typeof SHAPE_RULES)[number];

/** The part of an exercise set the shape measures; a loaded `ExerciseSet` satisfies it. */
export interface ShapeSet {
  activity?: ExerciseSet['activity'];
  skill?: TaskSkill;
  recording?: string;
  stimulus?: string;
  items: { id: string; type: string; stimulus?: string }[];
}

export interface ShapeTopic {
  id: string;
  level: Level;
  /** The topic's teaching sets, non-retired. */
  sets: ShapeSet[];
}

export interface TopicShape {
  id: string;
  level: Level;
  /** Rules this topic deviates from, in `SHAPE_RULES` order; empty when it conforms. */
  deviations: ShapeRule[];
  /** Teaching items: core + extension + application + task + remediation. */
  total: number;
  /** Item count of the application set when there is exactly one, else undefined. */
  applicationItems?: number;
  remediationItems: number[];
  /** Hören tasks built on a reviewed recording (the ladder) versus older listening sets. */
  hoerenOnLadder: number;
  hoerenOlder: number;
}

const inBand = (n: number, band: { min: number; max: number }) => n >= band.min && n <= band.max;
const isTranslate = (type: string) => type === 'translate';
const isWrite = (type: string) => type === 'write';

export function topicShape(topic: ShapeTopic): TopicShape {
  const of = (activity: ExerciseSet['activity']) =>
    topic.sets.filter((set) => set.activity === activity);
  const core = of('core');
  const extension = of('extension');
  const application = of('application');
  const tasks = of('task');
  const remediation = of('remediation');
  const taskOf = (skill: TaskSkill) => tasks.filter((set) => set.skill === skill);
  const hasDocument = topic.sets.some(
    (set) => set.stimulus || set.items.some((item) => item.stimulus),
  );

  const app = application.length === 1 ? application[0]! : undefined;
  const total = topic.sets.reduce((sum, set) => sum + (set.activity ? set.items.length : 0), 0);
  const hoeren = taskOf('hoeren');

  const failing: Record<ShapeRule, boolean> = {
    core: core.length !== 1 || !inBand(core[0]!.items.length, SHAPE_BANDS.core),
    extension: extension.length > SHAPE_BANDS.maxExtension,
    'application-count': application.length !== SHAPE_BANDS.applicationSets,
    'application-size': !app || !inBand(app.items.length, SHAPE_BANDS.application),
    'application-written':
      !app ||
      applicationIntruders({ stimulus: app.stimulus, items: app.items as never }).length > 0 ||
      app.items.filter((item) => isTranslate(item.type)).length <
        SHAPE_BANDS.applicationTranslate ||
      app.items.filter((item) => isWrite(item.type)).length < SHAPE_BANDS.applicationWrite,
    'task-hoeren': hoeren.length === 0,
    'task-sprechen': taskOf('sprechen').length === 0,
    'task-schreiben':
      LEVELS.indexOf(topic.level) >= LEVELS.indexOf(SHAPE_BANDS.schreibenFrom) &&
      taskOf('schreiben').length === 0,
    'task-lesen': hasDocument && taskOf('lesen').length === 0,
    remediation:
      remediation.length > SHAPE_BANDS.maxRemediationSets ||
      remediation.some((set) => set.items.length > SHAPE_BANDS.maxRemediationItems),
    total: !inBand(total, SHAPE_BANDS.total),
  };

  return {
    id: topic.id,
    level: topic.level,
    deviations: SHAPE_RULES.filter((rule) => failing[rule]),
    total,
    applicationItems: app?.items.length,
    remediationItems: remediation.map((set) => set.items.length),
    hoerenOnLadder: hoeren.filter((set) => set.recording).length,
    hoerenOlder: hoeren.filter((set) => !set.recording).length,
  };
}

export interface FiveNumber {
  n: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}

/** Min, quartiles (linear interpolation), median and max; zeros for an empty sample. */
export function fiveNumber(values: readonly number[]): FiveNumber {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return { n: 0, min: 0, q1: 0, median: 0, q3: 0, max: 0 };
  const at = (p: number) => {
    const position = (sorted.length - 1) * p;
    const low = Math.floor(position);
    const high = Math.ceil(position);
    return sorted[low]! + (sorted[high]! - sorted[low]!) * (position - low);
  };
  return {
    n: sorted.length,
    min: sorted[0]!,
    q1: at(0.25),
    median: at(0.5),
    q3: at(0.75),
    max: sorted[sorted.length - 1]!,
  };
}

export interface LevelShape {
  level: Level;
  topics: number;
  /** Per rule, how many topics deviate. */
  deviating: Record<ShapeRule, number>;
  total: FiveNumber;
  application: FiveNumber;
  remediation: FiveNumber;
  hoerenOnLadder: number;
  hoerenOlder: number;
}

export function shapeByLevel(shapes: readonly TopicShape[]): LevelShape[] {
  return LEVELS.flatMap((level) => {
    const own = shapes.filter((shape) => shape.level === level);
    if (own.length === 0) return [];
    return [
      {
        level,
        topics: own.length,
        deviating: Object.fromEntries(
          SHAPE_RULES.map((rule) => [rule, own.filter((s) => s.deviations.includes(rule)).length]),
        ) as Record<ShapeRule, number>,
        total: fiveNumber(own.map((s) => s.total)),
        application: fiveNumber(own.flatMap((s) => s.applicationItems ?? [])),
        remediation: fiveNumber(own.flatMap((s) => s.remediationItems)),
        hoerenOnLadder: own.reduce((sum, s) => sum + s.hoerenOnLadder, 0),
        hoerenOlder: own.reduce((sum, s) => sum + s.hoerenOlder, 0),
      },
    ];
  });
}
