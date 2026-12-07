import { leagueUrl } from '@srleagues/core';
import { pageOf, type PageDocument } from '@srleagues/contracts';
import { EmptyPanel, Hero } from '@srleagues/ui';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { webPorts } from '../../server/container.ts';
import { crestAddress, logoAddresses } from '../../server/logos.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { shownSponsors } from '../../server/sponsors.ts';
import { leagueSites, siteOf } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { timesAreText } from '../../server/game-when.ts';
import { locale, t } from '../../server/messages.ts';
import {
  buildStandingsViews,
  chooseSeason,
  firstValue,
  fitHomeLeaders,
  isPastSeason,
  homeAcrossRoom,
  homeLeadersStateOf,
  type SearchParams,
  type StandingsTableView,
} from '../stats-pages/index.ts';
import { countBeingCorrected } from './being-corrected-note.tsx';
import { buildHomeNumbers } from './build-home-numbers.ts';
import { buildHomeGames, seasonClock } from './build-schedule.ts';
import { homeLeadersPlace, homeNextGames, homeNextTitle, homeResults } from './home-lists.ts';
import {
  awardsLinkOf,
  championsOf,
  pageHoldsChampions,
  pageHoldsSeasonAwards,
} from '../awards-pages/index.ts';
import type { DrawPage, HomeBlockData } from './home-block-data.ts';

/** The columns the home page's compact standings keep. */
const compactColumns: readonly string[] = ['played', 'wins', 'losses', 'winPercentage'];

/**
 * A division's table cut down to the few columns that fit beside the games, with each
 * level-teams note cut to its first sentence where it was made (step 2.198): who is level
 * and on what; "See the full standings" leads to the reasons.
 */
export function compactStandings(table: StandingsTableView): StandingsTableView {
  const kept = new Set(compactColumns);
  return {
    ...table,
    // Games played is left off on a phone: the small table fits beside the name there.
    columns: table.columns
      .filter((c) => kept.has(c.key))
      .map((c) => (c.narrow === 'left-out' ? { ...c, narrow: 'wide-only' as const } : c)),
    footnotes: table.briefFootnotes,
  };
}

/**
 * `/{league}`: a hero with the league's name, the season and two ways on, and the game
 * being played now beside it when there is one; the season in four numbers; the next
 * games as scoreboards, when any are coming; then the latest games (decided ones first)
 * beside the compact standings; and one call to action near the foot. The season is picked
 * in the header.
 */
export async function HomePage({
  league,
  search,
  yourTeam = null,
  draw,
  document,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
  /**
   * The person's own team, or this device's, at the top of the column: drawn by the page's
   * script after it has arrived (team-pages, YourTeamLine; step 2.168), so nothing here
   * reads anyone's.
   */
  readonly yourTeam?: ReactNode;
  /**
   * Draws the page from its document with the data read here: the route hands in the
   * blocks (site-blocks), so this page never imports them (step 2.307).
   */
  readonly draw: DrawPage<HomeBlockData>;
  /**
   * The document `draw` will draw when it is not the published one (Edit site's draft): what
   * only some blocks need (the champions, the bracket) is read for it.
   */
  readonly document?: PageDocument | undefined;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const { name, design, texts, pages } = await siteOf(addressee, await leagueSites());
  // The league's own line under its name (step 2.285), else ours.
  const description = texts?.description ?? undefined;
  const { publicStats, publicSchedule, logos, awards, sponsors } = await webPorts();
  const seasons = await seasonsOfLeague(addressee.id);
  const asked = firstValue(search['season']);
  const season = chooseSeason(seasons, asked);
  if (season === undefined && asked !== undefined && asked !== '') return notFound();
  if (season === undefined) {
    return (
      <main className="site-wide">
        <Hero title={name} text={description} columnClass="site-column" />
        <div className="site-column home-alone">
          <EmptyPanel text={t('home.noSeason')} />
        </div>
      </main>
    );
  }
  const clock = seasonClock(
    await publicSchedule.clockOf(addressee.id),
    isPastSeason(seasons, season),
  );
  const schedule = await publicSchedule.scheduleOf(addressee.id, season.id, clock.today);
  if (schedule === undefined) return notFound();
  const standings = await publicStats.standingsOf(addressee.id, season.id);
  const tables = standings.ok
    ? buildStandingsViews(standings.value, clock.timeZone, (team) =>
        leagueUrl(addressee, 'team', {
          team,
          ...(season.isCurrent ? {} : { season: season.slug }),
        }),
      )
    : [];
  const games = buildHomeGames(
    schedule,
    clock,
    addressee,
    logoAddresses(addressee, await logos.logosOf(addressee.id)).ofTeam,
  );
  const askedSeason = asked === undefined || asked === '' ? undefined : asked;
  const hasStandings = tables.some((table) => table.rows.length > 0);
  const empty =
    games.recent.length === 0 && games.upcoming.length === 0 && games.awaiting.length === 0;
  // A game being played now comes first: in the hero, under its own heading.
  const live = games.upcoming.filter((game) => game.status === 'live');
  const next = homeNextGames(games.upcoming);
  const results = homeResults(
    games.recent,
    tables.map((table) => ({ rows: table.rows.length, hasNotes: table.footnotes.length > 0 })),
  );
  const compacted = tables.map(compactStandings);
  // Every column any of the home's tables draws, once each, in the order first drawn.
  const keyColumns = [
    ...new Map(compacted.flatMap((table) => table.columns).map((c) => [c.key, c])).values(),
  ];
  const tableHeights = tables
    .filter((table) => table.rows.length > 0)
    .map((table) => ({ rows: table.rows.length, hasNotes: table.footnotes.length > 0 }));
  // The season's leaders, as the statistics page reads them: names by the league's name
  // setting, and nobody from a team whose numbers are staff only. A read that fails
  // leaves the leaders out; it never takes the page down.
  // A sport with no tracker keeps no statistics (step 2.291, S-293): no leaders.
  const { leaders, waitFor: leadersWaitFor } =
    season.finalScoreOnly === true
      ? { leaders: [], waitFor: null }
      : await homeLeadersStateOf(publicStats, {
          leagueId: addressee.id,
          seasonId: season.id,
          // A completed season's leaders wait for no more games (S-258).
          seasonOver: season.completed === true,
        });
  const leadersPlace = homeLeadersPlace(empty ? 0 : results.length, tableHeights, leaders.length);
  // A whole place at a time: a shared place the room cannot hold is left to one line.
  const leadersBeside = fitHomeLeaders(leaders, leadersPlace.beside);
  const leadersAcross = fitHomeLeaders(leaders, Math.min(leadersPlace.across, homeAcrossRoom));
  // No standings beside the latest results (a league's own document): every leader that
  // fits across the page, since none stand beside the standings then (S-301).
  const leadersAlone = fitHomeLeaders(leaders, homeAcrossRoom);
  const statsHref = leagueUrl(addressee, 'stats', { season: askedSeason });
  const teamCount = tables.reduce((sum, table) => sum + table.rows.length, 0);
  const scheduleHref = leagueUrl(addressee, 'schedule', { season: askedSeason });
  const standingsHref = leagueUrl(addressee, 'standings', { season: askedSeason });
  const teamsHref = leagueUrl(addressee, 'teams', { season: askedSeason });
  const manyTables = tables.length > 2;
  // A level-teams note the home page shortened: the whole of it is on the standings page.
  const shortened = tables.some((table) =>
    table.briefFootnotes.some((note, n) => note.text !== table.footnotes[n]?.text),
  );
  // The season's "Awards" (step 2.282): only when the league's switch is on and the season
  // has awards.
  const awardWeeks = await awards.seasonAwardsOf(addressee.id, season.id);
  const awardsHref = awardsLinkOf(addressee, season, awardWeeks);
  // The season's sponsors (step 2.283): only when the league's switch is on and the season
  // shown has sponsors; the whole list is also on the sponsors page.
  const seasonSponsors = shownSponsors(
    addressee,
    (await sponsors.seasonSponsorsOf(addressee.id, season.id)) ?? [],
  );
  const sponsorsHref = leagueUrl(addressee, 'sponsors', { season: askedSeason });
  // What only some blocks draw is read only for a page that holds them (step 2.307 part c):
  // the league's champions, the season's bracket.
  const homePage = pageOf(pages, 'home');
  const drawnPage = document ?? homePage;
  const champions = pageHoldsChampions(drawnPage)
    ? await championsOf(addressee.id, seasons, awards.seasonHonoursOf)
    : [];
  const honours = pageHoldsSeasonAwards(drawnPage)
    ? ((await awards.seasonHonoursOf(addressee.id, season.id)) ?? [])
    : [];
  const bracket = drawnPage.sections.some((block) => block.type === 'bracket')
    ? await publicSchedule.bracketOf(addressee.id, season.id)
    : undefined;
  // The page is drawn from the league's published home document, or from the default
  // equal to the page as it was before documents existed (step 2.307, T-937).
  const data: HomeBlockData = {
    name,
    description,
    seasonName: season.name,
    colors: design.colors,
    leagueId: addressee.id,
    live,
    next,
    coming: games.upcoming.filter((g) => g.status === 'scheduled' && g.awaiting !== true),
    nextTitle: homeNextTitle(next),
    awaiting: games.awaiting,
    recent: games.recent,
    results,
    empty,
    manyTables,
    hasStandings,
    tables,
    compacted,
    keyColumns,
    beingCorrected: countBeingCorrected(schedule, clock),
    shortened,
    numbers: buildHomeNumbers(schedule, clock, teamCount),
    timesText: timesAreText({ locale, timeZone: clock.timeZone }),
    leadersBeside,
    leadersAcross,
    leadersAlone,
    leadersWaitFor,
    sponsors: seasonSponsors,
    awardWeeks: awardWeeks ?? [],
    champions,
    leagueMark: {
      name,
      crest:
        champions.length === 0 ? null : crestAddress(addressee, await logos.crestOf(addressee.id)),
    },
    honours,
    bracket,
    hrefs: {
      schedule: scheduleHref,
      standings: standingsHref,
      teams: teamsHref,
      stats: statsHref,
      sponsors: sponsorsHref,
      awards: awardsHref,
    },
    yourTeam,
  };
  return draw(homePage, data);
}
