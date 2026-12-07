// The block registry (T5 §3, T-94, step 2.307): one line per block type and page, naming
// the view that draws it. A block's options are its schema's in packages/contracts
// (site-pages.ts), checked before a document is ever drawn (T-91). Adding a block type
// touches its folder, its schema and its line here; no league changes until its admin
// places it.
import type { Block, PageKey } from '@srleagues/contracts';
import type { ReactNode } from 'react';
import { AwardsBlock } from './awards/awards-block.tsx';
import { BannerBlock } from './banner/banner-block.tsx';
import { BracketBlock } from './bracket/bracket-block.tsx';
import type {
  AwardsBlockData,
  HomeBlockData,
  StandingsBlockData,
  TeamBlockData,
} from './block-data.ts';
import { CallBandBlock } from './call-band/call-band-block.tsx';
import { ChampionCardBlock } from './champion-card/champion-card-block.tsx';
import { HeadlineNumbersBlock } from './headline-numbers/headline-numbers-block.tsx';
import { LeadersBlock } from './leaders/leaders-block.tsx';
import { RecentResultsBlock } from './recent-results/recent-results-block.tsx';
import { SchoolsBlock } from './schools/schools-block.tsx';
import { SponsorsBlock } from './sponsors/sponsors-block.tsx';
import { StandingsBlock } from './standings/standings-block.tsx';
import { TeamGamesBlock } from './team-games/team-games-block.tsx';
import { TeamStatsBlock } from './team-stats/team-stats-block.tsx';
import { TextBlock } from './text/text-block.tsx';
import { TrophyBlock } from './trophy/trophy-block.tsx';
import { UpcomingBlock } from './upcoming/upcoming-block.tsx';

type DataOf = {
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
type ViewsOf<P extends PageKey> = {
  readonly [T in Block['type']]?: (
    block: Extract<Block, { type: T }>,
    data: DataOf[P],
    place: Place,
  ) => ReactNode;
};

export const homeViews: ViewsOf<'home'> = {
  banner: (block, data, place) => (
    <BannerBlock
      options={block.options}
      data={data}
      titleLevel={place.mirrored === true ? 2 : 1}
      withLive={place.first !== false}
    />
  ),
  'headline-numbers': (block, data) => <HeadlineNumbersBlock options={block.options} data={data} />,
  upcoming: (block, data, place) => (
    <UpcomingBlock options={block.options} data={data} withAwaiting={place.first !== false} />
  ),
  'recent-results': (block, data) => <RecentResultsBlock options={block.options} data={data} />,
  standings: (block, data, place) => (
    <StandingsBlock id={block.id} options={block.options} data={data} beside={place.beside} />
  ),
  leaders: (_, data, place) => <LeadersBlock data={data} paired={place.paired} />,
  schools: (block, data) => <SchoolsBlock options={block.options} data={data} />,
  sponsors: (block, data) => <SponsorsBlock options={block.options} data={data} />,
  'call-band': (_, data) => <CallBandBlock data={data} />,
  awards: (block, data) => (
    <AwardsBlock
      id={block.id}
      options={block.options}
      weeks={data.awardWeeks}
      honours={data.honours}
      titled
    />
  ),
  'champion-card': (block, data) => (
    <ChampionCardBlock options={block.options} champions={data.champions} />
  ),
  trophy: (block, data) => (
    <TrophyBlock options={block.options} champions={data.champions} league={data.leagueMark} />
  ),
  bracket: (_, data) => <BracketBlock bracket={data.bracket} />,
  text: (block) => <TextBlock options={block.options} />,
};

export const awardsViews: ViewsOf<'awards'> = {
  awards: (block, data) => (
    <AwardsBlock
      id={block.id}
      options={block.options}
      weeks={data.awardWeeks}
      honours={data.honours}
      titled={false}
    />
  ),
  'champion-card': (block, data) => (
    <ChampionCardBlock options={block.options} champions={data.champions} />
  ),
  trophy: (block, data) => (
    <TrophyBlock options={block.options} champions={data.champions} league={data.leagueMark} />
  ),
  text: (block) => <TextBlock options={block.options} />,
};

// The standings page: its tables (with the line under them) and its latest results, read
// and drawn by the page as before; the blocks place them (T-937).
export const standingsViews: ViewsOf<'standings'> = {
  standings: (_, data) => <>{data.tables}</>,
  'recent-results': (_, data) => <>{data.after}</>,
  text: (block) => <TextBlock options={block.options} />,
};

export const teamViews: ViewsOf<'team'> = {
  'team-games': (_, data) => <TeamGamesBlock data={data} />,
  'team-stats': (_, data) => <TeamStatsBlock data={data} />,
  text: (block) => <TextBlock options={block.options} />,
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
