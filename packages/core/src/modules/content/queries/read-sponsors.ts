// What League settings → Your site draws for sponsors (step 2.283): the current season's
// sponsors in their order, to add, change, remove and reorder, and whether the reader may.
import { z } from 'zod';
import { hasPermission, leagueScope } from '../../access/index.ts';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentSeason, ContentTx, SponsorRecord } from '../ports.ts';

export type SponsorsView = {
  /** The league's current season, or null when it has none (nothing to sponsor). */
  readonly season: ContentSeason | null;
  readonly sponsors: readonly SponsorRecord[];
  /** Whether the reader may change them now (`content.edit`, the league not read-only). */
  readonly mayEdit: boolean;
};

export const readSponsors = defineCommand({
  name: 'content.read_sponsors',
  permission: 'content.edit',
  input: z.object({}),
  // A read: it works in an archived or suspended league too (U-9), for whoever may edit.
  allowed: (context, _input, tx: ContentTx) =>
    hasPermission(context, tx, 'content.edit', leagueScope),
  run: async ({ context, tx }): Promise<Result<SponsorsView, never>> => {
    const season = (await tx.content.currentSeason()) ?? null;
    return ok({
      season,
      sponsors: season === null ? [] : await tx.content.listSponsors(season.id),
      mayEdit: await mayEditContent(context, tx),
    });
  },
});
