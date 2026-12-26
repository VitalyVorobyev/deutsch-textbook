/**
 * Everything on Heute that plans over the topic graph, from one island: the delayed-check card,
 * the two card tiles' counts, the next topic and the optional reading. The page stays static HTML;
 * each part renders into its `[data-heute]` slot through a portal, as the Karten page's lines do.
 *
 * One island because the topic graph is in its props: five islands wrote it into the page five
 * times, so every new topic weighed five times its size.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { CheckpointRef } from '../../lib/checkpoint';
import type { DiscoveryPieceRef } from '../../lib/discovery-offer';
import type { PatternWords } from '../../lib/karten';
import type { LevelDoor } from '../../lib/level-gate';
import type { TopicNode } from '../../lib/mastery';
import type { ProbeFamily } from '../../lib/probes';
import type { DeckWords } from '../../lib/vocab-mastery';
import DueBadge from '../srs/DueBadge';
import NextTopic from './NextTopic';
import ProbeBacklog from './ProbeBacklog';
import ZumLesen from './ZumLesen';

interface Props {
  /** topic ids in recommended-path order, the topic graph and the level doors */
  spine: string[];
  nodes: TopicNode[];
  doors: LevelDoor[];
  deckLevels: Record<string, string>;
  decks: DeckWords[];
  patterns: PatternWords;
  families: ProbeFamily[];
  checkpoints: CheckpointRef[];
  pieces: DiscoveryPieceRef[];
}

type Slot = 'probes' | 'words' | 'patterns' | 'next' | 'reading';

export default function HeuteIsland({
  spine,
  nodes,
  doors,
  deckLevels,
  decks,
  patterns,
  families,
  checkpoints,
  pieces,
}: Props) {
  const gate = useMemo(
    () => ({ spine, nodes, deckLevels, doors }),
    [spine, nodes, deckLevels, doors],
  );
  // client:only — the static slots are in the DOM before this first renders.
  const [slots] = useState(
    () =>
      new Map(
        [...document.querySelectorAll<HTMLElement>('[data-heute]')].map((el) => [
          el.dataset.heute as Slot,
          el,
        ]),
      ),
  );
  const parts: Record<Slot, ReactNode> = {
    probes: <ProbeBacklog families={families} spine={spine} nodes={nodes} doors={doors} />,
    words: <DueBadge decks={decks} variant="full" gate={gate} />,
    patterns: <DueBadge patterns={patterns} variant="full" gate={gate} />,
    next: <NextTopic spine={spine} nodes={nodes} checkpoints={checkpoints} showOpen />,
    reading: <ZumLesen pieces={pieces} spine={spine} nodes={nodes} doors={doors} />,
  };
  return (
    <>
      {(Object.keys(parts) as Slot[]).map((name) => {
        const slot = slots.get(name);
        return slot ? createPortal(parts[name], slot, name) : null;
      })}
    </>
  );
}
