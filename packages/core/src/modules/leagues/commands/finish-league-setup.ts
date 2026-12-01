// The set-up's end (step 2.269, S-227): "Done" on its last screen, or "Skip set-up", marks
// the league set up, so the admin home never offers it again; every answer stays
// changeable in League settings. A league already set up keeps its first moment and the
// save says so. The owner and admins (`league.settings`); not in an archived or suspended
// league (U-9), which is never offered the set-up.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export const finishLeagueSetup = defineCommand({
  name: 'leagues.finish_setup',
  permission: 'league.settings',
  input: z.object({ skipped: z.boolean() }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly alreadySetUp: boolean }, never>> => {
    await tx.leagues.lockLeague();
    const before = await tx.leagues.leagueSetup();
    if (before === undefined) throw new Error('leagues.finish_setup: the league is gone.');
    if (before.setUpAt !== null) return ok({ alreadySetUp: true });
    if ((await tx.leagues.changeSetup({ setUp: true })) === undefined) {
      throw new Error('leagues.finish_setup: the league is gone.');
    }
    await recordActivity(tx, context, {
      action: 'leagues.finish_setup',
      target: { type: 'league', id: context.leagueId },
      details: { skipped: String(input.skipped) },
    });
    return ok({ alreadySetUp: false });
  },
});
