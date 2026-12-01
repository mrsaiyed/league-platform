// Keeps the league's one small logo, its crest (step 2.274, S-241): the PNG League
// settings redrew in the browser at most 256 pixels a side. The server checks the file
// itself (logo-png.ts) and keeps it beside the league, in place of the one before. The
// owner and admins (`league.settings`) set it, as they set the league's name.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { checkLogoPng, type LogoPngRefusal } from '../logo-png.ts';
import type { LogosTx } from '../logos.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type SetLeagueLogoError = { readonly code: LogoPngRefusal };

export const setLeagueLogo = defineCommand({
  name: 'leagues.set_logo',
  permission: 'league.settings',
  input: z.object({ png: z.instanceof(Uint8Array) }),
  allowed: (context, _input, tx: LeaguesTx & LogosTx) => mayEditLeague(context, tx),
  run: async ({ context, input, tx }): Promise<Result<{ logoId: string }, SetLeagueLogoError>> => {
    const checked = checkLogoPng(input.png);
    if (!checked.ok) return fail({ code: checked.code });
    const logoId = await tx.logos.put({
      teamId: null,
      png: input.png,
      width: checked.width,
      height: checked.height,
    });
    await recordActivity(tx, context, {
      action: 'leagues.set_logo',
      target: { type: 'league', id: context.leagueId },
    });
    return ok({ logoId });
  },
});
