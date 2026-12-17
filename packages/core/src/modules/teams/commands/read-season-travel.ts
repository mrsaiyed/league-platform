// What the schedule maker's travel needs of a season (step 2.360; P7 §4.1 "Travel", T-1146):
// each team's point and home gym, in the order of S-404 and S-415, and the league's long-trip
// figure and school nights (T-1100). The generator's page reads it to draw its Travel card
// and the request carries it, read again by the server when the admin presses Generate.
// It changes nothing, but runs in the same shape as a command (record 014), only for those
// who may edit the season's schedule (`schedule.edit` at its program): points are staff only
// (S-405, T-1094). It still answers in an archived season or league.
import { z } from 'zod';
import { hasPermission } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { lookupSetting, travelLongTripMiles, travelSchoolNights } from '../../leagues/index.ts';
import type { PlacePoint } from '../../scheduling/index.ts';
import { seasonScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { resolveTeamPlace, type PlacesTx } from '../team-place.ts';

export type SeasonTravel = {
  readonly longTripMiles: number;
  /** The nights picked, 0 is Sunday; none: the rule is off. */
  readonly schoolNights: readonly number[];
  /** Every team of the season not in the bin; a null point is "no place yet". */
  readonly teams: readonly {
    readonly teamId: string;
    readonly point: PlacePoint | null;
    /** Its home gym, when it is not in the bin. */
    readonly homeVenueId: string | null;
  }[];
  /**
   * The venues that are a team's home gym, not in the bin, each with its point or null: the
   * places a game can be moved to as "a gym in between" (T-1146). A venue that is no team's
   * home is not read here (its point is not part of the venues' read, T-1093).
   */
  readonly venues: readonly { readonly venueId: string; readonly point: PlacePoint | null }[];
};

export type ReadSeasonTravelError = { readonly code: 'season-not-found' };

export const readSeasonTravel = defineCommand({
  name: 'teams.read_season_travel',
  permission: 'schedule.edit',
  input: z.object({ seasonId: z.uuid() }),
  allowed: async (context, input, tx: TeamsTx & PlacesTx) =>
    hasPermission(context, tx, 'schedule.edit', await seasonScope(tx, input.seasonId)),
  run: async ({ input, tx }): Promise<Result<SeasonTravel, ReadSeasonTravelError>> => {
    if ((await tx.teams.seasonProgramId(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const longTripMiles = lookupSetting(
      travelLongTripMiles,
      await tx.teams.leagueSettingRows(travelLongTripMiles.key),
    ).value;
    const schoolNights = lookupSetting(
      travelSchoolNights,
      await tx.teams.leagueSettingRows(travelSchoolNights.key),
    ).value;
    const rows = await tx.teamPlaces.list({ seasonId: input.seasonId });
    const venues = new Map<string, PlacePoint | null>();
    for (const row of rows) {
      const gym = row.homeVenue;
      if (gym !== null && !gym.binned) venues.set(gym.id, gym.point);
    }
    return ok({
      longTripMiles,
      schoolNights: [...schoolNights].sort((a, b) => a - b),
      teams: rows.map((row) => ({
        teamId: row.teamId,
        point: resolveTeamPlace(row).point,
        homeVenueId: row.homeVenue !== null && !row.homeVenue.binned ? row.homeVenue.id : null,
      })),
      venues: [...venues].map(([venueId, point]) => ({ venueId, point })),
    });
  },
});
