// The limits on a venue's and court's fields, the same as the tables (0007).
import { z } from 'zod';
import type { PlaceFinder, VenuePlace } from './ports.ts';

export const venueName = z.string().trim().min(1).max(120);
export const venueAddress = z.string().trim().min(1).max(300);
/** A web address people open, never a script or a local file. */
export const venueMapLink = z
  .string()
  .max(2000)
  .regex(/^https:\/\/\S+$/);
export const courtSort = z.number().int().min(0).max(100000);
/** A venue's ZIP code (0070, T-1093): five digits. */
export const venuePostalCode = z
  .string()
  .trim()
  .regex(/^\d{5}$/u);

/** Finds a ZIP code's point once, when it is saved (T-1092); null when it is not known. */
export function zipPoint(places: PlaceFinder, postalCode: string): VenuePlace | null {
  const found = places.find(postalCode);
  return found.kind === 'found' ? { postalCode, point: found.place.point } : null;
}
