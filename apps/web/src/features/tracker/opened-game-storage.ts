// T-115, T6 §4: what the device keeps of a game the scorekeeper has opened, beside the
// queue of taps (queue-storage.ts): the two teams' rosters with names and numbers, the
// engine's state as the server last gave it, and the game format the scorekeeper
// confirmed. The browser keeps it in its database storage
// (indexeddb-opened-game-storage.ts); tests keep it in memory
// (memory-opened-game-storage.ts). Both behave the same. It also keeps this device's
// own id for the scoring session (T-116), made once.
//
// Players' names are personal, so the device does not keep them for good: each game is
// kept under the account that opened it, opening a game lets go of the rest
// (`stillKept`), and signing out on the device clears them all.
//
// Failures throw a QueueError with one of its fixed codes (queue-storage.ts), never a
// sentence (T-187): the tracker picks the words.
import type { BatchCommand } from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import type { ServerState } from './tracker-server.ts';

/** A player as the device keeps them: names and number only (R-16). */
export type DevicePlayer = {
  readonly personId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly jerseyNumber: string | null;
  /** The player has left the team since (R-17). */
  readonly left: boolean;
  /** The game at whose scorer's table they were added (S-6), or null (record 058). */
  readonly addedAtGameId: string | null;
  /** Added at a table and not yet reviewed: only then renamed or taken off there (S-45). */
  readonly toReview: boolean;
};

export type DeviceTeam = {
  readonly teamId: string;
  readonly name: string;
  readonly players: readonly DevicePlayer[];
};

/**
 * The game's two teams as the device keeps them, and whether the season wants unique
 * numbers (S-37): what the page hands the device and what the rosters address gives
 * it again (record 058), with the teams' names. Since step 2.37 also whether a level
 * score may end the game (S-73), so End game is refused on the device at once when it
 * may not, with or without a signal.
 */
export type DeviceRosters = {
  readonly home: DeviceTeam;
  readonly away: DeviceTeam;
  readonly uniqueJerseys: boolean;
  /**
   * Missing in rosters an older page stored: read as ties allowed (the fix round, F5),
   * so the device never refuses an End the league would take. The league still decides.
   */
  readonly allowTies?: boolean;
  /** The statistics the season keeps (S-93); missing in rosters an older page stored. */
  readonly statistics?: readonly string[];
  /**
   * The league lets players be added at the scorer's table (S-6, step 2.71): Add is
   * offered only then. Missing in rosters an older page stored: offered, as before; the
   * server stays the judge and says why it refuses one.
   */
  readonly mayAddPlayers?: boolean;
  /**
   * The names are the scoring screens' rule's (R-33, step 2.226). Missing in rosters a
   * page stored before, which hold every name as recorded: such a copy is not used again
   * unless taps of the game wait on the device (T-484).
   */
  readonly scoringNames?: true;
};

/** The game format the scorekeeper is asked to confirm (P7 §1, §5.1). */
export type GameFormat = {
  readonly periods: basketball.Rules['periods'];
  readonly periodSeconds: number;
  readonly overtimeSeconds: number;
  readonly clockMode: basketball.ClockMode;
};

/**
 * The starters being picked for each team before its lineup is set (checklist C3, finding
 * L2): player ids, in the order tapped. Kept on the device so a reload mid-pick keeps the
 * taps; the lineup itself is a play, saved like any other once it is set.
 */
export type LineupPicks = {
  readonly home: readonly string[];
  readonly away: readonly string[];
};

export const noLineupPicks: LineupPicks = { home: [], away: [] };

/** Whose a kept game is: the game, its league and the signed-in account that opened it. */
export type OpenedGameOwner = {
  readonly gameId: string;
  readonly leagueId: string;
  readonly accountId: string;
};

/**
 * How long the device keeps a game it opened, from when its rosters were last stored:
 * long enough for a game opened ahead of the day, short enough that players' names do
 * not stay on a borrowed or shared device (T-115).
 */
export const openedGameKeepMs = 14 * 24 * 60 * 60 * 1000;

/**
 * How this device was scoring the game (step 2.38, finding M5; T-248, T-253): the scoring
 * session it held, and the taps it made on top of the kept state, the ones the server has
 * taken included (the queue lets those go). A reload with no signal starts from the kept
 * state with these on top, under the same session, and settles once the server answers.
 */
export type DeviceScoring = {
  readonly sessionId: string;
  readonly onTop: readonly BatchCommand[];
};

/** One opened game, as the device keeps it. */
export type OpenedGame = OpenedGameOwner & {
  readonly rosters: DeviceRosters;
  /** When the rosters were stored (device time, ms). */
  readonly rostersSavedAt: number;
  /** The engine's state as the server last gave it; null until it has loaded. */
  readonly state: ServerState | null;
  /** The format the scorekeeper confirmed on this device; null until they have. */
  readonly confirmedFormat: GameFormat | null;
  /** The starters being picked; absent while nobody is picked (and on rows from before). */
  readonly lineupPicks?: LineupPicks;
  /** How the device was scoring it; absent until it held the session (and on rows from before). */
  readonly scoring?: DeviceScoring;
};

export interface OpenedGameStorage {
  /** The game as the device keeps it, or undefined if it was never opened here. */
  find(gameId: string): Promise<OpenedGame | undefined>;
  /**
   * Stores the game's rosters (opening the game), keeping its state and confirmed
   * format if the device has them already.
   */
  saveRosters(owner: OpenedGameOwner, rosters: DeviceRosters, savedAt: number): Promise<void>;
  /**
   * Deletes every game `stillKept` says to let go of: another account's or another
   * league's, a final one, or one stored before `olderThan` (device time, ms). The
   * owner's own game is let go of only if it is another account's or league's. Another
   * game whose rosters were stored before step 2.226 goes too, unless it is in `withTaps`
   * (taps of it wait or are set aside on the device): T-484.
   */
  forgetOthers(
    owner: OpenedGameOwner,
    olderThan: number,
    withTaps?: ReadonlySet<string>,
  ): Promise<void>;
  /** Deletes every game kept on the device (signing out). The device id stays. */
  forgetAll(): Promise<void>;
  /**
   * Deletes the one game, its rosters with it (step 2.226, the 2.107 audit's M4): once it
   * is ended and every tap of it saved, so players' names do not stay on the device.
   */
  forgetGame(gameId: string): Promise<void>;
  /** Stores the state the server gave; ignored for a game whose rosters are not stored. */
  saveState(gameId: string, state: ServerState): Promise<void>;
  /** Stores the format confirmed; ignored for a game whose rosters are not stored. */
  confirmFormat(gameId: string, format: GameFormat): Promise<void>;
  /**
   * Stores the starters being picked, or forgets them when nobody is picked; ignored for
   * a game whose rosters are not stored.
   */
  saveLineupPicks(gameId: string, picks: LineupPicks): Promise<void>;
  /**
   * Stores how the device is scoring the game (step 2.38); cleared with the game. Ignored
   * for a game whose rosters are not stored.
   */
  /** `null` forgets the kept scoring (the device lost the game, review M3). */
  saveScoring(gameId: string, scoring: DeviceScoring | null): Promise<void>;
  /** This device's own id, made with `make` the first time and kept from then on. */
  deviceId(make: () => string): Promise<string>;
}

/**
 * Whether the device keeps `game` while `owner` opens their game: only the signed-in
 * account's games in this league, and of those only the ones not final and stored
 * since `olderThan`, so players' names do not stay on the device for good (T-115).
 * Rows stored before the account was kept have no `accountId`, and are let go of.
 * Neither is another game's copy stored before step 2.226, unless `withTaps` has it.
 */
export function stillKept(
  game: OpenedGame,
  owner: OpenedGameOwner,
  olderThan: number,
  withTaps: ReadonlySet<string> = new Set(),
): boolean {
  if (game.accountId !== owner.accountId || game.leagueId !== owner.leagueId) return false;
  if (game.gameId === owner.gameId) return true;
  // T-484: a copy stored before step 2.226 holds every name as recorded. It goes at the
  // first opening after the release unless taps of that game wait (one may name a player
  // only that copy lists); once they are saved, it goes at the next opening.
  if (game.rosters.scoringNames !== true && !withTaps.has(game.gameId)) return false;
  return game.state?.state.status !== 'final' && game.rostersSavedAt >= olderThan;
}

/** `game` with the starters being picked, or without any when nobody is picked. */
/** `game` with `scoring` kept, or with none kept when it is null. */
export function withScoring(game: OpenedGame, scoring: DeviceScoring | null): OpenedGame {
  const { scoring: _before, ...rest } = game;
  return scoring === null ? rest : { ...rest, scoring };
}

export function withLineupPicks(game: OpenedGame, picks: LineupPicks): OpenedGame {
  const { lineupPicks: _before, ...rest } = game;
  return picks.home.length === 0 && picks.away.length === 0
    ? rest
    : { ...rest, lineupPicks: { home: [...picks.home], away: [...picks.away] } };
}

/** The format of a game's rules, as it is shown and confirmed. */
export function formatOf(rules: basketball.Rules): GameFormat {
  return {
    periods: rules.periods,
    periodSeconds: rules.periodSeconds,
    overtimeSeconds: rules.overtimeSeconds,
    // Absent means a stop clock, spelled out so the format the scorekeeper confirmed
    // compares equal to the same rules read again.
    clockMode: basketball.clockModeOf(rules),
  };
}

/** Whether the format confirmed on the device is the game's format now. */
export function sameFormat(a: GameFormat | null, b: GameFormat): boolean {
  return (
    a !== null &&
    a.periods === b.periods &&
    a.periodSeconds === b.periodSeconds &&
    a.overtimeSeconds === b.overtimeSeconds &&
    a.clockMode === b.clockMode
  );
}
