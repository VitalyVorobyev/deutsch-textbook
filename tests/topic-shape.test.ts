/**
 * Topic shape: the standard's rules measured on explicit fixtures. Every set states the fields its
 * assertion depends on; no live corpus counts are read.
 */
import { describe, expect, test } from 'bun:test';
import {
  fiveNumber,
  shapeByLevel,
  topicShape,
  type ShapeSet,
  type ShapeTopic,
} from '@da/content/topic-shape';

const items = (type: string, n: number, extra: { stimulus?: string } = {}) =>
  Array.from({ length: n }, (_, i) => ({ id: `${type}-${i}`, type, ...extra }));

const core = (n = 10): ShapeSet => ({ activity: 'core', items: items('cloze', n) });
const application = (
  mix: { translate: number; write: number; cloze: number } = { translate: 3, write: 1, cloze: 2 },
): ShapeSet => ({
  activity: 'application',
  items: [
    ...items('translate', mix.translate),
    ...items('write', mix.write),
    ...items('cloze', mix.cloze),
  ],
});
const task = (skill: ShapeSet['skill'], n = 3, recording?: string): ShapeSet => ({
  activity: 'task',
  skill,
  recording,
  items: items('write', n),
});

/** A conforming A2 topic: 10 + 6 + 3×3 tasks + 0 = 25 items. */
const conforming = (): ShapeTopic => ({
  id: 'a2/fixture',
  level: 'A2',
  sets: [core(), application(), task('hoeren', 3, 'scene'), task('sprechen'), task('schreiben')],
});

describe('topicShape', () => {
  test('a conforming topic has no deviation', () => {
    expect(topicShape(conforming()).deviations).toEqual([]);
  });

  test('core: out of band, missing or doubled', () => {
    const topic = conforming();
    topic.sets[0] = core(16);
    expect(topicShape(topic).deviations).toContain('core');
    topic.sets[0] = core(7);
    expect(topicShape(topic).deviations).toContain('core');
    topic.sets = topic.sets.slice(1);
    expect(topicShape(topic).deviations).toContain('core');
    topic.sets.push(core(), core());
    expect(topicShape(topic).deviations).toContain('core');
  });

  test('extension: at most one', () => {
    const topic = conforming();
    topic.sets.push({ activity: 'extension', items: items('cloze', 2) });
    expect(topicShape(topic).deviations).not.toContain('extension');
    topic.sets.push({ activity: 'extension', items: items('cloze', 2) });
    expect(topicShape(topic).deviations).toContain('extension');
  });

  test('application: count and size', () => {
    const topic = conforming();
    topic.sets.push(application());
    const shape = topicShape(topic);
    expect(shape.deviations).toContain('application-count');
    expect(shape.deviations).toContain('application-size');
    expect(shape.deviations).toContain('application-written');
    topic.sets[1] = application({ translate: 4, write: 2, cloze: 7 });
    topic.sets.pop();
    expect(topicShape(topic).deviations).toContain('application-size');
  });

  test('application-written: intruders, too few translate, no write', () => {
    const base = (set: ShapeSet) => ({ ...conforming(), sets: [core(), set] });
    const listening = application();
    listening.items.push({ id: 'l', type: 'listen' });
    expect(topicShape(base(listening)).deviations).toContain('application-written');
    const documented = application();
    documented.stimulus = 'doc';
    expect(topicShape(base(documented)).deviations).toContain('application-written');
    expect(
      topicShape(base(application({ translate: 1, write: 1, cloze: 3 }))).deviations,
    ).toContain('application-written');
    expect(
      topicShape(base(application({ translate: 3, write: 0, cloze: 3 }))).deviations,
    ).toContain('application-written');
    expect(topicShape(base(application())).deviations).not.toContain('application-written');
  });

  test('tasks: Schreiben is expected from A2, Lesen only with a document', () => {
    const a1 = conforming();
    a1.level = 'A1';
    a1.sets = a1.sets.filter((set) => set.skill !== 'schreiben');
    expect(topicShape(a1).deviations).not.toContain('task-schreiben');
    const a2 = { ...a1, level: 'A2' as const };
    expect(topicShape(a2).deviations).toContain('task-schreiben');
    expect(topicShape(a2).deviations).not.toContain('task-lesen');
    a2.sets.push({ activity: 'extension', stimulus: 'doc', items: items('cloze', 1) });
    expect(topicShape(a2).deviations).toContain('task-lesen');
    a2.sets.push({ activity: 'task', skill: 'lesen', stimulus: 'doc', items: items('mc', 1) });
    expect(topicShape(a2).deviations).not.toContain('task-lesen');
  });

  test('hören: recording ladder versus older sets, and a missing task', () => {
    const topic = conforming();
    topic.sets.push(task('hoeren', 2));
    const shape = topicShape(topic);
    expect([shape.hoerenOnLadder, shape.hoerenOlder]).toEqual([1, 1]);
    topic.sets = topic.sets.filter((set) => set.skill !== 'hoeren');
    expect(topicShape(topic).deviations).toContain('task-hoeren');
    topic.sets = topic.sets.filter((set) => set.skill !== 'sprechen');
    expect(topicShape(topic).deviations).toContain('task-sprechen');
  });

  test('remediation: set count and size', () => {
    const topic = conforming();
    topic.sets.push({ activity: 'remediation', items: items('cloze', 12) });
    expect(topicShape(topic).deviations).not.toContain('remediation');
    topic.sets.push({ activity: 'remediation', items: items('cloze', 19) });
    expect(topicShape(topic).deviations).toContain('remediation');
    topic.sets.pop();
    topic.sets.push({ activity: 'remediation', items: items('cloze', 1) });
    topic.sets.push({ activity: 'remediation', items: items('cloze', 1) });
    expect(topicShape(topic).deviations).toContain('remediation');
  });

  test('total counts teaching sets only and holds the band', () => {
    const topic = conforming();
    expect(topicShape(topic).total).toBe(25);
    topic.sets.push({ items: items('mc', 30) });
    expect(topicShape(topic).total).toBe(25);
    topic.sets.push({ activity: 'remediation', items: items('cloze', 21) });
    expect(topicShape(topic).total).toBe(46);
    expect(topicShape(topic).deviations).toContain('total');
    topic.sets.pop();
    topic.sets[0] = core(8);
    topic.sets[1] = application({ translate: 2, write: 1, cloze: 2 });
    expect(topicShape(topic).total).toBe(8 + 5 + 9);
    expect(topicShape(topic).deviations).toContain('total');
  });
});

describe('distributions', () => {
  test('fiveNumber interpolates quartiles', () => {
    expect(fiveNumber([1, 2, 3, 4, 5])).toEqual({ n: 5, min: 1, q1: 2, median: 3, q3: 4, max: 5 });
    expect(fiveNumber([10, 20])).toEqual({
      n: 2,
      min: 10,
      q1: 12.5,
      median: 15,
      q3: 17.5,
      max: 20,
    });
    expect(fiveNumber([]).n).toBe(0);
  });

  test('shapeByLevel counts deviations per rule and pools set sizes', () => {
    const a2 = conforming();
    const a1: ShapeTopic = { id: 'a1/fixture', level: 'A1', sets: [core(8)] };
    const levels = shapeByLevel([topicShape(a1), topicShape(a2)]);
    expect(levels.map((l) => l.level)).toEqual(['A1', 'A2']);
    const [first, second] = levels;
    expect(first!.deviating['application-count']).toBe(1);
    expect(first!.deviating.core).toBe(0);
    expect(second!.deviating.core).toBe(0);
    expect(second!.application.median).toBe(6);
    expect(second!.hoerenOnLadder).toBe(1);
    expect(first!.remediation.n).toBe(0);
  });
});
