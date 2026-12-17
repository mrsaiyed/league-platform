// The shapes of the pairings and the fairness report (P7 §4.1, §4.2; S-3). Pure data.
import type { PlannedRound, ScheduleGame } from './schedule-types.ts';

/** A team as the pairings and the fairness report see it. `divisionId` is null when the season has no divisions. */
export type PairingTeam = { id: string; divisionId: string | null };

/** The fairness switches of P7 §4.1. Each is on or off; the admin chooses. */
export type FairnessRules = {
  noTeamTwiceInOneDay: boolean;
  spreadEarlyAndLateSlots: boolean;
  balanceHomeAndAway: boolean;
  avoidSameMatchupTwoWeeksRunning: boolean;
  /** On: teams play only within their division. Off: cross-division games are allowed. */
  keepGamesWithinDivision: boolean;
};

export type PairingsInput = {
  teams: readonly PairingTeam[];
  /** How many times each team plays each other team: a whole number from 1 to `maxTimesEachPair`. */
  timesEachPair: number;
  /** True: every team plays every other team of its own division. False: every other team in the league. */
  withinDivisions: boolean;
  /**
   * Which arrangement to produce. The same inputs and the same arrangement always give the same
   * pairings; another arrangement gives a different order of opponents ("generate again").
   * 0 keeps the teams in the order given. A whole number, 0 or more.
   */
  arrangement?: number;
};

/** One game of the pairings: who plays whom and who is at home. No date, time or court yet (step 2.73 places them). */
export type Pairing = { homeTeamId: string; awayTeamId: string };

/** One round of the pairings: every team plays at most once. `byes` lists the teams that do not play in it. */
export type PairingRound = { games: Pairing[]; byes: string[] };

export type PairingsError =
  | { code: 'invalid-times-each-pair'; value: number }
  | { code: 'invalid-arrangement'; value: number }
  | { code: 'duplicate-team'; teamId: string }
  /** Fewer than two teams to pair. With `withinDivisions`, `divisionId` names the division that is too small. */
  | { code: 'too-few-teams'; divisionId: string | null; count: number };

export type PairingsResult =
  | { ok: true; rounds: PairingRound[] }
  | { ok: false; error: PairingsError };

/** A team's day off it asked for ("Team A cannot play on October 12", P7 §4.1). */
export type TeamUnavailableDate = { teamId: string; date: string };

export type FairnessInput = {
  /** The teams the report is about, in the order the report lists them. */
  teams: readonly PairingTeam[];
  /** The schedule's rounds. Games with no round are grouped by their date. */
  rounds: readonly PlannedRound[];
  games: readonly ScheduleGame[];
  rules: FairnessRules;
  /** When set, every pair that should meet (see `withinDivisions`) should meet exactly this many times. */
  timesEachPair?: number | null;
  /**
   * Which pairs `timesEachPair` counts, as the pairings were generated (`PairingsInput.withinDivisions`).
   * True: only teams of the same division should meet. False or absent: every pair in the league.
   * Separate from the `keepGamesWithinDivision` rule, which only flags cross-division games.
   */
  withinDivisions?: boolean;
  /** When set, every team should play exactly this many games (step 2.74). */
  gamesPerTeam?: number | null;
  unavailableDates?: readonly TeamUnavailableDate[];
};

/** Per team (P7 §4.2). Postponed and cancelled games are not counted. */
export type TeamFairness = {
  teamId: string;
  games: number;
  home: number;
  away: number;
  /** Games at the earliest time used on their date, when that date has two or more times. */
  early: number;
  /** Games at the latest time used on their date, when that date has two or more times. */
  late: number;
  /** Weeks with games in which this team has none. */
  byes: number;
  /** Times this team met the same opponent in two weeks running. */
  backToBack: number;
};

/** A rule the schedule does not fully satisfy, with what the screen needs to say why. */
export type FairnessIssue =
  | { rule: 'no-team-twice-in-one-day'; teamId: string; date: string; gameIds: string[] }
  | {
      rule: 'spread-early-and-late-slots';
      teamId: string;
      slot: 'early' | 'late';
      /** This team's early (or late) games, out of `games`. */
      count: number;
      games: number;
      /** The smallest and largest share of games in that slot any team of the report has, 0 to 1. */
      fewestShare: number;
      mostShare: number;
    }
  | { rule: 'balance-home-and-away'; teamId: string; home: number; away: number }
  | {
      rule: 'avoid-same-matchup-two-weeks-running';
      teamIds: [string, string];
      /** The two games, in week order. */
      gameIds: [string, string];
    }
  | { rule: 'keep-games-within-division'; gameId: string; teamIds: [string, string] }
  | { rule: 'times-each-pair'; teamIds: [string, string]; expected: number; actual: number }
  | { rule: 'games-per-team'; teamId: string; expected: number; actual: number }
  | { rule: 'team-unavailable-date'; teamId: string; date: string; gameId: string };

export type FairnessReport = {
  teams: TeamFairness[];
  issues: FairnessIssue[];
  /** Only when the schedule was generated with travel (T-1097). */
  travel?: TravelReport;
};

/** One team's travel for the season (P7 §4.2; staff only, S-405). */
export type TeamTravel = {
  teamId: string;
  /** False: the team has no place; its figures are 0 and the screen names it. */
  placed: boolean;
  /** Games in which this team's own trip is past the long-trip figure. */
  longTripsAway: number;
  /** Its games in which either team's trip is past the long-trip figure. */
  longPairings: number;
  /** Its trips of the season, there and back, in straight-line miles, exact. */
  seasonMiles: number;
};

/** A travel wish the schedule could not keep (S-409): listed, never a refusal. */
export type TravelIssue =
  /** A home game away from the home team's ticked home gym (S-412). */
  | { rule: 'home-game-at-home-gym'; gameId: string; teamId: string; venueId: string | null }
  /** A long trip on a school night: no other night was free (S-410). */
  | { rule: 'no-long-trips-on-school-nights'; gameId: string; date: string }
  /** A team that makes every long trip of its long pairings, two or more (S-409). */
  | {
      rule: 'share-long-trips-fairly';
      teamId: string;
      longTripsAway: number;
      longPairings: number;
    };

/**
 * A gym in between (S-411): a venue of the league where both teams' trips are shorter than
 * the game's longer trip, the one with the least miles of the two together. Only offered.
 */
export type GymOffer = {
  gameId: string;
  venueId: string;
  homeTeamMiles: number;
  awayTeamMiles: number;
  /** The game's longer trip as it is placed. */
  longerMiles: number;
  /** The team that makes that longer trip as the game is placed (the home team when the trips are even). */
  longerTeamId: string;
};

/** The fairness report's travel part (T-1097). Miles are exact; a screen rounds them (S-406). */
export type TravelReport = {
  longTripMiles: number;
  teams: TeamTravel[];
  /** Games with a long trip, and how many of them are on a school night (0 with the rule off). */
  longTrips: number;
  longTripsOnSchoolNights: number;
  /** The games with a long trip, so a screen says which nights they fell on (step 2.360). */
  longGameIds: string[];
  issues: TravelIssue[];
  offers: GymOffer[];
};
