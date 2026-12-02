// What the public standings and statistics reads need from storage (step 2.40).
// packages/database supplies it, bound to one league, so none of these take a league id
// (T-28). Every shape is a row of words and numbers: no contact field, birth date or
// account id can be in one (T-29, T-81).

/**
 * A team of a season with who may see its players' numbers (S-22): one not in the bin, or
 * one in the bin with a final or forfeited result in a game not in the bin, `removed` (A-17):
 * its row stays in the standings, so its opponents' records add up, but it has no page.
 */
export type SeasonTeamRow = {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly color: string | null;
  readonly divisionId: string | null;
  /** As stored; statsShown reads anything it does not know as "totals only". */
  readonly statsVisibility: string;
  /** Whether its people are public (S-259), as stored; statsShown and rosterShown read anything else as staff only. */
  readonly rosterVisibility: string;
  /** In the bin, kept for its results: listed in the standings only, never linked. */
  readonly removed: boolean;
  /** Has left the league mid-season (S-87): listed with its results, marked; absent: playing. */
  readonly left?: boolean;
};

/** A division of a season, not in the bin. */
export type SeasonDivisionRow = {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
  readonly sort: number;
};

/** One team's row of the calculated standings table (T3 §9). */
export type StandingsRowRecord = {
  readonly teamId: string;
  readonly divisionId: string | null;
  readonly rank: number;
  readonly seed: number;
  readonly gamesPlayed: number;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly pointsFor: number;
  readonly pointsAgainst: number;
  readonly standingsPoints: number | null;
  readonly streakResult: string | null;
  readonly streakLength: number | null;
  /** What put the team where it is: a tiebreaker, 'still-tied', or nothing (its record). */
  readonly decidedBy: string | null;
  /**
   * How the teams level with it were ordered (step 2.198): the engine's document as
   * stored, null for a team level with nobody and on rows saved before it. Read with
   * care: whatever is not that document gives the note it gave before.
   */
  readonly level: unknown;
};

/** An adjustment an admin entered, with its reason (S-10), not in the bin. Never who entered it. */
export type StandingsAdjustmentRecord = {
  readonly id: string;
  readonly teamId: string;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly points: number;
};

export type StandingsAdjustmentWithReason = StandingsAdjustmentRecord & { readonly reason: string };

/** A player's season totals as stored (T3 §9): the stats are a versioned document. */
export type PlayerTotalsRecord = {
  readonly personId: string;
  readonly gamesPlayed: number;
  readonly secondsPlayed: number;
  /** The games the minutes were recorded in. */
  readonly secondsGames: number;
  readonly stats: unknown;
};

/** A team a person has numbers or a roster place with in the season. */
export type PlayerTeamLink = {
  readonly personId: string;
  readonly teamId: string;
  /**
   * The number on the person's roster place with the team: what a line shows in place of
   * a name the league hides (R-24) or never recorded (S-34). Null or absent when there is
   * none, as for a team the person has only box score lines with.
   */
  readonly jerseyNumber?: string | null;
};

/** A stage of a season whose games a read keeps (step 2.303, S-298). */
export type PlayedStage = 'regular' | 'playoff';
/** What the public statistics pages offer: one stage, or every decided game. */
export type SeasonStage = PlayedStage | 'all';
export const seasonStages: readonly SeasonStage[] = ['regular', 'playoff', 'all'];

/** Whether a game, `playoff` or not, counts under this choice. */
export const inStage = (playoff: boolean | undefined, stage: SeasonStage): boolean =>
  stage === 'all' || (stage === 'playoff') === (playoff === true);

/** A decided game with the box score lines of some players: what a mixed-team player's totals are recomputed from. */
export type DecidedGameLines = {
  readonly gameId: string;
  /** Present, and true, for a game of the season's playoff stage (step 2.303). */
  readonly playoff?: true;
  readonly status: string;
  readonly captureMode: string;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly lines: readonly {
    readonly teamId: string;
    readonly personId: string;
    readonly played: boolean;
    readonly secondsPlayed: number | null;
    readonly stats: Readonly<Record<string, number>>;
  }[];
};

/** A decided game of the season, its teams only: what the standings' notes count meetings from. */
export type DecidedGameRecord = {
  readonly gameId: string;
  readonly status: string;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
};

/** One stat of one team over its final games, summed over its players' lines. */
export type TeamStatTotalRecord = {
  readonly teamId: string;
  readonly statKey: string;
  readonly total: number;
  /** What the players' lines add to, where it is not `total` (a team's points are its
   * final scores, step 2.196); left out, the same as `total`. */
  readonly linesTotal?: number | undefined;
  /** Final games in which any of the team's players had this stat recorded. */
  readonly gamesRecorded: number;
};

/**
 * The turnovers charged to a team rather than a player in one final game (step 2.196),
 * as they stand in its saved plays: the engine's count, the one the game's page shows.
 */
export type TeamOwnTurnoversRecord = {
  readonly gameId: string;
  readonly teamId: string;
  /** More than 0: a team charged none in a game has no record. */
  readonly turnovers: number;
  /** A line of one of the team's players who came on carries turnovers: the game is
   * counted already among the games the team's turnovers were recorded in. */
  readonly countedByLines: boolean;
};

/**
 * A final game of the season, not in the bin, whose one side the tracker's transfer kept
 * as a team (step 2.233, T-770): that side's stand-ins have no line, so core reads their
 * part of the team's totals from the saved plays (unlinedCounts, T-771).
 */
export type SideAsTeamGameRecord = {
  readonly gameId: string;
  /** The team of the side kept as a team. */
  readonly teamId: string;
  readonly side: 'home' | 'away';
  /** The game's saved engine state, as stored. */
  readonly state: unknown;
  /** That team's final score in the game; null when it has none. */
  readonly score: number | null;
  /** The people (lower case) with a line of that team in the game, played or not. */
  readonly linedIds: readonly string[];
  /** A line of that team in the game came on: the game is counted already by its lines. */
  readonly countedByLines: boolean;
};

/** What the name function (T-81) needs to know about a person, and nothing more. */
export type PersonDisplayRecord = {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly isMinor: boolean | null;
  /** Present, and true, only for a walk-up of unknown age (S-136): showName's `walkUp`. */
  readonly walkUp?: true;
  /** The person's own request (R-15, R-17), as stored. */
  readonly visibility: string;
};

/**
 * A coin flip recorded for the season (S-89), not in the bin: its teams, winner first, and
 * when it was recorded (an ISO instant). Never who recorded it, how, or why (T-29).
 */
export type StandingsCoinFlipRecord = {
  readonly teamIds: readonly string[];
  readonly recordedAt: string;
};

export type StandingsSeasonRecord = {
  readonly id: string;
  readonly name: string;
  /** The rules as stored, whatever their version. */
  readonly rules: unknown;
};

export type StandingsReadStore = {
  /** A season not in the bin, or undefined if it is not in this league. */
  readonly findSeason: (seasonId: string) => Promise<StandingsSeasonRecord | undefined>;
  /** The statistics the season keeps, in its order; undefined if the season is not here. */
  readonly seasonStatKeys: (seasonId: string) => Promise<readonly string[] | undefined>;
  readonly teams: (seasonId: string) => Promise<readonly SeasonTeamRow[]>;
  readonly divisions: (seasonId: string) => Promise<readonly SeasonDivisionRow[]>;
  readonly standingsRows: (seasonId: string) => Promise<readonly StandingsRowRecord[]>;
  readonly adjustments: (seasonId: string) => Promise<readonly StandingsAdjustmentWithReason[]>;
  readonly playerTotals: (seasonId: string) => Promise<readonly PlayerTotalsRecord[]>;
  readonly playerTeams: (seasonId: string) => Promise<readonly PlayerTeamLink[]>;
  /** The season's decided games (not in the bin) with only these people's lines. */
  readonly decidedGamesOf: (
    seasonId: string,
    personIds: readonly string[],
  ) => Promise<readonly DecidedGameLines[]>;
  /** The season's decided games (not in the bin), their teams only, no box score line. */
  readonly decidedGames: (seasonId: string) => Promise<readonly DecidedGameRecord[]>;
  /** Over the games of one stage when it is given, of every stage when not (step 2.303). */
  readonly teamStatTotals: (
    seasonId: string,
    stage?: PlayedStage,
  ) => Promise<readonly TeamStatTotalRecord[]>;
  /** Each team's own turnovers in each of the season's final games, not in the bin. */
  readonly teamTurnoverGames: (
    seasonId: string,
    stage?: PlayedStage,
  ) => Promise<readonly TeamOwnTurnoversRecord[]>;
  /** The season's final games with a side kept as a team (step 2.233, T-771). */
  readonly sideAsTeamGames: (
    seasonId: string,
    stage?: PlayedStage,
  ) => Promise<readonly SideAsTeamGameRecord[]>;
  readonly people: (personIds: readonly string[]) => Promise<readonly PersonDisplayRecord[]>;
  /** The season's coin flips not in the bin, in the order recorded (step 2.222). */
  readonly coinFlips: (seasonId: string) => Promise<readonly StandingsCoinFlipRecord[]>;
};

/**
 * One of a person's box score lines in a decided game (final or forfeit, not in the bin) of
 * the league, with the game's teams, date and score: what the player's page (step 2.131) is
 * built from. Never who entered it, and no field of the person beyond their id.
 */
export type PlayerGameRecord = {
  readonly gameId: string;
  readonly seasonId: string;
  readonly status: string;
  readonly captureMode: string;
  /** When the game was set to start, as an ISO time; null when it had none. */
  readonly startsAt: string | null;
  /** Present, and true, when the old site recorded no day for it (S-216, step 2.273). */
  readonly dayNotRecorded?: true;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly teamId: string;
  readonly played: boolean;
  readonly secondsPlayed: number | null;
  readonly stats: Readonly<Record<string, number>>;
  /** Present, and true, for a game of the season's playoff stage (step 2.303). */
  readonly playoff?: true;
};

/** A season a visitor may read (running or finished), newest first. */
export type PlayerPageSeasonRecord = { readonly id: string; readonly name: string };

/** What the player's page reads (step 2.131), bound to one league like the rest. */
export type PlayerPageStore = Pick<
  StandingsReadStore,
  'findSeason' | 'seasonStatKeys' | 'teams' | 'playerTeams' | 'people'
> & {
  /** The league's seasons a visitor may read, newest first. */
  readonly seasons: () => Promise<readonly PlayerPageSeasonRecord[]>;
  /** The person's lines in the league's decided games, oldest first; [] for an unknown id. */
  readonly playerGames: (personId: string) => Promise<readonly PlayerGameRecord[]>;
};
