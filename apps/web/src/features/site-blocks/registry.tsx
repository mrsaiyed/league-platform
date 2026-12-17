// The block registry (T5 §3, T-94, step 2.307): one line per block type and page, naming
// the view that draws it. A block's options are its schema's in packages/contracts
// (site-pages.ts), checked before a document is ever drawn (T-91). Adding a block type
// touches its folder, its schema and its line here; no league changes until its admin
// places it.
import { AwardsBlock } from './awards/awards-block.tsx';
import { BannerBlock } from './banner/banner-block.tsx';
import { BracketBlock } from './bracket/bracket-block.tsx';
import type { ViewsOf } from './draw-block.tsx';
import { CallBandBlock } from './call-band/call-band-block.tsx';
import { ChampionCardBlock } from './champion-card/champion-card-block.tsx';
import { HeadlineNumbersBlock } from './headline-numbers/headline-numbers-block.tsx';
import { LeadersBlock } from './leaders/leaders-block.tsx';
import { RecentResultsBlock } from './recent-results/recent-results-block.tsx';
import { SchoolsBlock } from './schools/schools-block.tsx';
import { SponsorsBlock } from './sponsors/sponsors-block.tsx';
import { StandingsBlock } from './standings/standings-block.tsx';
import { TextBlock } from './text/text-block.tsx';
import { TrophyBlock } from './trophy/trophy-block.tsx';
import { UpcomingBlock } from './upcoming/upcoming-block.tsx';

export { drawBlock, type Place } from './draw-block.tsx';
export { teamViews } from './team-blocks.tsx';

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
