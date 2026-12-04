// What the public schedule page and a team's page are given (P7 §4, P2 §4, T-29): each
// shape is built field by field by its query, so nothing private reaches a visitor
// until someone adds it here. Only published games are in it (T3 §8: a game row is a
// published game; the draft lives elsewhere). It holds no person's name: players
// appear only through the one name function (T-81).

/** A result as it stood before a reopen: its score and how it was decided (games' MarkResult). */
export type PublicResultAsItStood = {
  readonly status?: string | null | undefined;
  readonly homeScore?: number | null | undefined;
  readonly awayScore?: number | null | undefined;
};

/** A season a visitor can pick (P2 §4, `?season=`). A season still being set up is not offered. */
export type PublicSeasonChoice = {
  readonly slug: string;
  readonly name: string;
  /** The program's short name; the sports pages of a league with several programs sit under it. */
  readonly programSlug: string;
  readonly status: 'active' | 'completed';
  /** The program's current season: what the address shows without `?season=`. */
  readonly isCurrent: boolean;
  /** yyyy-mm-dd or null. */
  readonly startsOn: string | null;
  readonly endsOn: string | null;
};

/** A team as a game names it. */
export type PublicGameTeam = {
  readonly id: string;
  /** The short name its address is built from. */
  readonly slug: string;
  readonly name: string;
  readonly color: string | null;
  /** In the bin (A-17): named in its games, never offered as a team to pick. */
  readonly removed?: boolean;
};

/** A published game, as the schedule and team pages show it. */
export type PublicGame = {
  readonly id: string;
  readonly number: number | null;
  /** The moment it starts, as an ISO time, or null when it has no time yet. */
  readonly startsAt: string | null;
  /** The day it starts on in the league's own time zone (yyyy-mm-dd), or null. */
  readonly localDate: string | null;
  /**
   * Brought from an old site that recorded no day for it (S-216): its day is a best guess
   * and its time is not real, so every public page shows its day with no time and the
   * "day not recorded" mark (step 2.273). Left out otherwise.
   */
  readonly dayNotRecorded?: true;
  /** 'scheduled', 'live', 'final', 'postponed', 'cancelled' or 'forfeit'. */
  readonly status: string;
  readonly homeTeam: PublicGameTeam;
  readonly awayTeam: PublicGameTeam;
  /** Null until the game is decided (or while it is live and only final scores are kept). */
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  /**
   * How many overtime periods a final game had (P7 §5.6): 0 in regulation. Null when it
   * is not known (a score typed in, a box score, a game final before the count was kept)
   * and for every game that is not final.
   */
  readonly overtimePeriods: number | null;
  /**
   * While a decided game is reopened for correction, the result as it stood: the latest
   * reopen's `before` (S-47, T-383, resultBeingCorrected). Left out otherwise.
   */
  readonly beingCorrected?: PublicResultAsItStood | undefined;
  /**
   * The regulation periods of the rules it is played under (its own once fixed, else its
   * season's): 2 halves or 4 quarters. A card open while the game is played works out its
   * overtime from the live channel's period when it ends (step 2.200).
   */
  readonly periods: 2 | 4;
  readonly divisionName: string | null;
  /** A venue is public: where to turn up. */
  readonly venue: {
    readonly name: string;
    readonly address: string | null;
    readonly mapLink: string | null;
  } | null;
  readonly courtName: string | null;
};

/** Where a round is in time (P7 §4): finished, the one open now, or still to come. */
export type RoundPhase = 'past' | 'current' | 'upcoming';

export type PublicRound = {
  readonly id: string;
  readonly number: number;
  /** "Week 5, Rivalry Week", or null for just the number. */
  readonly label: string | null;
  /** yyyy-mm-dd or null. */
  readonly date: string | null;
  readonly phase: RoundPhase;
  readonly games: readonly PublicGame[];
};

/** The season's schedule and results by round, in the order of their dates (S-61), games in time order. */
export type PublicSchedule = {
  readonly season: PublicSeasonChoice;
  readonly rounds: readonly PublicRound[];
  /** Published games with no round, in time order (those with no time last). */
  readonly unplacedGames: readonly PublicGame[];
};

/** A round before its phase is known. */
export type RoundToPlace = {
  readonly id: string;
  readonly number: number;
  readonly label: string | null;
  readonly date: string | null;
  readonly games: readonly PublicGame[];
};

/**
 * A round's last day: the latest of its own date and its games' days. A round with no
 * day at all has none yet.
 */
function lastDayOf(round: RoundToPlace): string | null {
  const days = [round.date, ...round.games.map((game) => game.localDate)].filter(
    (day): day is string => day !== null,
  );
  return days.length === 0 ? null : days.reduce((a, b) => (a >= b ? a : b));
}

/**
 * What the order of rounds reads: a round's number, its date (yyyy-mm-dd or null) and,
 * when the caller has them, its games (only whether there are any matters).
 */
export type RoundToOrder = {
  readonly number: number;
  readonly date: string | null;
  readonly games?: readonly unknown[];
};

/** A week only its awards hold: no day and no game (step 2.322, T-970). */
const isWeekOnly = (r: RoundToOrder): boolean => r.date === null && r.games?.length === 0;

/**
 * The order of two rounds that both have a day, or neither (S-61): by their dates, rounds
 * with no date after the dated ones, rounds of one date (or both with none) by number. The
 * number is kept as it is (S-55): a round added later that is dated in the middle is listed
 * there.
 */
export function compareRounds(a: RoundToOrder, b: RoundToOrder): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? -1 : 1;
  }
  return a.number - b.number;
}

/**
 * The rounds in the order they are listed everywhere (S-61, T-970): the order of their
 * dates (compareRounds), as a new list; except a week with no day and no game, which only
 * its awards hold (a transfer makes one, step 2.317), sits in its own week's place: right
 * after the last dated round (or earlier such week) of a lower number, or first when no dated round has a lower
 * number. Rounds with games but no day still come after the dated ones.
 */
export function inRoundOrder<R extends RoundToOrder>(rounds: readonly R[]): R[] {
  const listed = rounds.filter((r) => !isWeekOnly(r)).sort(compareRounds);
  for (const weekOnly of rounds.filter(isWeekOnly).sort((a, b) => a.number - b.number)) {
    let at = 0;
    for (const [k, r] of listed.entries()) {
      if ((r.date !== null || isWeekOnly(r)) && r.number < weekOnly.number) at = k + 1;
    }
    listed.splice(at, 0, weekOnly);
  }
  return listed;
}

/**
 * Marks each round past, current or upcoming as of `today` (yyyy-mm-dd, the league's
 * own day). A round is past once its last day has gone; the current one is the first
 * round, in the order of dates (compareRounds), that is not past and is not still without
 * a day, or, when every dated round is past, none; the rest are upcoming. Rounds come back
 * in that order (S-61).
 */
export function placeRounds(rounds: readonly RoundToPlace[], today: string): PublicRound[] {
  const ordered = inRoundOrder(rounds);
  let currentTaken = false;
  return ordered.map((round) => {
    const last = lastDayOf(round);
    let phase: RoundPhase;
    if (last !== null && last < today) phase = 'past';
    else if (last !== null && !currentTaken) {
      currentTaken = true;
      phase = 'current';
    } else phase = 'upcoming';
    return { ...round, phase };
  });
}
