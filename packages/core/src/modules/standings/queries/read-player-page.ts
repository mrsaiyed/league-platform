// A player's page (step 2.131, P7 §6 "Player pages"): the player's name as the league shows
// it (T-81, the name settings), their team and number, a line for every final game, each
// season's totals and averages, and their career in this league. Not a command: it changes
// nothing. The server builds `viewing` and `pages` (readPlayerPages), never the request.
//
// Who sees what (T-758), strictest first. The page is "not found", with nothing said of
// why, when: the league's player pages are off (A-15); the person is shown as a child
// and pages are on only by the starting setting, not the admin's `on` (S-199); the person is not this league's or
// is in the bin; they asked to be taken off (R-17); or this viewer may see the numbers of
// none of the teams they played for or are on (S-22: a staff-only team's player is not
// found to a visitor, shown to that team's coach and the league's admins). A team whose
// numbers this viewer may not see is left out whole: its games, its lines, its name and
// the player's number with it, so the page never shows that the hidden team exists. Every
// number comes from the box score lines through packages/sports' own season totals, each
// game's line and each season's totals by the same calculation, so they always agree.
import { seasonTotals, type CaptureMode, type StatsGame } from '@srleagues/sports';
import { fail, ok, type Result } from '../../../command/index.ts';
import { statisticsKept } from '../../games/index.ts';
import type { PlayerPagesState } from '../../leagues/index.ts';
import { statsShown, type TeamStatsSetting } from '../../people/index.ts';
import {
  inStage,
  type PlayerGameRecord,
  type PlayerPageStore,
  type SeasonStage,
  type SeasonTeamRow,
} from '../read-ports.ts';
import {
  entryOf,
  playerNameOf,
  teamSetting,
  type PlayerName,
  type StatEntry,
  type StatisticsViewing,
} from '../statistics-source.ts';

/** One final game the player entered, as their box score line has it. */
export type PlayerGameLine = {
  readonly gameId: string;
  readonly startsAt: string | null;
  /** Present, and true, when the old site recorded no day for it: its day is a guess (S-216). */
  readonly dayNotRecorded?: true;
  readonly teamId: string;
  readonly home: boolean;
  readonly opponentTeamId: string;
  /** Null for an opponent this league no longer shows (in the bin, kept for its results). */
  readonly opponentName: string | null;
  readonly teamScore: number | null;
  readonly opponentScore: number | null;
  /** Null when the minutes were not recorded in this game. */
  readonly seconds: number | null;
  /** The stats recorded in the game, by key: a stat left out was not recorded. */
  readonly stats: Readonly<Record<string, number>>;
};

export type PlayerTotals = {
  readonly gamesPlayed: number;
  readonly seconds: StatEntry;
  readonly stats: Readonly<Record<string, StatEntry>>;
};

export type PlayerSeasonPage = {
  readonly seasonId: string;
  readonly seasonName: string;
  /** The statistics the season keeps, in its order. */
  readonly statKeys: readonly string[];
  /** The player's teams this viewer may see, with the number of their place on each. */
  readonly teams: readonly {
    readonly teamId: string;
    readonly name: string;
    readonly slug: string;
    readonly number: string | null;
  }[];
  /** Oldest first. */
  readonly games: readonly PlayerGameLine[];
  readonly totals: PlayerTotals;
};

export type PlayerPage = {
  readonly personId: string;
  readonly name: PlayerName;
  /** Newest first: the first is the player's latest season this viewer may see. */
  readonly seasons: readonly PlayerSeasonPage[];
  /** Every season above added up; the keys of all of them, newest season's order first. */
  readonly career: PlayerTotals & { readonly statKeys: readonly string[] };
};

export type ReadPlayerPageError = { readonly code: 'player-not-found' };

/**
 * The one rule of whether a name has a player's page, for the page itself (readPlayerPage)
 * and for every link to it (the statistics and team tables), so a table never links a page
 * that answers "not found". False while the league's pages are off (A-15). S-198: a page is
 * drawn only for a name this viewer is shown; a name the league hides (R-24, a child's under
 * its names setting), a person taken off (R-17) or one with no name recorded has none: a
 * career joined across seasons would tie together the rows the name setting keeps apart.
 * The public name function shows staff no more than a visitor, so under hidden names nobody
 * has one. S-199: a child's page is a choice an admin made, never the starting setting's:
 * a person shown as a child (a walk-up of unknown age with them) has none under `onByStart`,
 * to anyone, even in an adult league. The page adds what only the person's whole record
 * tells (in the bin, no team this viewer may see); a table lists only shown teams' players.
 */
export function playerPageShown(
  pages: PlayerPagesState,
  name: { readonly hiddenBecause: PlayerName['hiddenBecause']; readonly child?: true },
): boolean {
  if (pages === 'off') return false;
  if (name.hiddenBecause !== null) return false;
  return name.child !== true || pages === 'onByChoice';
}

const captureModes: readonly string[] = ['final', 'box', 'live'] satisfies CaptureMode[];

function statsGameOf(record: PlayerGameRecord, personId: string): StatsGame | undefined {
  if (!captureModes.includes(record.captureMode)) return undefined;
  if (record.status !== 'final' && record.status !== 'forfeit') return undefined;
  return {
    gameId: record.gameId,
    status: record.status,
    captureMode: record.captureMode as CaptureMode,
    homeTeamId: record.homeTeamId,
    awayTeamId: record.awayTeamId,
    lines: [
      {
        teamId: record.teamId,
        personId,
        played: record.played,
        secondsPlayed: record.secondsPlayed,
        stats: record.stats,
      },
    ],
  };
}

/** The player's totals over these games, by packages/sports' own calculation. */
function totalsOf(
  games: readonly StatsGame[],
  personId: string,
  hiddenTeamIds: ReadonlySet<string>,
): (PlayerTotals & { teamIds: readonly string[] }) | undefined {
  const found = seasonTotals(games, { hiddenTeamIds }).find((t) => t.personId === personId);
  if (found === undefined) return undefined;
  return {
    teamIds: found.teamIds,
    gamesPlayed: found.gamesPlayed,
    seconds: entryOf(found.seconds.total, found.seconds.gamesRecorded),
    stats: Object.fromEntries(
      Object.entries(found.stats).map(([key, t]) => [key, entryOf(t.total, t.gamesRecorded)]),
    ),
  };
}

const noTotals: PlayerTotals = { gamesPlayed: 0, seconds: entryOf(0, 0), stats: {} };

const byStart = (a: PlayerGameRecord, b: PlayerGameRecord) =>
  (a.startsAt ?? '').localeCompare(b.startsAt ?? '') || a.gameId.localeCompare(b.gameId);

export async function readPlayerPage(
  store: PlayerPageStore,
  input: {
    readonly personId: string;
    /** Whether the league shows player pages, and by whose choice (readPlayerPages). */
    readonly pages: PlayerPagesState;
    readonly viewing: StatisticsViewing;
    /**
     * Step 2.303 (S-298): the games, totals and career of one stage, or of every decided
     * game (when left out). Which seasons and teams are shown does not change with it.
     */
    readonly stage?: SeasonStage;
  },
): Promise<Result<PlayerPage, ReadPlayerPageError>> {
  const notFound = fail({ code: 'player-not-found' as const });
  const { personId, viewing } = input;
  if (!playerPageShown(input.pages, { hiddenBecause: null })) return notFound;
  const [people, seasons, records] = await Promise.all([
    store.people([personId]),
    store.seasons(),
    store.playerGames(personId),
  ]);
  const person = people.find((p) => p.id === personId);
  // R-17: a person taken off public pages has no page, whatever the league's settings.
  if (person === undefined || person.visibility === 'removed') return notFound;
  const pages: PlayerSeasonPage[] = [];
  let naming: { setting: TeamStatsSetting; number: string | undefined } | undefined;
  for (const season of seasons) {
    const own = records.filter((r) => r.seasonId === season.id).sort(byStart);
    const counted = own.filter((r) => inStage(r.playoff, input.stage ?? 'all'));
    const [found, named, teams, links] = await Promise.all([
      store.findSeason(season.id),
      store.seasonStatKeys(season.id),
      store.teams(season.id),
      store.playerTeams(season.id),
    ]);
    if (found === undefined || named === undefined) continue;
    const teamOf = new Map<string, SeasonTeamRow>(teams.map((t) => [t.id, t]));
    const shown = (teamId: string): boolean => {
      const team = teamOf.get(teamId);
      return (
        team !== undefined &&
        !team.removed &&
        statsShown(teamSetting(viewing.leagueId, team), viewing.viewer) === 'player_lines'
      );
    };
    const numberOn = new Map<string, string | null>();
    for (const link of links) {
      if (link.personId === personId) numberOn.set(link.teamId, link.jerseyNumber ?? null);
    }
    const shownTeamIds = [...new Set([...numberOn.keys(), ...own.map((r) => r.teamId)])]
      .filter(shown)
      .sort();
    if (shownTeamIds.length === 0) continue;
    // Every team of the season but those shown, and any team a line names that the
    // season's list lacks: their lines never count here.
    const hidden = new Set(
      [...teams.map((t) => t.id), ...own.map((r) => r.teamId)].filter(
        (id) => !shownTeamIds.includes(id),
      ),
    );
    const games: PlayerGameLine[] = [];
    const statsGames: StatsGame[] = [];
    for (const record of counted) {
      const game = statsGameOf(record, personId);
      if (game === undefined) continue;
      statsGames.push(game);
      const line = totalsOf([game], personId, hidden);
      if (line === undefined) continue;
      const home = record.teamId === record.homeTeamId;
      const opponentTeamId = home ? record.awayTeamId : record.homeTeamId;
      const opponent = teamOf.get(opponentTeamId);
      games.push({
        gameId: record.gameId,
        startsAt: record.startsAt,
        ...(record.dayNotRecorded === true ? { dayNotRecorded: true as const } : {}),
        teamId: record.teamId,
        home,
        opponentTeamId,
        opponentName: opponent === undefined || opponent.removed ? null : opponent.name,
        teamScore: home ? record.homeScore : record.awayScore,
        opponentScore: home ? record.awayScore : record.homeScore,
        seconds: line.seconds.gamesRecorded === 0 ? null : line.seconds.total,
        stats: Object.fromEntries(Object.entries(line.stats).map(([k, e]) => [k, e.total])),
      });
    }
    const totals = totalsOf(statsGames, personId, hidden);
    const first = shownTeamIds[0];
    const firstTeam = first === undefined ? undefined : teamOf.get(first);
    if (naming === undefined && first !== undefined && firstTeam !== undefined) {
      naming = {
        setting: teamSetting(viewing.leagueId, firstTeam),
        number: numberOn.get(first) ?? undefined,
      };
    }
    pages.push({
      seasonId: season.id,
      seasonName: found.name,
      statKeys: statisticsKept(named, found.rules),
      teams: shownTeamIds.flatMap((teamId) => {
        const team = teamOf.get(teamId);
        return team === undefined
          ? []
          : [{ teamId, name: team.name, slug: team.slug, number: numberOn.get(teamId) ?? null }];
      }),
      games,
      totals:
        totals === undefined
          ? noTotals
          : { gamesPlayed: totals.gamesPlayed, seconds: totals.seconds, stats: totals.stats },
    });
  }
  if (pages.length === 0 || naming === undefined) return notFound;
  const name = playerNameOf(person, naming.setting, viewing, naming.number);
  if (!playerPageShown(input.pages, name)) return notFound;
  return ok({
    personId,
    name,
    seasons: pages,
    career: careerOf(pages),
  });
}

/** The seasons added up: a stat's average is over every game it was recorded in. */
function careerOf(pages: readonly PlayerSeasonPage[]): PlayerPage['career'] {
  const statKeys: string[] = [];
  const sums = new Map<string, { total: number; games: number }>();
  let seconds = { total: 0, games: 0 };
  let gamesPlayed = 0;
  for (const page of pages) {
    for (const key of page.statKeys) if (!statKeys.includes(key)) statKeys.push(key);
    gamesPlayed += page.totals.gamesPlayed;
    seconds = {
      total: seconds.total + page.totals.seconds.total,
      games: seconds.games + page.totals.seconds.gamesRecorded,
    };
    for (const [key, entry] of Object.entries(page.totals.stats)) {
      const before = sums.get(key) ?? { total: 0, games: 0 };
      sums.set(key, {
        total: before.total + entry.total,
        games: before.games + entry.gamesRecorded,
      });
    }
  }
  return {
    statKeys,
    gamesPlayed,
    seconds: entryOf(seconds.total, seconds.games),
    stats: Object.fromEntries([...sums].map(([key, s]) => [key, entryOf(s.total, s.games)])),
  };
}
