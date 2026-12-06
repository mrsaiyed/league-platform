// A team page's tab title and link preview (step 2.345, T-1079, S-396): the team's own name
// and the league's, "Harbor Hawks · Harbor City League", not the word "Team". Read as a
// visitor, as the team's page is, for the season the address asks for: a team the page
// does not show previews as our site's name only (review L6), as a missing game does.
import type { Metadata } from 'next';
import { webPorts } from '../../server/container.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { leagueView } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { leaguePageMetadata, notTherePreview } from '../shell/index.ts';
import { chooseSeason, firstValue, type SearchParams } from '../stats-pages/index.ts';
import { loadTeamHead } from './build-team.ts';

/** The team page's metadata: its whole title (absolute, no template) and its preview. */
export function teamPageMetadata(teamName: string, leagueName: string): Metadata {
  const words = { name: teamName, sentence: t('page.preview.team', { league: leagueName }) };
  const metadata = leaguePageMetadata(leagueName, words);
  const title = t('page.title', { page: teamName, league: leagueName });
  return { ...metadata, title: { absolute: title } };
}

export async function teamPreview(
  league: string,
  teamSlug: string,
  search: SearchParams,
): Promise<Metadata> {
  const view = await leagueView(league, 'site');
  if (view === null) return {};
  const addressee = view.context.league;
  const season = chooseSeason(await seasonsOfLeague(addressee.id), firstValue(search['season']));
  if (season === undefined) return notTherePreview;
  const { publicStats } = await webPorts();
  const [head, site] = await Promise.all([
    publicStats.statisticsOf(addressee.id, ({ store }) =>
      loadTeamHead(store, addressee.id, season.id, teamSlug),
    ),
    siteOfThisRequest(addressee.id, addressee.slug),
  ]);
  if (head === undefined) return notTherePreview;
  return teamPageMetadata(head.team.name, site.name);
}
