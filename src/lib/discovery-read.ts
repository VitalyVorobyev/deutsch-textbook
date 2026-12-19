/**
 * When an Entdecken piece counts as read: its end came into view, and enough time had passed since
 * the page opened for its German text to have been read at all. Opening a piece is not reading it,
 * and neither is scrolling straight to the bottom.
 *
 * This is a heuristic, not a measurement. The time bar is deliberately low — a fast reading speed
 * — so that genuine reading clears it; what it rules out is the open, the
 * glance and the fast scroll. Nobody sees the decision: it only keeps Heute from offering a read
 * piece again (`discoveryOfferFor`, ADR 0031).
 */

/**
 * The reading speed the time bar assumes, in words per minute. Adult native readers average about
 * 240 wpm in silent reading of non-fiction (Brysbaert 2019, a meta-analysis of English reading
 * studies); a learner reading German at A2–B1 is far slower. 300 wpm is faster than either, so the
 * bar is one any genuine reading clears.
 */
export const READ_WORDS_PER_MINUTE = 300;

/** The least time any piece asks for, however short its text: a piece is never read at a glance. */
export const MIN_READ_MS = 20_000;

/** The least time on the page before reaching the end of `words` German words counts as reading. */
export function minReadMs(words: number): number {
  return Math.max(MIN_READ_MS, Math.round((Math.max(0, words) / READ_WORDS_PER_MINUTE) * 60_000));
}

/**
 * Is the piece read? Only when its end is in view now and the page has been open at least
 * `minReadMs(words)`. A piece short enough to show its end on arrival still waits out the time.
 */
export function isRead(state: { endInView: boolean; elapsedMs: number; words: number }): boolean {
  return state.endInView && state.elapsedMs >= minReadMs(state.words);
}

/**
 * The German words of a piece's MDX body — what the time bar is measured on. The `<Bilingual>`
 * word-help blocks are left out: they are explanation, read in one language of four, and leaving
 * them out only lowers the bar. Markup, tags and Markdown marks are not words.
 */
export function germanWordCount(body: string): number {
  const prose = body
    .replace(/<Bilingual>[\s\S]*?<\/Bilingual>/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\]\([^)]*\)/g, ' ')
    .replace(/[#*_>|`[\]()]/g, ' ');
  return prose.match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu)?.length ?? 0;
}
