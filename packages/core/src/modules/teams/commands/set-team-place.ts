// Says where a team is (step 2.353; S-404, S-415; T-1093): its home venue (a venue of the
// league not in the bin), or a ZIP code or "Town, ST" found by the place finder, or none.
// What was typed is kept as typed and the point it was found at is kept beside it, found
// now, once (T-1092). An unknown place is refused naming it; a town with several matches
// is refused with the choices, so the admin types one of them. Giving a home venue keeps
// the typed place, which the team falls back to if the venue goes to the bin. Only those
// who manage the season's teams set it (`teams.manage` at its program); never in an
// archived season (O-12).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { teamInArchivedSeason } from '../archived-season.ts';
import { mayChangeTeams, teamScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { findPoint, placeText, type PlacesTx, type TeamPlaceChange } from '../team-place.ts';

export type SetTeamPlaceError =
  | {
      readonly code: 'team-not-found' | 'changed-since-read' | 'venue-not-found' | 'invalid-input';
    }
  | { readonly code: 'place-not-found'; readonly text: string }
  | {
      readonly code: 'place-has-choices';
      readonly text: string;
      readonly choices: readonly string[];
    };

export const setTeamPlace = defineCommand({
  name: 'teams.set_team_place',
  permission: 'teams.manage',
  refusedInArchivedSeason: teamInArchivedSeason,
  input: z.object({
    teamId: z.uuid(),
    version: z.number().int().positive(),
    /** A venue of the league, or null for none. */
    homeVenueId: z.uuid().nullable(),
    /** A ZIP code or "Town, ST", or null for none. */
    placeText: placeText.nullable(),
    /**
     * "No place yet" (step 2.364, S-450): with no venue and no typed place, the team takes
     * no place from its school. False, or left out, it takes its school's. Refused beside a
     * venue or a typed place.
     */
    noPlace: z.boolean().default(false),
  }),
  allowed: async (context, input, tx: TeamsTx & PlacesTx) =>
    mayChangeTeams(context, tx, await teamScope(tx, input.teamId)),
  run: async ({ context, input, tx }): Promise<Result<{ version: number }, SetTeamPlaceError>> => {
    const team = await tx.teams.find(input.teamId);
    if (team === undefined || team.binned) return fail({ code: 'team-not-found' });
    if (team.version !== input.version) return fail({ code: 'changed-since-read' });
    if (input.noPlace && (input.homeVenueId !== null || input.placeText !== null)) {
      return fail({ code: 'invalid-input' });
    }
    if (input.homeVenueId !== null) {
      const venue = await tx.teamPlaces.lockVenueShared(input.homeVenueId);
      if (venue === undefined || venue.binned) return fail({ code: 'venue-not-found' });
    }
    let own: TeamPlaceChange['own'] = null;
    if (input.placeText !== null) {
      const found = findPoint(tx.places, input.placeText);
      if (!found.ok) {
        return fail(
          found.code === 'place-has-choices'
            ? { code: found.code, text: found.text, choices: found.choices }
            : { code: found.code, text: found.text },
        );
      }
      own = { text: found.text, point: found.point };
    }
    const version = await tx.teamPlaces.setTeamPlace(
      team.id,
      { homeVenueId: input.homeVenueId, own, noPlace: input.noPlace },
      team.version,
    );
    if (version === undefined) return fail({ code: 'changed-since-read' });
    // The place itself is staff only (S-405): the log says what kind was given, not where.
    await recordActivity(tx, context, {
      action: 'teams.set_team_place',
      target: { type: 'team', id: team.id },
      details: {
        homeVenue: input.homeVenueId !== null,
        typed: own !== null,
        noPlace: input.noPlace,
      },
    });
    return ok({ version });
  },
});
