/**
 * The Karten page's two readers of the deck list in one island, so the page carries the list once:
 * the due line under each start button, and every deck's mastery line. Both render into slots of
 * the static page; only a failed mastery read renders here, below the list.
 */
import type { ComponentProps } from 'react';
import { DeckMasterySummaries } from '../vocab/VocabMastery';
import KartenDue from './KartenDue';

export default function KartenIsland(props: ComponentProps<typeof KartenDue>) {
  return (
    <>
      <KartenDue {...props} />
      <DeckMasterySummaries decks={props.decks} />
    </>
  );
}
