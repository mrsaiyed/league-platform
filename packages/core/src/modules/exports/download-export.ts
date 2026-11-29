// Collecting an export (step 2.132, T-86, T4 line 119): the zip, only for the account that
// asked for it, only while its 24 hours last, and only while that account may still export
// the league (`league.export`, read fresh, T-75). Anyone else, another admin of the same
// league included, is told it is not there, as is a request for an export that does not
// exist, is another league's or is not ready, so nobody learns of someone else's export.
// The requester, once the 24 hours are over, is told it has expired and asks again. Each
// collection is in the activity log (T-86): this is a command because it writes that entry.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { recordActivity } from '../access/index.ts';
import { expirePastExports } from './expire-past-exports.ts';
import { mayExport } from './policy.ts';
import type { ExportCommandsTx } from './ports.ts';

export type DownloadExportError = { readonly code: 'export-not-found' | 'export-expired' };

export const downloadExport = defineCommand({
  name: 'exports.download',
  permission: 'league.export',
  input: z.object({ exportId: z.uuid().transform((id) => id.toLowerCase()) }),
  allowed: (context, _input, tx: ExportCommandsTx) => mayExport(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ fileName: string; file: Uint8Array }, DownloadExportError>> => {
    await expirePastExports(tx, new Date(tx.clock.now()));
    const found = await tx.exports.findFile(input.exportId);
    if (found === undefined) {
      // T-561: the asker's own export whose file was emptied (its 24 hours over, or a person
      // of the league erased, T-563) is gone, not unknown; anyone else's stays not found.
      const record = await tx.exports.find(input.exportId);
      return fail({
        code:
          record?.accountId === context.accountId && record.status === 'expired'
            ? 'export-expired'
            : 'export-not-found',
      });
    }
    if (found.accountId !== context.accountId) return fail({ code: 'export-not-found' });
    if (found.expiresAt.getTime() <= tx.clock.now()) return fail({ code: 'export-expired' });
    await recordActivity(tx, context, {
      action: 'exports.download',
      target: { type: 'export', id: input.exportId },
    });
    return ok({ fileName: found.fileName, file: found.file });
  },
});
