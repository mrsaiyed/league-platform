// Removes the league's logo (step 2.274, S-241): its crest is the league's initials and
// color again. Removing a logo that is not kept changes nothing and logs nothing.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import type { LogosTx } from '../logos.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export const removeLeagueLogo = defineCommand({
  name: 'leagues.remove_logo',
  permission: 'league.settings',
  input: z.object({}),
  allowed: (context, _input, tx: LeaguesTx & LogosTx) => mayEditLeague(context, tx),
  run: async ({ context, tx }): Promise<Result<{ removed: boolean }, never>> => {
    const removed = await tx.logos.remove(null);
    if (removed) {
      await recordActivity(tx, context, {
        action: 'leagues.remove_logo',
        target: { type: 'league', id: context.leagueId },
      });
    }
    return ok({ removed });
  },
});
