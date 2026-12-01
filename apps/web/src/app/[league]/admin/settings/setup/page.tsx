import { SetupPage, type SetupQuery } from '../../../../../features/league-setup/index.ts';
import type { LeagueRouteProps } from '../../../../../features/shell/index.ts';

/** League settings → Set-up (step 2.269): the short set-up of a league not set up yet. */
export default async function Page({
  params,
  searchParams,
}: LeagueRouteProps & { readonly searchParams: Promise<SetupQuery> }) {
  const { league } = await params;
  return <SetupPage league={league} query={await searchParams} />;
}
