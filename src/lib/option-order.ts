/**
 * The order in which a choice shows its options.
 *
 * Options are shuffled, so that the place of the right answer carries no hint and a retake is not
 * answered by position. Two kinds of list stand as written instead, because the learner looks an
 * entry up in them:
 *
 * - a verdict — Richtig/Falsch, Ja/Nein — in any set;
 * - in an exam-format set, a list that several items share: ads a–j, the sentences of a gapped
 *   article, the people of a forum, the activities of a week. The exam prints such a list once,
 *   and `tests/option-order.test.tsx` holds that its right answers do not run in the order of the
 *   items, so the place gives nothing away.
 *
 * Both are read off the items, so no set declares its order.
 */
import type { ExerciseItem, ExerciseSet } from '@da/schema';
import { shuffle } from './shuffle';

const VERDICTS = new Set(['richtig|falsch', 'ja|nein']);

const isVerdict = (options: readonly string[]): boolean =>
  VERDICTS.has(options.join('|').toLowerCase());

const optionList = (item: ExerciseItem): string | null =>
  item.type === 'mc' || item.type === 'audio-comprehension' ? JSON.stringify(item.options) : null;

/** Whether the set prints this item's options as one list for several items. */
export function sharesOptions(set: Pick<ExerciseSet, 'role' | 'items'>, item: ExerciseItem) {
  if (set.role !== 'exam-practice') return false;
  const list = optionList(item);
  return list !== null && set.items.filter((other) => optionList(other) === list).length > 1;
}

/** The indices of `options` in the order to show them; `asPrinted` keeps the written order. */
export function optionOrder(options: readonly string[], asPrinted = false): number[] {
  const written = options.map((_, index) => index);
  return asPrinted || isVerdict(options) ? written : shuffle(written);
}
