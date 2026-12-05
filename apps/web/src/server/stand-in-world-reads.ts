// WHAT THE PUBLIC PAGES READ OF THE ONE MADE-UP WORLD. FOR LOCAL WORK AND TESTS ONLY.
//
// The public reads over a league's world as it stands when each read is made, as the
// database's public queries read the same tables (step 2.39: list-public-schedule.ts,
// list-public-games.ts, list-public-roster.ts, list-public-seasons.ts, games-read-store.ts):
// only published games of a season the public may see, teams by name and color, and
// people only through the one name function (T-81). Nothing here changes the world.
import { isFinalScoreOnly } from '@srleagues/contracts';
import {
  bracketView,
  correctedMarkDate,
  resultBeingCorrected,
  lookupSetting,
  scorekeeperReopenMinutes,
  leadersForFoulsAndTurnovers,
  membersStartPage,
  minimumGamesToRank,
  placeRounds,
  publicRosterLine,
  rosterNotShared,
  rosterShared,
  rulesOfGame,
  type GameSnapshotStore,
  type PublicGame,
  type PublicRoster,
  type PublicSchedule,
  type PublicSeasonChoice,
  type PublicBracket,
} from '@srleagues/core';
import type { LeagueClock, PublicGameFacts } from './public-schedule.ts';
import type { PublicSeason } from './public-stats.ts';
import type { StartPage } from './public-teams.ts';
import { dayIn, minorAt, walkUpIn } from './stand-in-world-clock.ts';
import { gameRecordOf } from './stand-in-world-games.ts';
import { worldRosterVisibility } from './stand-in-world-roster-visibility.ts';
import type {
  WorldGame as StoredGame,
  WorldSeason as StoredSeason,
} from './stand-in-world-state.ts';
import type { Frozen, ReadWorld } from './stand-in-world.ts';

type WorldGame = Frozen<StoredGame>;
type WorldSeason = Frozen<StoredSeason>;

/** The seasons whose games, teams and rosters the public may read. */
const publicStatuses: readonly string[] = ['active', 'completed'];

const publicSeason = (s: ReadWorld | undefined, seasonId: string) => {
  const season = s?.seasons.find((x) => x.id === seasonId);
  return season === undefined || !publicStatuses.includes(season.status) ? undefined : season;
};

/** The seasons a visitor may pick, newest first (list-public-seasons.ts). */
function publicSeasonsOf(s: ReadWorld | undefined): WorldSeason[] {
  return (s?.seasons ?? [])
    .filter((x) => publicStatuses.includes(x.status))
    .sort(
      (a, b) =>
        (b.startsOn ?? '').localeCompare(a.startsOn ?? '') ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
}

export function worldPublicSeasons(s: ReadWorld | undefined): PublicSeason[] {
  return publicSeasonsOf(s).map((x) => ({
    id: x.id,
    name: x.name,
    slug: x.slug,
    isCurrent: s?.currentSeasonId === x.id,
    completed: x.status === 'completed',
    // As the programs table (step 2.291): none chosen is a basketball league.
    finalScoreOnly: isFinalScoreOnly(s?.programSports?.[x.programId]?.key),
  }));
}

const choiceOf = (s: ReadWorld, season: WorldSeason): PublicSeasonChoice => ({
  slug: season.slug,
  name: season.name,
  programSlug: season.programSlug,
  status: season.status === 'completed' ? 'completed' : 'active',
  isCurrent: s.currentSeasonId === season.id,
  startsOn: season.startsOn,
  endsOn: season.endsOn,
});

function publicGameOf(s: ReadWorld, game: WorldGame): PublicGame {
  // The result as it stood while a reopen is open (S-47), as list-public-games.ts reads it.
  const stood = resultBeingCorrected(
    s.corrections.filter((c) => c.gameId === game.id),
    game,
  );
  const team = (id: string) => {
    const found = s.teams.find((t) => t.id === id);
    return {
      id,
      slug: found?.slug ?? '',
      name: found?.name ?? '',
      color: found?.color ?? null,
      removed: found?.binned === true,
    };
  };
  const venue = s.venues.find((v) => v.id === game.venueId);
  return {
    id: game.id,
    number: game.number,
    startsAt: game.startsAt,
    // A game with no time yet takes its round's date as its day (step 2.159).
    localDate:
      game.startsAt === null
        ? (s.rounds.find((r) => r.id === game.roundId)?.date ?? null)
        : dayIn(new Date(game.startsAt), s.timeZone),
    status: game.status,
    homeTeam: team(game.homeTeamId),
    awayTeam: team(game.awayTeamId),
    homeScore: game.homeScore,
    awayScore: game.awayScore,
    overtimePeriods: game.overtimePeriods,
    periods:
      rulesOfGame(game.format, s.seasons.find((x) => x.id === game.seasonId)?.rules).gameFormat
        .periods === 2
        ? 2
        : 4,
    divisionName: s.divisions.find((d) => d.id === game.divisionId)?.name ?? null,
    venue:
      venue === undefined
        ? null
        : { name: venue.name, address: venue.address, mapLink: venue.mapLink },
    courtName: s.courts.find((c) => c.id === game.courtId)?.name ?? null,
    ...(stood === undefined ? {} : { beingCorrected: stood }),
  };
}

/** A season's published games in time order, those with no time last (list-public-games.ts). */
const gamesOfSeason = (s: ReadWorld, seasonId: string) =>
  s.games
    .filter((g) => g.seasonId === seasonId && !g.binned)
    .sort(
      (a, b) =>
        (a.startsAt ?? '~').localeCompare(b.startsAt ?? '~') ||
        (a.number ?? Infinity) - (b.number ?? Infinity) ||
        a.id.localeCompare(b.id),
    );

export function worldLeagueClock(s: ReadWorld | undefined, now: Date): LeagueClock {
  const timeZone = s?.timeZone ?? 'UTC';
  return { today: dayIn(now, timeZone), now: now.toISOString(), timeZone };
}

/** A season's schedule and results by round (list-public-schedule.ts). */
export function worldPublicSchedule(
  s: ReadWorld | undefined,
  seasonId: string,
  today: string,
): PublicSchedule | undefined {
  const season = publicSeason(s, seasonId);
  if (s === undefined || season === undefined) return undefined;
  const games = gamesOfSeason(s, seasonId);
  return {
    season: choiceOf(s, season),
    rounds: placeRounds(
      s.rounds
        .filter((r) => r.seasonId === seasonId)
        .sort((a, b) => a.number - b.number)
        .map((r) => ({
          id: r.id,
          number: r.number,
          label: r.label,
          date: r.date,
          games: games.filter((g) => g.roundId === r.id).map((g) => publicGameOf(s, g)),
        })),
      today,
    ),
    unplacedGames: games.filter((g) => g.roundId === null).map((g) => publicGameOf(s, g)),
  };
}

/**
 * A season's playoff bracket, filled as the admin's is (step 2.304 part b), as the
 * database's list-public-bracket.ts reads it: only a season the public may see, and only
 * when a bracket is laid out.
 */
export function worldBracket(
  s: ReadWorld | undefined,
  seasonId: string,
): PublicBracket | undefined {
  const layout = s?.brackets?.[seasonId] ?? [];
  if (s === undefined || publicSeason(s, seasonId) === undefined || layout.length === 0) {
    return undefined;
  }
  const gameIds = layout.flatMap((x) => (x.gameId === null ? [] : [x.gameId]));
  const view = bracketView(
    layout,
    s.games
      .filter((g) => g.seasonId === seasonId && gameIds.includes(g.id) && !g.binned)
      .map((g) => ({
        id: g.id,
        status: g.status,
        homeTeamId: g.homeTeamId,
        awayTeamId: g.awayTeamId,
        homeScore: g.homeScore,
        awayScore: g.awayScore,
      })),
    [...(s.standingsRows[seasonId] ?? [])]
      .sort((a, b) => a.seed - b.seed || a.rank - b.rank || a.teamId.localeCompare(b.teamId))
      .map((r) => r.teamId),
  );
  const named = new Set(view.filled.flatMap((f) => [f.home, f.away, f.winner]));
  return {
    view,
    teams: s.teams.filter((t) => named.has(t.id)).map((t) => ({ id: t.id, name: t.name })),
  };
}

/** One published game's number, place and season, from its one row. */
export function worldGameFacts(
  s: ReadWorld | undefined,
  seasonId: string,
  gameId: string,
): PublicGameFacts | undefined {
  const season = publicSeason(s, seasonId);
  const game = s?.games.find((g) => g.id === gameId && g.seasonId === seasonId && !g.binned);
  if (s === undefined || season === undefined || game === undefined) return undefined;
  const shown = publicGameOf(s, game);
  return {
    number: shown.number,
    localDate: shown.localDate,
    venue: shown.venue,
    courtName: shown.courtName,
    season: { slug: season.slug, isCurrent: s.currentSeasonId === season.id },
    playoff: game.playoff === true,
  };
}

/**
 * What a game's page and its snapshot read (games-read-store.ts), each over the world as
 * it stands once the transactions before it have ended.
 */
export function worldGameSnapshot(
  read: () => Promise<ReadWorld | undefined>,
  /** The world's one clock: the day a birth date is read against (R-28). */
  now: () => Date,
): GameSnapshotStore {
  return {
    // A game of a season still being set up (or retired) is not there at all. Its rules
    // are its own once fixed, else its season's.
    findGame: async (gameId) => {
      const s = await read();
      const game = s?.games.find((g) => g.id === gameId);
      if (game === undefined) return undefined;
      const season = publicSeason(s, game.seasonId);
      if (season === undefined) return undefined;
      const { format, version: _version, divisionId: _division, ...record } = gameRecordOf(game);
      return { ...record, rules: format ?? season.rules };
    },
    // As games-read-store.ts reads it: the list a public season names, and its rules.
    seasonStatistics: async (seasonId) => {
      const s = await read();
      const season = s?.seasons.find((x) => x.id === seasonId);
      if (season === undefined) return undefined;
      const sport = s?.programSports?.[season.programId];
      return {
        statKeys: publicSeason(s, seasonId)?.statKeys ?? [],
        rules: season.rules,
        ...(sport === undefined ? {} : { sportKey: sport.key }),
      };
    },
    teams: async (teamIds) => {
      const s = await read();
      // S-259 as list-game-teams.ts: the lineage's setting (any team of it says staff).
      return (s?.teams ?? [])
        .filter((t) => teamIds.includes(t.id))
        .map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          color: t.color,
          statsVisibility: t.statsVisibility,
          rosterVisibility: s === undefined ? t.rosterVisibility : worldRosterVisibility(s, t),
        }));
    },
    state: async (gameId) => (await read())?.states.find((x) => x.gameId === gameId)?.state,
    savedState: async (gameId) => {
      const found = (await read())?.states.find((x) => x.gameId === gameId);
      return found === undefined ? undefined : { seq: found.seq, state: found.state };
    },
    lines: async (gameId) =>
      ((await read())?.lines ?? [])
        .filter((l) => l.gameId === gameId)
        .sort((a, b) => a.teamId.localeCompare(b.teamId) || a.personId.localeCompare(b.personId))
        .map((l) => ({
          teamId: l.teamId,
          personId: l.personId,
          jerseyNumber: l.jerseyNumber,
          played: l.played,
          secondsPlayed: l.secondsPlayed,
          stats: l.stats,
        })),
    people: async (personIds) => {
      const s = await read();
      const moment = now();
      return (s?.people ?? [])
        .filter((p) => personIds.includes(p.id) && !p.binned)
        .map((p) => ({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          // R-28: the birth date or the tick (list-people-for-display.ts).
          isMinor: minorAt(p, s?.timeZone ?? 'UTC', moment, s?.roster ?? []),
          ...(walkUpIn(p, s?.roster ?? []) ? { walkUp: true as const } : {}),
          visibility: p.visibility,
        }));
    },
    // Only a correction whose next final differs marks the game (S-81), as on the database.
    correctedOn: async (gameId) => {
      const s = await read();
      const game = s?.games.find((g) => g.id === gameId);
      if (s === undefined || game === undefined) return undefined;
      return correctedMarkDate(
        s.corrections
          .filter((c) => c.gameId === gameId)
          // Which reopen a put back undid (T-368), as find-game-corrected-date.ts reads it.
          .map((c) => ({ ...c, keptSheet: c.before.sheet !== undefined })),
        game,
      );
    },
    // The result as it stood while a reopen is open (S-47), as on the database.
    resultBeingCorrected: async (gameId) => {
      const s = await read();
      const game = s?.games.find((g) => g.id === gameId);
      if (s === undefined || game === undefined) return undefined;
      return resultBeingCorrected(
        s.corrections.filter((c) => c.gameId === gameId),
        game,
      );
    },
  };
}

/** One team's public roster: those on it now, then those who left (list-public-roster.ts). */
export function worldPublicRoster(
  s: ReadWorld | undefined,
  teamId: string,
  display: Parameters<typeof publicRosterLine>[2],
  /** The moment the roster is read at: the day a birth date is read against (R-28). */
  now: Date,
): PublicRoster {
  const team = s?.teams.find((t) => t.id === teamId && !t.binned);
  if (s === undefined || team === undefined || publicSeason(s, team.seasonId) === undefined) {
    return { shared: true, lines: [] };
  }
  // S-259, as list-public-roster.ts: a roster kept to its staff (its own row, or its
  // lineage, any team of it) is sent to no one else.
  if (
    !rosterShared(
      { leagueId: s.leagueId, teamId, rosterVisibility: worldRosterVisibility(s, team) },
      display.viewer,
    )
  ) {
    return rosterNotShared;
  }
  return {
    shared: true,
    lines: s.roster
      .filter((e) => e.teamId === teamId)
      .sort(
        (a, b) =>
          Number(a.leftOn !== null) - Number(b.leftOn !== null) ||
          (a.leftOn ?? '').localeCompare(b.leftOn ?? '') ||
          a.sort - b.sort ||
          a.id.localeCompare(b.id),
      )
      .map((e) => {
        const p = s.people.find((x) => x.id === e.personId);
        return publicRosterLine(
          {
            entryId: e.id,
            jerseyNumber: e.jerseyNumber,
            role: e.role,
            leftOn: e.leftOn,
            firstName: p?.firstName ?? '',
            lastName: p?.lastName ?? '',
            // R-28: the birth date or the tick (list-public-roster.ts).
            isMinor: p === undefined ? null : minorAt(p, s.timeZone, now, s.roster),
            ...(p !== undefined && walkUpIn(p, s.roster) ? { walkUp: true as const } : {}),
            nameRequest: p?.visibility ?? 'none',
            personBinned: p === undefined || p.binned,
          },
          s.audience,
          display,
        );
      }),
  };
}

/** The league's "Start page for members" setting (U-5), as League settings saved it. */
export function worldStartPage(s: ReadWorld | undefined): StartPage {
  const rows = (s?.settings ?? [])
    .filter((r) => r.key === membersStartPage.key && r.place.level === 'league')
    .map((r) => ({ level: r.place.level, document: r.document }));
  return lookupSetting(membersStartPage, rows).value;
}

/** The league's reopen minutes (S-36), as League settings saves it. */
export function worldReopenMinutes(s: ReadWorld | undefined): number {
  const rows = (s?.settings ?? [])
    .filter((r) => r.key === scorekeeperReopenMinutes.key && r.place.level === 'league')
    .map((r) => ({ level: r.place.level, document: r.document }));
  return lookupSetting(scorekeeperReopenMinutes, rows).value;
}

/** The league's minimum games for leaders (P7 §6), as League settings saves it. */
export function worldMinimumGames(s: ReadWorld | undefined): number {
  const rows = (s?.settings ?? [])
    .filter((r) => r.key === minimumGamesToRank.key && r.place.level === 'league')
    .map((r) => ({ level: r.place.level, document: r.document }));
  return lookupSetting(minimumGamesToRank, rows).value;
}

/** Whether the league gives fouls and turnovers leaders cards (S-48), as League settings saves it. */
export function worldLeadersForFoulsAndTurnovers(s: ReadWorld | undefined): boolean {
  const rows = (s?.settings ?? [])
    .filter((r) => r.key === leadersForFoulsAndTurnovers.key && r.place.level === 'league')
    .map((r) => ({ level: r.place.level, document: r.document }));
  return lookupSetting(leadersForFoulsAndTurnovers, rows).value;
}

/** The teams of the season the account has a roster place on now, through its person. */
export function worldTeamsOfAccount(
  s: ReadWorld | undefined,
  seasonId: string,
  accountId: string,
): string[] {
  if (s === undefined) return [];
  const people = new Set(s.people.filter((p) => p.accountId === accountId).map((p) => p.id));
  const teams = new Set(
    s.teams.filter((t) => t.seasonId === seasonId && !t.binned).map((t) => t.id),
  );
  return [
    ...new Set(
      s.roster
        .filter((e) => people.has(e.personId) && teams.has(e.teamId) && e.leftOn === null)
        .map((e) => e.teamId),
    ),
  ];
}
