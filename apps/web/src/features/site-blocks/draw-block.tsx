// Drawing one block with its page's view (T5 §3, T-94, step 2.307), apart from the registry
// since step 2.364 (T-1151): a page that draws a few block types imports only theirs, so the
// browser is not sent the scripts of blocks it can never hold (the trophy's on a team page).
import type { Block, PageKey } from '@srleagues/contracts';
import type { ReactNode } from 'react';
import type {
  AwardsBlockData,
  HomeBlockData,
  StandingsBlockData,
  TeamBlockData,
} from './block-data.ts';

export type DataOf = {
  readonly home: HomeBlockData;
  readonly awards: AwardsBlockData;
  readonly standings: StandingsBlockData;
  readonly team: TeamBlockData;
};

/**
 * Where a block stands: `beside` for the standings drawn beside the latest results (the
 * leaders that fit fill out their column); `paired` when the page has that pair at all;
 * `mirrored` in Edit site's mirror (step 2.308), inside the editor's page and under its
 * title, where the banner's title is a level-two heading. `first` for the home's first block
 * of its type: only the first banner draws the live games and only the first upcoming block
 * the games waiting for a score, so each is drawn once (step 2.347); a block drawn alone is
 * its own first.
 */
export type Place = {
  readonly beside: boolean;
  readonly paired: boolean;
  readonly mirrored?: boolean;
  readonly first?: boolean;
};
const alone: Place = { beside: false, paired: false };
export type ViewsOf<P extends PageKey> = {
  readonly [T in Block['type']]?: (
    block: Extract<Block, { type: T }>,
    data: DataOf[P],
    place: Place,
  ) => ReactNode;
};

/** Draws one block with its page's view; a type its page has no view for draws nothing. */
export function drawBlock<P extends PageKey>(
  views: ViewsOf<P>,
  block: Block,
  data: DataOf[P],
  place: Place = alone,
): ReactNode {
  const view = views[block.type] as ((b: Block, d: DataOf[P], p: Place) => ReactNode) | undefined;
  return view === undefined ? null : view(block, data, place);
}
