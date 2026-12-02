import type { LeagueRouteProps } from '../../../../features/shell/index.ts';
import { SponsorsPage } from '../../../../features/sponsors-pages/index.ts';

export default async function Page({
  params,
  searchParams,
}: LeagueRouteProps & {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const { league } = await params;
  return <SponsorsPage league={league} search={await searchParams} />;
}
