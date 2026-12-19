/**
 * Heute's one optional Entdecken piece, and the record that keeps a read piece from being offered
 * again.
 *
 * Entdecken is reading for its own sake, outside the course spine: nothing in it is required and
 * nothing in it is measured. Heute offers one piece a day as a quiet line below the day's work, so
 * a learner who never visits the Entdecken tab still meets the material. The offer is never part
 * of the session plan, never a "done" count and never evidence (ADR 0031).
 *
 * The only learner state behind it is `DiscoveryRead`: the local day each piece was first read to
 * its end (`isRead`, `discovery-read.ts`). Opening a piece is not reading it, so an opened piece
 * stays on offer. Nothing shows the record — no checkmark, no count, no state on the index.
 */
import { LEVELS, type Level } from '@da/schema';

/** Piece id → the local calendar date (`localDateString`) the piece was first read. */
export type DiscoveryRead = Record<string, string>;

/** What Heute needs of a reviewed Entdecken piece, collected at build time. */
export interface DiscoveryPieceRef {
  /** the collection id, `<level>/<slug>` */
  id: string;
  level: string;
  title_de: string;
  title_en: string;
  title_ru: string;
  title_uk?: string;
  /** the piece page, with the site base */
  path: string;
}

/** Record that `id` was read on `day`. Keeps the first day, so a second reading changes nothing. */
export function markRead(state: DiscoveryRead, id: string, day: string): DiscoveryRead {
  if (state[id] !== undefined) return state;
  return { ...state, [id]: day };
}

/**
 * Union of two read records, keeping each piece's earlier day. Commutative, so either merge
 * direction gives the same record.
 */
export function mergeDiscoveryRead(a: DiscoveryRead, b: DiscoveryRead): DiscoveryRead {
  const out: DiscoveryRead = { ...a };
  for (const [id, day] of Object.entries(b)) {
    if (out[id] === undefined || day < out[id]) out[id] = day;
  }
  return out;
}

function levelRank(level: string | undefined): number {
  return typeof level === 'string' ? LEVELS.indexOf(level.toUpperCase() as Level) : -1;
}

/** Whole days since 1970-01-01 for a `YYYY-MM-DD` date, independent of the time zone. */
function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y!, m! - 1, d!) / 86_400_000);
}

/**
 * Today's piece, or `undefined` when there is none to offer.
 *
 * - **Within reach**: only pieces at or below `reached`, the learner's level as the level gate
 *   computes it (`reachedLevel`, `src/lib/level-gate.ts`). An unknown `reached` limits nothing,
 *   as it limits nothing there.
 * - **Not read before today**: a piece read on an earlier day is out. An opened, unread piece
 *   stays in.
 * - **The highest level first**: the pool is the highest level with a piece left; when that level
 *   has only one, the next level down joins it, so a single piece the learner keeps passing over
 *   is not the only offer day after day.
 * - **A rotation by day**: the pool in a fixed order (level, then id), and the day number picks
 *   the position. Consecutive days offer different pieces whenever the pool holds two or more, and
 *   every reload, island and device picks the same piece on the same day. No randomness.
 *
 * A piece read today stays in the pool, so reading another piece never moves the day's choice.
 * When the chosen piece itself was read today, the offer has been taken and nothing is offered
 * until tomorrow.
 */
export function discoveryOfferFor(
  pieces: readonly DiscoveryPieceRef[],
  reached: string | undefined,
  read: DiscoveryRead,
  today: string,
): DiscoveryPieceRef | undefined {
  const ceiling = reached === undefined ? Infinity : levelRank(reached);
  const candidates = pieces.filter((piece) => {
    const rank = levelRank(piece.level);
    if (rank < 0 || rank > ceiling) return false;
    const day = read[piece.id];
    return day === undefined || day >= today;
  });
  const levels = [...new Set(candidates.map((piece) => levelRank(piece.level)))].sort(
    (a, b) => b - a,
  );
  if (levels.length === 0) return undefined;
  const atTop = candidates.filter((piece) => levelRank(piece.level) === levels[0]);
  const pool =
    atTop.length > 1 || levels.length === 1
      ? atTop
      : [...atTop, ...candidates.filter((piece) => levelRank(piece.level) === levels[1])];
  pool.sort(
    (a, b) => levelRank(b.level) - levelRank(a.level) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const n = pool.length;
  const choice = pool[((dayNumber(today) % n) + n) % n]!;
  return read[choice.id] === undefined ? choice : undefined;
}
