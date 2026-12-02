import type { LeagueRouteProps } from '../../../../features/shell/index.ts';
import { AwardsPage } from '../../../../features/awards-pages/index.ts';
import { AwardsBlocks } from '../../../../features/site-blocks/index.ts';

export default async function Page({
  params,
  searchParams,
}: LeagueRouteProps & {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const { league } = await params;
  return (
    <AwardsPage
      league={league}
      search={await searchParams}
      draw={(page, data) => <AwardsBlocks page={page} data={data} />}
    />
  );
}
