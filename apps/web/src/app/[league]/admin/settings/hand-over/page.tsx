import { HandOverPage } from '../../../../../features/hand-over-area/index.ts';
import type { LeagueRouteProps } from '../../../../../features/shell/index.ts';

export default async function Page({ params }: LeagueRouteProps) {
  const { league } = await params;
  return <HandOverPage league={league} />;
}
