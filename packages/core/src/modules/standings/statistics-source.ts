// What both statistics reads start from: the season's player totals with every player
// whose numbers this viewer may not see already taken out (S-22, T-87). It is taken out
// before anything is ranked, so a rank, a gap in ranks or a count can never show that a
// hidden player exists. Names come only through the one name function (T-81).
import { seasonTotals, type CaptureMode, type StatsGame } from '@srleagues/sports';
import { statisticsShown, unlinedCounts } from '../games/index.ts';
import type { Audience } from '../leagues/index.ts';
import {
  numberInPlace,
  showName,
  shownAsChild,
  statsShown,
  type NamePolicy,
  type TeamStatsSetting,
  type Viewer,
} from '../people/index.ts';
import type {
  DecidedGameLines,
  PersonDisplayRecord,
  SeasonStage,
  PlayerTotalsRecord,
  SeasonTeamRow,
  StandingsReadStore,
  TeamOwnTurnoversRecord,
  SideAsTeamGameRecord,
  TeamStatTotalRecord,
} from './read-ports.ts';
import { inStage } from './read-ports.ts';

/** Who is looking and how the league shows names. The server builds it, never the request. */
export type StatisticsViewing = {
  /** The league the page is for. A viewer of another league sees only team totals. */
  readonly leagueId: string;
  readonly viewer: Viewer;
  readonly audience: Audience;
  readonly policy: NamePolicy;
};

/** A stat over the games where it was recorded; the average is over those games only. */
export type StatEntry = {
  readonly total: number;
  readonly gamesRecorded: number;
  readonly average: number;
};

export type PlayerName = {
  /** Null when the person asked to be taken off, or no name was recorded. */
  readonly text: string | null;
  readonly hiddenBecause: 'removed' | 'no_name' | null;
  /**
   * The jersey number to show in its place, as "#12" with the team, when the league hides
   * the name (R-24) or none was recorded (S-34): from the player's roster place with the
   * team whose setting names them. Null when the name is shown, the person asked to be
   * taken off (R-17), or there is no number.
   */
  readonly number: string | null;
  /**
   * Present, and true, for a person shown under the children's rule (shownAsChild, or a
   * walk-up of unknown age, S-136): they have a player's page only when the admin chose
   * player pages `on`, never by the starting setting (S-199).
   */
  readonly child?: true;
};

export type VisiblePlayer = {
  readonly personId: string;
  readonly name: PlayerName;
  /** The teams the player has numbers with: never a team they had only a roster place on. */
  readonly teamIds: readonly string[];
  readonly gamesPlayed: number;
  readonly seconds: StatEntry;
  readonly stats: Readonly<Record<string, StatEntry>>;
};

export type TeamTotals = {
  readonly teamId: string;
  /** The team's address word, for the way to its page (step 2.164). */
  readonly slug: string;
  readonly name: string;
  readonly color: string | null;
  /** True when this viewer sees the team's player lines; false means totals only. */
  readonly playerLinesShown: boolean;
  /** Set when the team is in the bin: it has no page, so its name leads nowhere (step 2.164). */
  readonly removed?: true;
  readonly stats: Readonly<Record<string, StatEntry>>;
  /**
   * The statistics, of those the season keeps, whose team total is not what the team's
   * players' lines add to (step 2.196): turnovers charged to the team itself, or points
   * that are final scores entered as other than its players' points. Empty for most.
   */
  readonly countsMoreThanPlayers: readonly string[];
};

export const entryOf = (total: number, gamesRecorded: number): StatEntry => ({
  total,
  gamesRecorded,
  average: gamesRecorded === 0 ? 0 : total / gamesRecorded,
});

/** Time on the court as whole minutes, over the games it was recorded in. */
const minutesOf = (seconds: StatEntry): StatEntry =>
  entryOf(Math.round(seconds.total / 60), seconds.gamesRecorded);

const wholeCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Reads the versioned stats document; anything it cannot read counts as nothing recorded. */
function statsOf(document: unknown): Record<string, StatEntry> {
  const out: Record<string, StatEntry> = {};
  if (typeof document !== 'object' || document === null) return out;
  const stats: unknown = (document as { stats?: unknown }).stats;
  if (typeof stats !== 'object' || stats === null) return out;
  for (const [key, entry] of Object.entries(stats)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { total, gamesRecorded } = entry as { total?: unknown; gamesRecorded?: unknown };
    if (wholeCount(total) && wholeCount(gamesRecorded)) out[key] = entryOf(total, gamesRecorded);
  }
  return out;
}

/**
 * The teams the stored totals say the player played for (the document's `teamIds`, written
 * with the totals), kept to the teams the player is linked to; the links alone when the
 * document names none. A roster place on a team a player left before its first game puts
 * that team in the links, which decide whose numbers may be shown (S-22), but not here.
 */
function teamsPlayedFor(document: unknown, linked: readonly string[]): string[] {
  const named: unknown =
    typeof document === 'object' && document !== null
      ? (document as { teamIds?: unknown }).teamIds
      : undefined;
  const all = [...new Set(linked)].sort();
  if (!Array.isArray(named)) return all;
  const played = new Set(named.filter((id): id is string => typeof id === 'string'));
  return all.filter((id) => played.has(id));
}

/**
 * A player's name as this viewer may see it, through the one name function (T-81), read
 * with the setting of the team that names them; the number in its place where the league
 * hides the name (R-24). No person or no team: no name.
 */
export function playerNameOf(
  person: PersonDisplayRecord | undefined,
  setting: TeamStatsSetting | undefined,
  viewing: StatisticsViewing,
  number: string | undefined,
): PlayerName {
  const shown =
    person === undefined || setting === undefined
      ? undefined
      : showName(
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
            statsOf: setting,
          },
        );
  return shown === undefined
    ? { text: null, hiddenBecause: 'no_name', number: null }
    : shown.shown
      ? {
          text: shown.text,
          hiddenBecause: null,
          number: null,
          ...(person !== undefined &&
          (person.walkUp === true || shownAsChild(person.isMinor, viewing.audience))
            ? { child: true as const }
            : {}),
        }
      : // A name the league hides (R-24) is worded as a removed one's, but shows the
        // player's number in its place, as their roster does (numberInPlace).
        {
          text: null,
          hiddenBecause: shown.why === 'removed' || shown.why === 'hidden' ? 'removed' : 'no_name',
          number: numberInPlace(shown, number),
        };
}

export function teamSetting(leagueId: string, team: SeasonTeamRow): TeamStatsSetting {
  // A value the settings do not know is read by statsShown as "totals only".
  return {
    leagueId,
    teamId: team.id,
    statsVisibility: team.statsVisibility as TeamStatsSetting['statsVisibility'],
    rosterVisibility: team.rosterVisibility,
  };
}

export type StatisticsSource = {
  readonly seasonId: string;
  readonly statKeys: readonly string[];
  readonly players: readonly VisiblePlayer[];
  readonly teams: readonly TeamTotals[];
};

const captureModes: readonly string[] = ['final', 'box', 'live'] satisfies CaptureMode[];

/** Totals of these players over the games of shown teams only (the calculation is packages/sports'). */
async function recompute(
  store: StandingsReadStore,
  seasonId: string,
  personIds: ReadonlySet<string>,
  hiddenTeamIds: ReadonlySet<string>,
  shownTeamIds: ReadonlySet<string>,
  stage: SeasonStage,
): Promise<
  {
    personId: string;
    teamIds: string[];
    gamesPlayed: number;
    seconds: StatEntry;
    stats: Record<string, StatEntry>;
  }[]
> {
  const games = await store.decidedGamesOf(seasonId, [...personIds]);
  const statsGames: StatsGame[] = games.flatMap((game: DecidedGameLines) =>
    (game.status === 'final' || game.status === 'forfeit') &&
    captureModes.includes(game.captureMode) &&
    inStage(game.playoff, stage)
      ? [
          {
            gameId: game.gameId,
            status: game.status,
            captureMode: game.captureMode as CaptureMode,
            homeTeamId: game.homeTeamId,
            awayTeamId: game.awayTeamId,
            // Only the lines of a team the reader is shown: a hidden team's, and a line
            // naming a team the season's list lacks, never count (as on a player's page).
            lines: game.lines.filter(
              (line) => personIds.has(line.personId) && shownTeamIds.has(line.teamId),
            ),
          },
        ]
      : [],
  );
  return seasonTotals(statsGames, { hiddenTeamIds }).map((total) => ({
    personId: total.personId,
    teamIds: [...total.teamIds],
    gamesPlayed: total.gamesPlayed,
    seconds: entryOf(total.seconds.total, total.seconds.gamesRecorded),
    stats: Object.fromEntries(
      Object.entries(total.stats).map(([key, t]) => [key, entryOf(t.total, t.gamesRecorded)]),
    ),
  }));
}

/**
 * A team's season total counts everything the team did (step 2.196, the numbers audit's
 * H1): the turnovers charged to the team itself, which are in no player's line, are
 * added to its turnovers, counted from each game's saved plays as the game's page counts
 * them. A game counts once among the games a team's turnovers were recorded in: it is
 * counted already when a line of one of the team's players carries turnovers (a tracked
 * game's lines always do), and added when none does.
 */
function addTeamTurnovers(
  totalsByTeam: Map<string, Record<string, StatEntry>>,
  records: readonly TeamOwnTurnoversRecord[],
): void {
  for (const own of records) {
    if (own.turnovers <= 0) continue;
    const stats = totalsByTeam.get(own.teamId) ?? {};
    const before = stats['turnovers'];
    const counted = own.countedByLines && before !== undefined;
    stats['turnovers'] = entryOf(
      (before?.total ?? 0) + own.turnovers,
      (before?.gamesRecorded ?? 0) + (counted ? 0 : 1),
    );
    totalsByTeam.set(own.teamId, stats);
  }
}

/**
 * The side a tracked game kept as a team (step 2.233, T-771) has no line for its
 * stand-ins, so what they did is added to its team's totals from the game's saved plays,
 * as the lines of a load that made people of them would have counted it: each count, and
 * the game once among the games recorded unless a line of the team counted it already.
 * Points are the team's final score, as listTeamStatTotals counts them. Returns the
 * games and teams so added, whose own turnovers are then counted by these lines.
 */
function addSideAsTeamCounts(
  totalsByTeam: Map<string, Record<string, StatEntry>>,
  records: readonly SideAsTeamGameRecord[],
): ReadonlySet<string> {
  const added = new Set<string>();
  for (const game of records) {
    const own = unlinedCounts(game.state, game.side, new Set(game.linedIds));
    if (!own.appeared) continue;
    added.add(`${game.gameId}|${game.teamId}`);
    const stats = totalsByTeam.get(game.teamId) ?? {};
    for (const [key, value] of Object.entries(own.counts)) {
      const before = stats[key];
      const counted = game.countedByLines && before !== undefined;
      // A game its lines counted has its score as its points already.
      const total = key === 'points' ? (counted ? 0 : (game.score ?? value)) : value;
      stats[key] = entryOf(
        (before?.total ?? 0) + total,
        (before?.gamesRecorded ?? 0) + (counted ? 0 : 1),
      );
    }
    totalsByTeam.set(game.teamId, stats);
  }
  return added;
}

/**
 * Undefined when the season is not in this league. With a stage (step 2.303, S-298) the
 * totals are of that stage's games only: the stored totals are per season, so every
 * player's are worked out again from the stage's decided lines, and the teams' from the
 * stage's games; "all" reads the stored totals as before.
 */
export async function statisticsSource(
  store: StandingsReadStore,
  seasonId: string,
  viewing: StatisticsViewing,
  stage: SeasonStage = 'all',
): Promise<StatisticsSource | undefined> {
  const only = stage === 'all' ? undefined : stage;
  const season = await store.findSeason(seasonId);
  const named = season === undefined ? undefined : await store.seasonStatKeys(season.id);
  if (season === undefined || named === undefined) return undefined;
  // "Statistics kept" (P7 §1): the same answer a game's box score draws its columns from,
  // minutes first where the season keeps them (step 2.197).
  const kept = statisticsShown(named, season.rules);
  const [teams, totals, links, teamTotalRows, teamTurnoverGames, asTeamGames] = await Promise.all([
    store.teams(season.id),
    store.playerTotals(season.id),
    store.playerTeams(season.id),
    store.teamStatTotals(season.id, only),
    store.teamTurnoverGames(season.id, only),
    store.sideAsTeamGames(season.id, only),
  ]);
  // A team in the bin, kept in the standings for its results (A-17), is not in the statistics.
  const settings = new Map(
    teams
      .filter((team) => !team.removed)
      .map((team) => [team.id, teamSetting(viewing.leagueId, team)]),
  );
  const shownTeam = (teamId: string): boolean => {
    const setting = settings.get(teamId);
    return setting !== undefined && statsShown(setting, viewing.viewer) === 'player_lines';
  };
  const teamsOf = new Map<string, string[]>();
  const numbers = new Map<string, string>();
  for (const link of links) {
    teamsOf.set(link.personId, [...(teamsOf.get(link.personId) ?? []), link.teamId]);
    const number = link.jerseyNumber ?? null;
    if (number !== null) numbers.set(`${link.personId}|${link.teamId}`, number);
  }
  // A player with no known team is left out (fail closed). A player whose teams are all
  // shown keeps the stored totals. A player on both a shown and a hidden team has the
  // stored totals thrown away and recomputed from the box score lines of the shown teams'
  // games only, so a hidden team's numbers never reach the page (S-22, record 033). A
  // player with only hidden teams, or with no line for a shown team, is left out.
  const mixed = new Set<string>();
  const stored: PlayerTotalsRecord[] = [];
  for (const row of totals) {
    const own = teamsOf.get(row.personId) ?? [];
    if (own.length === 0) continue;
    if (own.every(shownTeam) && only === undefined) stored.push(row);
    else if (own.some(shownTeam)) mixed.add(row.personId);
  }
  const hiddenTeamIds = new Set(teams.filter((t) => !shownTeam(t.id)).map((t) => t.id));
  const recomputed =
    mixed.size === 0
      ? []
      : await recompute(
          store,
          season.id,
          mixed,
          hiddenTeamIds,
          new Set(teams.filter((t) => shownTeam(t.id)).map((t) => t.id)),
          stage,
        );
  // The team whose setting names a row: the first team in id order that this reader is shown
  // (step 2.330), as the player's own page names them (read-player-page.ts). Never a team
  // the reader is not shown: its setting would read "Name not shown" on a row whose
  // numbers are shown.
  const namingTeam = (linked: readonly string[]): string =>
    [...new Set(linked)].sort().find(shownTeam) ?? '';
  const rows: Array<{
    personId: string;
    teamIds: string[];
    /** The team whose setting the name function reads: the first this reader is shown. */
    nameTeamId: string;
    gamesPlayed: number;
    seconds: StatEntry;
    stats: Record<string, StatEntry>;
  }> = [
    ...stored.map((row) => {
      const linked = [...new Set(teamsOf.get(row.personId) ?? [])].sort();
      return {
        personId: row.personId,
        teamIds: teamsPlayedFor(row.stats, linked),
        nameTeamId: namingTeam(linked),
        gamesPlayed: row.gamesPlayed,
        seconds: entryOf(row.secondsPlayed, row.secondsGames),
        stats: statsOf(row.stats),
      };
    }),
    ...recomputed.map((row) => ({
      ...row,
      nameTeamId: namingTeam(teamsOf.get(row.personId) ?? []),
    })),
  ].sort((x, y) => (x.personId < y.personId ? -1 : x.personId > y.personId ? 1 : 0));
  // Minutes are a column only where some line carries them (step 2.197), as on a box score:
  // a season of typed box scores has none to show. Counted over the players listed here,
  // so a hidden team's lines never decide it.
  const keys = rows.some((row) => row.seconds.gamesRecorded > 0)
    ? kept
    : kept.filter((key) => key !== 'minutes');
  const people = await store.people(rows.map((row) => row.personId));
  const personOf = new Map(people.map((p) => [p.id, p]));
  const players: VisiblePlayer[] = rows.map((row) => {
    const name = playerNameOf(
      personOf.get(row.personId),
      settings.get(row.nameTeamId),
      viewing,
      numbers.get(`${row.personId}|${row.nameTeamId}`),
    );
    return {
      personId: row.personId,
      name,
      teamIds: row.teamIds,
      gamesPlayed: row.gamesPlayed,
      seconds: row.seconds,
      // A season that keeps minutes (its named list, step 2.273 fix 1) shows each player's
      // time on the court as a statistic of its own, in whole minutes, as a box score does.
      stats:
        keys.includes('minutes') && row.seconds.gamesRecorded > 0
          ? { ...row.stats, minutes: minutesOf(row.seconds) }
          : row.stats,
    };
  });
  const totalsByTeam = new Map<string, Record<string, StatEntry>>();
  /** By team, the statistics whose total is not its players' lines added up. */
  const notLines = new Map<string, Set<string>>();
  const differs = (teamId: string, key: string) =>
    notLines.set(teamId, new Set([...(notLines.get(teamId) ?? []), key]));
  for (const row of teamTotalRows as readonly TeamStatTotalRecord[]) {
    const own = totalsByTeam.get(row.teamId) ?? {};
    own[row.statKey] = entryOf(row.total, row.gamesRecorded);
    totalsByTeam.set(row.teamId, own);
    if (row.linesTotal !== undefined && row.linesTotal !== row.total) {
      differs(row.teamId, row.statKey);
    }
  }
  const asTeam = addSideAsTeamCounts(totalsByTeam, asTeamGames);
  addTeamTurnovers(
    totalsByTeam,
    teamTurnoverGames.map((own) =>
      asTeam.has(`${own.gameId}|${own.teamId}`) ? { ...own, countedByLines: true } : own,
    ),
  );
  for (const own of teamTurnoverGames) if (own.turnovers > 0) differs(own.teamId, 'turnovers');
  return {
    seasonId: season.id,
    statKeys: keys,
    players,
    teams: teams.map((team) => ({
      teamId: team.id,
      slug: team.slug,
      name: team.name,
      color: team.color,
      playerLinesShown: shownTeam(team.id),
      ...(team.removed ? { removed: true as const } : {}),
      stats: totalsByTeam.get(team.id) ?? {},
      // Said only of a team whose players' numbers this viewer sees: nothing to add up else.
      countsMoreThanPlayers: shownTeam(team.id)
        ? keys.filter((key) => notLines.get(team.id)?.has(key) === true)
        : [],
    })),
  };
}
