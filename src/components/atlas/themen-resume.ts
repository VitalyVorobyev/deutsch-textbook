/**
 * The Themen page's "where was I" state — filters, search, the expanded row and scroll offset —
 * persisted through src/lib/resume.ts (surface 'themen') so that switching to another main-nav
 * tab and back lands on the same spot. Day expiry and profile scoping come from resume.ts; this
 * module owns the shape and the restore-side validation.
 *
 * A stored value is learner-editable input: every field is validated against what actually
 * exists (levels, topic ids) before it is applied, and anything unrecognised silently falls back
 * to its default. An older entry may carry an `atlas` block, the state of a retired Atlas view;
 * it is ignored here, so the next save drops it.
 */
import type { LevelFilter, StatusFilter } from './course';

export interface ThemenResume {
  query: string;
  overview: {
    level: LevelFilter;
    status: StatusFilter;
    expandedId?: string;
  };
  scrollY: number;
}

/** What exists right now — restored ids must point at it or be dropped. */
export interface ThemenResumeContext {
  levels: ReadonlySet<string>;
  topicIds: ReadonlySet<string>;
}

export const THEMEN_RESUME_DEFAULTS: ThemenResume = {
  query: '',
  overview: { level: 'all', status: 'all' },
  scrollY: 0,
};

/**
 * localStorage key that once held a choice between Themen views. Themen has a single view, so a
 * stored value means nothing; it is removed on load rather than left behind.
 */
export const RETIRED_VIEW_KEY = 'da:topics-view';

export function retireTopicsView(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(RETIRED_VIEW_KEY);
  } catch {
    /* storage refused — a stale key is harmless, nothing reads it */
  }
}

// Mirrors OverviewTable's STATUSES filter ids ('all' | 'open' | Tier).
const STATUS_FILTERS: readonly StatusFilter[] = [
  'all',
  'open',
  'untouched',
  'read',
  'practiced',
  'mastered',
];

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/** Never trust a stored shape — validate field by field, default the rest. */
export function sanitizeThemenResume(saved: unknown, ctx: ThemenResumeContext): ThemenResume {
  const s = record(saved);
  const overview = record(s.overview);

  const level = (value: unknown): LevelFilter =>
    value === 'all' || (typeof value === 'string' && ctx.levels.has(value))
      ? (value as LevelFilter)
      : 'all';
  const knownId = (value: unknown, ids: ReadonlySet<string>): string | undefined =>
    typeof value === 'string' && ids.has(value) ? value : undefined;

  return {
    query: typeof s.query === 'string' ? s.query.slice(0, 200) : '',
    overview: {
      level: level(overview.level),
      status:
        typeof overview.status === 'string' &&
        (STATUS_FILTERS as readonly string[]).includes(overview.status)
          ? (overview.status as StatusFilter)
          : 'all',
      expandedId: knownId(overview.expandedId, ctx.topicIds),
    },
    scrollY:
      typeof s.scrollY === 'number' && Number.isFinite(s.scrollY) && s.scrollY > 0 ? s.scrollY : 0,
  };
}
