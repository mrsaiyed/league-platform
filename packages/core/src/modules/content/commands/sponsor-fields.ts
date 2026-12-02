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
/**
 * The one rule of a sponsor's web address (step 2.283 fix 1): http or https, then no space
 * and no control character. The page that draws a link reads it too (`sponsor-list.tsx`).
 * Control characters are refused by name because JavaScript's "space" and the table's
 * (`'^https?://[^\s]+$'`) differ at the edges: U+0085 is no space to JavaScript.
 */
export const sponsorLinkPattern = /^https?:\/\/[^\s\u0000-\u001f\u007f-\u009f]+$/i;

/** A web address of the sponsor's, or nothing: an empty box is no link. */
export const sponsorLink = z
  .string()
  .trim()
  .max(sponsorLinkMax)
  .refine((link) => link === '' || sponsorLinkPattern.test(link))
  .transform((link) => (link === '' ? null : link))
  .nullable();

/** The division a sponsor is of, or null for the whole season (step 2.283 fix 1). */
export const sponsorDivision = z.uuid().nullable();
