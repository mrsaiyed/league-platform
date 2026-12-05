import { LiveServiceMark, SchedulePage } from '../../../../features/schedule-pages/index.ts';
import type { LeagueRouteProps } from '../../../../features/shell/index.ts';

export default async function Page({
  params,
  searchParams,
}: LeagueRouteProps & {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const { league } = await params;
  // Where the app runs on the real service, the page listens to its live scores there (step 2.124).
  return (
    <>
      <SchedulePage league={league} search={await searchParams} />
      <LiveServiceMark />
    </>
  );
}
