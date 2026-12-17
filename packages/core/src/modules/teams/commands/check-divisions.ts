// A season's divisions checked for long trips (step 2.357; P7 §2.1, S-405, S-408, S-413,
// T-1098, T-1133): for Season → Divisions and its dot picture. It changes nothing, but runs
// in the same shape as a command (record 014), and only for those who may manage the
// season's divisions (`divisions.manage` at its program, as leagues.list_divisions): the
// points and miles are staff only (S-405, T-1094). The long-trip figure is the league's
// own setting (T-1100, step 2.356). It still answers in an archived season or league.
import { z } from 'zod';
import { hasPermission } from '../../access/index.ts';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { lookupSetting, travelLongTripMiles } from '../../leagues/index.ts';
import { checkDivisions as checkAll, type DivisionsCheck } from '../division-check.ts';
import { seasonScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import type { PlacesTx } from '../team-place.ts';

export const checkDivisions = defineCommand({
  name: 'teams.check_divisions',
  permission: 'divisions.manage',
  input: z.object({ seasonId: z.uuid() }),
  allowed: async (context, input, tx: TeamsTx & PlacesTx) =>
    hasPermission(context, tx, 'divisions.manage', await seasonScope(tx, input.seasonId)),
  run: async ({ input, tx }): Promise<Result<DivisionsCheck, never>> => {
    const figure = lookupSetting(
      travelLongTripMiles,
      await tx.teams.leagueSettingRows(travelLongTripMiles.key),
    ).value;
    const rows = await tx.teamPlaces.list({ seasonId: input.seasonId });
    return ok(checkAll(rows, tx.travel, figure));
  },
});
