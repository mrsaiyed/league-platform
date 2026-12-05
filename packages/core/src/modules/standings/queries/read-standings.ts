// The standings page's data (P7 §6, S-9, S-10): one table per division with seeds,
// the adjustments as footnotes with their reasons, and which teams are level and why
// they are ordered. Standings are never restricted (S-22), so this takes no viewer.
// Built field by field (T-29): no account, no contact field.
import { SeasonRules } from '@srleagues/contracts';
import type { TiebreakStep } from '@srleagues/sports';
import { fail, ok, type Result } from '../../../command/index.ts';
import { readLevel } from '../level-document.ts';
import { flipFor } from '../level-groups.ts';
import type {
  DecidedGameRecord,
  StandingsCoinFlipRecord,
  SeasonDivisionRow,
  SeasonTeamRow,
  StandingsAdjustmentWithReason,
  StandingsReadStore,
  StandingsRowRecord,
} from '../read-ports.ts';

export type StandingsFootnote = {
  /** The number shown beside the row and under the table, from 1 in each table. */
  readonly number: number;
  readonly reason: string;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly points: number;
};

export type StandingsLine = {
  readonly rank: number;
  readonly seed: number;
  /** Another team of the table shares this rank: nothing separated them yet. */
  readonly tied: boolean;
  /**
   * What put the team in its place: its record alone, one of the season's
   * tiebreakers by name (such as head-to-head), or 'still-tied'.
   */
  readonly orderedBy: string;
  readonly team: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly color: string | null;
    /** In the bin, kept for its results (A-17): marked, and never linked to a page. */
    readonly removed: boolean;
    /** Has left the league mid-season (S-87): its row stays, marked "Left the league". */
    readonly left: boolean;
  };
  readonly gamesPlayed: number;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
  readonly pointDifference: number;
  /** Wins with half a win for each tie, over wins, losses and ties; 0 with none. */
  readonly winPercentage: number;
  readonly points: number | null;
  readonly streak: { readonly result: 'won' | 'lost' | 'tied'; readonly length: number } | null;
  /** The numbers of the footnotes that apply to this row. */
  readonly footnotes: readonly number[];
};

/**
 * Teams of one table level on what the table ranks by (S-9): their win percentage or, in a
 * table ranked by points, their standings points. Worked out from the stored whole numbers
 * (wins, losses and ties, or points), never from a rounded percentage. A team with no
 * games is at 0, level with a team that has lost every game, as the engine ranks them.
 */
export type LevelGroup = {
  /** Two or more teams, in the table's order. */
  readonly teamIds: readonly string[];
  /** Those of them that have not played a game: level only because none counts as 0. */
  readonly notPlayed: readonly string[];
  readonly on: 'win-percentage' | 'points';
  /**
   * When exactly two of them have played and head-to-head is the stored reason of both:
   * how many decided games those two played against each other (0 when they never met,
   * as when the team they were compared through is in the bin). Null otherwise.
   */
  readonly gamesBetween: number | null;
  /**
   * How the season's tiebreakers ordered them (step 2.198, S-74), in the order tried: on
   * all of them first, then on the teams a step left level with each other. Given only
   * when every row of the group keeps the same account of exactly these teams; null for
   * rows saved before migration 0022, or when one of the teams it names is no longer shown.
   */
  readonly steps: readonly TiebreakStep[] | null;
  /**
   * The recorded coin flips that ordered teams of the group (S-89, step 2.222): for each
   * coin-flip step that applied, the latest flip naming exactly that step's teams (or,
   * with no steps known, exactly the group's teams the flip placed), with when it was
   * recorded, so the note can say the date. Absent when no flip ordered any of them,
   * as when a later result separated the teams a flip was recorded for.
   */
  readonly coinFlips?: readonly StandingsCoinFlipRecord[];
};

export type StandingsTable = {
  /** Null for a season without divisions. */
  readonly division: {
    readonly id: string;
    readonly name: string;
    readonly color: string | null;
  } | null;
  readonly lines: readonly StandingsLine[];
  readonly footnotes: readonly StandingsFootnote[];
  /** Each group of teams level with each other, best first. */
  readonly levelGroups: readonly LevelGroup[];
};

export type Standings = {
  readonly seasonId: string;
  readonly seasonName: string;
  readonly rankBy: 'win-percentage' | 'points' | null;
  /** The season's tiebreakers in its own order; none when its rules cannot be read. */
  readonly tiebreakers: readonly string[];
  /**
   * The columns the season chose for its table, in its order (P7 §1, `standings.columns`;
   * step 2.47); none when its rules cannot be read.
   */
  readonly columns: readonly string[];
  /**
   * What a win, a tie and a loss are worth in a points table, so a note can give the points
   * head-to-head compared (step 2.198, fix round); none when the table ranks by win
   * percentage or its rules cannot be read.
   */
  readonly pointsPer: { readonly win: number; readonly tie: number; readonly loss: number } | null;
  readonly tables: readonly StandingsTable[];
};

export type ReadStandingsError = { readonly code: 'season-not-found' };

export function winPercentageOf(wins: number, losses: number, ties: number): number {
  const decided = wins + losses + ties;
  return decided === 0 ? 0 : (wins + ties / 2) / decided;
}

const streakResults = ['won', 'lost', 'tied'] as const;

function streakOf(row: StandingsRowRecord): StandingsLine['streak'] {
  const result = streakResults.find((r) => r === row.streakResult);
  return result === undefined || row.streakLength === null
    ? null
    : { result, length: row.streakLength };
}

function rulesOf(
  rules: unknown,
): Pick<Standings, 'rankBy' | 'tiebreakers' | 'columns' | 'pointsPer'> {
  const parsed = SeasonRules.safeParse(rules);
  if (!parsed.success) return { rankBy: null, tiebreakers: [], columns: [], pointsPer: null };
  const s = parsed.data.standings;
  return {
    rankBy: s.rankBy,
    tiebreakers: [...parsed.data.tiebreakers],
    columns: [...s.columns],
    pointsPer:
      s.rankBy === 'points'
        ? { win: s.pointsPerWin, tie: s.pointsPerTie, loss: s.pointsPerLoss }
        : null,
  };
}

/** What a row is ranked on, as a fraction to compare exactly: higher is better. */
type Measure = { readonly on: LevelGroup['on']; readonly n: number; readonly d: number };

function measureOf(row: StandingsRowRecord, rankBy: Standings['rankBy']): Measure {
  if (rankBy === 'points' || (rankBy === null && row.standingsPoints !== null)) {
    return { on: 'points', n: row.standingsPoints ?? 0, d: 1 };
  }
  // A tie is half a win; no games is 0 (the engine's own rule, order-teams.ts).
  const decided = row.wins + row.losses + row.ties;
  return decided === 0
    ? { on: 'win-percentage', n: 0, d: 1 }
    : { on: 'win-percentage', n: 2 * row.wins + row.ties, d: 2 * decided };
}

const sameMeasure = (a: Measure, b: Measure): boolean => a.on === b.on && a.n * b.d === b.n * a.d;

/**
 * The groups of two or more rows level on the table's measure, each in the table's order.
 * A group the engine never compared is left out: rows from different stored tables (a
 * removed division's rows fall into the table without a name, beside teams of no
 * division), or a row whose record alone placed it, have no reason to give about the others.
 */
function levelGroupsOf(
  rows: readonly StandingsRowRecord[],
  rankBy: Standings['rankBy'],
  gamesBetween: (a: string, b: string) => number,
): LevelGroup[] {
  const grouped = new Set<string>();
  const groups: LevelGroup[] = [];
  for (const row of rows) {
    if (grouped.has(row.teamId)) continue;
    const measure = measureOf(row, rankBy);
    const members = rows.filter((other) => sameMeasure(measureOf(other, rankBy), measure));
    for (const member of members) grouped.add(member.teamId);
    if (members.length < 2) continue;
    const compared = members.every(
      (member) => member.decidedBy !== null && member.divisionId === row.divisionId,
    );
    if (!compared) continue;
    const played = members.filter((member) => member.gamesPlayed > 0);
    const [first, second] = played;
    const byHeadToHead =
      played.length === 2 &&
      first?.decidedBy === 'head-to-head' &&
      second?.decidedBy === 'head-to-head';
    groups.push({
      teamIds: members.map((member) => member.teamId),
      notPlayed: members.filter((member) => member.gamesPlayed === 0).map((m) => m.teamId),
      on: measure.on,
      gamesBetween: byHeadToHead ? gamesBetween(first.teamId, second.teamId) : null,
      steps: stepsOf(members),
    });
  }
  return groups;
}

/**
 * The engine's steps for a group, when each of its rows keeps the same readable account
 * and that account is of exactly these teams in exactly this order. Anything less (a row
 * saved before 0022, a team since moved to the bin, rows of two rebuilds) is not known.
 */
function stepsOf(members: readonly StandingsRowRecord[]): readonly TiebreakStep[] | null {
  const [first] = members;
  if (first === undefined) return null;
  const level = readLevel(first.level);
  if (level === null) return null;
  const ids = members.map((member) => member.teamId);
  if (level.teamIds.length !== ids.length || level.teamIds.some((id, i) => id !== ids[i])) {
    return null;
  }
  const same = JSON.stringify(level);
  if (members.some((member) => JSON.stringify(readLevel(member.level)) !== same)) return null;
  return level.steps;
}

/** How many of the season's decided games two teams played against each other. */
function meetingsIn(games: readonly DecidedGameRecord[]): (a: string, b: string) => number {
  return (a, b) =>
    games.filter(
      (game) =>
        (game.status === 'final' || game.status === 'forfeit') &&
        ((game.homeTeamId === a && game.awayTeamId === b) ||
          (game.homeTeamId === b && game.awayTeamId === a)),
    ).length;
}

/** True when head-to-head may have separated two level teams somewhere in the season. */
function needsMeetings(rows: readonly StandingsRowRecord[]): boolean {
  return rows.filter((row) => row.decidedBy === 'head-to-head').length >= 2;
}

/** An adjustment that changed nothing the table shows is not worth a footnote. */
function changesTable(a: StandingsAdjustmentWithReason, rankBy: Standings['rankBy']): boolean {
  const record = a.wins !== 0 || a.losses !== 0 || a.ties !== 0;
  return record || (a.points !== 0 && rankBy !== 'win-percentage');
}

function buildTable(
  division: SeasonDivisionRow | null,
  rows: readonly StandingsRowRecord[],
  teams: ReadonlyMap<string, SeasonTeamRow>,
  adjustments: readonly StandingsAdjustmentWithReason[],
  rankBy: Standings['rankBy'],
  gamesBetween: (a: string, b: string) => number,
): StandingsTable {
  const shown = rows
    .filter((row) => teams.has(row.teamId))
    .sort((a, b) => a.rank - b.rank || a.seed - b.seed || a.teamId.localeCompare(b.teamId));
  const footnotes: StandingsFootnote[] = [];
  const numbersOf = new Map<string, number[]>();
  for (const row of shown) {
    for (const adjustment of adjustments) {
      if (adjustment.teamId !== row.teamId || !changesTable(adjustment, rankBy)) continue;
      const number = footnotes.length + 1;
      footnotes.push({
        number,
        reason: adjustment.reason,
        wins: adjustment.wins,
        losses: adjustment.losses,
        ties: adjustment.ties,
        points: adjustment.points,
      });
      numbersOf.set(row.teamId, [...(numbersOf.get(row.teamId) ?? []), number]);
    }
  }
  const lines = shown.map((row): StandingsLine => {
    const team = teams.get(row.teamId);
    if (team === undefined) throw new Error('standings: a row without its team.');
    return {
      rank: row.rank,
      seed: row.seed,
      tied: shown.some((other) => other !== row && other.rank === row.rank),
      orderedBy: row.decidedBy ?? 'record',
      team: {
        id: team.id,
        name: team.name,
        slug: team.slug,
        color: team.color,
        removed: team.removed,
        left: team.left === true,
      },
      gamesPlayed: row.gamesPlayed,
      wins: row.wins,
      losses: row.losses,
      ties: row.ties,
      pointsFor: row.pointsFor,
      pointsAgainst: row.pointsAgainst,
      pointDifference: row.pointsFor - row.pointsAgainst,
      winPercentage: winPercentageOf(row.wins, row.losses, row.ties),
      points: row.standingsPoints,
      streak: streakOf(row),
      footnotes: numbersOf.get(row.teamId) ?? [],
    };
  });
  return {
    division:
      division === null ? null : { id: division.id, name: division.name, color: division.color },
    lines,
    footnotes,
    levelGroups: levelGroupsOf(shown, rankBy, gamesBetween),
  };
}

/**
 * The saved rows, and a row of nothing played for each team of the season that has none
 * yet (step 2.190): a team added, or given its division, after the season's last rebuild
 * is listed at once, not only once it has played. Its table is its division's as the team
 * now has it; it is placed after every saved row of that table, level with any other such
 * team, until the next result rebuilds the table from the engine.
 */
function withUnsavedTeams(
  saved: readonly StandingsRowRecord[],
  teams: readonly SeasonTeamRow[],
  divisions: readonly SeasonDivisionRow[],
  rankBy: Standings['rankBy'],
): readonly StandingsRowRecord[] {
  const known = new Set(divisions.map((division) => division.id));
  const tableOf = (divisionId: string | null): string | null =>
    divisionId !== null && known.has(divisionId) ? divisionId : null;
  const playing = new Map(
    teams.filter((team) => !team.removed && team.left !== true).map((team) => [team.id, team]),
  );
  const rows = saved;
  const savedIds = new Set(rows.map((row) => row.teamId));
  const added: StandingsRowRecord[] = [];
  for (const team of playing.values()) {
    if (savedIds.has(team.id)) continue;
    const table = tableOf(team.divisionId);
    const before = rows.filter((row) => tableOf(row.divisionId) === table);
    const rank = before.reduce((last, row) => Math.max(last, row.rank), 0) + 1;
    const seed = before.reduce((last, row) => Math.max(last, row.seed), 0) + 1;
    added.push({
      teamId: team.id,
      divisionId: team.divisionId,
      rank,
      seed,
      gamesPlayed: 0,
      wins: 0,
      losses: 0,
      ties: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      standingsPoints: rankBy === 'points' ? 0 : null,
      streakResult: null,
      streakLength: null,
      decidedBy: null,
      level: null,
    });
  }
  return [...rows, ...added];
}

export async function readStandings(
  store: StandingsReadStore,
  input: { readonly seasonId: string },
): Promise<Result<Standings, ReadStandingsError>> {
  const season = await store.findSeason(input.seasonId);
  if (season === undefined) return fail({ code: 'season-not-found' });
  const [teamRows, divisionRows, savedRows, adjustments] = await Promise.all([
    store.teams(season.id),
    store.divisions(season.id),
    store.standingsRows(season.id),
    store.adjustments(season.id),
  ]);
  const { rankBy, tiebreakers, columns, pointsPer } = rulesOf(season.rules);
  const rows = withUnsavedTeams(savedRows, teamRows, divisionRows, rankBy);
  // The games between two level teams are read only when head-to-head separated some.
  const gamesBetween = needsMeetings(rows)
    ? meetingsIn(await store.decidedGames(season.id))
    : () => 0;
  const teams = new Map(teamRows.map((team) => [team.id, team]));
  const divisions = new Map(divisionRows.map((division) => [division.id, division]));
  // A table per division, in the divisions' order; teams in no (or a removed) division
  // share one table without a name, last.
  const tables: StandingsTable[] = [];
  for (const division of [...divisionRows].sort((a, b) => a.sort - b.sort)) {
    const table = buildTable(
      division,
      rows.filter((row) => row.divisionId === division.id),
      teams,
      adjustments,
      rankBy,
      gamesBetween,
    );
    if (table.lines.length > 0) tables.push(table);
  }
  const loose = rows.filter((row) => row.divisionId === null || !divisions.has(row.divisionId));
  const looseTable = buildTable(null, loose, teams, adjustments, rankBy, gamesBetween);
  if (looseTable.lines.length > 0) tables.push(looseTable);
  // The flips are read only when a flip placed some team (step 2.222).
  const flips = rows.some((row) => row.decidedBy === 'coin-flip')
    ? await store.coinFlips(season.id)
    : [];
  const placedByFlip = new Set(
    rows.filter((row) => row.decidedBy === 'coin-flip').map((row) => row.teamId),
  );
  return ok({
    seasonId: season.id,
    seasonName: season.name,
    rankBy,
    tiebreakers,
    columns,
    pointsPer,
    tables:
      flips.length === 0
        ? tables
        : tables.map((table) => ({
            ...table,
            levelGroups: table.levelGroups.map((group) => withFlips(group, flips, placedByFlip)),
          })),
  });
}

/**
 * A group with the flips that ordered its teams (step 2.222): only a flip naming exactly
 * the teams a coin-flip step ordered (or, with no steps known, exactly the group's teams a
 * flip placed). A flip for teams a later result separated matches no step: no date.
 */
function withFlips(
  group: LevelGroup,
  flips: readonly StandingsCoinFlipRecord[],
  placedByFlip: ReadonlySet<string>,
): LevelGroup {
  const sets =
    group.steps === null
      ? [group.teamIds.filter((teamId) => placedByFlip.has(teamId))].filter((ids) => ids.length > 1)
      : group.steps
          .filter((step) => step.tiebreaker === 'coin-flip' && step.applied)
          .map((step) => step.teams.map((team) => team.teamId));
  const found = sets.flatMap((teamIds) => {
    const flip = flipFor(flips, teamIds);
    return flip === undefined ? [] : [{ teamIds: flip.teamIds, recordedAt: flip.recordedAt }];
  });
  return found.length === 0 ? group : { ...group, coinFlips: found };
}
