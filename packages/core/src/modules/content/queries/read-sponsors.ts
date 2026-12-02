// What League settings → Your site draws for sponsors (step 2.283): one season's sponsors
// in their order, to add, change, remove and reorder, and whether the reader may. The page
// asks for each current season it shows (one per program, T3 §12), never "the first made".
import { z } from 'zod';
import { hasPermission, leagueScope } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx, SponsorRecord } from '../ports.ts';

export type SponsorsView = {
  readonly sponsors: readonly SponsorRecord[];
  /** Whether the reader may change them now (`content.edit`, the league not read-only). */
  readonly mayEdit: boolean;
};

export type ReadSponsorsError = { readonly code: 'season-not-found' };

export const readSponsors = defineCommand({
  name: 'content.read_sponsors',
  permission: 'content.edit',
  input: z.object({ seasonId: z.uuid() }),
  // A read: it works in an archived or suspended league too (U-9), for whoever may edit.
  allowed: (context, _input, tx: ContentTx) =>
    hasPermission(context, tx, 'content.edit', leagueScope),
  run: async ({ context, input, tx }): Promise<Result<SponsorsView, ReadSponsorsError>> => {
    if (!(await tx.content.seasonThere(input.seasonId))) {
      return fail({ code: 'season-not-found' });
    }
    return ok({
      sponsors: await tx.content.listSponsors(input.seasonId),
      mayEdit: await mayEditContent(context, tx),
    });
  },
});
