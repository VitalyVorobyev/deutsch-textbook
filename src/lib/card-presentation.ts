/**
 * How a vocabulary card is put to the learner. There is no mode to choose: every production card
 * (`x-de`, meaning → German) is typed, and every recognition card (`de-x`, German → meaning) is
 * read — the German word on the front, the meaning recalled, revealed and self-graded.
 *
 * Listening practice lives in `listen` exercises and the exam sections, never in the card queue:
 * presentation never changes which cards are due or how they are scheduled.
 */
import type { CardDef } from './srs';

export type CardPresentation = 'read' | 'typed';

/** The form a card takes. Formen and Muster cards are typed: their own components grade them. */
export function cardPresentation(card: Pick<CardDef, 'dir'>): CardPresentation {
  return card.dir === 'de-x' ? 'read' : 'typed';
}
