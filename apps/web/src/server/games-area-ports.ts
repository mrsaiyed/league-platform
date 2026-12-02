// What the admin's games area needs from outside (step 2.55): the games commands'
// dependencies (the transaction runner over storage) and the names a page shows beside
// the ids the commands use. The league comes from each call's context, never from the
// request body. The made-up stand-in fills it (stand-in-games.ts), and so does the
// database (database-games.ts, step 2.93 part 6, record 076).
import type { CommandDeps, ScorekeepersTx, StandingsTx, TrackerTx } from '@srleagues/core';

/** The words shown beside a league's games: teams by id, and who scores each game. */
export type GameNames = {
  readonly teams: Readonly<Record<string, string>>;
  /** Each team's own color, #rrggbb, by id, for its shield; a team with none is left out. */
  readonly teamColors: Readonly<Record<string, string>>;
  /** The teams of `teams` that are in the bin, by id (step 2.56: named "(removed)"). */
  readonly removedTeams: readonly string[];
  /** Scorekeepers assigned to each game, by game id. */
  readonly scorekeepers: Readonly<Record<string, readonly string[]>>;
  /** Seasons by id: an earlier round of another season is named with its season (step 2.156). */
  readonly seasons: Readonly<Record<string, string>>;
  /** The name each of the league's staff gives, by account id (Admin → Games → Scorekeepers). */
  readonly people: Readonly<Record<string, string>>;
};

export type GamesAreaPorts = {
  /**
   * What the games commands run on; the context in each call names the league. The
   * tracker's stores too, as reopening a game hands a tracked one back (step 2.30).
   */
  readonly deps: CommandDeps<TrackerTx>;
  /**
   * What the standings adjustments' commands run on (Admin → Standings and stats, step
   * 2.56): the same stores and the same event handlers, typed for the standings module.
   */
  readonly standingsDeps: CommandDeps<StandingsTx>;
  /**
   * What the scorekeepers' read runs on (Admin → Games → Scorekeepers, step 2.56, T-305):
   * the same stores, whose access also lists the league's grants in force.
   */
  readonly scorekeepersDeps: CommandDeps<ScorekeepersTx>;
  /**
   * The names beside the games `gameIds` (the games a page shows): their teams, seasons and
   * scorekeepers only, never the whole league's (step 2.216, T-908); and the teams and
   * seasons `also` names beside them (the later games' team picker, the earlier rounds').
   */
  readonly namesOf: (
    leagueId: string,
    gameIds: readonly string[],
    also?: {
      readonly teamIds?: readonly string[];
      readonly seasonIds?: readonly string[];
    },
  ) => Promise<GameNames>;
};
