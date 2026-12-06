// A game as it stands at one sequence number (T6 §6; T-117, T-118, T-119): what a
// viewer's page adopts on arriving, on finding a gap, or when it cannot hold a live
// connection, and what every live message is cut from (liveMessageOf). Names come only
// through the one name function and the team's statistics setting (T-81, T-87, S-22):
// a team whose player lines this viewer may not see has no players here, and the
// latest play names nobody unless both teams' lines are shown, because one live
// channel carries it to every viewer (the contract's LatestPlay).
//
// The web app reads it as a visitor (publicViewer), so it is the same for everyone
// and may be cached for two seconds (T-119, record 039); a richer view belongs to the
// signed-in game page (readGamePage).
import {
  defaultSeasonRules,
  SnapshotFoulRules,
  upgradeSeasonRules,
  type ClockReference,
  type GameSnapshot,
  type GameStatus,
  type LatestPlay,
  type LiveMessage,
  type RecentPlay,
  recentPlaysMax,
} from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import { fail, ok, type Result } from '../../../command/index.ts';
import { showName, statsShown, takenOff, type TeamStatsSetting } from '../../people/index.ts';
import type { GamePageTeam, GamePersonRecord, GameSnapshotStore } from '../read-ports.ts';
import { boxScoreColumns } from '../box-score-columns.ts';
import { rulesOfGame } from '../season-rules-of.ts';
import { statisticsKept } from '../statistics-kept.ts';
import type { GameViewing } from './read-game-page.ts';

export type ReadGameSnapshotError = { readonly code: 'game-not-found' };

/**
 * A player's key in one game's public snapshot (T-462, step 2.225): made on the server
 * under a secret only it holds, the same for one player all through one game, different
 * in every other game, and never their person's or roster place's id, which no public
 * answer carries. Core is handed it and holds no secret; it must give a UUID-shaped text
 * (T-463), so a page opened before the key existed still reads the snapshot.
 */
export type PlayerKeyOf = (gameId: string, playerId: string) => string;

type Side = basketball.Side;
const sides: readonly Side[] = ['home', 'away'];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const jerseyPattern = /^(?:0|00|[1-9][0-9]?)$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const short = (text: string) => text.slice(0, 120);

/**
 * The saved state as the engine's document, or undefined when there is none or it is
 * not one the engine can read: the snapshot then stands on the game's own row.
 */
function engineState(stored: unknown): basketball.GameState | undefined {
  if (!isRecord(stored) || stored['version'] !== 1 || !Array.isArray(stored['plays'])) {
    return undefined;
  }
  const rules = stored['rules'];
  const clock = stored['clock'];
  if (!isRecord(rules) || typeof rules['periods'] !== 'number') return undefined;
  if (!isRecord(clock) || typeof clock['remainingMs'] !== 'number') return undefined;
  return stored as basketball.GameState;
}

function derived(state: basketball.GameState | undefined): basketball.Derived | undefined {
  if (state === undefined) return undefined;
  try {
    return basketball.derive(state);
  } catch {
    return undefined;
  }
}

/**
 * Halves or quarters: the saved state's once the tracker has the game, else the rules the
 * game is played under (its own or its season's, the starting set when none are stored),
 * so a halves game never shows a quarter before its first play is saved.
 */
function periodsOf(state: basketball.GameState | undefined, rules: unknown): 2 | 4 {
  if (state !== undefined) return state.rules.periods === 2 ? 2 : 4;
  const read = rules === null || rules === undefined ? undefined : upgradeSeasonRules(rules);
  const periods =
    read?.ok === true ? read.rules.gameFormat.periods : defaultSeasonRules().gameFormat.periods;
  return periods === 2 ? 2 : 4;
}

/** The three statuses a viewer knows: a decided game is final, anything not begun is scheduled. */
function statusOf(status: string): GameStatus {
  if (status === 'live') return 'live';
  if (status === 'final' || status === 'forfeit') return 'final';
  return 'scheduled';
}

function clockOf(state: basketball.GameState | undefined): ClockReference {
  if (state === undefined) return { state: 'stopped', remainingMs: 0 };
  const remainingMs = whole(state.clock.remainingMs);
  return state.clock.running
    ? { state: 'running', remainingMs, asOf: whole(state.clock.anchorAt) }
    : { state: 'stopped', remainingMs };
}

const playTypeOf = (type: string): LatestPlay['type'] => {
  switch (type) {
    case 'score':
    case 'unscore':
    case 'foul':
    case 'unfoul':
    case 'turnover':
    case 'unturnover':
    case 'timeout':
    case 'untimeout':
    case 'sub':
    case 'period':
      return type;
    case 'team-turnover':
      return 'turnover';
    case 'team-unturnover':
      return 'unturnover';
    default:
      return 'other';
  }
};

/**
 * The one player a latest play is about, if any: the scorer, the player whose basket was
 * taken back, the fouler, who came in.
 */
function playerOf(play: basketball.LoggedPlay): string | undefined {
  switch (play.type) {
    case 'score':
    case 'unscore':
    case 'foul':
    case 'turnover':
      return play.playerId;
    case 'sub':
      return play.inId;
    default:
      return undefined;
  }
}

/** Engine plays that are not a play to a viewer: who starts, and the clock's mode (T-753). */
const notShown: ReadonlySet<string> = new Set(['lineup', 'clock-mode']);

/**
 * Which parts of a player's line a season keeps, beyond points and fouls (T-754): its
 * "Statistics kept" as the statistics page counts them, and minutes as its rules choose
 * them for the box score. 2-pointers follow 3-pointers and free throws together, since
 * with points they tell no more than those two.
 */
function lineKept(
  season: { readonly statKeys: readonly string[]; readonly rules: unknown } | undefined,
) {
  const kept = statisticsKept(season?.statKeys ?? [], season?.rules);
  return {
    seconds: boxScoreColumns(rulesOfGame(null, season?.rules).statistics).minutes,
    fg3: kept.includes('fg3'),
    fg2: kept.includes('fg3') && kept.includes('fg1'),
    fg1: kept.includes('fg1'),
    turnovers: kept.includes('turnovers'),
  };
}

export async function readGameSnapshot(
  store: GameSnapshotStore,
  input: { readonly gameId: string },
  viewing: GameViewing,
  /** The server's time now (ms), sent as `sentAt`. */
  now: number,
  /** Each listed player's public key in this game (T-462). */
  keyOf: PlayerKeyOf,
): Promise<Result<GameSnapshot, ReadGameSnapshotError>> {
  const game = await store.findGame(input.gameId);
  if (game === undefined || game.binned) return fail({ code: 'game-not-found' });
  const [teamRows, saved, lines, correctedOn, season] = await Promise.all([
    store.teams([game.homeTeamId, game.awayTeamId]),
    store.savedState(game.id),
    store.lines(game.id),
    store.correctedOn(game.id),
    // What the season keeps, asked only while live: only then are lines beyond points
    // and fouls given (T-754).
    game.status === 'live' ? store.seasonStatistics(game.seasonId) : Promise.resolve(undefined),
  ]);
  const teamOf = (id: string): GamePageTeam | undefined => teamRows.find((t) => t.id === id);
  const home = teamOf(game.homeTeamId);
  const away = teamOf(game.awayTeamId);
  if (home === undefined || away === undefined) return fail({ code: 'game-not-found' });
  const team: Record<Side, GamePageTeam> = { home, away };
  const settingOf = (t: GamePageTeam): TeamStatsSetting => ({
    leagueId: viewing.leagueId,
    teamId: t.id,
    statsVisibility: t.statsVisibility as TeamStatsSetting['statsVisibility'],
    rosterVisibility: t.rosterVisibility,
  });
  // The side kept as a team (T-771): a team whose numbers are not public, to everyone; its
  // stand-ins are never listed, and no play names one.
  const shown: Record<Side, boolean> = {
    home:
      game.sideAsTeam !== 'home' && statsShown(settingOf(home), viewing.viewer) === 'player_lines',
    away:
      game.sideAsTeam !== 'away' && statsShown(settingOf(away), viewing.viewer) === 'player_lines',
  };

  const state = engineState(saved?.state);
  const view = derived(state);
  const latest = state?.plays.at(-1);
  const latestPlayer = latest === undefined ? undefined : playerOf(latest);
  // One channel carries the latest play to everyone: it names someone only if both
  // teams' player lines are shown.
  const latestNamed = shown.home && shown.away && latestPlayer !== undefined;
  const bothShown = shown.home && shown.away;
  const live = game.status === 'live' && view !== undefined;
  // The recent plays (T-753): only while live, named by the latest play's rule. A hidden
  // team's substitutions say only who played: left out, as the page's play-by-play leaves
  // them out (read-game-page.ts).
  const recent = live
    ? (state?.plays ?? [])
        .filter((p) => !notShown.has(p.type) && !(p.type === 'sub' && !shown[p.side]))
        .slice(-recentPlaysMax)
    : [];

  const playersOf = (side: Side) =>
    view === undefined || !shown[side]
      ? []
      : Object.entries(view.players)
          .filter(([personId, line]) => line.side === side && uuidPattern.test(personId))
          .map(([personId, line]) => ({ personId, line }));
  const listed = sides.flatMap((side) => playersOf(side).map((p) => ({ side, ...p })));
  const needed = new Set(listed.map((p) => p.personId));
  if (latestNamed) needed.add(latestPlayer);
  if (bothShown) {
    for (const play of recent) {
      const who = playerOf(play);
      if (who !== undefined) needed.add(who);
    }
  }
  const people = needed.size === 0 ? [] : await store.people([...needed]);
  const personOf = new Map<string, GamePersonRecord>(people.map((p) => [p.id, p]));
  const jerseyOf = new Map<string, string>();
  for (const line of lines) {
    // S-398: no number for someone taken off public pages, in a line or a play.
    const person = personOf.get(line.personId);
    if (person !== undefined && takenOff(person.visibility)) continue;
    if (line.jerseyNumber !== null && jerseyPattern.test(line.jerseyNumber)) {
      jerseyOf.set(line.personId, line.jerseyNumber);
    }
  }
  const shownOf = (side: Side, personId: string) => {
    const person = personOf.get(personId);
    if (person === undefined) return undefined;
    return showName(
      {
        firstName: person.firstName,
        lastName: person.lastName,
        isMinor: person.isMinor,
        nameRequest: person.visibility as 'none' | 'initials' | 'removed',
        ...(person.walkUp === true ? { walkUp: true as const } : {}),
      },
      {
        audience: viewing.audience,
        policy: viewing.policy,
        viewer: viewing.viewer,
        statsOf: settingOf(team[side]),
      },
    );
  };
  const nameOf = (side: Side, personId: string): string | null => {
    const name = shownOf(side, personId);
    return name?.shown === true ? short(name.text) : null;
  };
  /** No name was ever recorded: a player added at the table by number only (S-34). */
  const unnamed = (side: Side, personId: string) => {
    const name = shownOf(side, personId);
    return name !== undefined && !name.shown && name.why === 'no_name';
  };

  const onCourt = (side: Side) => new Set(view?.teams[side].onCourt ?? []);
  const court: Record<Side, ReadonlySet<string>> = { home: onCourt('home'), away: onCourt('away') };
  const kept = lineKept(season);
  const keptOr = (yes: boolean, value: number) => (yes ? whole(value) : null);
  // The page is told each player's key in this game, never their id (T-462).
  const players = listed
    .map(({ side, personId, line }) => ({
      playerId: keyOf(game.id.toLowerCase(), personId.toLowerCase()),
      side,
      name: nameOf(side, personId),
      jersey: jerseyOf.get(personId) ?? null,
      // Only when true, so a page opened before the mark existed reads the rest as before.
      ...(unnamed(side, personId) ? { unnamed: true as const } : {}),
      points: line.points,
      fouls: line.fouls,
      onCourt: court[side].has(personId),
      // While live, the rest of the line, each part as the season keeps it (T-754).
      ...(live
        ? {
            seconds: keptOr(kept.seconds, line.ms / 1000),
            fg3: keptOr(kept.fg3, line.fg3),
            fg2: keptOr(kept.fg2, line.fg2),
            fg1: keptOr(kept.fg1, line.fg1),
            turnovers: keptOr(kept.turnovers, line.turnovers),
          }
        : {}),
    }))
    .sort(
      (a, b) =>
        (a.side === b.side ? 0 : a.side === 'home' ? -1 : 1) ||
        Number(a.jersey ?? '999') - Number(b.jersey ?? '999') ||
        a.playerId.localeCompare(b.playerId),
    )
    .slice(0, 200);

  /** A play as facts: it names its player only while both teams' lines are shown (S-22). */
  const factsOf = (play: basketball.LoggedPlay): LatestPlay => {
    const side = 'side' in play ? play.side : undefined;
    const who = playerOf(play);
    const named = bothShown && side !== undefined ? who : undefined;
    return {
      type: playTypeOf(play.type),
      ...(side === undefined ? {} : { side }),
      playerName: named === undefined || side === undefined ? null : nameOf(side, named),
      jersey: named === undefined ? null : (jerseyOf.get(named) ?? null),
      ...(play.type === 'score' || play.type === 'unscore' ? { points: play.points } : {}),
    };
  };
  const latestPlay: LatestPlay | null = latest === undefined ? null : factsOf(latest);
  const recentPlays: RecentPlay[] = recent
    .filter((play) => typeof play.id === 'string' && play.id.length > 0 && play.id.length <= 64)
    .map((play) => ({
      ...factsOf(play),
      playId: play.id,
      period: Math.min(20, Math.max(1, Math.round(play.period))),
      clockMs: whole(play.clockMs),
    }));
  const periods = periodsOf(state, game.rules);
  // A final game whose result keeps its overtime (P7 §5.6) gives the last period played,
  // as the result counts it: regulation plus its overtime periods, not the period the
  // tracker's screen stood on at End. A card open while it ended reads its mark from
  // this (step 2.200). Otherwise the period the game stands in.
  const ended =
    game.status === 'final' && game.overtimePeriods !== null
      ? periods + game.overtimePeriods
      : null;
  const period = Math.min(20, Math.max(1, Math.round(ended ?? view?.period ?? 1)));
  return ok({
    gameId: game.id.toLowerCase(),
    sequence: whole(saved?.seq),
    sentAt: whole(now),
    status: statusOf(game.status),
    score: live
      ? { home: whole(view.teams.home.score), away: whole(view.teams.away.score) }
      : { home: whole(game.homeScore), away: whole(game.awayScore) },
    period,
    clock: clockOf(state),
    teamFouls: {
      home: whole(view?.teams.home.periodFouls),
      away: whole(view?.teams.away.periodFouls),
    },
    latestPlay,
    periods,
    teams: {
      home: { name: short(home.name), statsVisible: shown.home },
      away: { name: short(away.name), statsVisible: shown.away },
    },
    players,
    // While live, the recent plays and each team's bonus and timeouts left (T-753).
    ...(live
      ? {
          recentPlays,
          teamStatus: {
            home: teamStatusOf(view.teams.home),
            away: teamStatusOf(view.teams.away),
          },
        }
      : {}),
    ...(correctedOn !== undefined && datePattern.test(correctedOn) ? { correctedOn } : {}),
    ...foulRulesOf(state),
  });
}

/**
 * How the game's team fouls count, checked as every other field is: a stored state with a
 * value the contract does not take leaves the field out, so the snapshot still reads and
 * the page keeps refreshing (it then says the count without the bonus line).
 */
export function foulRulesOf(state: basketball.GameState | undefined): {
  foulRules?: SnapshotFoulRules;
} {
  if (state === undefined) return {};
  const checked = SnapshotFoulRules.safeParse({
    counted: state.rules.teamFoulsReset ?? 'period',
    bonusFouls: state.rules.bonusFouls,
    doubleBonusFouls: state.rules.doubleBonusFouls,
  });
  return checked.success ? { foulRules: checked.data } : {};
}

function teamStatusOf(team: basketball.TeamView): {
  readonly bonus: 0 | 1 | 2;
  readonly timeoutsLeft: { readonly full: number; readonly short: number };
} {
  const bonus: 0 | 1 | 2 = team.bonus === 1 || team.bonus === 2 ? team.bonus : 0;
  return {
    bonus,
    timeoutsLeft: { full: whole(team.timeoutsLeft.full), short: whole(team.timeoutsLeft.short) },
  };
}

/**
 * The live message a snapshot gives (T-117): the same facts. While the game is live it
 * also carries the recent plays, each team's bonus and timeouts left, and the players as
 * the snapshot lists them (T-753, T-754): the snapshot is the visitor's, the same for
 * everyone, so the message shows no one the snapshot does not. Otherwise no players.
 */
export function liveMessageOf(snapshot: GameSnapshot): LiveMessage {
  const { gameId, sequence, sentAt, status, score, period, clock, teamFouls, latestPlay } =
    snapshot;
  const base = { gameId, sequence, sentAt, status, score, period, clock, teamFouls, latestPlay };
  if (snapshot.status !== 'live' || snapshot.recentPlays === undefined) return base;
  return {
    ...base,
    recentPlays: snapshot.recentPlays,
    ...(snapshot.teamStatus === undefined ? {} : { teamStatus: snapshot.teamStatus }),
    players: snapshot.players,
  };
}
