// The "your team" read's answer as a page's script checks it (step 2.168; split out in step
// 2.364, T-1151): fetched with the read itself, so a page's own scripts do not carry it.
import { z } from 'zod';

/** Where a mark leads: an address on this site, never another's. */
// This site's own address only: a browser reads `/\host` as `//host`, so no backslash.
const ownAddress = z
  .string()
  .refine((href) => href.startsWith('/') && !href.startsWith('//') && !href.includes('\\'));

/** The endpoint's answer. */
export const myTeamReply = z.object({
  /** The signed-in person's own teams of the season, by short name. */
  teams: z.array(z.string()),
  /** The one of them the league home opens on for them, if the league opens on a team. */
  startsOn: z.string().nullable(),
  /**
   * Where the league home sends this person or device (step 2.176 part 3): their team's
   * page, or the one this device chose, where the league opens on a team; else null.
   */
  opensOn: ownAddress.nullable(),
  /** The teams a page marks "Your team": their own, or the one this device chose. */
  marked: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      color: z.string().nullable(),
      href: ownAddress,
      /** Its kept logo's address (step 2.274), on this site; null where it has none. */
      logo: ownAddress.nullable().optional(),
    }),
  ),
  words: z.object({ yours: z.string(), opensHere: z.string(), mark: z.string() }).optional(),
});
export type MyTeamReply = z.infer<typeof myTeamReply>;
