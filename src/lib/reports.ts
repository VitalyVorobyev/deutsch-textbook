/**
 * A learner's report of a mistake or a bug: learner state that travels inside the snapshot and is
 * filed into the shared queue on the owner's machine (`bun run queue --reports`, ADR 0027).
 *
 * A report is immutable once written and is never deleted by the device, so the merge is a plain
 * union by id. It is never an attempt and never touches SRS or evidence state.
 */

/** What a report names: an exercise item, a flashcard, or a page of the site. */
export const REPORT_KINDS = ['item', 'card', 'page'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** The longest report text the app accepts, after trimming. */
export const REPORT_TEXT_MAX = 2000;

export interface ReportRef {
  kind: ReportKind;
  /**
   * `item`: `<setId>:<itemId>`, the item reference `bun run progress:audit --item` reads (the set
   * id may itself hold a colon, as `reading:<path>` does; the item id is after the last one).
   * `card`: the card id, `<deck>::<de>::<direction>`. `page`: the site path without its base.
   */
  id: string;
  /** `item` only: the revision the learner saw, as the attempt log records it. */
  revision?: number;
}

export interface LearnerReport {
  /** Generated on the device; the identity for the merge and for queue intake. */
  id: string;
  ts: number;
  ref: ReportRef;
  text: string;
  /** What the learner had answered, when the report was filed from an answered item or card. */
  given?: string;
  /** The explanation language at the time. */
  lang?: string;
  /** The page it was filed from. */
  path?: string;
}

/** The item reference of a report: the same `<setId>:<itemId>` the progress audit reads. */
export const itemReportId = (setId: string, itemId: string): string => `${setId}:${itemId}`;

/**
 * A fresh report id. `crypto.randomUUID` exists only in a secure context; a page served over plain
 * HTTP from a LAN address still has `getRandomValues`, so the id never depends on how the app is
 * served.
 */
export function newReportId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The trimmed text, or `null` when there is nothing to send or too much of it. */
export function reportText(raw: string): string | null {
  const text = raw.trim();
  return text.length > 0 && text.length <= REPORT_TEXT_MAX ? text : null;
}

/**
 * Union of two report lists by id. A report never changes once written, so the first copy seen is
 * kept; the result is ordered by time, then id, so either merge direction gives the same list.
 */
export function mergeReports(a: LearnerReport[], b: LearnerReport[]): LearnerReport[] {
  const byId = new Map<string, LearnerReport>();
  for (const report of [...a, ...b]) if (!byId.has(report.id)) byId.set(report.id, report);
  return [...byId.values()].sort((x, y) => x.ts - y.ts || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
}
