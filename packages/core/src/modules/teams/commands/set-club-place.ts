// Says where a school is, once (step 2.353, S-415): a ZIP code or "Town, ST" found by the
// place finder, or none. Every team of the club takes it, unless the team has a home venue
// or a place of its own, which wins; saving the club's place never touches a team's own.
// The point is found now, once (T-1092). A club belongs to the whole league, so only the
// league's own admins set it (`teams.manage` across the league); not while the league is
// archived or suspended (U-9). A club is not of one season, so no season guard applies.
import { z } from 'zod';
import { leagueScope, recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayChangeTeams } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { findPoint, placeText, type PlacesTx } from '../team-place.ts';

export type SetClubPlaceError =
  | { readonly code: 'club-not-found' | 'changed-since-read' }
  | { readonly code: 'place-not-found'; readonly text: string }
  | {
      readonly code: 'place-has-choices';
      readonly text: string;
      readonly choices: readonly string[];
    };

export const setClubPlace = defineCommand({
  name: 'teams.set_club_place',
  permission: 'teams.manage',
  input: z.object({
    clubId: z.uuid(),
    version: z.number().int().positive(),
    /** A ZIP code or "Town, ST", or null for none. */
    placeText: placeText.nullable(),
  }),
  allowed: (context, _input, tx: TeamsTx & PlacesTx) => mayChangeTeams(context, tx, leagueScope),
  run: async ({ context, input, tx }): Promise<Result<{ version: number }, SetClubPlaceError>> => {
    const club = await tx.teamPlaces.findClub(input.clubId);
    if (club === undefined || club.binned) return fail({ code: 'club-not-found' });
    if (club.version !== input.version) return fail({ code: 'changed-since-read' });
    let place: { text: string; point: { lat: number; lon: number } } | null = null;
    if (input.placeText !== null) {
      const found = findPoint(tx.places, input.placeText);
      if (!found.ok) {
        return fail(
          found.code === 'place-has-choices'
            ? { code: found.code, text: found.text, choices: found.choices }
            : { code: found.code, text: found.text },
        );
      }
      place = { text: found.text, point: found.point };
    }
    const version = await tx.teamPlaces.setClubPlace(club.id, place, club.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'teams.set_club_place',
      target: { type: 'club', id: club.id },
      details: { typed: place !== null },
    });
    return ok({ version });
  },
});
