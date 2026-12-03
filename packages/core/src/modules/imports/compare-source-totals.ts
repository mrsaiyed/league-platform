// The source totals check (step 2.80; P9 §1.3, F-3): each team's record and points and each
// player's season totals, counted the way the source's own views count them, against what
// the platform holds for the transferred league. Pure: the reader's plain data and the
// platform's plain numbers in, the differences out, each in numbers; the words are in
// source-totals-words.ts. No league is named here.
import type { NotPlaced } from './plan-source-transfer.ts';
import { sourceGameLabel, sourceMinutesSlug, sourceStatisticKeys } from './plan-source-transfer.ts';
import type { SourceData, SourceGame } from './source-export-types.ts';

/** A team's standings row on the platform. */
export type PlatformTeamTotals = {
  readonly teamSourceId: string;
  readonly gamesPlayed: number;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
};

/** A person's season totals row on the platform (statistic totals by the platform's keys). */
export type PlatformPlayerTotals = {
  readonly seasonSourceId: string;
  readonly personSourceId: string;
  readonly gamesPlayed: number;
  readonly secondsPlayed: number;
  readonly stats: Readonly<Record<string, number>>;
};

/** What the platform holds for the rows the transfer made (a row not there is left out). */
export type PlatformTotals = {
  /** The standings rows: the regular season only (S-298). */
  readonly teams: readonly PlatformTeamTotals[];
  /** The stored season totals: every final game, the playoffs included ("All"). */
  readonly players: readonly PlatformPlayerTotals[];
  /**
   * The season totals of each stage, worked out from the games' lines as the statistics
   * pages' "Regular season" and "Playoffs" do (step 2.302 part b, S-298). Left out: only
   * "All" is checked.
   */
  readonly playersByStage?: {
    readonly regular: readonly PlatformPlayerTotals[];
    readonly playoff: readonly PlatformPlayerTotals[];
  };
  /**
   * The source games the platform keeps as played with the old site's ruling (S-300, the
   * owner's default): their score counts in the teams' points as played, the ruling sets
   * the win and the loss. Absent or empty: every ruled forfeit counts no points.
   */
  readonly ruledCountedAsPlayed?: readonly string[];
};

/** The part of a season a player's numbers were counted over (S-298). */
export type TotalsStage = 'all' | 'regular' | 'playoff';

/** What is compared: a record or count, a statistic's key, or the row itself being there. */
export type TotalsWhat =
  | 'row'
  | 'games-played'
  | 'wins'
  | 'losses'
  | 'ties'
  | 'points-for'
  | 'points-against'
  | 'seconds-played'
  | string;

export type TotalsDifference = {
  readonly scope: 'team' | 'player';
  readonly season: string;
  /**
   * What the numbers count (step 2.302 part b): a team's record is the regular season's
   * (the standings); a player's numbers are "all", "regular" or "playoff".
   */
  readonly stage: TotalsStage;
  /** The team's or the player's name as the export has it. */
  readonly name: string;
  readonly what: TotalsWhat;
  /** The number the source's own way of counting gives; null when there is no such row. */
  readonly source: number | null;
  /** The platform's number; null when the platform has no such row. */
  readonly platform: number | null;
  /** What explains it (empty: nothing explains it). */
  readonly explainedBy: readonly TotalsExplanation[];
};

/**
 * A game the source ruled a forfeit and still counts lines of (S-218): the platform counts
 * no lines of a forfeit, so a player's totals differ by that game, named here (never as
 * "not placed": the game itself came over).
 */
export type ForfeitLinesNotCounted = {
  readonly kind: 'forfeit-lines-not-counted';
  readonly season: string;
  readonly game: string;
};

/** What the transfer listed as not placed, or the forfeit game a difference comes from. */
export type TotalsExplanation = NotPlaced | ForfeitLinesNotCounted;

export type SourceTotalsCheck = {
  readonly teamsChecked: number;
  readonly playersChecked: number;
  readonly differences: readonly TotalsDifference[];
  /** True when there is no difference nothing explains (the export and the platform agree). */
  readonly agrees: boolean;
  /** How many ruled forfeits were counted as played, as the owner chose (S-300). */
  readonly ruledCountedAsPlayed: number;
};

type TeamCount = {
  games: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
};
type PlayerCount = {
  name: string;
  games: Set<string>;
  /** The forfeit games the source counts this player's lines of. */
  forfeits: Set<string>;
  seconds: number;
  stats: Record<string, number>;
  /** What those forfeit games' own lines add up to (H1 of the 2.259 review). */
  forfeitSeconds: number;
  forfeitStats: Record<string, number>;
};

const statKeys = Object.values(sourceStatisticKeys);

/** The source's way: final games only; a forfeit is a win and a loss and no points. */
export function compareSourceTotals(
  data: SourceData,
  platform: PlatformTotals,
  notPlaced: readonly NotPlaced[],
): SourceTotalsCheck {
  const seasonLabel = new Map(data.seasons.map((s) => [s.id, s.label]));
  const labelOf = (id: string) => seasonLabel.get(id) ?? id;
  const key = (a: string, b: string) => `${a}/${b}`;
  const countedAsPlayed = new Set(platform.ruledCountedAsPlayed ?? []);
  let ruledCountedAsPlayed = 0;

  // Teams.
  const teamCount = new Map<string, TeamCount>(
    data.teams.map((t) => [
      t.id,
      { games: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 },
    ]),
  );
  // The weeks each season's old site marks playoffs: their games are the playoff stage.
  const playoffWeeks = new Map(data.seasons.map((s) => [s.id, new Set(s.playoffWeeks)]));
  const inPlayoffs = (game: SourceGame) => playoffWeeks.get(game.seasonId)?.has(game.week) === true;
  for (const game of data.games) {
    // The standings count the regular season only (S-298), as the old site's do.
    if (!game.final || inPlayoffs(game)) continue;
    const home = teamCount.get(game.homeTeamId);
    const away = teamCount.get(game.awayTeamId);
    if (home === undefined || away === undefined) continue;
    home.games += 1;
    away.games += 1;
    if (game.forfeitTeamId !== null) {
      const forfeiter = game.forfeitTeamId === game.homeTeamId ? home : away;
      const winner = forfeiter === home ? away : home;
      forfeiter.losses += 1;
      winner.wins += 1;
      // The owner chose to count this game's numbers as played (S-300): its points count.
      if (countedAsPlayed.has(game.id) && game.score !== null) {
        ruledCountedAsPlayed += 1;
        home.pointsFor += game.score.home;
        home.pointsAgainst += game.score.away;
        away.pointsFor += game.score.away;
        away.pointsAgainst += game.score.home;
      }
      continue;
    }
    if (game.score === null) continue;
    home.pointsFor += game.score.home;
    home.pointsAgainst += game.score.away;
    away.pointsFor += game.score.away;
    away.pointsAgainst += game.score.home;
    if (game.score.home === game.score.away) {
      home.ties += 1;
      away.ties += 1;
    } else if (game.score.home > game.score.away) {
      home.wins += 1;
      away.losses += 1;
    } else {
      home.losses += 1;
      away.wins += 1;
    }
  }

  // Players: a registration's lines in final games (a game of a forfeit counts what it holds).
  const registrations = new Map(data.players.map((p) => [p.id, p]));
  const finalGames = new Set(data.games.filter((g) => g.final).map((g) => g.id));
  const forfeitGames = new Map(
    data.games.filter((g) => g.final && g.forfeitTeamId !== null).map((g) => [g.id, g]),
  );
  const teamNameOf = new Map(data.teams.map((t) => [t.id, t.name]));
  const columnSlug = new Map(data.statDefinitions.map((d) => [d.id, d.slug]));
  const playoffGames = new Set(data.games.filter(inPlayoffs).map((g) => g.id));
  const countPlayers = (stage: TotalsStage): Map<string, PlayerCount> => {
    const playerCount = new Map<string, PlayerCount>();
    for (const player of data.players) {
      playerCount.set(key(player.seasonId, player.personId), {
        name: player.name.trim(),
        games: new Set(),
        forfeits: new Set(),
        seconds: 0,
        stats: {},
        forfeitSeconds: 0,
        forfeitStats: {},
      });
    }
    for (const line of data.gameStats) {
      if (!finalGames.has(line.gameId)) continue;
      if (stage !== 'all' && playoffGames.has(line.gameId) !== (stage === 'playoff')) continue;
      const registration = registrations.get(line.playerId);
      if (registration === undefined) continue;
      const count = playerCount.get(key(registration.seasonId, registration.personId));
      const slug = columnSlug.get(line.statDefinitionId);
      if (count === undefined || slug === undefined) continue;
      const statKey = sourceStatisticKeys[slug];
      const inForfeit = forfeitGames.has(line.gameId);
      if (slug === sourceMinutesSlug) {
        const seconds = Math.round(line.value * 60);
        count.seconds += seconds;
        if (inForfeit) count.forfeitSeconds += seconds;
      } else if (statKey === undefined)
        continue; // a column the platform has no place for
      else {
        count.stats[statKey] = (count.stats[statKey] ?? 0) + line.value;
        if (inForfeit)
          count.forfeitStats[statKey] = (count.forfeitStats[statKey] ?? 0) + line.value;
      }
      count.games.add(line.gameId);
      if (inForfeit) count.forfeits.add(line.gameId);
    }
    return playerCount;
  };

  const differences: TotalsDifference[] = [];
  let teamsChecked = 0;
  for (const team of data.teams) {
    const expected = teamCount.get(team.id);
    if (expected === undefined) continue;
    teamsChecked += 1;
    const season = labelOf(team.seasonId);
    const row = platform.teams.find((t) => t.teamSourceId === team.id);
    const explain = (what: TotalsWhat) => explainTeam(notPlaced, season, team.name, what);
    const add = (what: TotalsWhat, source: number | null, other: number | null) =>
      differences.push({
        scope: 'team',
        season,
        stage: 'regular',
        name: team.name,
        what,
        source,
        platform: other,
        explainedBy: explain(what),
      });
    if (row === undefined) {
      if (expected.games > 0) add('row', expected.games, null);
      continue;
    }
    const pairs: [TotalsWhat, number, number][] = [
      ['games-played', expected.games, row.gamesPlayed],
      ['wins', expected.wins, row.wins],
      ['losses', expected.losses, row.losses],
      ['ties', expected.ties, row.ties],
      ['points-for', expected.pointsFor, row.pointsFor],
      ['points-against', expected.pointsAgainst, row.pointsAgainst],
    ];
    for (const [what, source, other] of pairs) if (source !== other) add(what, source, other);
  }

  let playersChecked = 0;
  const stages: [TotalsStage, readonly PlatformPlayerTotals[]][] = [
    ['all', platform.players],
    ...(platform.playersByStage === undefined
      ? []
      : ([
          ['regular', platform.playersByStage.regular],
          ['playoff', platform.playersByStage.playoff],
        ] as [TotalsStage, readonly PlatformPlayerTotals[]][])),
  ];
  for (const [stage, rows] of stages) {
    const playerCount = countPlayers(stage);
    for (const [id, expected] of playerCount) {
      const [seasonId = '', personId = ''] = id.split('/');
      const row = rows.find((p) => p.seasonSourceId === seasonId && p.personSourceId === personId);
      const season = labelOf(seasonId);
      const add = (what: TotalsWhat, source: number | null, other: number | null) =>
        differences.push({
          scope: 'player',
          season,
          stage,
          name: expected.name,
          what,
          source,
          platform: other,
          explainedBy: [
            ...explainPlayer(notPlaced, season, expected.name, what),
            ...(!forfeitExplains(expected, what, source, other)
              ? []
              : [...expected.forfeits]
            ).flatMap((gameId): ForfeitLinesNotCounted[] => {
              const game = forfeitGames.get(gameId);
              return game === undefined
                ? []
                : [
                    {
                      kind: 'forfeit-lines-not-counted',
                      season,
                      game: sourceGameLabel(teamNameOf, game),
                    },
                  ];
            }),
          ],
        });
      const nothing = expected.games.size === 0 && expected.seconds === 0;
      if (row === undefined) {
        if (!nothing) {
          if (stage === 'all') playersChecked += 1;
          add('row', expected.games.size, null);
        }
        continue;
      }
      if (stage === 'all') playersChecked += 1;
      const pairs: [TotalsWhat, number, number][] = [
        ['games-played', expected.games.size, row.gamesPlayed],
        ['seconds-played', expected.seconds, row.secondsPlayed],
        ...statKeys.map((k): [TotalsWhat, number, number] => [
          k,
          expected.stats[k] ?? 0,
          row.stats[k] ?? 0,
        ]),
      ];
      for (const [what, source, other] of pairs) if (source !== other) add(what, source, other);
    }
  }

  return {
    teamsChecked,
    playersChecked,
    differences,
    agrees: differences.every((d) => d.explainedBy.length > 0),
    ruledCountedAsPlayed,
  };
}

/**
 * Whether the player's forfeit games explain a difference (S-218, H1 of the 2.259 review):
 * only when the difference is exactly what those games' own lines add up to for that
 * field. A missing row only when every game the player has lines in is a forfeit. Any
 * other difference stays a difference, named, even for a player with forfeit lines.
 */
function forfeitExplains(
  count: PlayerCount,
  what: TotalsWhat,
  source: number | null,
  platform: number | null,
): boolean {
  if (count.forfeits.size === 0 || source === null) return false;
  if (what === 'row') return platform === null && count.games.size === count.forfeits.size;
  if (platform === null) return false;
  const missing = source - platform;
  if (what === 'games-played') return missing === count.forfeits.size;
  if (what === 'seconds-played') return missing === count.forfeitSeconds;
  return missing !== 0 && Math.abs(missing - (count.forfeitStats[what] ?? 0)) < 1e-9;
}

const same = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();

/** What the transfer listed as not placed that explains a difference of a team. */
function explainTeam(
  notPlaced: readonly NotPlaced[],
  season: string,
  team: string,
  _what: TotalsWhat,
): readonly NotPlaced[] {
  return notPlaced.filter((item) => {
    switch (item.kind) {
      case 'second-team-of-club':
        return item.season === season && same(item.team, team);
      case 'game-without-day':
        return item.season === season && item.game.includes(team);
      default:
        return false;
    }
  });
}

/** What the transfer listed as not placed that explains a difference of a player. */
function explainPlayer(
  notPlaced: readonly NotPlaced[],
  season: string,
  name: string,
  what: TotalsWhat,
): readonly NotPlaced[] {
  return notPlaced.filter((item) => {
    switch (item.kind) {
      case 'registration-on-no-team':
      case 'name-not-split':
      case 'line-not-on-team':
        return item.season === season && same(item.name, name);
      case 'value-not-kept':
        return item.season === season;
      case 'game-without-day':
        return item.season === season;
      case 'statistic-not-shown':
        return item.key === what;
      default:
        return false;
    }
  });
}
