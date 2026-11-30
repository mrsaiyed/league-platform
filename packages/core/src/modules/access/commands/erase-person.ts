// Erases a person's record in the league, in place (T-52, T-527): their name, birth
// date, contact email and link to an account's profile are emptied, and their game
// lines stay as a nameless player, so the games, the team's totals and the standings do
// not change. It is not "removed" (R-23), which only hides a name on public pages and
// keeps the record: erasing cannot be undone. The owner or an admin only
// (`people.erase`); asking for the password again and saying before the second tap that
// it cannot be undone are the screen's (step 2.114, builder 2).
//
// S-139: it is not refused in an archived or suspended league. An erasure the law
// requires cannot wait for the league to be opened again, and it only ever shows less
// of a person (as R-26 lets a name request do there).
//
// The activity log keeps ids and fixed words only (A-6), so the reason is one of a
// fixed list (S-140, the same as a name request's, R-23) and names no one.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { recordActivity } from '../activity.ts';
import { hasPermission } from '../policy.ts';
import type { AccessTx } from '../ports.ts';

/** Why the record was erased: who asked, or that the league decided (S-140). */
export const erasureReasons = ['personAsked', 'guardianAsked', 'leagueDecided'] as const;
export type ErasureReason = (typeof erasureReasons)[number];

/** 'already-erased': a second erasure (a double click, a second tab) finds nothing left (T-550). */
export type ErasePersonError = { readonly code: 'person-not-found' | 'already-erased' };

export const erasePerson = defineCommand({
  name: 'people.erase_person',
  permission: 'people.erase',
  input: z.object({
    personId: z.uuid().transform((id) => id.toLowerCase()),
    reason: z.enum(erasureReasons),
  }),
  allowed: (context, _input, tx: AccessTx) => hasPermission(context, tx, 'people.erase'),
  run: async ({ context, input, tx }): Promise<Result<{ personId: string }, ErasePersonError>> => {
    const erased = await tx.access.erasePerson(input.personId);
    if (erased === 'not-found') return fail({ code: 'person-not-found' });
    // Nothing was left to empty, so nothing is logged a second time (T-550).
    if (erased === 'already-erased') return fail({ code: 'already-erased' });
    await recordActivity(tx, context, {
      action: 'people.erase_person',
      target: { type: 'person', id: input.personId },
      details: { reason: input.reason },
    });
    // The erased name may be on the league's pages kept at the edge: all of them are
    // cleared after commit, as a change of how names show clears them (T-696): the
    // standings module's cache.clear (clear-page-cache.ts), named here as restore-work.ts
    // names it, since standings imports this module.
    await tx.jobs.enqueue({ type: 'cache.clear', leagueId: context.leagueId, ids: {} });
    return ok({ personId: input.personId });
  },
});
