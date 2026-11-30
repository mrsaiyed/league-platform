// Asking for an export (step 2.132, O-9, P3 line 110): makes the export's row, in
// `preparing`, for the account that asks, and queues `exports.build` with its id (T7 §2,
// T-131). The page gives a key of its own for the request (T-555), so one press sent twice
// makes one export and one job: the second answer is the first export. The password again
// (T-70) is the web server's check before this runs, from the session (T-559). An entry
// in the activity log says who asked (T-86).
import { expirePastExports } from './expire-past-exports.ts';
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { exportsBuildJob } from './build-export.ts';
import { mayExport } from './policy.ts';
import type { ExportCommandsTx } from './ports.ts';

export const requestExport = defineCommand({
  name: 'exports.request',
  permission: 'league.export',
  input: z.object({ requestKey: z.string().min(1).max(200) }),
  allowed: (context, _input, tx: ExportCommandsTx) => mayExport(context, tx),
  run: async ({ context, input, tx }): Promise<Result<{ exportId: string }, never>> => {
    // Allowed only to a signed-in account, so there is one.
    const accountId = context.accountId ?? '';
    await expirePastExports(tx, new Date(tx.clock.now()));
    const made = await tx.exports.insert({ accountId, requestKey: input.requestKey });
    if (!made.made) return ok({ exportId: made.id });
    await tx.jobs.enqueue({
      type: exportsBuildJob,
      leagueId: context.leagueId,
      ids: { exportId: made.id },
    });
    await recordActivity(tx, context, {
      action: 'exports.request',
      target: { type: 'export', id: made.id },
    });
    return ok({ exportId: made.id });
  },
});
