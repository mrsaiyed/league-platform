// Keeps a team's one small logo (step 2.274, S-241): the PNG the team form redrew in the
// browser at most 256 pixels a side. The server checks the file itself (logo-png.ts) and
// keeps it beside the team, in place of the one before; the team's page, emblem and cards
// show it from the league's own address. The same people who change the team set it.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { checkLogoPng, type LogoPngRefusal, type LogosTx } from '../../leagues/index.ts';
import { mayChangeTeams, teamScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { teamInArchivedSeason } from '../archived-season.ts';

export type SetTeamLogoError = { readonly code: 'team-not-found' | LogoPngRefusal };

export const setTeamLogo = defineCommand({
  name: 'teams.set_logo',
  permission: 'teams.manage',
  refusedInArchivedSeason: teamInArchivedSeason,
  input: z.object({ teamId: z.uuid(), png: z.instanceof(Uint8Array) }),
  allowed: async (context, input, tx: TeamsTx & LogosTx) =>
    mayChangeTeams(context, tx, await teamScope(tx, input.teamId)),
  run: async ({ context, input, tx }): Promise<Result<{ logoId: string }, SetTeamLogoError>> => {
    const team = await tx.teams.find(input.teamId);
    if (team === undefined || team.binned) return fail({ code: 'team-not-found' });
    const checked = checkLogoPng(input.png);
    if (!checked.ok) return fail({ code: checked.code });
    const logoId = await tx.logos.put({
      teamId: team.id,
      png: input.png,
      width: checked.width,
      height: checked.height,
    });
    await recordActivity(tx, context, {
      action: 'teams.set_logo',
      target: { type: 'team', id: team.id },
    });
    return ok({ logoId });
  },
});
