// The review list (P7 §5.2; S-6, step 2.71): the season's players added at a scorer's
// table who still wait for an admin, each with their team, number and the game they were
// added at. It changes nothing, but runs in the same shape as a command (record 014).
// Whoever manages the season's rosters may read it; a person's private fields are never
// part of it (R-16).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayReadRosters, seasonScope } from '../policy.ts';
import type { TableReviewLine, TeamsTx } from '../ports.ts';

export const listTablePlayers = defineCommand({
  name: 'teams.list_table_players',
  permission: 'rosters.manage',
  input: z.object({ seasonId: z.uuid() }),
  allowed: async (context, input, tx: TeamsTx) =>
    mayReadRosters(context, tx, await seasonScope(tx, input.seasonId)),
  run: async ({ input, tx }): Promise<Result<readonly TableReviewLine[], never>> =>
    ok(await tx.teams.listTablePlayers(input.seasonId)),
});
