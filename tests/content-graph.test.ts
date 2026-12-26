/**
 * The content graph (`packages/content/src/graph.ts`) — one pass over the corpus, replacing eight.
 *
 * The totals are **tripwires on the shipping tree**, not fixtures: `tests/corpus-counts.json` holds
 * what the corpus gave when somebody last ran `bun run counts`, and they exist so that a change to
 * the loader that silently drops a directory (a glob that stops matching, a level dir nobody thought
 * of, a schema rename) fails loudly here rather than showing up as a coverage figure that quietly
 * got better. That failure mode is the repo's history: `i18n-content.test.ts` guards its own glob
 * with `expect(seen).toBeGreaterThan(50)` for exactly this reason, and it caught a silently-empty
 * glob during the workspace split.
 *
 * So when one of these totals is wrong, the question is never "which number do I edit" but "did I
 * add content, or did I break the loader". Adding content: run `bun run counts` in the same commit
 * and read the changes it prints. It refuses to lower a total, because that is what a broken loader
 * looks like; `--allow-drop` is for material that was removed on purpose. A number written in this
 * file states a decision, with its reason beside it, and stays a hand edit.
 */
import { describe, expect, test } from 'bun:test';
import { LEARNING_ACTIVITIES, LEVELS } from '@da/schema';
import { contentGraph } from '@da/content/graph';
import { graphPayload } from '@da/content/payload';
import { problems, topicProfile } from '@da/content/profile';
import { LESSON_STAGES, TOUCHES, type ElementKind, type LessonStage } from '@da/content/elements';
import { formatItemRef, parseItemRef, sameItem } from '@da/content/refs';
import counts from './corpus-counts.json';

const graph = contentGraph();

describe('content graph', () => {
  test('loads every entity in the corpus with no schema notes', () => {
    // A note means a file did not match its schema. `bun run validate` is the gate; this asserts
    // the graph agrees with it, because the graph deliberately does not throw on a bad file.
    expect(graph.notes).toEqual([]);
    expect(graph.topics.size).toBe(counts.topics);
    expect(graph.sets.size).toBe(counts.sets);
    expect(graph.readings.size).toBe(counts.readings);
    expect(graph.vocab.size).toBe(counts.vocab);
    expect(graph.listening.size).toBe(counts.listening);
    expect(graph.documents.size).toBe(counts.documents);
    expect(graph.discovery.size).toBe(counts.discovery);
    expect(graph.wortfelder.size).toBe(counts.wortfelder);
    expect(graph.wortnetze.size).toBe(counts.wortnetze);
    expect(graph.muster.size).toBe(counts.muster);
    expect(graph.units.length).toBe(counts.units);
    expect(graph.outcomes.size).toBe(counts.outcomes);
    // The source-led A2 slices that close the DTZ tail are inventory rows of their own, not
    // aliases on broader existing structures.
    expect(graph.inventory.length).toBe(counts.grammarPoints);
    expect(graph.grammarTracks).toHaveLength(10);
    expect(
      graph.inventory.every((point) =>
        graph.grammarTracks.some((track) => track.id === point.track),
      ),
    ).toBe(true);
  });

  test('no element outranks the topic it belongs to', () => {
    const orphans = graph.elements.filter(
      (e) => e.topic !== undefined && !graph.topics.has(e.topic),
    );
    expect(orphans.map((e) => e.id)).toEqual([]);

    // Level-owned (ADR 0014): the level-wide sets and the recordings and documents only they use,
    // plus what spans a level by nature — Wortnetze, Referenz pages, LiD lessons and the Wortliste
    // decks no topic owns. Any other kind without a topic is material the census lost.
    const levelOwned = graph.elements.filter((e) => e.topic === undefined);
    expect([...new Set(levelOwned.map((e) => e.kind))].sort()).toEqual([
      'checkpoint',
      'dokument',
      'einstufung',
      'hoertext',
      'lid-lektion',
      'muster',
      'pruefungspraxis',
      'referenz',
      'wortnetz',
      'wortschatz',
    ]);

    const rank = (level: string) => LEVELS.indexOf(level as (typeof LEVELS)[number]);

    // The CEFR rule, as it actually holds. Everything on the spine must sit exactly at its
    // topic's level — a set, a reading, an article, a recording or a document one level up is
    // how above-level German reaches a learner who has not met it.
    const owned = graph.elements.filter(
      (e): e is typeof e & { topic: string } => e.topic !== undefined,
    );
    const spine = owned.filter((e) => e.kind !== 'entdecken' && e.kind !== 'wortschatz');
    expect(
      spine.filter((e) => e.level !== graph.topics.get(e.topic)!.data.level).map((e) => e.id),
    ).toEqual([]);

    // Two deliberate exemptions, and they are exemptions in opposite directions.
    // A deck may sit BELOW its topic — "A2 vocabulary recycles, never adopts" (CLAUDE.md), so the
    // A1 modal-verb deck hanging off the A2 modal-verb topic is the rule working, not a defect.
    const decks = owned.filter((e) => e.kind === 'wortschatz');
    expect(
      decks.filter((e) => rank(e.level) > rank(graph.topics.get(e.topic)!.data.level)),
    ).toEqual([]);

    // Entdecken may sit ABOVE: it is outside the spine, carries no mastery and obligates the
    // learner to nothing, so a piece is allowed to enrich a topic a level below it. Seven do
    // today — six B1 pieces on A2 topics and the B2 `freiwillige-feuerwehr` on the B1 emergency
    // call — and one more (`klassiker-lesen`, an A2 piece on the B1 narrative topic) sits below,
    // which is the ordinary direction and needs no exemption.
    const off = owned.filter(
      (e) => e.kind === 'entdecken' && e.level !== graph.topics.get(e.topic)!.data.level,
    );
    expect(
      off.filter((e) => rank(e.level) > rank(graph.topics.get(e.topic)!.data.level)).length,
    ).toBe(7);
    expect(off.length).toBe(8);
  });

  test('element ids are unique and every element kind is a declared one', () => {
    const ids = graph.elements.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);

    const byKind = new Map<ElementKind, number>();
    for (const element of graph.elements)
      byKind.set(element.kind, (byKind.get(element.kind) ?? 0) + 1);
    expect(Object.fromEntries([...byKind].sort())).toEqual(counts.elementKinds);
    expect(graph.elements.length).toBe(counts.elements);
    // Every Hörtext the plan names is published: none is planned any more.
    expect(graph.elements.filter((e) => e.planned).length).toBe(0);
  });

  test('the lesson cycle and activity architecture are explicit', () => {
    const byStage = new Map<LessonStage, number>();
    for (const element of graph.elements)
      byStage.set(element.stage, (byStage.get(element.stage) ?? 0) + 1);
    for (const stage of byStage.keys()) expect(LESSON_STAGES).toContain(stage);

    expect(byStage.get('transfer')).toBe(counts.elementStages.transfer);
    expect(byStage.get('geruest')).toBe(counts.elementStages.geruest);
    expect(byStage.get('nachpruefung')).toBe(counts.elementStages.nachpruefung);

    const teaching = graph.elements.filter((element) => element.activity);
    expect(teaching).toHaveLength(counts.teachingSets);
    expect(
      Object.fromEntries(
        LEARNING_ACTIVITIES.map((activity) => [
          activity,
          teaching.filter((element) => element.activity === activity).length,
        ]),
      ),
    ).toEqual(counts.activities);
    expect(
      [...graph.topics.keys()].filter(
        (topic) =>
          !(graph.elementsByTopic.get(topic) ?? []).some(
            (element) =>
              element.activity === 'application' && element.touches.includes('produktion'),
          ),
      ),
    ).toEqual([]);
  });

  test('every touch a topic delivers is one of the four, and production is reachable everywhere', () => {
    for (const element of graph.elements) {
      for (const touch of element.touches) expect(TOUCHES).toContain(touch);
    }
    // Every topic must have at least one element that asks the learner to produce German.
    const silent = [...graph.topics.keys()].filter(
      (id) => !(graph.elementsByTopic.get(id) ?? []).some((e) => e.touches.includes('produktion')),
    );
    expect(silent).toEqual([]);
  });

  test('the decks that belong to no topic are the Wortliste completion decks', () => {
    // Listing one of these in a topic's `vocab:` would flip its fresh-card gate and bury hundreds
    // of words behind that topic (CLAUDE.md). A stray `vocab:` entry shows up as a drop in
    // `decksWithoutTopic`, which `bun run counts` will not write without `--allow-drop`.
    const unowned = [...graph.vocab.keys()].filter((id) => !graph.deckOwners.has(id));
    expect(unowned.length).toBe(counts.decksWithoutTopic);
    expect(graph.deckOwners.size).toBe(counts.decksWithTopic);
  });

  test('memoisation returns the same object, and can be bypassed', () => {
    expect(contentGraph()).toBe(graph);
    expect(contentGraph(graph.root, { fresh: true })).not.toBe(graph);
  });

  test('the completed A1–B1 profile queue contains no fictional blocker or attention finding', () => {
    const payload = graphPayload(graph);
    expect(payload.diagnostics).toHaveLength(payload.problems.length);
    expect(payload.diagnostics.filter((item) => item.severity === 'blocking')).toHaveLength(0);
    expect(payload.diagnostics.filter((item) => item.severity === 'attention')).toHaveLength(0);
    expect(payload.problems).toHaveLength(0);
  }, 20_000);

  test('reading length is visible as an indicator, never promoted to a defect by arithmetic', () => {
    const profile = topicProfile(graph, 'infinitiv-mit-zu');
    const length = profile?.checks.find((check) => check.id === 'lesetext-umfang');
    expect(length?.ok).toBe(true);
    expect(length?.detail).toMatch(/\d+ Wörter/);
    expect(problems(graph).some((problem) => problem.kind === 'lesetext-umfang')).toBe(false);
  });
});

describe('item references', () => {
  test('both spellings parse to the same item, and the canonical form is the double colon', () => {
    const double = parseItemRef('a2/perfekt-haben-sein::p1');
    const single = parseItemRef('a2/perfekt-haben-sein:p1');
    expect(double).toEqual({ setId: 'a2/perfekt-haben-sein', itemId: 'p1' });
    expect(single).toEqual(double!);
    expect(formatItemRef(single!)).toBe('a2/perfekt-haben-sein::p1');
    expect(sameItem('a2/x:i1', 'a2/x::i1')).toBe(true);
    expect(sameItem('a2/x::i1', 'a2/x::i2')).toBe(false);
  });

  test('rejects what is not a reference', () => {
    // `a::b::c` is in the list because a set id never contains a colon: without that check the
    // last-colon rule happily returns `{setId: "a::b", itemId: "c"}` for a malformed string.
    for (const bad of ['', '   ', 'no-colon', ':leading', 'trailing:', 'a::b::c', 'a:b:c']) {
      expect(parseItemRef(bad)).toBeUndefined();
    }
  });

  test('every arming key in the corpus parses, and resolves to an item that exists', () => {
    const unresolved: string[] = [];
    for (const set of graph.sets.values()) {
      for (const key of set.data.arming ?? []) {
        const ref = parseItemRef(key);
        if (!ref) {
          unresolved.push(`${set.id}: unparseable ${key}`);
          continue;
        }
        const target = graph.sets.get(ref.setId);
        if (!target?.data.items?.some((i) => i.id === ref.itemId))
          unresolved.push(`${set.id}: ${key}`);
      }
    }
    expect(unresolved).toEqual([]);
  });
});
