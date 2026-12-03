import { pageOf, type PageDocument } from '@srleagues/contracts';
import { leagueApiUrl, leagueUrl, publicViewer } from '@srleagues/core';
import { displayLabels, teamTone } from '@srleagues/site';
import {
  Emblem,
  EmptyPanel,
  FilterToolbar,
  NoValue,
  OptionPicker,
  PageHead,
  Section,
} from '@srleagues/ui';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { notFound, redirect } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { logoAddresses } from '../../server/logos.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { timesAreText } from '../../server/game-when.ts';
import { locale, t } from '../../server/messages.ts';
import { myTeamCookieName } from '../../server/my-team-cookie.ts';
import { playerPageHref } from '../../server/player-address.ts';
import {
  BeingCorrectedNote,
  countBeingCorrected,
  GameList,
  seasonClock,
} from '../schedule-pages/index.ts';
import {
  chooseSeason,
  firstValue,
  isPastSeason,
  parseStage,
  stageOptions,
  stageParam,
  type SearchParams,
} from '../stats-pages/index.ts';
import {
  buildRoster,
  buildTeamGames,
  loadTeamHead,
  seasonFinished,
  loadTeamStats,
  type RosterRowView,
  type RosterView,
  type TeamStatsView,
} from './build-team.ts';
import { chooseMyTeamAction, clearMyTeamAction } from './my-team-actions.ts';
import { staffNumbersAddress } from '../staff-numbers/index.ts';
import { TeamMine } from './my-team-marks.tsx';
import { leagueHomeStayUrl } from './start-page.ts';
import { StaffTeamStats } from './staff-team-stats.tsx';
import { TeamStatsDrawn } from './team-stats-drawn.tsx';
import { teamStatsView } from './team-stats-view.ts';

function RosterTable({
  rows,
  caption,
}: {
  readonly rows: readonly RosterRowView[];
  readonly caption: string;
}) {
  return (
    <div className="ui-table-frame">
      <div className="ui-table-wrap" tabIndex={0} role="region" aria-label={caption}>
        <table className="ui-table">
          <caption className="ui-visually-hidden">{caption}</caption>
          <thead>
            <tr>
              <th scope="col" className="ui-num">
                {t('team.jersey')}
              </th>
              <th scope="col" className="ui-team-cell">
                {t('team.player')}
              </th>
              <th scope="col" className="ui-fit">
                {t('team.role')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td className="ui-num">
                  {row.number === '' ? (
                    // Someone with no number (a coach, say): a dash, never a blank cell.
                    <NoValue word={t('team.noNumber')} />
                  ) : (
                    row.number
                  )}
                </td>
                <th scope="row" className="ui-team-cell">
                  <span dir="auto">{row.name}</span>
                </th>
                <td className="ui-fit">{row.role}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * The one plain sentence of a team with no one to show (step 2.232): true of a roster not
 * entered yet, and never an empty box, which would read as something missing. A roster the
 * league keeps to the team's staff says so instead (step 2.219, S-259).
 */
function NoRosterListed() {
  return <p data-roster-none="">{t('team.rosterNone')}</p>;
}

/** The roster: those on the team now, then those who left. Nothing here reads anything. */
export function RosterSections({ roster }: { readonly roster: RosterView }) {
  if (!roster.shared) {
    return <p data-roster-not-shared="">{t('team.rosterNotShared')}</p>;
  }
  if (roster.current.length === 0 && roster.former.length === 0) {
    return <NoRosterListed />;
  }
  return (
    <div className="ui-stack">
      {roster.current.length === 0 ? (
        <NoRosterListed />
      ) : (
        <RosterTable rows={roster.current} caption={t('team.roster')} />
      )}
      {roster.former.length === 0 ? null : (
        <div>
          <h3>{t('team.rosterFormer')}</h3>
          <RosterTable rows={roster.former} caption={t('team.rosterFormer')} />
        </div>
      )}
    </div>
  );
}

/**
 * The team's statistics as its setting allows: totals always, player lines when shown
 * (team-stats-view.ts words them, team-stats-drawn.tsx draws them). A team with nothing
 * recorded says so in a calm panel, whoever may see its players.
 */
export function TeamStatsSection({ stats }: { readonly stats: TeamStatsView }) {
  return <TeamStatsDrawn view={teamStatsView(stats)} />;
}

/**
 * The team's statistics on its page, and the signed-in request for its hidden players. The
 * page shows the team's totals and says already that its players are not shown: only then
 * can someone see more, and only then does the page ask, after it has arrived, as whoever is
 * signed in here (step 2.46, T-95). A hidden team with nothing recorded sets up no request,
 * so its page tells a visitor nothing of it, not even its address.
 */
export function TeamStatsPart({
  stats,
  staffAddress,
}: {
  readonly stats: TeamStatsView;
  readonly staffAddress: string;
}) {
  const view = teamStatsView(stats);
  const totalsShown = view.kind === 'numbers' && view.totals.length > 0;
  if (stats.playerLinesShown || !totalsShown) return <TeamStatsSection stats={stats} />;
  return (
    <StaffTeamStats address={staffAddress}>
      <TeamStatsSection stats={stats} />
    </StaffTeamStats>
  );
}

/**
 * Whether a team's results stand in the games' column beside the roster, or under both at
 * the page's width. A long roster beside a short list of games to come would leave the
 * games' column empty, so the results fill it; beside a short roster they would run far
 * past it and leave the roster's column empty, so they take the width instead. Reckoned
 * from how tall each is drawn: a row of two boards is about five roster lines.
 */
export function resultsBesideRoster(counts: {
  readonly upcoming: number;
  readonly rosterLines: number;
}): boolean {
  const boardRows = Math.max(1, Math.ceil(counts.upcoming / 2));
  return counts.rosterLines > (boardRows + 1) * 5;
}

/** `/{league}/teams/{team}`: roster, schedule, results and statistics of one team. */
/**
 * A team page's parts, read and drawn once (step 2.307): the page's blocks place them.
 * `games` is the games and the roster laid out as today (which comes first follows the
 * season and the roster's length); `stats` the team's statistics, or nothing in a sport
 * that keeps none.
 */
export type TeamBlockData = {
  readonly games: ReactNode;
  readonly stats: ReactNode;
};

export async function TeamPage({
  league,
  team: teamSlug,
  search,
  draw,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  /** The route's `[team]` value. */
  readonly team: string;
  readonly search: SearchParams;
  /**
   * Draws the parts from the league's team-page document, or its default equal to the page
   * as it was (T-937): the route hands in the blocks, so this page never imports them.
   */
  readonly draw: (page: PageDocument, data: TeamBlockData) => ReactNode;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const { publicStats, publicSchedule, publicTeams, logos } = await webPorts();
  const seasons = await seasonsOfLeague(addressee.id);
  const asked = firstValue(search['season']);
  const season = chooseSeason(seasons, asked);
  if (season === undefined) return notFound();
  const stage = parseStage(firstValue(search[stageParam]));
  // The team's record, its statistics and its roster with the league's name settings, as
  // one snapshot (T-81, record 070): one child is never shown two ways on one page.
  // A sport with no tracker shows no statistics (step 2.291): no player pages to link.
  const playerHref =
    season.finalScoreOnly === true
      ? undefined
      : playerPageHref(addressee, await publicStats.playerPagesOf(addressee.id));
  const read = await publicStats.statisticsOf(
    addressee.id,
    async ({ store, settings, rosterOf }) => {
      const head = await loadTeamHead(store, addressee.id, season.id, teamSlug);
      if (head === undefined) return undefined;
      const stats = await loadTeamStats(store, settings, {
        leagueId: addressee.id,
        seasonId: season.id,
        teamId: head.teamId,
        stage,
        ...(playerHref === undefined ? {} : { playerHref }),
      });
      const roster = await rosterOf(head.teamId, publicViewer(addressee.id));
      return { head, stats, roster: buildRoster(roster) };
    },
  );
  // A season chosen in the header's picker on a team's page keeps the team when it played
  // that season (step 2.172); a season it did not play goes to that season's Teams list,
  // never to "not found" for a team that exists. A wrong team asked with a season lands
  // there too; asked without one it is "not found", as before.
  if (read === undefined && asked !== undefined && asked !== '') {
    return redirect(leagueUrl(addressee, 'teams', season.isCurrent ? {} : { season: season.slug }));
  }
  if (read === undefined) return notFound();
  const { head, stats, roster } = read;
  const clock = seasonClock(
    await publicSchedule.clockOf(addressee.id),
    isPastSeason(seasons, season),
  );
  const schedule = await publicSchedule.scheduleOf(addressee.id, season.id, clock.today);
  const teamLogos = logoAddresses(addressee, await logos.logosOf(addressee.id));
  const games = buildTeamGames(schedule, head.team.slug, clock, addressee, teamLogos.ofTeam);
  const offersMyTeam = (await publicTeams.startPageOf(addressee.id)) === 'myTeam';
  const remembered = (await cookies()).get(myTeamCookieName(addressee.id))?.value;
  const isMine = remembered === head.team.slug;
  const seasonOption = season.isCurrent ? {} : { season: season.slug };
  // The page wears the team's own color, fitted to the league's design so it shows and
  // reads in a light design and a dark one; a team with none wears the league's (2.272).
  const { design, pages } = await siteOfThisRequest(addressee.id, addressee.slug);
  const band = teamTone(head.team.color, design.colors) ?? null;
  // Once the season's last game is final its results come first: there is nothing to come,
  // and an empty schedule above them would only say so (step 2.232).
  const finished = seasonFinished(schedule, clock);
  const resultsBeside = resultsBesideRoster({
    upcoming: games.upcoming.length,
    rosterLines: roster.current.length + roster.former.length,
  });
  // A finished season whose results stand at the page's width has nothing left for the
  // games' column: the roster then takes its place rather than sit beside an empty one.
  const gamesColumnEmpty =
    finished && !resultsBeside && games.upcoming.length === 0 && games.awaiting.length === 0;
  const results = (
    <Section title={t('team.results')}>
      {games.results.length === 0 ? (
        <EmptyPanel text={t('team.noResults')} />
      ) : (
        <GameList
          leagueId={addressee.id}
          games={games.results}
          layout="board"
          across={resultsBeside ? 'pair' : 'two'}
        />
      )}
    </Section>
  );
  return (
    <main>
      <nav className="ui-crumbs">
        <a href={leagueHomeStayUrl(addressee, season.isCurrent ? undefined : season.slug)}>
          {t('team.leagueHome')}
        </a>{' '}
        <a href={leagueUrl(addressee, 'teams', seasonOption)}>{t('team.allTeams')}</a>
      </nav>
      <PageHead
        title={head.team.name}
        kicker={season.name}
        facts={[
          { key: 'seed', label: t('teams.col.seed'), value: head.seedValue },
          { key: 'record', label: t('teams.col.record'), value: head.recordText },
          ...(head.team.divisionName === null
            ? []
            : [
                {
                  key: 'division',
                  label: t('teams.col.division'),
                  value: head.team.divisionName,
                },
              ]),
        ]}
        lead={
          <Emblem
            name={head.team.name}
            color={band?.fill ?? null}
            logo={teamLogos.ofTeam(head.teamId)}
            size="large"
          />
        }
        band={band}
      >
        {/* S-105: the record leaves out a game of this team being corrected; one line says so. */}
        <BeingCorrectedNote count={countBeingCorrected(schedule, clock, head.team.slug)} />
        {/* Whose times these are, for a visitor in another city (step 2.165). */}
        <p className="ui-page-sub" data-times-zone="">
          {timesAreText({ locale, timeZone: clock.timeZone })}
        </p>
        {/* S-87: a team that has left the league keeps its page and results, marked so. */}
        {head.team.left ? (
          <p className="ui-notice" data-team-left={head.team.slug}>
            {t('team.left')}
          </p>
        ) : null}
        {/* What a signed-in member is told of their own team is read after the page, for
            them alone (TeamMine, step 2.168), on the current season's page only: the page is
            the same for everyone. Once it has answered or failed, and for everyone else, the
            device's choice, where the league offers it. */}
        <TeamMine
          address={leagueApiUrl(addressee, ['my-team'])}
          slug={head.team.slug}
          isCurrent={season.isCurrent}
        >
          {offersMyTeam ? (
            isMine ? (
              <form className="team-mine" action={clearMyTeamAction}>
                <input type="hidden" name="league" value={addressee.slug} />
                <input type="hidden" name="team" value={head.team.slug} />
                {season.isCurrent ? null : (
                  <input type="hidden" name="season" value={season.slug} />
                )}
                <p>{t('team.isMine')}</p>
                <button type="submit">{t('team.clearMine')}</button>
              </form>
            ) : (
              <form className="team-mine" action={chooseMyTeamAction}>
                <input type="hidden" name="league" value={addressee.slug} />
                <input type="hidden" name="team" value={head.team.slug} />
                {season.isCurrent ? null : (
                  <input type="hidden" name="season" value={season.slug} />
                )}
                <button type="submit">{t('team.makeMine')}</button>
                <p>{t('team.mineNote')}</p>
              </form>
            )
          ) : null}
        </TeamMine>
      </PageHead>
      {draw(pageOf(pages, 'team'), {
        games: (
          <>
            {/* A finished season beside a short roster: its results first, at the page's width. */}
            {finished && !resultsBeside ? results : null}
            {/* The games come first in the page and sit first on the screen, at every width, so
          the keyboard goes through the page in the order it is read. */}
            <div className="team-layout" data-season-finished={finished ? '' : undefined}>
              {gamesColumnEmpty ? null : (
                <div className="team-games">
                  {finished && resultsBeside ? results : null}
                  {finished && games.upcoming.length === 0 ? null : (
                    <Section title={t('team.schedule')}>
                      {games.upcoming.length === 0 ? (
                        <EmptyPanel
                          text={t('team.noSchedule')}
                          action={{
                            href: leagueUrl(addressee, 'schedule', seasonOption),
                            label: t('home.fullSchedule'),
                          }}
                        />
                      ) : (
                        <GameList
                          leagueId={addressee.id}
                          games={games.upcoming}
                          layout="board"
                          across="pair"
                        />
                      )}
                    </Section>
                  )}
                  {/* A game whose start has passed with no score: a list of its own (step 2.159). */}
                  {games.awaiting.length === 0 ? null : (
                    <Section
                      title={t('schedule.waitingForScore')}
                      kicker={t('schedule.waitingForScore.kicker')}
                    >
                      <div data-awaiting-list="">
                        <GameList
                          leagueId={addressee.id}
                          games={games.awaiting}
                          layout="board"
                          across="pair"
                        />
                      </div>
                    </Section>
                  )}
                  {resultsBeside && !finished ? results : null}
                </div>
              )}
              <div className="team-roster">
                <Section title={t('team.roster')}>
                  <RosterSections roster={roster} />
                </Section>
              </div>
            </div>
            {/* Beside a short roster the results take the page's width, under both columns. */}
            {resultsBeside || finished ? null : results}
          </>
        ),
        stats: (
          <>
            {/* A sport with no tracker keeps no statistics (step 2.291, S-293): no section. */}
            {season.finalScoreOnly === true ? null : (
              <Section title={t('team.stats')}>
                <FilterToolbar label={displayLabels(t).filters}>
                  <OptionPicker
                    id="team-stage"
                    name={stageParam}
                    label={t('stats.showStage')}
                    submitLabel={displayLabels(t).show}
                    action={leagueUrl(addressee, 'team', { team: head.team.slug })}
                    value={stage}
                    options={stageOptions()}
                    keep={seasonOption}
                  />
                </FilterToolbar>
                {stats === undefined ? (
                  <EmptyPanel text={t('team.statsNone')} />
                ) : (
                  <TeamStatsPart
                    stats={stats}
                    staffAddress={staffNumbersAddress(addressee, {
                      page: 'team',
                      season: season.id,
                      team: head.teamId,
                      stage,
                    })}
                  />
                )}
              </Section>
            )}
          </>
        ),
      })}
    </main>
  );
}
