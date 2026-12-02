// Moves a sponsor one place up or down its season's order (step 2.283, T-935): League
// settings → Your site. The season's sponsors are numbered afresh from 0 with the two
// swapped, so ties left by an old site never make a move do nothing. Allowed in an
// archived season, as adding is; a read-only league refuses it (U-9). Checked against the
// version read, as a change is: a move bumps the moved pair's versions, so a stale second
// move answers "changed since you opened it".
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export type MoveSponsorError = { readonly code: 'sponsor-not-found' | 'changed-since-read' };

export const moveSponsor = defineCommand({
  name: 'content.move_sponsor',
  permission: 'content.edit',
  input: z.object({
    sponsorId: z.uuid(),
    direction: z.enum(['up', 'down']),
    version: z.number().int().positive(),
  }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly moved: boolean }, MoveSponsorError>> => {
    const sponsor = await tx.content.findSponsor(input.sponsorId);
    if (sponsor === undefined) return fail({ code: 'sponsor-not-found' });
    if (sponsor.version !== input.version) return fail({ code: 'changed-since-read' });
    const order = (await tx.content.listSponsors(sponsor.seasonId)).map((s) => s.id);
    const at = order.indexOf(sponsor.id);
    const to = input.direction === 'up' ? at - 1 : at + 1;
    if (at < 0 || to < 0 || to >= order.length) return ok({ moved: false });
    const other = order[to] ?? '';
    order[to] = sponsor.id;
    order[at] = other;
    const before = await tx.content.listSponsors(sponsor.seasonId);
    for (const [place, id] of order.entries()) {
      if (before.find((s) => s.id === id)?.sortOrder !== place) {
        await tx.content.setSponsorOrder(id, place);
      }
    }
    await recordActivity(tx, context, {
      action: 'content.move_sponsor',
      target: { type: 'sponsor', id: sponsor.id },
      details: { direction: input.direction },
    });
    return ok({ moved: true });
  },
});
