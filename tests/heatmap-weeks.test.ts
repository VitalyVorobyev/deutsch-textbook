import { describe, expect, test } from 'bun:test';
import { heatmapWeeks, HEATMAP_WEEKS } from '../src/lib/trends';

// Wednesday 2026-12-09; its Monday is 2026-12-07.
const today = new Date(2026, 11, 9);

describe('heatmapWeeks', () => {
  test('page 0 is the newest 13 weeks, ending in the current week', () => {
    const w = heatmapWeeks('2025-01-01', today, 0);
    expect(w.weeks).toHaveLength(HEATMAP_WEEKS);
    expect(w.weeks.at(-1)![0]).toBe('2026-12-07');
    expect(w.weeks[0]![0]).toBe('2026-09-14');
    expect(w.page).toBe(0);
    expect(w.pages).toBeGreaterThan(1);
  });

  test('an older page ends the week before the newer page starts', () => {
    const w = heatmapWeeks('2025-01-01', today, 1);
    expect(w.weeks).toHaveLength(HEATMAP_WEEKS);
    expect(w.weeks.at(-1)![0]).toBe('2026-09-07');
    expect(w.weeks[0]![0]).toBe('2026-06-15');
  });

  test('the oldest page is clamped to the earliest active week and a request past it too', () => {
    // Earliest activity Wed 2026-06-17 -> Monday 2026-06-15 is 25 weeks back: 2 pages.
    const last = heatmapWeeks('2026-06-17', today, 1);
    expect(last.pages).toBe(2);
    expect(last.weeks[0]![0]).toBe('2026-06-15');
    expect(last.weeks.at(-1)![0]).toBe('2026-09-07');
    expect(heatmapWeeks('2026-06-17', today, 99).page).toBe(1);
    expect(heatmapWeeks('2026-06-17', today, -3).page).toBe(0);
  });

  test('a short history or none is one page', () => {
    expect(heatmapWeeks('2026-11-20', today, 0).pages).toBe(1);
    expect(heatmapWeeks('2026-11-20', today, 0).weeks[0]![0]).toBe('2026-11-16');
    const none = heatmapWeeks(undefined, today, 0);
    expect(none.pages).toBe(1);
    expect(none.weeks).toHaveLength(HEATMAP_WEEKS);
  });
});
