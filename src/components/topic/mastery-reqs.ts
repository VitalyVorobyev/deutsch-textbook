/** How a mastery requirement is named and counted on screen — one wording for every surface. */
import type { MasteryGap, MasteryReq } from '../../lib/mastery';
import type { StringKey } from '../../lib/strings';

export const REQ_KEYS: Record<MasteryReq, StringKey> = {
  attempts: 'mastery.reqAttempts',
  accuracy: 'mastery.reqAccuracy',
  days: 'mastery.reqDays',
  cards: 'mastery.reqCards',
};

export function reqValue(g: MasteryGap): string {
  if (g.req === 'accuracy') return `${g.have} / ${g.need} %`;
  if (g.req === 'cards') return `${g.have}`;
  return `${g.have}/${g.need}`;
}
