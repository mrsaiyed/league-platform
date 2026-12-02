// What a sponsor's fields may hold (step 2.283, T-935), as the table's checks do: a tier in
// the league's words, a name, and an optional web address.
import { z } from 'zod';

export const sponsorTierMax = 60;
export const sponsorNameMax = 80;
export const sponsorLinkMax = 300;
/** The most sponsors a season keeps (a list read whole, never paged). */
export const sponsorsPerSeasonMax = 100;

export const sponsorTier = z.string().trim().min(1).max(sponsorTierMax);
export const sponsorName = z.string().trim().min(1).max(sponsorNameMax);
/** A web address of the sponsor's, or nothing: an empty box is no link. */
export const sponsorLink = z
  .string()
  .trim()
  .max(sponsorLinkMax)
  .regex(/^(https?:\/\/\S+)?$/)
  .transform((link) => (link === '' ? null : link))
  .nullable();
