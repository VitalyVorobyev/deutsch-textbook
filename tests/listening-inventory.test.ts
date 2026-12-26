import { describe, expect, test } from 'bun:test';
import { listeningCollectionArtifactSchema } from '@da/schema';
import { deriveStatus, inventory } from '../scripts/listening-inventory';
import counts from './corpus-counts.json';

describe('listening production inventory', () => {
  // The count moves with the spine: run `bun run counts` in the commit that ships the unit. A
  // unit's artifact may be planned rather than recorded: the plan entry is what `validate`
  // requires of a live unit, and the recording follows through Tonwerk. A unit that owns no
  // listening outcome plans a `purpose: model-input` artifact, which carries the genre's spoken
  // form and claims no listening evidence — the honest shape when the unit never asked for any.
  test('covers every live Atlas unit exactly once', () => {
    const rows = inventory(import.meta.dir + '/..').filter((row) => row.unit);
    expect(rows).toHaveLength(counts.units);
    expect(new Set(rows.map((row) => row.unit)).size).toBe(counts.units);
    expect(rows.filter((row) => row.wave === 1)).toHaveLength(12);
  });

  // One recording per script: twelve for each A2 set, because Teil 2 and Teil 4 ask five questions
  // about one conversation, and eight for the B1 and the B2 set, whose longer Teile are one recording each.
  test('plans the exam sets as collections, apart from the units', () => {
    const collected = inventory(import.meta.dir + '/..').filter((row) => row.collection);
    expect(collected.every((row) => row.unit === null)).toBe(true);
    const rows = collected.filter((row) => row.collection!.startsWith('pruefung-'));
    expect(rows).toHaveLength(counts.examRecordings);
    for (const [collection, recordings] of Object.entries(
      Object.groupBy(rows, (row) => row.collection!),
    ))
      expect(recordings, collection).toHaveLength(collection.startsWith('pruefung-a2-') ? 12 : 8);
  });

  test('only an exam recording asks more than six questions, and at most eight', () => {
    const accepts = (questions: number, purpose: string): boolean =>
      listeningCollectionArtifactSchema.safeParse({
        id: 'ls-pruefung-b1-9-hoeren-01',
        serves: ['teil4-meinung'],
        wave: 2,
        purpose,
        scenario: 'Eine Diskussion im Radio',
        outcomes: ['diskussion-folgen'],
        duration_seconds: { min: 60, max: 90 },
        speakers: { min: 1, max: 3 },
        register: 'neutral',
        item_types: ['audio-comprehension'],
        questions,
        context_sound: null,
      }).success;
    expect(accepts(6, 'listening-outcome')).toBe(true);
    expect(accepts(7, 'listening-outcome')).toBe(false);
    expect(accepts(8, 'exam-practice')).toBe(true);
    expect(accepts(9, 'exam-practice')).toBe(false);
  });

  test('derives editorial state without a second mutable status field', () => {
    expect(deriveStatus({ brief: false, artifact: false, audio: false })).toBe('planned');
    expect(deriveStatus({ brief: true, artifact: false, audio: false })).toBe('drafted');
    expect(
      deriveStatus({
        brief: true,
        manifest: { qa: { passed: false } },
        artifact: false,
        audio: false,
      }),
    ).toBe('qa_failed');
    expect(
      deriveStatus({
        brief: true,
        manifest: { qa: { passed: true } },
        artifact: false,
        audio: false,
      }),
    ).toBe('awaiting_approval');
    expect(
      deriveStatus({
        brief: true,
        manifest: { approval: { status: 'complete' } },
        artifact: false,
        audio: false,
      }),
    ).toBe('approved');
    expect(
      deriveStatus({
        brief: true,
        manifest: { approval: { status: 'complete' } },
        artifact: true,
        audio: true,
      }),
    ).toBe('published');
  });

  // ADR 0013: a recording cleared by its automatic QA is published once its files are in, with no
  // approval to wait for. Reading it as "awaiting approval" would list the shipped A2 Hören set as
  // work nobody has to do.
  test('a recording cleared by automatic QA is published, not awaiting an approval', () => {
    const manifest = { cleared_by: 'automatic-qa', qa: { passed: true } };
    expect(deriveStatus({ brief: true, manifest, artifact: true, audio: true })).toBe('published');
    expect(deriveStatus({ brief: true, manifest, artifact: false, audio: false })).toBe('approved');
    expect(
      deriveStatus({
        brief: true,
        manifest: { cleared_by: 'automatic-qa', qa: { passed: false } },
        artifact: true,
        audio: true,
      }),
    ).toBe('qa_failed');
  });

  test('the A2 Hören recordings are published', () => {
    const rows = inventory(import.meta.dir + '/..').filter((row) =>
      row.collection?.startsWith('pruefung-a2-'),
    );
    expect(rows.filter((row) => row.status === 'published')).toHaveLength(
      counts.a2ExamRecordingsPublished,
    );
  });
});
