// The shapes of placing a season's games into dates, times and courts (P7 §4.1, §4.2; S-3).
import type {
  FairnessIssue,
  FairnessReport,
  FairnessRules,
  Pairing,
  PairingTeam,
  PairingsError,
  TeamUnavailableDate,
} from './pairing-types.ts';
import type { PlacePoint, TravelEstimator } from '../ports.ts';
import type { PlannedRound, ScheduleGame, ScheduleState } from './schedule-types.ts';

/** A court games can be played on. `court` is the canonical court name, compared exactly. */
export type SeasonCourt = { venueId: string | null; court: string };

export type PlacementInput = {
  teams: readonly PairingTeam[];
  /** How many times each team plays each other team, as for the pairings. */
  timesEachPair: number;
  /**
   * How many games each team plays, when the admin gives that instead of how many times each
   * pair meets (P7 §4.1 "How much", step 2.74). Set, the pairings are made with as many meetings
   * of each pair as it takes (`timesEachPair` is not used) and taken round by round until each
   * team has this many; a team can end one short when the count cannot come out even.
   */
  gamesPerTeam?: number;
  /**
   * The fairness switches. `keepGamesWithinDivision` also decides the pairings: on, every
   * team plays every other team of its own division; off, every other team in the league.
   */
  rules: FairnessRules;
  /** The season's first and last dates, YYYY-MM-DD. */
  firstDate: string;
  lastDate: string;
  /** The days of the week games are played: 0 is Sunday, 6 is Saturday. */
  playingDays: readonly number[];
  /** The time slots on each playing day, HH:MM (24-hour). */
  times: readonly string[];
  /** The venues and courts, in the order they are filled. */
  courts: readonly SeasonCourt[];
  /** Holidays and closures: no game is placed on them. */
  skipDates?: readonly string[];
  /** Team requests ("Team A cannot play on October 12"). */
  unavailableDates?: readonly TeamUnavailableDate[];
  /**
   * Which arrangement to produce ("generate again"). The same inputs and the same arrangement
   * always give the same schedule. 0 keeps the teams in the order given. A whole number, 0 or more.
   */
  arrangement?: number;
  /**
   * The schedule as it stands, when generating again (a stored one, or what was generated
   * before, whose new rounds have no number yet). Only its locked games are kept.
   */
  current?: { readonly rounds: readonly PlannedRound[]; readonly games: ScheduleState['games'] };
  /** The games of `current` the admin locked: they stay exactly where they are. */
  lockedGameIds?: readonly string[];
  /**
   * The name of a new round, given its number in the season (1 for the first), only when the
   * admin typed one: left out, a new round has no name of its own (label null, T-777) and a
   * page calls it by the league's word and its number. Rounds kept from `current` keep theirs.
   */
  roundLabel?: (roundNumber: number) => string | null;
  /**
   * Travel (P7 §4.1 "Travel", T-1097; S-409 to S-412). Absent, generating is exactly as
   * before. Present, it is weighed beside the fairness rules and never refuses a game.
   */
  travel?: PlacementTravel;
};

/** A team's place and home gym, as the schedule maker reads them (S-404, S-412). */
export type TravelTeam = {
  teamId: string;
  /** Null: no place yet; the team is left out of every mile figure. */
  point: PlacePoint | null;
  /** The venue of its home gym, or null. Used only when one of its courts is ticked. */
  homeVenueId: string | null;
};

/** A venue of the league and its place (from its ZIP code), or null. */
export type TravelVenue = { venueId: string; point: PlacePoint | null };

/** The travel part of `PlacementInput` (T-1097). */
export type PlacementTravel = {
  /** Teams not listed have no place and no home gym. */
  teams: readonly TravelTeam[];
  /** Every venue of the league, ticked or not: a gym in between may be one not ticked. */
  venues: readonly TravelVenue[];
  /** The league's "A long trip is over" figure in miles (S-408); a trip past it is long. */
  longTripMiles: number;
  /** "Share long trips fairly" (S-409). */
  shareLongTripsFairly: boolean;
  /** "No long trips on school nights" (S-410), with the nights the admin picked: 0 is Sunday. */
  noLongTripsOnSchoolNights: boolean;
  schoolNights: readonly number[];
  /** "Offer a gym in between" (S-411). */
  offerGymInBetween: boolean;
  /** How far apart two places are (T-1091): asked once, for every pair at the start. */
  estimator: TravelEstimator;
};

export type PlacementError =
  | PairingsError
  | { code: 'invalid-date'; value: string }
  | { code: 'season-ends-before-it-starts'; firstDate: string; lastDate: string }
  | { code: 'season-too-long'; days: number }
  | { code: 'invalid-playing-day'; value: number }
  | { code: 'no-playing-days' }
  | { code: 'invalid-arrangement'; value: number }
  | { code: 'invalid-time'; value: string }
  | { code: 'no-times' }
  | { code: 'no-courts' }
  | { code: 'empty-court-name' }
  | { code: 'unknown-locked-game'; gameId: string }
  /** `gamesPerTeam` is not a whole number from 1 to `maxGamesPerTeam`, or needs more meetings than allowed. */
  | { code: 'invalid-games-per-team'; value: number };

export type PlacementResult =
  | {
      ok: true;
      /** The kept rounds and the new ones, in date order. */
      rounds: PlannedRound[];
      /** The locked games, unchanged, and the new games, in date, time and court order. */
      games: ScheduleGame[];
      /**
       * Games of the pairings that could not be placed without breaking a strict rule (no
       * room left in the season, team requests, locked games in the way). The admin adds them
       * by hand or changes the inputs; the fairness report lists the pairs as meeting too few times.
       */
      unplaced: Pairing[];
      report: FairnessReport;
    }
  | { ok: false; error: PlacementError };

/** Rules the generator never breaks with a game it places, when switched on (see `placeSchedule`). */
export type StrictRule = Extract<
  FairnessIssue['rule'],
  | 'no-team-twice-in-one-day'
  | 'avoid-same-matchup-two-weeks-running'
  | 'keep-games-within-division'
  | 'team-unavailable-date'
>;
