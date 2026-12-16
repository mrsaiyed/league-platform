// Made-up schools for "Where schools are" (step 2.354, part 2, S-416): the seed has no
// school (club) and no screen makes one, so a browser test asks for some at start
// (LOCAL_SCHOOLS). Each seed league's current season gets that many schools, made through the
// product's own commands (`teams.create_team`, `teams.create_club`, `teams.set_team_club`) as
// the league's owner: the season's own teams (in no school, by name) go first, one in each
// school, and each school left gains a new team. So with as many schools as the season has
// teams or more, no team is in no school (part 3: "24 of 24 schools have a place"). No place
// is set: the page under test sets them. Every name is made up.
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

/** "Made-up School 01" and on, each with a team of the season, in each current season. */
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
    const own = await pglite.query<{ id: string; version: number }>(
      `select id, version from teams
       where league_id = $1 and season_id = $2 and deleted_at is null and club_id is null
       order by name, id`,
      [row.league_id, row.season_id],
    );
    for (let n = 1; n <= count; n += 1) {
      const two = String(n).padStart(2, '0');
      const name = `Made-up School ${two}`;
      const ownTeam = own.rows[n - 1];
      const { teamId, version } = ownTeam
        ? { teamId: ownTeam.id, version: ownTeam.version }
        : { ...(await newTeam(owner, row.season_id, name, two, deps)), version: 1 };
      const { clubId } = must(
        'a school',
        await createClub(owner, { name, shortName: `made-up-school-${two}` }, deps),
      );
      must('a team in its school', await setTeamClub(owner, { teamId, version, clubId }, deps));
    }
  }
}

/** "Made-up School 01 Team": a new team of the season, for a school no seed team fills. */
async function newTeam(
  owner: CommandContext,
  seasonId: string,
  name: string,
  two: string,
  deps: CommandDeps<SchoolsTx>,
): Promise<{ teamId: string }> {
  return must(
    'a team',
    await createTeam(
      owner,
      {
        seasonId,
        name: `${name} Team`,
        shortName: `made-up-school-${two}-team`,
        statsVisibility: 'everyone',
      },
      deps,
    ),
  );
}
