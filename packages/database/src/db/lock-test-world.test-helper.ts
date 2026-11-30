// A made-up league with one row of each table T-780 guards (a person, a team, a division,
// a court), and a second league holding the same, for the tests of the lock queries.
import type { PGlite } from '@electric-sql/pglite';
import {
  newCourt,
  newDivision,
  newLeague,
  newPerson,
  newSeason,
  newTeam,
  newVenue,
} from '../schema/schema.test-helper.ts';

export type GuardedRows = {
  readonly leagueId: string;
  readonly personId: string;
  readonly teamId: string;
  readonly divisionId: string;
  readonly venueId: string;
  readonly courtId: string;
  readonly courtName: string;
};

export async function guardedRows(pglite: PGlite): Promise<GuardedRows> {
  const league = await newLeague(pglite);
  const seasonId = await newSeason(pglite, league.leagueId, league.defaultProgramId);
  const divisionId = await newDivision(pglite, league.leagueId, seasonId);
  const venueId = await newVenue(pglite, league.leagueId);
  const courtName = 'Court One';
  return {
    leagueId: league.leagueId,
    personId: await newPerson(pglite, league.leagueId),
    teamId: await newTeam(pglite, league.leagueId, seasonId),
    divisionId,
    venueId,
    courtId: await newCourt(pglite, league.leagueId, venueId, courtName),
    courtName,
  };
}
