// The admin's home, its own reads (step 2.129, part 1): the season picker, "To do",
// "Today and next", "This season" and the first-time list. Every read is a command that
// applies its own role rule; a refused read leaves its lines out, and admin-home.ts keeps
// only the lines whose screen this person has.
import {
  getScheduleDraft,
  leagueUrl,
  listGamesNeedingResult,
  listMyGames,
  listPeople,
  listPostponedGames,
  type LeagueAddressee,
  type MyGame,
} from '@srleagues/core';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { gameWhenText, type LeagueTimes } from '../../server/game-when.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { locale, t, type TextKey } from '../../server/messages.ts';
import { seasonSettingsAddress, visibilityAnchor } from '../season-settings/index.ts';
import { chooseSeason } from '../stats-pages/index.ts';
import {
  firstSteps,
  schedulePublished,
  seasonTally,
  todoArea,
  todoLines,
  type FirstStepKind,
  type TodoKind,
  type TodoLine,
} from './admin-home.ts';

/** The anchors of the Games screen the home's buttons land on (passed in by the route). */
export type HomeAnchors = { readonly needsResult: string; readonly waiting: string };

const todoText: Readonly<Record<TodoKind, readonly [TextKey, TextKey]>> = {
  'needs-result': ['admin.home.todo.needsResultOne', 'admin.home.todo.needsResult'],
  'no-time': ['admin.home.todo.noTimeOne', 'admin.home.todo.noTime'],
  unpublished: ['admin.home.todo.unpublishedOne', 'admin.home.todo.unpublished'],
  postponed: ['admin.home.todo.postponedOne', 'admin.home.todo.postponed'],
  'walk-ups': ['admin.home.todo.walkUpsOne', 'admin.home.todo.walkUps'],
};

/** The most walk-up players counted; beyond it the line says "{walkUpsCounted}+". */
const walkUpsCounted = 100;

const stepText: Readonly<Record<FirstStepKind, TextKey>> = {
  'publish-league': 'admin.home.first.publishLeague',
  'settle-season': 'admin.home.first.settleSeason',
  'add-teams': 'admin.home.first.addTeams',
  'build-schedule': 'admin.home.first.buildSchedule',
  'show-season': 'admin.home.first.showSeason',
  'publish-schedule': 'admin.home.first.publishSchedule',
};

const statusText: Readonly<Record<string, TextKey>> = {
  scheduled: 'admin.home.status.scheduled',
  live: 'admin.home.status.live',
  final: 'admin.home.status.final',
  forfeit: 'admin.home.status.final',
  postponed: 'admin.home.status.postponed',
  cancelled: 'admin.home.status.cancelled',
};

export async function AdminHomeBoard({
  view,
  asked,
  anchors,
}: {
  readonly view: LeagueView;
  /** The `?season=` of the home's address, if any. */
  readonly asked: string | undefined;
  readonly anchors: HomeAnchors;
}) {
  const league = view.context.league;
  const areas = view.areas;
  const ports = await webPorts();
  const context = commandContextOf(view.context);
  const holder = await ports.accessOf(context);
  // Only the seasons this person may be told of (the port's own rule, P4 §4).
  const seasons = await ports.scheduleAdmin.seasonsOf(league.id, holder);
  const chosen = chooseSeason(seasons, asked);
  const season = seasons.find((s) => s.id === chosen?.id);
  const [drafted, seasonTeams, needs, postponed, listed, names, clock, walkUps] = await Promise.all(
    [
      season === undefined
        ? undefined
        : getScheduleDraft(context, { seasonId: season.id }, ports.scheduleAdmin.deps),
      season === undefined ? [] : ports.scheduleAdmin.teamsOf(league.id, season.id),
      listGamesNeedingResult(context, {}, ports.games.deps),
      listPostponedGames(context, {}, ports.games.deps),
      listMyGames(context, {}, ports.games.deps),
      ports.games.namesOf(league.id),
      ports.publicSchedule.clockOf(league.id),
      // People's own list of walk-ups (step 2.129 part 2): empty for a role that may not see
      // ages (people.read_sensitive), refused to one without people.read.
      areas.includes('people')
        ? listPeople(
            context,
            { walkUps: true, limit: walkUpsCounted, privateFields: true },
            ports.adminPeople.deps,
          )
        : undefined,
    ],
  );
  const draft = drafted?.ok === true ? drafted.value : undefined;
  // Every line counts the chosen season, as the picker says (step 2.129 fix 1, T-871).
  const inSeason = (game: { readonly seasonId: string }) =>
    season === undefined || game.seasonId === season.id;
  const lines = todoLines(
    {
      'needs-result': needs.ok ? needs.value.games.filter(inSeason).length : null,
      'no-time': draft === undefined ? null : draft.undated.length,
      unpublished: draft === undefined ? null : draft.toPublish,
      postponed: postponed.ok ? postponed.value.filter(inSeason).length : null,
      'walk-ups': walkUps?.ok === true ? walkUps.value.length : null,
    },
    areas,
  );
  // Told only to someone the draft is refused to: what visitors see of the season.
  const shown =
    season === undefined || draft !== undefined || !season.isPublic
      ? undefined
      : await ports.publicSchedule.scheduleOf(league.id, season.id, clock.today);
  const publicGames =
    shown === undefined
      ? 0
      : shown.unplacedGames.length + shown.rounds.reduce((n, r) => n + r.games.length, 0);
  const teams = seasonTeams.filter((team) => !team.removed && !team.left).length;
  const tally =
    draft === undefined ? undefined : seasonTally(draft.published.games, draft.undated.length);
  const steps = firstSteps(
    {
      leaguePublished: league.status !== 'draft',
      season:
        season === undefined
          ? null
          : {
              isPublic: season.isPublic,
              teams,
              games: (draft?.result.games.length ?? 0) + (draft?.undated.length ?? 0),
              published: schedulePublished(
                draft === undefined
                  ? undefined
                  : {
                      hasRevision: draft.latestRevision !== null,
                      publishedGames: draft.published.games.length,
                    },
                publicGames,
              ),
            },
    },
    areas,
  );
  const games = listed.ok ? listed.value.games : [];
  const today = games.filter((g) => g.isToday);
  const nextDay = today.length > 0 ? undefined : games[0]?.day;
  const shownGames = today.length > 0 ? today : games.filter((g) => g.day === nextDay);
  const times: LeagueTimes = { locale, timeZone: clock.timeZone };
  const home = leagueUrl(league, 'admin');
  return (
    <>
      {steps === null ? null : (
        <section aria-labelledby="staff-home-first" data-first-steps="">
          <h2 id="staff-home-first" className="staff-label">
            {t('admin.home.first.title')}
          </h2>
          <ol className="staff-home-list">
            {steps.map((step) => (
              <li key={step.kind} data-step={step.kind} data-done={step.done ? 'yes' : 'no'}>
                <a href={stepHref(step.kind, league, season?.slug)}>
                  <span aria-hidden="true">{step.done ? '✓' : '○'}</span> {t(stepText[step.kind])}
                  {step.done ? (
                    <span className="staff-quiet"> {t('admin.home.first.done')}</span>
                  ) : null}
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}
      {!areas.some((area) => Object.values(todoArea).includes(area)) ? null : (
        <section aria-labelledby="staff-home-todo" data-todo="">
          <h2 id="staff-home-todo" className="staff-label">
            {t('admin.home.todo.title')}
          </h2>
          {lines.length === 0 ? (
            <p className="staff-quiet">{t('admin.home.todo.none')}</p>
          ) : (
            <ul className="staff-home-list">
              {lines.map((line) => (
                <li key={line.kind} data-todo-kind={line.kind}>
                  <a className="ui-button" href={todoHref(line, league, season?.slug, anchors)}>
                    {line.count === 1
                      ? t(todoText[line.kind][0])
                      : t(todoText[line.kind][1], {
                          count:
                            line.kind === 'walk-ups' && line.count >= walkUpsCounted
                              ? `${walkUpsCounted}+`
                              : String(line.count),
                        })}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {listed.ok ? (
        <section aria-labelledby="staff-home-today" data-today="">
          <h2 id="staff-home-today" className="staff-label">
            {today.length > 0 || nextDay === undefined
              ? t('admin.home.today.title')
              : t('admin.home.today.next')}
          </h2>
          {shownGames.length === 0 ? (
            <p className="staff-quiet">{t('admin.home.today.none')}</p>
          ) : (
            <ul className="staff-home-list">
              {shownGames.map((game) => (
                <li key={game.id} data-home-game={game.id}>
                  {gameLine(game, names.teams, names.scorekeepers[game.id] ?? [], times)}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
      {season === undefined || tally === undefined ? null : (
        <section aria-labelledby="staff-home-numbers" data-this-season="">
          <h2 id="staff-home-numbers" className="staff-label">
            {t('admin.home.season.title', { season: season.name })}
          </h2>
          <ul className="staff-home-list">
            <li>{t('admin.home.season.teams', { count: String(teams) })}</li>
            <li>
              {t('admin.home.season.games', {
                played: String(tally.played),
                total: String(tally.total),
              })}
            </li>
          </ul>
        </section>
      )}
    </>
  );
}

function gameLine(
  game: MyGame,
  teams: Readonly<Record<string, string>>,
  scorers: readonly string[],
  times: LeagueTimes,
): string {
  const status = statusText[game.status];
  return t('admin.home.today.game', {
    home: teams[game.homeTeamId] ?? '',
    away: teams[game.awayTeamId] ?? '',
    when: gameWhenText(game.startsAt, times, { today: game.isToday }),
    status: status === undefined ? '' : t(status),
    scorer: scorers.filter((s) => s !== '').join(', ') || t('admin.home.today.noScorer'),
  });
}

function scheduleOf(league: LeagueAddressee, season: string | undefined): string {
  const address = leagueUrl(league, 'admin-area', { area: 'schedule' });
  return season === undefined
    ? address
    : `${address}?${new URLSearchParams({ season }).toString()}`;
}

function todoHref(
  line: TodoLine,
  league: LeagueAddressee,
  season: string | undefined,
  anchors: HomeAnchors,
): string {
  const games = leagueUrl(league, 'admin-area', { area: 'games' });
  if (line.kind === 'needs-result') return `${games}#${anchors.needsResult}`;
  if (line.kind === 'postponed') return `${games}#${anchors.waiting}`;
  // People's own list of them, as its "Added at the scorer's table" button opens it.
  if (line.kind === 'walk-ups') {
    return leagueUrl(league, 'admin-area', { area: 'people', query: { added: 'table' } });
  }
  return scheduleOf(league, season);
}

function stepHref(
  kind: FirstStepKind,
  league: LeagueAddressee,
  season: string | undefined,
): string {
  switch (kind) {
    case 'publish-league':
      return leagueUrl(league, 'admin-area', { area: 'settings' });
    case 'settle-season':
      return leagueUrl(league, 'admin-area', { area: 'season' });
    case 'add-teams':
      return leagueUrl(league, 'admin-area', { area: 'teams' });
    case 'show-season':
      return season === undefined
        ? leagueUrl(league, 'admin-area', { area: 'season' })
        : `${seasonSettingsAddress(league, season)}#${visibilityAnchor}`;
    case 'build-schedule':
    case 'publish-schedule':
      return scheduleOf(league, season);
  }
}
