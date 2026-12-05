// A player's page as one viewer may see it (step 2.131; T-758), shared by the page, drawn
// for a visitor whoever asks, and by the staff-numbers read that gives the page a league
// admin's or a team's staff's copy after it has arrived (step 2.176 part 3, T-997).
import { leagueUrl, type LeagueAddressee, type SeasonStage, type Viewer } from '@srleagues/core';
import { displayLabels } from '@srleagues/site';
import { locale, t } from '../../server/messages.ts';
import type { PublicStatsPorts } from '../../server/public-stats.ts';
import type { StatsTableLabels } from '@srleagues/ui';
import { playerPageView, type PlayerPageView } from './player-page-view.ts';

/** The page as drawn, with the words and locale its tables need, so a script can draw it. */
export type PlayerPageDrawnView = PlayerPageView & {
  readonly kind: 'player';
  readonly labels: StatsTableLabels;
  readonly locale: string;
};

/** The view, or undefined where this viewer finds no page ("not found"). */
export async function loadPlayerPage(
  ports: { readonly publicStats: Pick<PublicStatsPorts, 'seasonsOf' | 'playerPageOf'> },
  timeZone: string,
  league: LeagueAddressee & { readonly id: string },
  personId: string,
  viewer: Viewer,
  stage: SeasonStage | undefined,
): Promise<PlayerPageDrawnView | undefined> {
  const [read, allSeasons] = await Promise.all([
    ports.publicStats.playerPageOf(league.id, personId, viewer, stage),
    ports.publicStats.seasonsOf(league.id),
  ]);
  if (!read.ok) return undefined;
  // A season of a sport with no tracker keeps no statistics (step 2.291, S-293): it is not
  // on the page, and a player with no other season has no page.
  const noStats = new Set(allSeasons.filter((s) => s.finalScoreOnly === true).map((s) => s.id));
  const seasons = read.value.seasons.filter((season) => !noStats.has(season.seasonId));
  if (seasons.length === 0) return undefined;
  const view = playerPageView(
    { ...read.value, seasons },
    (game) => leagueUrl(league, 'game', { game }),
    timeZone,
  );
  return { ...view, kind: 'player', labels: displayLabels(t).stats, locale };
}
