// Made-up schools for "Where schools are" (step 2.354, part 2, S-416): the seed has no
// school (club) and no screen makes one, so a browser test asks for some at start
// (LOCAL_SCHOOLS). Each seed league's current season gains that many teams, each in a school
// of its own, made through the product's own commands (`teams.create_team`,
// `teams.create_club`, `teams.set_team_club`) as the league's owner. No place is set: the
// page under test sets them. Every name is made up.
import type { PGlite } from '@electric-sql/pglite';
import {
  createClub,
  createTeam,
  setTeamClub,
  type CommandContext,
  type CommandDeps,
  type PlacesTx,
  type TeamsTx,
} from '@srleagues/core';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  accessStore,
  activityLogStore,
  jobsStore,
  leaguesStore,
  noPlaceFinder,
  teamPlacesStore,
  teamsStore,
} from '../stores/index.ts';

/** The most schools a start may ask for: enough for a page of a real association. */
export const mostSeedSchools = 60;

type SchoolsTx = TeamsTx & PlacesTx;

function must<T>(what: string, result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(`Made-up schools: ${what} was refused.`);
  return result.value;
}

/** "Made-up School 01" and its team "Made-up School 01 Team", in each current season. */
export async function addSeedSchools(pglite: PGlite, count: number): Promise<void> {
  if (!Number.isInteger(count) || count < 1 || count > mostSeedSchools) {
    throw new Error(`Made-up schools: a count from 1 to ${mostSeedSchools} is needed.`);
  }
  const { rows } = await pglite.query<{
    league_id: string;
    owner_account_id: string;
    season_id: string;
  }>(
    `select leagues.id as league_id, leagues.owner_account_id, seasons.id as season_id
     from leagues join seasons on seasons.league_id = leagues.id and seasons.is_current
     where leagues.deleted_at is null and seasons.deleted_at is null
     order by leagues.slug`,
  );
  const db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(db, (scope: LeagueScope) => ({
    jobs: jobsStore(scope),
    leagues: leaguesStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
    teams: teamsStore(scope),
    teamPlaces: teamPlacesStore(scope),
    places: noPlaceFinder,
    travel: { estimate: () => [] },
  }));
  const deps: CommandDeps<SchoolsTx> = {
    transaction,
    events: [],
    log: () => {},
    now: () => Date.now(),
  };
  for (const row of rows) {
    const owner: CommandContext = {
      leagueId: row.league_id,
      accountId: row.owner_account_id,
      requestId: 'seed-schools',
    };
    for (let n = 1; n <= count; n += 1) {
      const two = String(n).padStart(2, '0');
      const name = `Made-up School ${two}`;
      const { teamId } = must(
        'a team',
        await createTeam(
          owner,
          {
            seasonId: row.season_id,
            name: `${name} Team`,
            shortName: `made-up-school-${two}-team`,
            statsVisibility: 'everyone',
          },
          deps,
        ),
      );
      const { clubId } = must(
        'a school',
        await createClub(owner, { name, shortName: `made-up-school-${two}` }, deps),
      );
      must('a team in its school', await setTeamClub(owner, { teamId, version: 1, clubId }, deps));
    }
  }
}
