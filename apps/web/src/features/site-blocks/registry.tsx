// The block registry (T5 §3, T-94, step 2.307): one line per block type and page, naming
// the view that draws it. A block's options are its schema's in packages/contracts
// (site-pages.ts), checked before a document is ever drawn (T-91). Adding a block type
// touches its folder, its schema and its line here; no league changes until its admin
// places it.
import type { Block, PageKey } from '@srleagues/contracts';
import type { ReactNode } from 'react';
import { AwardsBlock } from './awards/awards-block.tsx';
import { BannerBlock } from './banner/banner-block.tsx';
import type { AwardsBlockData, HomeBlockData } from './block-data.ts';
import { CallBandBlock } from './call-band/call-band-block.tsx';
import { HeadlineNumbersBlock } from './headline-numbers/headline-numbers-block.tsx';
import { LeadersBlock } from './leaders/leaders-block.tsx';
import { RecentResultsBlock } from './recent-results/recent-results-block.tsx';
import { SponsorsBlock } from './sponsors/sponsors-block.tsx';
import { StandingsBlock } from './standings/standings-block.tsx';
import { TextBlock } from './text/text-block.tsx';
import { UpcomingBlock } from './upcoming/upcoming-block.tsx';

type DataOf = { readonly home: HomeBlockData; readonly awards: AwardsBlockData };
type ViewsOf<P extends PageKey> = {
  readonly [T in Block['type']]?: (
    block: Extract<Block, { type: T }>,
    data: DataOf[P],
    place: { readonly beside: boolean },
  ) => ReactNode;
};

export const homeViews: ViewsOf<'home'> = {
  banner: (block, data) => <BannerBlock options={block.options} data={data} />,
  'headline-numbers': (_, data) => <HeadlineNumbersBlock data={data} />,
  upcoming: (_, data) => <UpcomingBlock data={data} />,
  'recent-results': (block, data) => <RecentResultsBlock options={block.options} data={data} />,
  standings: (block, data, place) => (
    <StandingsBlock id={block.id} options={block.options} data={data} beside={place.beside} />
  ),
  leaders: (_, data) => <LeadersBlock data={data} />,
  sponsors: (_, data) => <SponsorsBlock data={data} />,
  'call-band': (_, data) => <CallBandBlock data={data} />,
  awards: (block, data) => (
    <AwardsBlock id={block.id} options={block.options} weeks={data.awardWeeks} titled />
  ),
  text: (block) => <TextBlock options={block.options} />,
};

export const awardsViews: ViewsOf<'awards'> = {
  awards: (block, data) => (
    <AwardsBlock id={block.id} options={block.options} weeks={data.awardWeeks} titled={false} />
  ),
  text: (block) => <TextBlock options={block.options} />,
};

/** Draws one block with its page's view; a type its page has no view for draws nothing. */
export function drawBlock<P extends PageKey>(
  views: ViewsOf<P>,
  block: Block,
  data: DataOf[P],
  place: { readonly beside: boolean } = { beside: false },
): ReactNode {
  const view = views[block.type] as
    | ((b: Block, d: DataOf[P], p: { readonly beside: boolean }) => ReactNode)
    | undefined;
  return view === undefined ? null : view(block, data, place);
}
