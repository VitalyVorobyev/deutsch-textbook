/** Time-series rollups over the attempt/session logs for the progress dashboard. */
import type { Attempt, CardStates, SessionLogEntry } from './store';
import { localDateString } from './store';
import { attemptScore } from './scoring';

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Monday (local) of the week containing `d`. */
export function mondayOf(d: Date): Date {
  const x = startOfLocalDay(d);
  const mondayIndex = (x.getDay() + 6) % 7; // Mon=0 … Sun=6
  x.setDate(x.getDate() - mondayIndex);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

/**
 * Reconstructs the local calendar date a `YYYY-MM-DD` string (as `localDateString`
 * produces) names. Never `new Date(dateStr)` for one of these: that parses as UTC
 * midnight, which can land on the wrong local day near a timezone boundary. This
 * stays in the same local-field arithmetic as `startOfLocalDay`/`mondayOf`.
 */
export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

// ---------------------------------------------------------------------------
// Daily activity (heatmap + streak)
// ---------------------------------------------------------------------------

export interface DayActivity {
  date: string; // YYYY-MM-DD (local)
  attempts: number;
  /** parts-weighted correct answers (fractional with partial credit) */
  correct: number;
  reviewed: number; // cards reviewed (from sessions)
  trained: number; // items trained (from sessions)
  cardReviews: number; // cards whose most recent review fell on this day
  /** total weight for heatmap intensity */
  total: number;
}

/** Weeks one heatmap page shows. */
export const HEATMAP_WEEKS = 13;

export interface HeatmapWindow {
  /** Monday-first columns of `YYYY-MM-DD`, oldest week first. */
  weeks: string[][];
  /** The page actually shown, after clamping to the history. 0 is the newest. */
  page: number;
  /** How many pages the whole history spans (at least 1). */
  pages: number;
}

/**
 * The heatmap columns for page `page` (0 = the most recent HEATMAP_WEEKS weeks, 1 = the
 * HEATMAP_WEEKS before those, ...). Pages never reach before the week of `earliestActive`,
 * so the oldest page may be shorter, and a learner with no activity gets the single newest page.
 */
export function heatmapWeeks(
  earliestActive: string | undefined,
  today: Date,
  page: number,
): HeatmapWindow {
  const mondayToday = mondayOf(today);
  const earliestMonday = earliestActive ? mondayOf(parseLocalDate(earliestActive)) : undefined;
  const weeksBack = earliestMonday
    ? Math.max(0, Math.round((mondayToday.getTime() - earliestMonday.getTime()) / 604_800_000))
    : 0;
  const pages = Math.floor(weeksBack / HEATMAP_WEEKS) + 1;
  const shown = Math.min(Math.max(0, Math.floor(page)), pages - 1);
  const last = addDays(mondayToday, -shown * HEATMAP_WEEKS * 7);
  let first = addDays(last, -(HEATMAP_WEEKS - 1) * 7);
  // Never render weeks before the learner's own history — empty cells from before
  // they existed are noise, not context.
  if (earliestMonday && earliestMonday > first) first = earliestMonday;
  const weeks: string[][] = [];
  for (let cursor = first; cursor <= last; cursor = addDays(cursor, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, d) => localDateString(addDays(cursor, d))));
  }
  return { weeks, page: shown, pages };
}

/** Map of local-date → activity, aggregated from attempts, the session log,
    and card review dates (so standalone /review days count as active). */
export function dailyActivity(
  attempts: Attempt[],
  sessions: SessionLogEntry[],
  cards: CardStates = {},
): Map<string, DayActivity> {
  const map = new Map<string, DayActivity>();
  const ensure = (date: string): DayActivity => {
    let d = map.get(date);
    if (!d) {
      d = { date, attempts: 0, correct: 0, reviewed: 0, trained: 0, cardReviews: 0, total: 0 };
      map.set(date, d);
    }
    return d;
  };
  for (const a of attempts) {
    const d = ensure(localDateString(new Date(a.ts)));
    d.attempts++;
    d.correct += attemptScore(a);
  }
  for (const s of sessions) {
    const d = ensure(s.date);
    d.reviewed += s.reviewed ?? 0;
    d.trained += s.trained;
  }
  for (const c of Object.values(cards)) {
    if (c.last_review) ensure(localDateString(new Date(c.last_review))).cardReviews++;
  }
  // Session `reviewed` misses standalone /review activity; `last_review` keeps
  // only each card's most recent review. max() of the two is a lower bound on
  // real reviews that never double-counts a session's cards.
  for (const d of map.values()) d.total = d.attempts + Math.max(d.reviewed, d.cardReviews);
  return map;
}

export function activeDateSet(map: Map<string, DayActivity>): Set<string> {
  const set = new Set<string>();
  for (const [date, d] of map) if (d.total > 0) set.add(date);
  return set;
}

/** Consecutive active days ending today (or yesterday, if today is not yet active). */
export function currentStreak(active: Set<string>, today = new Date()): number {
  const cursor = startOfLocalDay(today);
  if (!active.has(localDateString(cursor))) {
    cursor.setDate(cursor.getDate() - 1); // today can still be started later
    if (!active.has(localDateString(cursor))) return 0;
  }
  let streak = 0;
  while (active.has(localDateString(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
