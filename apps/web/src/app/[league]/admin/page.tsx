import { RecentActivity } from '../../../features/access-area/index.ts';
import { waitingListAnchor } from '../../../features/games-area/index.ts';
import type { LeagueRouteProps } from '../../../features/shell/index.ts';
import { needsResultAnchor, StaffHome } from '../../../features/staff/index.ts';
import { firstValue } from '../../../features/stats-pages/index.ts';
import { MyGamesPage, scoresOnly } from '../../../features/tracker/index.ts';
import { loadLeaguePage } from '../../../server/load-league-page.ts';

/**
 * The admin's home; for someone who only scores, their games and nothing else (P4 §4).
 * Someone not signed in is sent to sign in and brought back here (step 2.33). `?season=`
 * picks the season its lines are about (step 2.129); its search box posts (T-870).
 */
export default async function Page({
  params,
  searchParams,
}: LeagueRouteProps & {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const { league } = await params;
  const view = await loadLeaguePage(league, 'admin', null, {});
  if (scoresOnly(view.areas)) return <MyGamesPage view={view} />;
  const query = await searchParams;
  return (
    <StaffHome
      view={view}
      asked={firstValue(query['season'])}
      anchors={{ needsResult: needsResultAnchor, waiting: waitingListAnchor }}
      recent={<RecentActivity view={view} />}
    />
  );
}
