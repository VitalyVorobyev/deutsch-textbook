/**
 * May the feedback on a wrong `translate` say that the trained point itself was right?
 *
 * The proof is `trainedPointHeld` (`@da/grading/production`); this file adds what the grader cannot
 * know — what each focus tag is about — and lets the item's own `focus_evidence` veto. Display only:
 * the attempt is logged as if this file did not exist.
 */
import type { z } from 'zod';
import type { translateItemSchema } from '@da/schema';
import { evaluateFocusEvidence } from '@da/grading/evidence';
import { spelledLikeItem, trainedPointHeld, type TrainedPoint } from '@da/grading/production';
import { WORD_ORDER_FOCUS } from './training';

type TranslateItem = z.infer<typeof translateItemSchema>;

/**
 * Tags about the choice or form of a verb or connector, which a wrong article elsewhere cannot
 * touch. Left out on purpose, and so held to the strictest reading: the passive (its subject's case
 * is part of it), indirect speech (its pronouns are), *lassen* (its object's case is), and every tag
 * about a case, a gender, an ending or a preposition. A tag missing here costs a line of feedback; a
 * tag wrongly listed tells a learner that a mistake is right.
 */
export const VERB_POINT_FOCUS: ReadonlySet<string> = new Set([
  'haben-sein',
  'partizip2-a1',
  'partizip2-form',
  'imperativ-form',
  'duerfen-muessen',
  'will-moechte',
  'zu-infinitiv',
  'nicht-brauchen-zu',
  'um-zu-zweck',
  'damit-um-zu',
  'ohne-statt-zu',
  'als-wenn-vergangenheit',
  'falls-wenn',
  'aber-sondern',
  'zweiteilige-konnektoren',
  'da-wo-woerter',
  'futur-werden',
  'praeteritum-sein-haben',
  'praeteritum-vollverben',
  'plusquamperfekt-nachdem',
  'hoeflich-konjunktiv',
  'konjunktiv2-form',
  'irreale-bedingung',
]);

const trainedPointOf = (focus: string): TrainedPoint =>
  WORD_ORDER_FOCUS.has(focus) ? 'order' : VERB_POINT_FOCUS.has(focus) ? 'verb' : 'form';

export function showsTrainedPointHeld(given: string, item: TranslateItem): boolean {
  if (!item.focus) return false;
  if (
    item.focus_evidence &&
    evaluateFocusEvidence(spelledLikeItem(given, item), false, item.focus_evidence) !== 'retained'
  ) {
    return false;
  }
  return trainedPointHeld(
    given,
    { answer: item.answer, accept: item.accept, focus: item.focus, keyTokens: item.key_tokens },
    trainedPointOf(item.focus),
  );
}
