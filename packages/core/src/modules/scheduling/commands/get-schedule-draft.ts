// The season's schedule as the admin is editing it (P7 §4.3, §4.4): the published schedule
// with the draft's changes on top, the clashes left in it, the changes that no longer fit
// and what publishing would change. It changes nothing, but runs in the same shape as a
// command (record 014). `draft` is null while there is none; `latestRevision` is what a
// new edit must name as its basis.
import { z } from 'zod';
import {
  defineCommand,
  fail,
  ok,
  type CommandContext,
  type Result,
} from '../../../command/index.ts';
import { hasPermission } from '../../access/index.ts';
import { parseDraftDocument } from '../draft-document.ts';
import type { ScheduleGeneration } from '../generation-document.ts';
import { maySeeSchedule, seasonScope } from '../policy.ts';
import type { GameInRound, SchedulingTx } from '../ports.ts';
import { undatedGamesIn } from '../round-use.ts';
import { applyDraft, type ApplyDraftResult } from '../rules/apply-draft.ts';
import {
  publishChangeCount,
  summarizePublish,
  type PublishSummary,
} from '../rules/summarize-publish.ts';

export type ScheduleDraftView = {
  readonly latestRevision: number | null;
  readonly draft: {
    readonly id: string;
    readonly version: number;
    readonly basedOnRevision: number | null;
    /** A revision was published since the draft was started: it must be discarded. */
    readonly outOfDate: boolean;
    /**
     * How many edits the draft holds, as saved: not what publishing would change (a game
     * removed and put back is two edits and no change). The screen never shows it; it
     * shows `toPublish`.
     */
    readonly savedEdits: number;
  } | null;
  readonly published: ApplyDraftResult['state'];
  /** The published schedule with the draft's changes applied (the published one if no draft). */
  readonly result: ApplyDraftResult['state'];
  readonly rejected: ApplyDraftResult['rejected'];
  readonly clashes: ApplyDraftResult['clashes'];
  /** Games the draft removes, as they were just before: what "Put it back" adds again. */
  readonly removed: ApplyDraftResult['removed'];
  /**
   * Games with no date yet, by the round they are in (step 2.181): the draft does not hold
   * them, but they keep their round, so the grid shows them in it.
   */
  readonly undated: readonly GameInRound[];
  readonly summary: PublishSummary;
  /**
   * How many things publishing would change (publishChangeCount of the summary, as the
   * preview counts them): 0 with no draft, or with one that changes nothing (step 2.185).
   */
  readonly toPublish: number;
  /**
   * The draft's latest request to the schedule generator and what came of it (step 2.74):
   * null when it has none. A `waiting` one may never finish (its job lost): the screen
   * always offers to generate again. Its inputs (each team's requests among them) and who
   * asked are given only to whoever may change the schedule (`schedule.edit` at the
   * season's program, step 2.74 part 3); anyone else who may read the draft sees how it
   * went, the report and the games that found no place.
   */
  readonly generation: ScheduleGenerationView | null;
};

/** The generator's request as the draft read gives it: its inputs only to an editor. */
export type ScheduleGenerationView = Omit<ScheduleGeneration, 'requestedBy' | 'inputs'> &
  Partial<Pick<ScheduleGeneration, 'requestedBy' | 'inputs'>>;

/** The request without what only an editor is given: its inputs and who asked. */
function withoutInputs(generation: ScheduleGeneration): ScheduleGenerationView {
  const { requestedBy: _asker, inputs: _inputs, ...seen } = generation;
  // Each team's miles are staff only (S-405, T-1147): an editor's alone, as the inputs.
  if (seen.report?.travel === undefined) return seen;
  const { travel: _travel, ...report } = seen.report;
  return { ...seen, report };
}

export type GetScheduleDraftError = { readonly code: 'season-not-found' | 'draft-unreadable' };

export const getScheduleDraft = defineCommand({
  name: 'scheduling.get_schedule_draft',
  permission: 'schedule.read',
  input: z.object({ seasonId: z.uuid() }),
  allowed: (context, input, tx: SchedulingTx) => maySeeSchedule(context, tx, input.seasonId),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<ScheduleDraftView, GetScheduleDraftError>> => {
    const store = tx.scheduling;
    if ((await store.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const latestRevision = await store.latestRevision(input.seasonId);
    const draft = await store.findDraft(input.seasonId);
    const published = await store.loadSchedule(input.seasonId);
    const document = draft === undefined ? undefined : parseDraftDocument(draft.changes);
    if (draft !== undefined && document === undefined) return fail({ code: 'draft-unreadable' });
    const applied = applyDraft(published, document?.changes ?? [], []);
    const summary = summarizePublish(published, applied.state);
    return ok({
      latestRevision,
      draft:
        draft === undefined || document === undefined
          ? null
          : {
              id: draft.id,
              version: draft.version,
              basedOnRevision: draft.basedOnRevision,
              outOfDate: draft.basedOnRevision !== latestRevision,
              savedEdits: document.changes.length,
            },
      published,
      result: applied.state,
      rejected: applied.rejected,
      clashes: applied.clashes,
      removed: applied.removed,
      undated: await undatedGamesIn(
        tx,
        input.seasonId,
        applied.state.rounds.map((r) => r.id),
        published,
      ),
      summary,
      toPublish: publishChangeCount(summary),
      generation: await generationSeenBy(context, tx, input.seasonId, document?.generation),
    });
  },
});

async function generationSeenBy(
  context: CommandContext,
  tx: SchedulingTx,
  seasonId: string,
  generation: ScheduleGeneration | undefined,
): Promise<ScheduleGenerationView | null> {
  if (generation === undefined) return null;
  const mayChange = await hasPermission(
    context,
    tx,
    'schedule.edit',
    await seasonScope(tx, seasonId),
  );
  return mayChange ? generation : withoutInputs(generation);
}
