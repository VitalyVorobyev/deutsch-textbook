import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { compareCounts, corpusCounts, decideCounts } from '../scripts/corpus-counts';
import counts from './corpus-counts.json';

describe('corpus counts', () => {
  test('the file is what the corpus gives', () => {
    expect(compareCounts(counts, corpusCounts(join(import.meta.dir, '..')))).toEqual([]);
    // It parses the whole corpus when no earlier test file has, which outlasts the default 5 s in CI.
  }, 30_000);

  test('a total that goes up is written, and every change is printed old → new', () => {
    const changes = compareCounts(
      { sets: 7, kinds: { probe: 2 } },
      { sets: 8, kinds: { probe: 3 } },
    );
    expect(decideCounts(changes)).toEqual({
      lines: ['sets: 7 → 8', 'kinds.probe: 2 → 3'],
      write: true,
      exitCode: 0,
    });
  });

  test('one total that goes down stops the write, whatever else went up', () => {
    const changes = compareCounts({ sets: 7, readings: 5 }, { sets: 9, readings: 4 });
    const refused = decideCounts(changes);
    expect([refused.write, refused.exitCode]).toEqual([false, 1]);
    expect(refused.lines.join('\n')).toContain('readings went down');
    expect(decideCounts(changes, { allowDrop: true }).write).toBe(true);
  });

  test('a kind that disappears from the corpus is a drop to zero', () => {
    const changes = compareCounts({ kinds: { probe: 2, drill: 1 } }, { kinds: { probe: 2 } });
    expect(changes).toEqual([{ name: 'kinds.drill', from: 1, to: 0 }]);
    expect(decideCounts(changes).write).toBe(false);
  });

  test('--check never writes, and fails on a difference in either direction', () => {
    const up = compareCounts({ sets: 7 }, { sets: 8 });
    const checked = decideCounts(up, { check: true, allowDrop: true });
    expect([checked.write, checked.exitCode]).toEqual([false, 1]);
    expect(decideCounts([], { check: true }).exitCode).toBe(0);
  });
});
