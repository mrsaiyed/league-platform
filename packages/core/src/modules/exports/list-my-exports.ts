// The settings Export page's list (step 2.132, T-557: the page is the notice): the exports
// the signed-in account asked for in this league, newest first, each in its state. Only the
// asker's own: another admin's export is theirs to collect (T-86), so it is not shown. A
// ready export whose 24 hours have ended is shown expired at once, before the next build
// marks it so (T-558). It changes nothing, but runs in the same shape as a command, with
// the same permission check as asking (`league.export`, read fresh, T-75).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../command/index.ts';
import { mayExport } from './policy.ts';
import type { ExportCommandsTx } from './ports.ts';

export type MyExport =
  | { readonly id: string; readonly state: 'preparing'; readonly askedAt: Date }
  | {
      readonly id: string;
      readonly state: 'ready';
      readonly askedAt: Date;
      readonly expiresAt: Date;
    }
  | { readonly id: string; readonly state: 'failed' | 'expired'; readonly askedAt: Date };

export const listMyExports = defineCommand({
  name: 'exports.list_mine',
  permission: 'league.export',
  input: z.object({}),
  allowed: (context, _input, tx: ExportCommandsTx) => mayExport(context, tx),
  run: async ({ context, tx }): Promise<Result<readonly MyExport[], never>> => {
    const now = tx.clock.now();
    const mine = (await tx.exports.list()).filter((row) => row.accountId === context.accountId);
    return ok(
      mine.map((row): MyExport => {
        const askedAt = row.createdAt;
        if (row.status === 'ready' && row.expiresAt !== null && row.expiresAt.getTime() > now) {
          return { id: row.id, state: 'ready', askedAt, expiresAt: row.expiresAt };
        }
        if (row.status === 'ready') return { id: row.id, state: 'expired', askedAt };
        return { id: row.id, state: row.status, askedAt };
      }),
    );
  },
});
