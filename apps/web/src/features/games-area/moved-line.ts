// Where a game just made final (or forfeited) has gone, as the "Saved" line at the top says
// it (step 2.264, S-221; fix 1, T-834): among the earlier games shown, a link to it there;
// on no page shown (older than the newest twenty, or another round picked), said so and
// linked to the game's own page, never to an empty "Earlier games".
import { gameAnchor } from '@srleagues/core';

export type MovedLine =
  | { readonly to: 'earlier'; readonly href: string }
  | { readonly to: 'off-page'; readonly href: string };

export function movedLineOf(input: {
  /** What the notice says was done. */
  readonly said: string;
  readonly gameId: string;
  /** The earlier games drawn on this page. */
  readonly earlierIds: readonly string[];
  /** Whether the game is drawn anywhere on this page. */
  readonly onPage: boolean;
  /** Whether the game was found off the page (it still exists and may be seen). */
  readonly foundOff: boolean;
  /** The game's own page. */
  readonly gameHref: string;
}): MovedLine | undefined {
  if (input.said !== 'final' && input.said !== 'forfeit') return undefined;
  if (input.earlierIds.includes(input.gameId)) {
    return { to: 'earlier', href: `#${gameAnchor(input.gameId)}` };
  }
  if (input.onPage || !input.foundOff) return undefined;
  return { to: 'off-page', href: input.gameHref };
}
