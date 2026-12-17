// Where the season's schools are (step 2.354, S-416): the front door to divisions by place.
// Every school (a club, T3 §4) with a team in the season, with its place given once for
// all its teams (S-415), and every team of the season that is in no school, with its own
// place; each with its version, so the page's forms save it as read (T-46). Staff only
// (S-405): those who manage the season's teams (`teams.manage` at its program), as
// `teams.get_team`. A school in the bin is left out: its teams are listed as in none, as
// they are then placed (fix 2 of step 2.353).
import { z } from 'zod';
import { hasPermission } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { seasonScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import {
  resolveTeamPlace,
  type KeptPlace,
  type PlacesTx,
  type PlaceSource,
} from '../team-place.ts';

export type SchoolPlace = {
  readonly clubId: string;
  readonly name: string;
  readonly version: number;
  readonly place: KeptPlace | null;
  /** The names of its teams in the season, by name. */
  readonly teams: readonly string[];
  /**
   * Those of them for which "No place yet" was chosen (step 2.364, S-450), by name: they do
   * not take the school's place, so they are named as having none.
   */
  readonly noPlace: readonly string[];
};

export type LoneTeamPlace = {
  readonly teamId: string;
  readonly name: string;
  readonly version: number;
  /** Kept as it is when the page saves the team's own place. */
  readonly homeVenueId: string | null;
  readonly homeVenueName: string | null;
  readonly own: KeptPlace | null;
  /** Where its point comes from now, or null for "no place yet". */
  readonly from: PlaceSource | null;
};

export type SchoolPlaces = {
  readonly schools: readonly SchoolPlace[];
  readonly loneTeams: readonly LoneTeamPlace[];
};

export type ListSchoolPlacesError = { readonly code: 'season-not-found' };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

export const listSchoolPlaces = defineCommand({
  name: 'teams.list_school_places',
  permission: 'teams.manage',
  input: z.object({ seasonId: z.uuid() }),
  allowed: async (context, input, tx: TeamsTx & PlacesTx) =>
    hasPermission(context, tx, 'teams.manage', await seasonScope(tx, input.seasonId)),
  run: async ({ input, tx }): Promise<Result<SchoolPlaces, ListSchoolPlacesError>> => {
    if ((await tx.teams.seasonProgramId(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const rows = await tx.teamPlaces.list({ seasonId: input.seasonId });
    const teamsOf = new Map<string, string[]>();
    const noPlaceOf = new Map<string, string[]>();
    const loneTeams: LoneTeamPlace[] = [];
    for (const row of rows) {
      if (row.club !== null && !row.club.binned) {
        teamsOf.set(row.club.id, [...(teamsOf.get(row.club.id) ?? []), row.name]);
        if (resolveTeamPlace(row).from === null && row.noPlace) {
          noPlaceOf.set(row.club.id, [...(noPlaceOf.get(row.club.id) ?? []), row.name]);
        }
        continue;
      }
      const team = await tx.teams.find(row.teamId);
      if (team === undefined || team.binned) continue;
      loneTeams.push({
        teamId: row.teamId,
        name: row.name,
        version: team.version,
        homeVenueId: row.homeVenue?.id ?? null,
        homeVenueName: row.homeVenue?.name ?? null,
        own: row.own,
        from: resolveTeamPlace(row).from,
      });
    }
    const schools: SchoolPlace[] = [];
    for (const [clubId, names] of teamsOf) {
      const club = await tx.teamPlaces.findClub(clubId);
      if (club === undefined || club.binned) continue;
      schools.push({
        clubId,
        name: club.name,
        version: club.version,
        place: club.place,
        teams: [...names].sort((a, b) => a.localeCompare(b)),
        noPlace: [...(noPlaceOf.get(clubId) ?? [])].sort((a, b) => a.localeCompare(b)),
      });
    }
    return ok({ schools: schools.sort(byName), loneTeams: loneTeams.sort(byName) });
  },
});
