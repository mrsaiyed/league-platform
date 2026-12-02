import { OwnTextPageView } from '../../../../features/league-texts/index.ts';
import type { LeagueRouteProps } from '../../../../features/shell/index.ts';

export default async function Page({ params }: LeagueRouteProps) {
  const { league } = await params;
  return <OwnTextPageView league={league} page="rules" />;
}
