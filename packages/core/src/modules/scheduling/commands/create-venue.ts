// Adds a venue to the league (P7 §4.1, T3 §4). Its name must differ from every other
// venue's not in the bin, whatever the capitals: the fixture import matches by name.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayChangeSchedule } from '../policy.ts';
import type { VenuePlacesTx } from '../ports.ts';
import {
  venueAddress,
  venueMapLink,
  venueName,
  venuePostalCode,
  zipPoint,
} from '../venue-fields.ts';

export type CreateVenueError =
  | { readonly code: 'venue-name-taken' }
  | { readonly code: 'place-not-found'; readonly text: string };

export const createVenue = defineCommand({
  name: 'scheduling.create_venue',
  permission: 'venues.manage',
  input: z.object({
    name: venueName,
    address: venueAddress.optional(),
    mapLink: venueMapLink.optional(),
    /** Its ZIP code (step 2.353): its point is found now, once; an unknown one is refused. */
    postalCode: venuePostalCode.optional(),
  }),
  allowed: (context, _input, tx: VenuePlacesTx) => mayChangeSchedule(context, tx, 'venues.manage'),
  run: async ({ context, input, tx }): Promise<Result<{ venueId: string }, CreateVenueError>> => {
    const place = input.postalCode === undefined ? null : zipPoint(tx.places, input.postalCode);
    if (input.postalCode !== undefined && place === null) {
      return fail({ code: 'place-not-found', text: input.postalCode });
    }
    const created = await tx.scheduling.createVenue({
      place,
      name: input.name,
      address: input.address ?? null,
      mapLink: input.mapLink ?? null,
    });
    if (created === 'name-taken') return fail({ code: 'venue-name-taken' });
    await recordActivity(tx, context, {
      action: 'scheduling.create_venue',
      target: { type: 'venue', id: created },
    });
    return ok({ venueId: created });
  },
});
