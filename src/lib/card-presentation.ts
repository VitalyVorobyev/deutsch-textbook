/**
 * How a vocabulary card is put to the learner. There is no mode to choose: every production card
 * (`x-de`, meaning → German) is typed, and a recognition card (`de-x`, German → meaning) is either
 * read — the German word on the front, the meaning recalled, revealed and self-graded — or heard:
 * the word is spoken and typed as dictation, graded like any typed answer.
 *
 * Which recognition cards are heard is decided here, so the mix needs no setting and no stored
 * state: a stable hash of the card id and the local day, against `LISTEN_SHARE`. The same card on
 * the same day is always presented the same way — a retry after "Again" and a reload show the
 * form it was first shown in — and a different day may present it the other way, so every word is
 * met both on the page and by ear over time.
 *
 * Presentation never changes which cards are due or how they are scheduled: both directions keep
 * their own FSRS state under the same card id, whatever form a card was shown in.
 */
import type { CardDef } from './srs';

/**
 * The share of recognition cards presented as dictation on a given day. A heuristic, not a
 * measured optimum: enough that hearing a word is a regular part of every session, few enough that
 * reading the word — the recognition the card schedules — stays the common case.
 */
export const LISTEN_SHARE = 0.25;

export type CardPresentation = 'read' | 'typed' | 'listen';

/**
 * FNV-1a, 32-bit, then MurmurHash3's finaliser: small, dependency-free and stable across engines;
 * not for anything secret. The finaliser matters — the ids differ in their last characters (the
 * day), and plain FNV-1a barely moves its high bits for a change there, so the same words were
 * heard, or never heard, day after day.
 */
function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

/**
 * The form a vocabulary card takes today. `day` is the local calendar date (`localDateString`);
 * `audio` says whether this device can speak German at all (`ttsAvailable`) — without it, a card
 * that would have been heard is read instead.
 */
export function cardPresentation(
  card: Pick<CardDef, 'id' | 'dir'>,
  day: string,
  audio: boolean,
): CardPresentation {
  // Production cards, and the pattern family's Formen and Muster cards, are always typed.
  if (card.dir !== 'de-x') return 'typed';
  if (!audio) return 'read';
  return hash32(`${card.id}|${day}`) / 0x1_0000_0000 < LISTEN_SHARE ? 'listen' : 'read';
}
