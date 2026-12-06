// Drawing a page from its document (T5 §3, T-937, step 2.307): the blocks in their order.
// On the home page a banner spans the page and every other run of blocks stands in the
// page's column; the latest results followed at once by the standings stand side by side
// (today's pair), the standings' column filled out with the leaders that fit (in the first
// pair only, so no leader is drawn twice). Standings that stand alone draw no leaders beside
// them; the leaders block then draws every leader that fits across (S-301). With the
// default document this draws the page exactly as it was drawn before documents existed.
// The live games are drawn once whatever the blocks: with the first banner, or at the top of
// the page's first column when there is none; the games waiting for a score are drawn once,
// by the first upcoming block (step 2.347).
import type { Block, PageDocument } from '@srleagues/contracts';
import { Fragment, type ReactNode } from 'react';
import type {
  AwardsBlockData,
  HomeBlockData,
  StandingsBlockData,
  TeamBlockData,
} from './block-data.ts';
import { LiveGames } from './banner/live-games.tsx';
import { NoGamesPanel } from './recent-results/recent-results-block.tsx';
import { awardsViews, drawBlock, homeViews, standingsViews, teamViews } from './registry.tsx';

export function HomeBlocks({
  page,
  data,
}: {
  readonly page: PageDocument;
  readonly data: HomeBlockData;
}) {
  const drawn: ReactNode[] = [];
  let column: ReactNode[] | undefined;
  let yourTeamDrawn = false;
  const closeColumn = () => {
    if (column === undefined) return;
    drawn.push(
      <div key={`column-${drawn.length}`} className="site-column">
        {column}
      </div>,
    );
    column = undefined;
  };
  const { sections } = page;
  // Whether the page stands its standings beside the latest results anywhere.
  const paired = sections.some(
    (block, n) => block.type === 'recent-results' && sections[n + 1]?.type === 'standings',
  );
  let besideDrawn = false;
  // The season's empty panel is drawn once, however many results blocks the page holds.
  let noGamesDrawn = false;
  // With no banner, the live games stand at the top of the page's first column (2.347).
  // A home of banners only has no column; the banner draws them.
  let liveDrawn = sections.some((block) => block.type === 'banner');
  let bannerDrawn = false;
  let upcomingDrawn = false;
  for (let n = 0; n < sections.length; n++) {
    const block = sections[n];
    if (block === undefined) continue;
    if (block.type === 'banner') {
      closeColumn();
      drawn.push(
        <Fragment key={block.id}>
          {drawBlock(homeViews, block, data, { beside: false, paired, first: !bannerDrawn })}
        </Fragment>,
      );
      bannerDrawn = true;
      continue;
    }
    if (column === undefined) {
      column = [];
      if (!liveDrawn) {
        column.push(<LiveGames key="live-games" data={data} />);
        liveDrawn = true;
      }
      if (!yourTeamDrawn) {
        column.push(<Fragment key="your-team">{data.yourTeam}</Fragment>);
        yourTeamDrawn = true;
      }
    }
    const following = sections[n + 1];
    if (block.type === 'recent-results') {
      // With no games at all, the season's empty panel stands where the results stand.
      if (data.empty && !noGamesDrawn) {
        column.push(<NoGamesPanel key={`${block.id}-none`} data={data} />);
        noGamesDrawn = true;
      }
      if (following?.type === 'standings') {
        column.push(
          <div
            key={block.id}
            className="home-pair"
            data-tables={data.manyTables ? 'many' : 'few'}
            data-live={data.live.length > 0 ? 'true' : undefined}
          >
            {drawBlock(homeViews, block, data, { beside: false, paired })}
            {drawBlock(homeViews, following, data, { beside: !besideDrawn, paired })}
          </div>,
        );
        besideDrawn = true;
        n++;
        continue;
      }
    }
    const first = block.type === 'upcoming' ? !upcomingDrawn : true;
    if (block.type === 'upcoming') upcomingDrawn = true;
    column.push(
      <Fragment key={block.id}>
        {drawBlock(homeViews, block, data, { beside: false, paired, first })}
      </Fragment>,
    );
  }
  closeColumn();
  // A home with no blocks at all still shows the games being played now.
  if (!liveDrawn) {
    column = [<LiveGames key="live-games" data={data} />];
    closeColumn();
  }
  return <main className="site-wide">{drawn}</main>;
}

/** The awards page's blocks, under its heading. */
export function AwardsBlocks({
  page,
  data,
}: {
  readonly page: PageDocument;
  readonly data: AwardsBlockData;
}) {
  return (
    <>
      {page.sections.map((block) => (
        <Fragment key={block.id}>{drawBlock(awardsViews, block, data)}</Fragment>
      ))}
    </>
  );
}

/** The standings page's blocks, under its heading. */
export function StandingsBlocks({
  page,
  data,
}: {
  readonly page: PageDocument;
  readonly data: StandingsBlockData;
}) {
  return (
    <>
      {page.sections.map((block) => (
        <Fragment key={block.id}>{drawBlock(standingsViews, block, data)}</Fragment>
      ))}
    </>
  );
}

/** A team page's blocks, under the team's heading. */
export function TeamBlocks({
  page,
  data,
}: {
  readonly page: PageDocument;
  readonly data: TeamBlockData;
}) {
  return (
    <>
      {page.sections.map((block) => (
        <Fragment key={block.id}>{drawBlock(teamViews, block, data)}</Fragment>
      ))}
    </>
  );
}

/** How Edit site frames one block of a draft page: the block, its place, and it drawn. */
export type BlockFrame = (block: Block, at: number, drawn: ReactNode) => ReactNode;

/**
 * Edit site's mirror (step 2.308): each block of a draft page, hidden ones included, drawn
 * alone from the page's real data and put in its frame, so the admin sees the page they
 * are making. Beside-the-results standings are drawn on their own here.
 */
export function FramedBlocks(
  props:
    | {
        readonly page: 'home';
        readonly document: PageDocument;
        readonly data: HomeBlockData;
        readonly frame: BlockFrame;
      }
    | {
        readonly page: 'awards';
        readonly document: PageDocument;
        readonly data: AwardsBlockData;
        readonly frame: BlockFrame;
      }
    | {
        readonly page: 'standings';
        readonly document: PageDocument;
        readonly data: StandingsBlockData;
        readonly frame: BlockFrame;
      },
) {
  // Inside the editor's page, under its own title: no second level-one heading.
  const place = { beside: false, paired: false, mirrored: true };
  const drawOne = (block: Block): ReactNode => {
    switch (props.page) {
      case 'home':
        return drawBlock(homeViews, block, props.data, place);
      case 'awards':
        return drawBlock(awardsViews, block, props.data, place);
      case 'standings':
        return drawBlock(standingsViews, block, props.data, place);
    }
  };
  return (
    <>
      {props.document.sections.map((block, at) => (
        <Fragment key={block.id}>{props.frame(block, at, drawOne(block))}</Fragment>
      ))}
    </>
  );
}
