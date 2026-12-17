// Admin → Schedule's ports on the database (step 2.93 part 4), as the stand-in's
// (stand-in-schedule.ts): the scheduling module's own transaction, made of
// packages/database's stores, which the grid's commands run on (the draft, its rounds,
// publishing); the names of a season's teams; and the league's seasons that the person
// may be told of, which Season settings lists too. A staff screen's reads and its
// commands are ordinary league transactions set to the league (and, for a command, the
// account) of the session, never one from the request (T-23, T-28), and never the page
// snapshot of the public pages (record 070).
//
// The list of seasons applies the scheduling module's one rule itself (`mayListSeason`,
// P4 §4, step 2.160): a season not public yet is named only to someone with
// `schedule.read` at its program, so no screen that lists seasons to staff can leave the
// rule out.
//
// packages/database is handed in, not imported: Node.js loads it when the app starts
// (container.ts), so Next.js never bundles it.
import {
  mayListSeason,
  type AccessHolder,
  type CommandContext,
  type CommandDeps,
  type SchedulingTx,
  type VenuePlacesTx,
} from '@srleagues/core';
import type * as DatabaseModule from '@srleagues/database';
import type { DatabaseHandle } from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { coreEventHandlers } from './database-event-handlers.ts';
import { isDatabaseId } from './database-id.ts';
import { placeFinder } from './place-services.ts';
import type { ScheduleAdminPorts, ScheduleSeason } from './schedule-admin.ts';

/** What these ports use of packages/database. */
export type ScheduleAdminQueries = Pick<
  typeof DatabaseModule,
  | 'withTransaction'
  | 'commandTransaction'
  | 'jobsStore'
  | 'schedulingStore'
  | 'accessStore'
  | 'activityLogStore'
  | 'standingsStore'
  | 'gamesStore'
  | 'listLeagueSeasons'
  | 'seasonIsArchived'
  | 'listScheduleTeams'
  | 'listPlayoffRounds'
>;

export function databaseScheduleAdmin(
  database: ScheduleAdminQueries,
  db: DatabaseHandle,
  log: CommandDeps<VenuePlacesTx>['log'],
  /** What an account holds in a league, read fresh (the web ports' own accessOf). */
  accessOf: (context: CommandContext) => Promise<AccessHolder | undefined>,
  /** The made-up database's own generation turn (step 2.360); null on a real database. */
  generateQueued: ScheduleAdminPorts['generateQueued'] = null,
): ScheduleAdminPorts {
  return {
    generateQueued,
    deps: {
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        scheduling: database.schedulingStore(scope),
        places: placeFinder,
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
        standings: database.standingsStore(scope),
        games: database.gamesStore(scope),
      })),
      // Core's handlers follow results only today (the standings), and nothing the grid sends
      // raises one; given all the same, so the day one does, the database does what the
      // made-up world does (database-event-handlers.ts).
      events: coreEventHandlers<SchedulingTx>(),
      log,
      now: () => performance.now(),
    },
    // The season's teams by name, those in the bin too, marked: a game of a team moved to
    // the bin before A-17 is named, never shown by its id (step 2.180).
    teamsOf: async (leagueId, seasonId) =>
      isDatabaseId(seasonId)
        ? await database.withTransaction(db, { leagueId }, (scope) =>
            database.listScheduleTeams(scope, seasonId),
          )
        : [],
    // The rounds the "Playoffs" switch is drawn on (step 2.302), in the session's league.
    playoffRoundsOf: async (leagueId, seasonId) =>
      isDatabaseId(seasonId)
        ? await database.withTransaction(db, { leagueId }, (scope) =>
            database.listPlayoffRounds(scope, seasonId),
          )
        : [],
    seasonsOf: async (leagueId, given) => {
      // Only the account is taken from what the caller hands in: what it holds is read
      // again for this very league, so a holder read in another league can never open
      // this league's seasons not public yet.
      const holder =
        given === undefined
          ? undefined
          : await accessOf({ leagueId, accountId: given.accountId, requestId: randomUUID() });
      const rows = await database.withTransaction(db, { leagueId }, async (scope) => {
        const seasons = await database.listLeagueSeasons(scope);
        const archived = await Promise.all(
          seasons.map((season) => database.seasonIsArchived(scope, season.id)),
        );
        return seasons.map((season, i) => ({ ...season, archived: archived[i] === true }));
      });
      const listed: readonly ScheduleSeason[] = rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        isCurrent: row.isCurrent,
        isPublic: row.isPublic,
        programId: row.programId,
        archived: row.archived,
      }));
      // Only what this holder may be told of: the scheduling module's one rule (P4 §4).
      return listed.filter((season) => mayListSeason(holder, season));
    },
  };
}
