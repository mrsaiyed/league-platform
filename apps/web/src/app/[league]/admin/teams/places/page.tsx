import type { LeagueRouteProps } from '../../../../../features/shell/index.ts';
import { SchoolPlacesPage } from '../../../../../features/school-places/index.ts';
import type { SearchProps } from '../../../../../features/teams-area/index.ts';

export default async function Page({ params, searchParams }: LeagueRouteProps & SearchProps) {
  const { league } = await params;
  return <SchoolPlacesPage league={league} query={await searchParams} />;
}
