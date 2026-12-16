// Edits a venue's name, address or map link; null clears an address or link. The save
// names the version it started from and is refused if someone else saved since (T-46).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayChangeSchedule } from '../policy.ts';
import type { VenueChange, VenuePlacesTx } from '../ports.ts';
import {
  venueAddress,
  venueMapLink,
  venueName,
  venuePostalCode,
  zipPoint,
} from '../venue-fields.ts';

export type UpdateVenueError =
  | { readonly code: 'venue-not-found' | 'venue-name-taken' | 'changed-since-read' }
  | { readonly code: 'place-not-found'; readonly text: string };

export const updateVenue = defineCommand({
  name: 'scheduling.update_venue',
  permission: 'venues.manage',
  input: z
    .object({
      venueId: z.uuid(),
      version: z.number().int().positive(),
      name: venueName.optional(),
      address: venueAddress.nullable().optional(),
      mapLink: venueMapLink.nullable().optional(),
      /** Its ZIP code (step 2.353), or null to take it away. */
      postalCode: venuePostalCode.nullable().optional(),
    })
    .refine(
      (v) =>
        v.name !== undefined ||
        v.address !== undefined ||
        v.mapLink !== undefined ||
        v.postalCode !== undefined,
      { path: ['name'] },
    ),
  allowed: (context, _input, tx: VenuePlacesTx) => mayChangeSchedule(context, tx, 'venues.manage'),
  run: async ({ context, input, tx }): Promise<Result<{ version: number }, UpdateVenueError>> => {
    const venue = await tx.scheduling.findVenue(input.venueId);
    if (venue === undefined || venue.binned) return fail({ code: 'venue-not-found' });
    if (venue.version !== input.version) return fail({ code: 'changed-since-read' });
    let place: VenueChange['place'];
    if (input.postalCode !== undefined && input.postalCode !== venue.postalCode) {
      place = input.postalCode === null ? null : zipPoint(tx.places, input.postalCode);
      if (input.postalCode !== null && place === null) {
        return fail({ code: 'place-not-found', text: input.postalCode });
      }
    }
    const change: VenueChange = {
      ...(place === undefined ? {} : { place }),
      ...(input.name !== undefined && input.name !== venue.name ? { name: input.name } : {}),
      ...(input.address !== undefined && input.address !== venue.address
        ? { address: input.address }
        : {}),
      ...(input.mapLink !== undefined && input.mapLink !== venue.mapLink
        ? { mapLink: input.mapLink }
        : {}),
    };
    if (Object.keys(change).length === 0) return ok({ version: venue.version });
    const updated = await tx.scheduling.updateVenue(venue.id, change, input.version);
    if (updated === 'name-taken') return fail({ code: 'venue-name-taken' });
    if (updated === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'scheduling.update_venue',
      target: { type: 'venue', id: venue.id },
      details: { changed: Object.keys(change).join(',') },
    });
    return ok({ version: updated });
  },
});
