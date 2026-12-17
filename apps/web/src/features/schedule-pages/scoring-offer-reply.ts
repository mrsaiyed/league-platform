// The scoring endpoint's answer as a page's script checks it (step 2.153; split out in step
// 2.364, T-1151): fetched with the read itself, so a page's own scripts do not carry it.
import { z } from 'zod';

/** Where a button leads: an address on this site, never another's. */
const ownAddress = z.string().refine((href) => href.startsWith('/') && !href.startsWith('//'));

/** The endpoint's answer: the games the person may score, and, with them, the buttons' words. */
export const scoringOfferReply = z.object({
  games: z.array(
    z.object({
      gameId: z.string(),
      /**
       * The main one of the two ways to score it (S-222, S-245). `score`: "Live", the
       * tracker's opening screen. `enter`: "Fill in stats", the game's box score grid in Games.
       */
      kind: z.enum(['score', 'enter']),
      href: ownAddress,
      /** The other way, when it is offered too: never "Live" once the game's day has passed. */
      also: z.object({ kind: z.enum(['score', 'enter']), href: ownAddress }).optional(),
    }),
  ),
  words: z.object({ score: z.string(), enter: z.string(), which: z.string() }).optional(),
  /**
   * Asked with `correct={id}` only (the public game page): "Correct this result" for the
   * person who may reopen that decided game, and where it leads (step 2.56, H5).
   */
  pencil: z.object({ gameId: z.string(), href: ownAddress, label: z.string() }).optional(),
});
export type ScoringOfferReply = z.infer<typeof scoringOfferReply>;
