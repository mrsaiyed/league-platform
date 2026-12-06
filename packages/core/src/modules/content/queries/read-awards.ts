// What League settings → Awards draws (step 2.282): the awards the league gives, to rename,
// and the old site's names that matched nobody, kept as notes. A kept note may be a child's
// name, so this read, which needs `content.edit`, is the one place it is shown (T-921), and
// its words go only to one who may also read people (`people.read`, step 2.329, S-363): any
// other editor is told a name is kept there, without it, and may still remove it.
import { z } from 'zod';
import { hasPermission, leagueScope } from '../../access/index.ts';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { AwardTypeRecord, ContentTx, KeptAwardNote } from '../ports.ts';

/** A kept note as this reader is given it: its words, or only that one is kept (S-363). */
export type ShownKeptNote =
  | KeptAwardNote
  | (Omit<KeptAwardNote, 'note'> & { readonly withheld: true });

export type AwardsView = {
  readonly types: readonly AwardTypeRecord[];
  readonly notes: readonly ShownKeptNote[];
  /** Whether the reader may rename and clear now (`content.edit`, the league not read-only). */
  readonly mayEdit: boolean;
  /** Whether the reader may read people, and so a kept note's words (S-363). */
  readonly seesPeople: boolean;
};

/** The note without its words: that a name is kept there, and where (S-363). */
export function withheldNote({ note: _words, ...rest }: KeptAwardNote): ShownKeptNote {
  return { ...rest, withheld: true };
}

export const readAwards = defineCommand({
  name: 'content.read_awards',
  permission: 'content.edit',
  input: z.object({}),
  // A read: it works in an archived or suspended league too (U-9), for whoever may edit.
  allowed: (context, _input, tx: ContentTx) =>
    hasPermission(context, tx, 'content.edit', leagueScope),
  run: async ({ context, tx }): Promise<Result<AwardsView, never>> => {
    const seesPeople = await hasPermission(context, tx, 'people.read', leagueScope);
    const notes = await tx.content.listKeptNotes();
    return ok({
      types: await tx.content.listAwardTypes(),
      notes: seesPeople ? notes : notes.map(withheldNote),
      mayEdit: await mayEditContent(context, tx),
      seesPeople,
    });
  },
});
