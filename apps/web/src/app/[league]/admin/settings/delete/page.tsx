import { DeleteLeaguePage } from '../../../../../features/delete-league-area/index.ts';
import type { LeagueRouteProps } from '../../../../../features/shell/index.ts';

export default async function Page({ params }: LeagueRouteProps) {
  const { league } = await params;
  return <DeleteLeaguePage league={league} />;
}
