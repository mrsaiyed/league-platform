// The shapes the schedule rules work on (P7 §4.3, §4.4; T3 §8). Pure data, no storage.

/** A game's place in the schedule. Dates are YYYY-MM-DD, times HH:MM (24-hour) or null. */
export type ScheduleSlot = {
  roundId: string | null;
  date: string;
  time: string | null;
  venueId: string | null;
  /** The canonical court name, compared exactly. */
  court: string | null;
};

/** How a game is recorded (P7 §5.2); the words season rules use. */
export type GameRecording = 'final-score' | 'box-score' | 'live';

export type ScheduleGame = ScheduleSlot & {
  id: string;
  /** Empty: the game follows its season's rules (decided when it is published). */
  recording?: GameRecording | null;
  homeTeamId: string;
  awayTeamId: string;
  /** Postponed and cancelled games hold no place, so they never clash. */
  status: 'scheduled' | 'live' | 'final' | 'postponed' | 'cancelled' | 'forfeit';
};

export type ScheduleRound = {
  id: string;
  /**
   * Its number in the season, as stored (rounds_number_key) and as the public `?round=`
   * filter names it. A round added in a draft is numbered one more than the highest number
   * the season's rounds hold now: the rounds still there and those the draft has removed
   * (they keep theirs until publishing ends), so publishing never meets a number in use
   * (step 2.160). A number freed by an earlier publication can come back, a known choice
   * (no record of the highest number ever used is kept): with rounds 1 and 2 left after
   * round 3 was removed and published, the new round is 3, and an old public link
   * `?round=3` opens it. Every round
   * the store loads or a draft adds has one; the generator's rounds are not stored rounds
   * (PlannedRound).
   */
  number: number;
  /**
   * The round's own name, or null when it has none: the page then calls it by the league's
   * word for a round and its number ("Week 3", T-777). Core holds no words of its own.
   */
  label: string | null;
  /** The round's date, or null when it has none. */
  date: string | null;
};

/**
 * A round the generator lays out (place-schedule.ts): a kept round of the schedule keeps
 * its number; a new one is not stored yet and has none.
 */
export type PlannedRound = Omit<ScheduleRound, 'number'> & { number?: number };

/** A round as a draft adds it: the rules number it. */
export type NewScheduleRound = {
  id: string;
  /** Null: the round has no name of its own (T-777), as the generator adds it (step 2.74). */
  label: string | null;
  date: string | null;
};

export type ScheduleState = {
  rounds: readonly ScheduleRound[];
  games: readonly ScheduleGame[];
  /**
   * Rounds the draft has removed (step 2.160): until publishing ends they still hold their
   * number and id, so neither is given to a round added after.
   */
  removedRounds?: readonly ScheduleRound[];
  /**
   * Games the draft has removed, each as it was just before it was removed (step 2.185):
   * what "Put it back" gives the draft again, whatever has happened to the game since.
   */
  removedGames?: readonly ScheduleGame[];
};

export type DraftChange =
  | { kind: 'add-game'; game: ScheduleGame }
  /**
   * `seen` is the game's status when the change was made (step 2.326): a game postponed or
   * called off after it is not moved by the change (a draft saved before then has none).
   */
  | { kind: 'move-game'; gameId: string; to: ScheduleSlot; seen?: ScheduleGame['status'] }
  /**
   * Takes back the draft's new date of a game (step 2.53): the game goes back to the slot
   * and status it has in the published schedule, which the command copies in.
   */
  | {
      kind: 'take-back-date';
      gameId: string;
      to: ScheduleSlot;
      status: 'scheduled' | 'postponed';
    }
  | {
      kind: 'swap-games';
      gameId: string;
      otherGameId: string;
      seen?: ScheduleGame['status'];
      otherSeen?: ScheduleGame['status'];
    }
  | { kind: 'remove-game'; gameId: string }
  /**
   * Drops the draft's removal of a game (step 2.185): the game comes back as the draft last
   * held it, with no round if its round has been removed since (S-60). Always allowed while
   * the draft removes the game: it only gives the draft the game back.
   */
  | { kind: 'put-back-game'; gameId: string }
  | { kind: 'set-recording'; gameId: string; recording: GameRecording }
  | { kind: 'rename-round'; roundId: string; label: string }
  | { kind: 'change-round-date'; roundId: string; date: string }
  /** A new round, numbered after the others, listed by its date (S-61); its id is the caller's. */
  | { kind: 'add-round'; round: NewScheduleRound }
  /** Removes a round no game of the schedule is in. */
  | { kind: 'remove-round'; roundId: string }
  /**
   * Drops the draft's removal of a round (step 2.183): it comes back as the draft last held
   * it, with its own number, name and date, so it is listed where its date puts it (S-61).
   */
  | { kind: 'put-back-round'; roundId: string };

export type ChangeError =
  | { code: 'unknown-game'; gameId: string }
  | { code: 'unknown-round'; roundId: string }
  | { code: 'game-exists'; gameId: string }
  | { code: 'team-plays-itself'; gameId: string }
  | { code: 'swap-with-itself'; gameId: string }
  | { code: 'empty-round-label'; roundId: string }
  | { code: 'round-exists'; roundId: string }
  /** A round with games is never removed: its games are moved or removed first. */
  | { code: 'round-has-games'; roundId: string }
  /** No number is left for a new round: a season numbers its rounds 1 to maxRounds. */
  | { code: 'too-many-rounds'; roundId: string }
  | { code: 'invalid-date'; value: string }
  /** A round's date the database would refuse (rounds_date_plausible: 1900 to 2999). */
  | { code: 'date-out-of-range'; value: string }
  | { code: 'invalid-time'; value: string }
  /**
   * The game was postponed or called off after the change was made (step 2.326): the
   * change is left out, so publishing keeps what was done to the game.
   */
  | { code: 'game-status-changed'; gameId: string };

export type Clash =
  | {
      kind: 'team-in-two-places';
      teamId: string;
      date: string;
      time: string;
      gameIds: string[];
    }
  | {
      kind: 'court-booked-twice';
      venueId: string | null;
      court: string;
      date: string;
      time: string;
      gameIds: string[];
    }
  | { kind: 'skipped-date'; gameId: string; date: string };
