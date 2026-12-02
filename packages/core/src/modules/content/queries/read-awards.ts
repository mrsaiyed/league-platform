// What League settings → Awards draws (step 2.282): the awards the league gives, to rename,
// and the old site's names that matched nobody, kept as notes. A kept note may be a child's
// name, so this read, which needs `content.edit`, is the one place it is shown (T-921).
import { z } from 'zod';
import { hasPermission, leagueScope } from '../../access/index.ts';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { AwardTypeRecord, ContentTx, KeptAwardNote } from '../ports.ts';

export type AwardsView = {
  readonly types: readonly AwardTypeRecord[];
  readonly notes: readonly KeptAwardNote[];
  /** Whether the reader may rename and clear now (`content.edit`, the league not read-only). */
  readonly mayEdit: boolean;
};

export const readAwards = defineCommand({
  name: 'content.read_awards',
  permission: 'content.edit',
  input: z.object({}),
  // A read: it works in an archived or suspended league too (U-9), for whoever may edit.
  allowed: (context, _input, tx: ContentTx) =>
    hasPermission(context, tx, 'content.edit', leagueScope),
  run: async ({ context, tx }): Promise<Result<AwardsView, never>> =>
    ok({
      types: await tx.content.listAwardTypes(),
      notes: await tx.content.listKeptNotes(),
      mayEdit: await mayEditContent(context, tx),
    }),
});
