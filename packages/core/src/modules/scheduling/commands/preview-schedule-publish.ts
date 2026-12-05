// What publishing the season's draft would change, and how many teams and people it
// reaches, before the admin confirms (P7 §4.4, A-7). It changes nothing, but runs in the
// same shape as a command (record 014). It uses the same plan as publishing, so the two
// agree; `blockers` is everything that would make publishing refuse right now.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayPreviewPublish } from '../policy.ts';
import { planPublication, type PublishBlocker } from '../publish-plan.ts';
import type { SchedulingTx } from '../ports.ts';
import type { Clash } from '../rules/schedule-types.ts';
import { publishGameChanges, type PublishGameChange } from '../rules/publish-game-changes.ts';
import { publishChangeCount, type PublishSummary } from '../rules/summarize-publish.ts';

export type SchedulePublishPreview = {
  /** What the draft names as its basis: the admin passes these back to publish. */
  readonly draftId: string;
  readonly version: number;
  readonly basedOnRevision: number | null;
  readonly summary: PublishSummary;
  /** Each game added, moved or removed, with its old and new place, for the summary to name (step 2.53). */
  readonly games: readonly PublishGameChange[];
  /** How many things publishing would change: the grid's draft line says the same (step 2.185). */
  readonly toPublish: number;
  readonly teamCount: number;
  readonly peopleCount: number;
  readonly clashes: readonly Clash[];
  readonly blockers: readonly PublishBlocker[];
  /** The games whose postponement or calling off publishing keeps, leaving out the draft's move of them (step 2.326). */
  readonly keptGames: readonly string[];
  readonly canPublish: boolean;
};

export type PreviewSchedulePublishError = {
  readonly code: 'season-not-found' | 'draft-not-found' | 'draft-unreadable';
};

export const previewSchedulePublish = defineCommand({
  name: 'scheduling.preview_schedule_publish',
  permission: 'schedule.publish',
  input: z.object({ seasonId: z.uuid() }),
  allowed: (context, input, tx: SchedulingTx) => mayPreviewPublish(context, tx, input.seasonId),
  run: async ({
    input,
    tx,
  }): Promise<Result<SchedulePublishPreview, PreviewSchedulePublishError>> => {
    if ((await tx.scheduling.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const plan = await planPublication(tx, input.seasonId);
    if (plan === 'no-draft') return fail({ code: 'draft-not-found' });
    if ('unreadable' in plan) return fail({ code: 'draft-unreadable' });
    return ok({
      draftId: plan.draft.id,
      version: plan.draft.version,
      basedOnRevision: plan.draft.basedOnRevision,
      summary: plan.summary,
      games: publishGameChanges(plan.published, plan.result, plan.summary),
      toPublish: publishChangeCount(plan.summary),
      teamCount: plan.summary.teamsAffected.length,
      peopleCount: plan.peopleAffected,
      clashes: plan.clashes,
      blockers: plan.blockers,
      keptGames: plan.keptGames,
      canPublish: plan.blockers.length === 0,
    });
  },
});
