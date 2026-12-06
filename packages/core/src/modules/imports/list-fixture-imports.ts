// The season's past fixtures imports (P7 §4 "Also", O-4, step 2.166): each one applied, with
// how many games it added and whether its undo can still work, or why it no longer can, so
// the admin can leave the import page, come back and undo an import while the draft is as
// it left it.
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../command/index.ts';
import { fixtureUndoState, type FixtureUndoState } from './fixture-undo-state.ts';
import { parseCreatedFixtures } from './import-documents.ts';
import { maySeeImport } from './policy.ts';
import type { ImportsTx } from './ports.ts';

export type PastFixtureImport = {
  readonly id: string;
  readonly fileName: string | null;
  readonly appliedAt: string | null;
  readonly undoneAt: string | null;
  /** The version the undo is sent with. */
  readonly version: number;
  /** How many games it added to the draft (0 when its record cannot be read). */
  readonly gamesAdded: number;
  /**
   * How many of the final scores it carried are not recorded yet (step 2.336): their games
   * not published, or refused (0 when its record cannot be read). An undone import's are 0.
   */
  readonly scoresWaiting: number;
  /**
   * `possible`, or why the undo cannot work: undone already, the draft it went into was
   * published or thrown away (`draft-gone`), changed since (`draft-edited`), or its record
   * cannot be read (`record-unreadable`).
   */
  readonly undo: FixtureUndoState | 'undone' | 'record-unreadable';
};

export const listFixtureImports = defineCommand({
  name: 'imports.list_fixture_imports',
  permission: 'schedule.import',
  input: z.object({ seasonId: z.uuid() }),
  allowed: (context, input, tx: ImportsTx) => maySeeImport(context, tx, input.seasonId),
  run: async ({ input, tx }): Promise<Result<readonly PastFixtureImport[], never>> => {
    const past = await tx.imports.listPastFixtureImports(input.seasonId);
    const draft = past.some((p) => p.status === 'applied')
      ? await tx.scheduling.findDraft(input.seasonId)
      : undefined;
    return ok(
      past.map((p) => {
        const created = parseCreatedFixtures(p.created);
        return {
          id: p.id,
          fileName: p.fileName,
          appliedAt: p.appliedAt,
          undoneAt: p.undoneAt,
          version: p.version,
          gamesAdded: created?.gameIds.length ?? 0,
          scoresWaiting:
            p.status === 'undone' ? 0 : (created?.scores.filter((x) => !x.recorded).length ?? 0),
          undo:
            p.status === 'undone'
              ? 'undone'
              : created === undefined
                ? 'record-unreadable'
                : fixtureUndoState(draft, created),
        };
      }),
    );
  },
});
