// A team page's blocks (T5 §3, step 2.307; its own file since step 2.364, T-1151): the
// three types a team page may hold (pageBlockTypes), and only theirs, so the team page's
// scripts carry no other block's.
import type { PageDocument } from '@srleagues/contracts';
import { Fragment } from 'react';
import type { TeamBlockData } from './block-data.ts';
import { drawBlock, type ViewsOf } from './draw-block.tsx';
import { TeamGamesBlock } from './team-games/team-games-block.tsx';
import { TeamStatsBlock } from './team-stats/team-stats-block.tsx';
import { TextBlock } from './text/text-block.tsx';

export const teamViews: ViewsOf<'team'> = {
  'team-games': (_, data) => <TeamGamesBlock data={data} />,
  'team-stats': (_, data) => <TeamStatsBlock data={data} />,
  text: (block) => <TextBlock options={block.options} />,
};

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
