// Drawing a page from its document (T5 §3, T-937, step 2.307): the blocks in their order.
// On the home page a banner spans the page and every other run of blocks stands in the
// page's column; the latest results followed at once by the standings stand side by side
// (today's pair), the standings' column filled out with the leaders that fit. With the
// default document this draws the page exactly as it was drawn before documents existed.
import type { PageDocument } from '@srleagues/contracts';
import { Fragment, type ReactNode } from 'react';
import type { AwardsBlockData, HomeBlockData } from './block-data.ts';
import { NoGamesPanel } from './recent-results/recent-results-block.tsx';
import { awardsViews, drawBlock, homeViews } from './registry.tsx';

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
  for (let n = 0; n < sections.length; n++) {
    const block = sections[n];
    if (block === undefined) continue;
    if (block.type === 'banner') {
      closeColumn();
      drawn.push(<Fragment key={block.id}>{drawBlock(homeViews, block, data)}</Fragment>);
      continue;
    }
    if (column === undefined) {
      column = [];
      if (!yourTeamDrawn) {
        column.push(<Fragment key="your-team">{data.yourTeam}</Fragment>);
        yourTeamDrawn = true;
      }
    }
    const following = sections[n + 1];
    if (block.type === 'recent-results') {
      // With no games at all, the season's empty panel stands where the results stand.
      if (data.empty) column.push(<NoGamesPanel key={`${block.id}-none`} data={data} />);
      if (following?.type === 'standings') {
        column.push(
          <div
            key={block.id}
            className="home-pair"
            data-tables={data.manyTables ? 'many' : 'few'}
            data-live={data.live.length > 0 ? 'true' : undefined}
          >
            {drawBlock(homeViews, block, data)}
            {drawBlock(homeViews, following, data, { beside: true })}
          </div>,
        );
        n++;
        continue;
      }
    }
    column.push(<Fragment key={block.id}>{drawBlock(homeViews, block, data)}</Fragment>);
  }
  closeColumn();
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
