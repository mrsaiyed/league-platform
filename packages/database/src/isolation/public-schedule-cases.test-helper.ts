// The two-league harness's cases for the public schedule, teams and roster queries
// (step 2.39, T-65). The seeded season is still being set up, which a public page may
// not show, so each case first opens the scope's own season to the public (inside the
// run's rolled-back transaction), as a published season would be.
import { defaultNamePolicy, publicViewer, type PublicDisplay } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import {
  findLeagueName,
  findLeagueTimeZone,
  findLeagueToday,
  findPublicGameFacts,
  findPublicSeason,
  findPublicTeam,
  listPublicBracket,
  listPublicGames,
  listPublicRoster,
  listPublicRosters,
  listPublicSchedule,
  listPublicSeasons,
  listPublicTeams,
  listTeamsOfAccount,
} from '../queries/index.ts';
import { listGameTeams } from '../queries/list-game-teams.ts';
import { findLineageRosterVisibility } from '../queries/find-lineage-roster-visibility.ts';
import { findLineageTeamIds } from '../queries/find-lineage-team-ids.ts';
import { setLineageRosterVisibility } from '../queries/set-lineage-roster-visibility.ts';
import {
  lineageRosterVisibilitySql,
  rosterVisibilitySql,
} from '../queries/roster-visibility-sql.ts';
import { registerIsolationCase } from './isolation-registry.test-helper.ts';
import type { LeagueRecords } from './two-leagues.test-helper.ts';

async function openTargetSeason(scope: LeagueScope, target: LeagueRecords) {
  await transactionOf(scope)
    .updateTable('seasons')
    .set({ status: 'active', is_current: true })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', target.seasonId)
    .execute();
}

const displayFor = (scope: LeagueScope): PublicDisplay => ({
  viewer: publicViewer(scope.leagueId),
  policy: defaultNamePolicy,
});

/**
 * Sets the target league apart from the scope's (step 2.224, D-M1): another time zone,
 * whose day differs from the scope's at the harness's clock, and another audience. A
 * read of "the league's own" row that lost its filter then answers with the target's.
 * Used as a case's `arrange`, so inside the target's own fence.
 */
export async function setTargetLeagueApart(inTarget: LeagueScope) {
  await transactionOf(inTarget)
    .updateTable('leagues')
    .set({
      time_zone: 'Pacific/Kiritimati',
      audience: 'youth',
      wording: { version: 1, words: { division: { one: 'Target group' } } },
    })
    .where('id', '=', inTarget.leagueId)
    .execute();
}

/**
 * Writes the scope's own league row again (inside the run's rolled-back transaction), so
 * the database keeps it after the other league's: a read that lost its
 * `where id = scope.leagueId` would meet the target's row first and name it. Where the
 * database refuses the write, it is rolled back to the savepoint and the error thrown, so
 * the case fails rather than read with the row unmoved.
 */
export async function moveOwnLeagueRowLast(scope: LeagueScope) {
  const trx = transactionOf(scope);
  await sql`savepoint move_league_row`.execute(trx);
  try {
    await trx
      .updateTable('leagues')
      .set({ name: sql<string>`name` })
      .where('id', '=', scope.leagueId)
      .execute();
    await sql`release savepoint move_league_row`.execute(trx);
  } catch (error) {
    // Rolled back, then thrown: the read must not go on quietly with the row unmoved.
    await sql`rollback to savepoint move_league_row`.execute(trx);
    throw error;
  }
}

registerIsolationCase({
  subject: listPublicSeasons,
  name: "list the seasons a visitor can pick after opening the target's",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    return listPublicSeasons(scope);
  },
});

registerIsolationCase({
  subject: findPublicSeason,
  name: "find the target's season by its short name after opening it",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    return findPublicSeason(scope, {
      seasonSlug: target.seasonSlug,
      programSlug: target.programSlug,
    });
  },
});

registerIsolationCase({
  subject: listPublicGames,
  name: "list the target team's published games after opening its season",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    return listPublicGames(scope, target.seasonId, target.teamId);
  },
});

registerIsolationCase({
  subject: listPublicSchedule,
  name: "list the target season's schedule by round after opening it",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    return listPublicSchedule(scope, target.seasonId, '2026-11-13');
  },
});

registerIsolationCase({
  subject: listPublicBracket,
  name: "read the target season's bracket (its seeded slot) after opening it",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    return listPublicBracket(scope, target.seasonId);
  },
});

registerIsolationCase({
  subject: findPublicGameFacts,
  name: "find the target's final game's number, venue and season after opening its season",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    return findPublicGameFacts(scope, target.seasonId, target.gameId);
  },
});

registerIsolationCase({
  subject: findLeagueTimeZone,
  name: "read the league's time zone (the target's own, in its scope)",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueTimeZone(scope);
  },
});

registerIsolationCase({
  subject: findLeagueToday,
  name: "read the league's today (the target's own, in its scope)",
  arrange: setTargetLeagueApart,
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueToday(scope);
  },
});

registerIsolationCase({
  subject: listPublicTeams,
  name: "list the target season's teams after opening it",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    return listPublicTeams(scope, target.seasonId, displayFor(scope));
  },
});

registerIsolationCase({
  subject: findPublicTeam,
  name: "find the target's team by its short name after opening its season",
  arrange: openTargetSeason,
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    // The target's short name as the seed made it (step 2.224): read through the run's
    // own fence it was "nobody" in another league's runs, which no query could find.
    return findPublicTeam(scope, target.seasonId, target.teamSlug, displayFor(scope));
  },
});

registerIsolationCase({
  subject: findLeagueName,
  name: "read the league's own name, its row moved after the target's (the target's, in its scope)",
  run: async (scope) => {
    await moveOwnLeagueRowLast(scope);
    return findLeagueName(scope);
  },
});

registerIsolationCase({
  subject: listTeamsOfAccount,
  name: "list the target team as the scope's account's own, after linking the target's player to it in any league",
  run: async (scope, target) => {
    // One account with roster places in two leagues: the target's player is linked to the
    // scope's account's own profile WITH NO league filter, so in the code-only run (no
    // fence) only the query's own league filters keep the target's team out, and in the
    // target's own league (the control) it comes back. The link is undone before the run
    // ends (a savepoint), so the run itself changes nothing of the target's league.
    const trx = transactionOf(scope);
    const own = await trx
      .selectFrom('profile_access')
      .select('profile_id')
      .where('account_id', '=', scope.accountId ?? '')
      .where('relation', '=', 'self')
      .executeTakeFirst();
    await sql`savepoint link_target_player`.execute(trx);
    await trx
      .updateTable('people')
      .set({ profile_id: own?.profile_id ?? null })
      .where('id', '=', target.personId)
      .execute();
    const teams = await listTeamsOfAccount(scope, target.seasonId);
    await sql`rollback to savepoint link_target_player`.execute(trx);
    return teams;
  },
});

/**
 * The scope's own team with a player whose age is not known (the seed's shared account's
 * child, a former player), its season opened inside the run's rolled-back transaction.
 * Only for such a player does the league's audience change the line (R-28: shown as a
 * child unless the league is for adults). Where the fence hides the scope's own rows, the
 * target's team, which the run then cannot read either.
 */
async function ownTeamWithUnknownAge(scope: LeagueScope, target: LeagueRecords) {
  const trx = transactionOf(scope);
  const own = await trx
    .selectFrom('roster_entries')
    .innerJoin('teams', (join) =>
      join
        .onRef('teams.league_id', '=', 'roster_entries.league_id')
        .onRef('teams.id', '=', 'roster_entries.team_id'),
    )
    .innerJoin('people', (join) =>
      join
        .onRef('people.league_id', '=', 'roster_entries.league_id')
        .onRef('people.id', '=', 'roster_entries.person_id'),
    )
    .select(['teams.id as team_id', 'teams.season_id as season_id'])
    .where('roster_entries.league_id', '=', scope.leagueId)
    .where('people.birth_date', 'is', null)
    .where('people.is_minor', 'is', null)
    .orderBy('teams.id')
    .executeTakeFirst();
  if (own === undefined) return target.teamId;
  await trx
    .updateTable('seasons')
    .set({ status: 'active', is_current: true })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', own.season_id)
    .execute();
  return own.team_id;
}

registerIsolationCase({
  subject: listPublicRoster,
  // Step 2.224 fix round: the roster's audience read (`where id = scope.leagueId`) is
  // seen only where the audience changes the scope's own answer. The target is set to
  // youth (the scope stays adult) and the scope's row moved after it, so without that
  // filter the scope's player of unknown age is shown as a child, by initial.
  name: "list the scope's own roster, a player of unknown age on it, the target set to youth",
  arrange: setTargetLeagueApart,
  run: async (scope, target) => {
    const teamId = await ownTeamWithUnknownAge(scope, target);
    await moveOwnLeagueRowLast(scope);
    return listPublicRoster(scope, teamId, displayFor(scope));
  },
});

registerIsolationCase({
  subject: listPublicRoster,
  name: "list the target team's public roster after opening its season",
  arrange: async (scope, target) => {
    await openTargetSeason(scope, target);
    await setTargetLeagueApart(scope);
  },
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    await moveOwnLeagueRowLast(scope);
    return listPublicRoster(scope, target.teamId, displayFor(scope));
  },
});

// Step 2.232: several teams' rosters in one read, the same two ways as one team's.
registerIsolationCase({
  subject: listPublicRosters,
  name: "list the scope's own rosters, a player of unknown age on one, the target set to youth",
  arrange: setTargetLeagueApart,
  run: async (scope, target) => {
    const teamId = await ownTeamWithUnknownAge(scope, target);
    await moveOwnLeagueRowLast(scope);
    return [...(await listPublicRosters(scope, [teamId], displayFor(scope)))];
  },
});

registerIsolationCase({
  subject: listPublicRosters,
  name: "list the target team's public roster among several after opening its season",
  arrange: async (scope, target) => {
    await openTargetSeason(scope, target);
    await setTargetLeagueApart(scope);
  },
  run: async (scope, target) => {
    await openTargetSeason(scope, target);
    await moveOwnLeagueRowLast(scope);
    return [...(await listPublicRosters(scope, [target.teamId], displayFor(scope)))];
  },
});

/**
 * The target's team keeps its roster to its staff (S-259), its season opened. The read of
 * that setting (`where league_id = scope.leagueId`) is seen only where it changes the
 * answer: without that filter another league's read finds the target's team and answers
 * "not shared" for it, where a team it cannot see answers as one with no one on it.
 */
async function targetRosterKeptToStaff(inTarget: LeagueScope, target: LeagueRecords) {
  await openTargetSeason(inTarget, target);
  await transactionOf(inTarget)
    .updateTable('teams')
    .set({ roster_visibility: 'staff' })
    .where('league_id', '=', inTarget.leagueId)
    .where('id', '=', target.teamId)
    .execute();
}

registerIsolationCase({
  subject: listPublicRoster,
  name: "read whether the target team's roster is shared, the team keeping it to its staff",
  arrange: targetRosterKeptToStaff,
  run: async (scope, target) => listPublicRoster(scope, target.teamId, displayFor(scope)),
});

registerIsolationCase({
  subject: listPublicRosters,
  name: "read whether the target team's roster is shared among several, the team keeping it to its staff",
  arrange: targetRosterKeptToStaff,
  run: async (scope, target) => [
    ...(await listPublicRosters(scope, [target.teamId], displayFor(scope))),
  ],
});

/**
 * S-259 across seasons (step 2.219 fix 2): the lineage expression's own league filter
 * (`lineage_team.league_id = …`, roster-visibility-sql.ts) is seen only where another
 * league's team shares a lineage id with one of the scope's. Lineage ids are drawn per row,
 * so the case gives the target's team, kept to its staff, and one of the scope's own the
 * same made-up lineage: without the filter the scope's team reads "staff" from the target.
 */
const sharedLineage = '01900000-0000-7000-8000-00000000a259';

/** The target's team kept to staff and given the shared lineage. */
const sharedLineageKeptToStaff = async (
  inTarget: LeagueScope,
  target: LeagueRecords,
): Promise<void> => {
  await targetRosterKeptToStaff(inTarget, target);
  await transactionOf(inTarget)
    .updateTable('teams')
    .set({ lineage_id: sharedLineage })
    .where('league_id', '=', inTarget.leagueId)
    .where('id', '=', target.teamId)
    .execute();
};

/** The scope's first team, given the shared lineage: its id. */
async function ownTeamOfSharedLineage(scope: LeagueScope): Promise<string> {
  const trx = transactionOf(scope);
  const own = await trx
    .selectFrom('teams')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('deleted_at', 'is', null)
    .orderBy('id')
    .executeTakeFirstOrThrow();
  await trx
    .updateTable('teams')
    .set({ lineage_id: sharedLineage })
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', own.id)
    .execute();
  return own.id;
}

registerIsolationCase({
  subject: rosterVisibilitySql,
  name: "read the scope's own team's roster setting, the target's team of the same lineage kept to its staff",
  arrange: sharedLineageKeptToStaff,
  run: async (scope) => listGameTeams(scope, [await ownTeamOfSharedLineage(scope)]),
});

registerIsolationCase({
  subject: lineageRosterVisibilitySql,
  name: "read the roster setting of the scope's own team's lineage, the target's team of the same lineage kept to its staff",
  arrange: sharedLineageKeptToStaff,
  run: async (scope) => findLineageRosterVisibility(scope, await ownTeamOfSharedLineage(scope)),
});

/**
 * The team read's own league filter (find-lineage-roster-visibility.ts) is seen only where
 * the scope has a team of the target team's lineage: the scope's team, kept to its staff
 * for the read and put back after, shares the target's lineage, so a read that reached the
 * target's team would answer "staff" from the scope's lineage instead of nothing.
 */
registerIsolationCase({
  subject: findLineageRosterVisibility,
  name: "read the roster setting of the target team's lineage",
  arrange: sharedLineageKeptToStaff,
  run: async (scope, target) => {
    const own = await ownTeamOfSharedLineage(scope);
    const keep = (value: string) =>
      transactionOf(scope)
        .updateTable('teams')
        .set({ roster_visibility: value })
        .where('league_id', '=', scope.leagueId)
        .where('id', '=', own)
        .execute();
    await keep('staff');
    const read = await findLineageRosterVisibility(scope, target.teamId);
    await keep('shown');
    return read ?? 'nothing';
  },
});

/**
 * Fix 5 of step 2.219: the teams of a lineage, which the roster setting is saved on. The
 * target's team shares a lineage with one of the scope's, so a read or a save that crossed
 * leagues would list or change the target's team.
 */
registerIsolationCase({
  subject: findLineageTeamIds,
  name: "list the teams of the scope's own team's lineage, the target's team of the same lineage",
  arrange: sharedLineageKeptToStaff,
  run: async (scope) => findLineageTeamIds(scope, await ownTeamOfSharedLineage(scope)),
});

registerIsolationCase({
  subject: findLineageTeamIds,
  name: "list the teams of the target's team's lineage, the scope's own team of the same lineage",
  arrange: sharedLineageKeptToStaff,
  run: async (scope, target) => {
    await ownTeamOfSharedLineage(scope);
    return findLineageTeamIds(scope, target.teamId);
  },
});

registerIsolationCase({
  subject: setLineageRosterVisibility,
  name: "save shown on the scope's own team's lineage, the target's team of the same lineage kept to its staff",
  arrange: sharedLineageKeptToStaff,
  run: async (scope) =>
    setLineageRosterVisibility(scope, await ownTeamOfSharedLineage(scope), 'shown'),
});

/**
 * The save's own team filter: the scope's team of the target's lineage is kept to staff
 * first, so a save that found the target's lineage through the target's team would change
 * the scope's own row (compared with the run where the target's rows are gone).
 */
registerIsolationCase({
  subject: setLineageRosterVisibility,
  name: "save shown on the target's team's lineage, the scope's own team of the same lineage kept to its staff",
  arrange: sharedLineageKeptToStaff,
  compareWrites: true,
  run: async (scope, target) => {
    const own = await ownTeamOfSharedLineage(scope);
    await transactionOf(scope)
      .updateTable('teams')
      .set({ roster_visibility: 'staff' })
      .where('league_id', '=', scope.leagueId)
      .where('id', '=', own)
      .execute();
    return setLineageRosterVisibility(scope, target.teamId, 'shown');
  },
});
