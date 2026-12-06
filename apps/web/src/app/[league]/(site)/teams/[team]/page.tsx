import type { Metadata } from 'next';
import { TeamBlocks } from '../../../../../features/site-blocks/index.ts';
import { TeamPage, teamPreview } from '../../../../../features/team-pages/index.ts';

type TeamRouteProps = {
  readonly params: Promise<{ readonly league: string; readonly team: string }>;
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
};

/** The team's own name and the league's in the tab and the preview (step 2.345, T-1079). */
export async function generateMetadata({
  params,
  searchParams,
}: TeamRouteProps): Promise<Metadata> {
  const { league, team } = await params;
  return teamPreview(league, team, await searchParams);
}

export default async function Page({ params, searchParams }: TeamRouteProps) {
  const { league, team } = await params;
  return (
    <TeamPage
      league={league}
      team={team}
      search={await searchParams}
      draw={(page, data) => <TeamBlocks page={page} data={data} />}
    />
  );
}
