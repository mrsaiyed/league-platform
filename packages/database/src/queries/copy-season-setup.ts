// Copies what a new season takes from the program's last one (step 2.130, T-378), in the
// caller's transaction: the rules document as stored and the statistics the season names,
// its divisions (their tree, colors and order), and, if
// asked, its teams and their rosters. A team is carried as a new row of the new season
// with the old row's lineage (0008), its division the copy of its old one; a team in the
// bin or one that left (S-87) stays behind. A roster carries the players still on it and
// not in the bin, with their numbers, roles and order; their joining date is left empty
// and none is marked for review. Games, rounds, the schedule and the old season's own
// state are never copied, nor its season-level settings: only the settings commands write
// a setting (record 065, only-writer.test.ts), so a copy cannot carry a confirmation that
// nobody gave; the admin sets them again for the new season (T-378). The rules keep the
// smallest and largest roster sizes but start with no lock date (S-193): the old season's
// day has passed, and the admin sets the new one. A copied roster over the largest size is
// kept as it is; it only cannot grow.
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { lockRowsShared } from './lock-rows-shared.ts';
import { lineageRosterVisibilitySql } from './roster-visibility-sql.ts';

export type SeasonSetupCopyRow = {
  readonly fromSeasonId: string;
  readonly toSeasonId: string;
  readonly teams: boolean;
  readonly rosters: boolean;
};

export type SeasonSetupCopiedRow = {
  readonly divisions: number;
  readonly teams: number;
  readonly rosterEntries: number;
};

/** The rules as stored, with no roster lock date (S-193); a document without one is as it was. */
function withoutLockDate(rules: JsonObject): JsonObject {
  const rosters = rules['rosters'];
  if (typeof rosters !== 'object' || rosters === null || Array.isArray(rosters)) return rules;
  if (!('locksOn' in rosters)) return rules;
  return { ...rules, rosters: { ...rosters, locksOn: null } };
}

export async function copySeasonSetup(
  scope: LeagueScope,
  copy: SeasonSetupCopyRow,
): Promise<SeasonSetupCopiedRow> {
  const trx = transactionOf(scope);
  const leagueId = scope.leagueId;
  const from = await trx
    .selectFrom('seasons')
    .select(['rules', 'stat_keys'])
    .where('league_id', '=', leagueId)
    .where('id', '=', copy.fromSeasonId)
    .executeTakeFirstOrThrow();
  await trx
    .updateTable('seasons')
    .set({
      rules: withoutLockDate(from.rules as JsonObject),
      stat_keys: from.stat_keys.filter((key): key is string => key !== null),
    })
    .where('league_id', '=', leagueId)
    .where('id', '=', copy.toSeasonId)
    .execute();

  // Parents before their children, so each copy can name its parent's copy.
  const divisions = await trx
    .selectFrom('divisions')
    .select(['id', 'parent_division_id', 'name', 'color', 'sort'])
    .where('league_id', '=', leagueId)
    .where('season_id', '=', copy.fromSeasonId)
    .where('deleted_at', 'is', null)
    .orderBy('sort')
    .orderBy('id')
    .execute();
  const divisionCopy = new Map<string, string>();
  let waiting = divisions;
  while (waiting.length > 0) {
    const ready = waiting.filter(
      (d) => d.parent_division_id === null || divisionCopy.has(d.parent_division_id),
    );
    if (ready.length === 0) break; // a parent in the bin: its children stay behind
    for (const division of ready) {
      const row = await trx
        .insertInto('divisions')
        .values({
          league_id: leagueId,
          season_id: copy.toSeasonId,
          parent_division_id:
            division.parent_division_id === null
              ? null
              : (divisionCopy.get(division.parent_division_id) ?? null),
          name: division.name,
          color: division.color,
          sort: division.sort,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      divisionCopy.set(division.id, row.id);
    }
    waiting = waiting.filter((d) => !divisionCopy.has(d.id));
  }

  let teams = 0;
  let rosterEntries = 0;
  if (copy.teams) {
    const oldTeams = await trx
      .selectFrom('teams')
      .select([
        'id',
        'division_id',
        'slug',
        'name',
        'color',
        'stats_visibility',
        'roster_visibility',
        'lineage_id',
        // Step 2.353 (T-1093): a carried team keeps its school, home venue and place.
        'club_id',
        'home_venue_id',
        'place_text',
        'place_lat',
        'place_lon',
        // Step 2.364 (S-450): and its "No place yet".
        'place_none',
        // T-892 (fixes 3 and 5 of step 2.219): the lineage's setting, staff when any team of it
        // says so, whichever season is copied from (S-259).
        lineageRosterVisibilitySql(leagueId).as('lineage_roster_visibility'),
      ])
      .where('league_id', '=', leagueId)
      .where('season_id', '=', copy.fromSeasonId)
      .where('deleted_at', 'is', null)
      .where('left_at', 'is', null)
      .orderBy('id')
      .execute();
    if (copy.rosters && oldTeams.length > 0) {
      // T-780: the people the rosters name, shared and in id order, before the rosters are
      // read: a remove of one of them waits for this copy (and is then refused, the copy
      // naming them) or is waited for (and the copy then leaves them behind).
      const named = await trx
        .selectFrom('roster_entries')
        .select('person_id')
        .where('league_id', '=', leagueId)
        .where(
          'team_id',
          'in',
          oldTeams.map((t) => t.id),
        )
        .where('left_on', 'is', null)
        .execute();
      await lockRowsShared(
        scope,
        'people',
        named.map((r) => r.person_id),
      );
    }
    for (const team of oldTeams) {
      const row = await trx
        .insertInto('teams')
        .values({
          league_id: leagueId,
          season_id: copy.toSeasonId,
          division_id:
            team.division_id === null ? null : (divisionCopy.get(team.division_id) ?? null),
          slug: team.slug,
          name: team.name,
          color: team.color,
          stats_visibility: team.stats_visibility,
          roster_visibility: team.lineage_roster_visibility ?? team.roster_visibility,
          lineage_id: team.lineage_id,
          club_id: team.club_id,
          home_venue_id: team.home_venue_id,
          place_text: team.place_text,
          place_lat: team.place_lat === null ? null : Number(team.place_lat),
          place_lon: team.place_lon === null ? null : Number(team.place_lon),
          place_none: team.place_none,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      teams += 1;
      if (!copy.rosters) continue;
      const entries = await trx
        .selectFrom('roster_entries as r')
        .innerJoin('people as p', (join) =>
          join.onRef('p.league_id', '=', 'r.league_id').onRef('p.id', '=', 'r.person_id'),
        )
        .select(['r.person_id', 'r.jersey_number', 'r.role', 'r.sort'])
        .where('r.league_id', '=', leagueId)
        .where('r.team_id', '=', team.id)
        .where('r.left_on', 'is', null)
        .where('p.deleted_at', 'is', null)
        .orderBy('r.sort')
        .orderBy('r.id')
        .execute();
      if (entries.length === 0) continue;
      await trx
        .insertInto('roster_entries')
        .values(
          entries.map((entry) => ({
            league_id: leagueId,
            team_id: row.id,
            person_id: entry.person_id,
            jersey_number: entry.jersey_number,
            role: entry.role,
            sort: entry.sort,
          })),
        )
        .execute();
      rosterEntries += entries.length;
    }
  }
  return { divisions: divisionCopy.size, teams, rosterEntries };
}
