// Starts generating the season's schedule (P7 §4.1, §4.2; step 2.74). The admin's inputs are
// checked against the season (its teams, venues and courts, and the draft's games for the locked
// ones), kept in the schedule draft as its waiting request, and the `schedule.generate` job is
// recorded in the same transaction (T-130). The job holds the season's and the request's ids
// only. The request's id is the caller's, so a retried request finds the one it started and
// queues nothing more (T-137). A new request replaces a waiting one: the older job then finds
// its request gone and does nothing. Generating again is the same command with another
// arrangement; the manual way of adding rounds and games stays beside it (S-225).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { seasonArchivedForSchedule } from '../archived-season.ts';
import {
  emptyDraft,
  maxDraftBytes,
  parseDraftDocument,
  type DraftDocument,
} from '../draft-document.ts';
import { checkSlotPlace, draftBasis } from '../draft-edit.ts';
import { generationRequest, type GenerationInputs } from '../generation-document.ts';
import { mayEditSchedule } from '../policy.ts';
import type { SchedulingTx } from '../ports.ts';
import { applyDraft } from '../rules/apply-draft.ts';
import { scheduleGenerateJob } from '../run-schedule-generation.ts';

export type StartScheduleGenerationError =
  | {
      readonly code:
        | 'season-not-found'
        | 'no-account'
        | 'changed-since-read'
        | 'revision-out-of-date'
        | 'draft-unreadable'
        | 'draft-too-large'
        | 'unknown-team'
        | 'team-left'
        | 'unknown-venue'
        | 'unknown-court'
        | 'unknown-locked-game'
        /** Fewer than two teams in the season: teams come first (step 2.63 fix A, S-264). */
        | 'too-few-teams';
    }
  /** A start time that is not a 24-hour `HH:MM`, named, before any job starts (S-264). */
  | { readonly code: 'invalid-time'; readonly value: string };

/** A start time as the generator takes it: 24-hour, two digits each (as `placeSchedule`). */
const startTimeShape = /^([01]\d|2[0-3]):[0-5]\d$/;

export type StartScheduleGenerationValue = {
  readonly draftId: string;
  readonly version: number;
  readonly basedOnRevision: number | null;
  readonly generationId: string;
};

export const startScheduleGeneration = defineCommand({
  name: 'scheduling.start_schedule_generation',
  permission: 'schedule.edit',
  refusedInArchivedSeason: seasonArchivedForSchedule,
  input: z.object({ ...draftBasis, generationId: z.uuid(), inputs: generationRequest }),
  allowed: (context, input, tx: SchedulingTx) => mayEditSchedule(context, tx, input.seasonId),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<StartScheduleGenerationValue, StartScheduleGenerationError>> => {
    if (context.accountId === null) return fail({ code: 'no-account' });
    const store = tx.scheduling;
    if ((await store.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const latest = await store.latestRevision(input.seasonId);
    const draft = await store.findDraft(input.seasonId);
    let document: DraftDocument = emptyDraft;
    if (draft !== undefined) {
      const parsed = parseDraftDocument(draft.changes);
      if (parsed === undefined) return fail({ code: 'draft-unreadable' });
      // The same request again (a retry): it is already started.
      if (parsed.generation?.id === input.generationId && draft.basedOnRevision === latest) {
        return ok({
          draftId: draft.id,
          version: draft.version,
          basedOnRevision: latest,
          generationId: input.generationId,
        });
      }
      document = parsed;
    }
    if (input.basedOnRevision !== latest) return fail({ code: 'revision-out-of-date' });
    if (draft === undefined) {
      if (input.version !== null || input.draftId !== null) {
        return fail({ code: 'changed-since-read' });
      }
    } else {
      if (input.draftId !== draft.id || input.version !== draft.version) {
        return fail({ code: 'changed-since-read' });
      }
      if (draft.basedOnRevision !== latest) return fail({ code: 'revision-out-of-date' });
    }

    const { teamIds: asked, ...rest } = input.inputs;
    const teamIds = [...new Set(asked)];
    // Checked here, before any job is queued, so the admin is told at once (S-264).
    const wrongTime = rest.times.find((time) => !startTimeShape.test(time));
    if (wrongTime !== undefined) return fail({ code: 'invalid-time', value: wrongTime });
    // Each team's division is the store's, never the request's (step 2.74 part 2).
    const rows = await store.teamDivisionsOfSeason(input.seasonId, teamIds);
    const divisionOf = new Map(rows.map((row) => [row.id, row.divisionId]));
    if (teamIds.some((id) => !divisionOf.has(id))) return fail({ code: 'unknown-team' });
    const { travel, ...plain } = rest;
    const askedIds = new Set(teamIds);
    const inputs: GenerationInputs = {
      ...plain,
      teams: asked.map((id) => ({ id, divisionId: divisionOf.get(id) ?? null })),
      // Only the teams generated for keep their places (T-1146).
      ...(travel === undefined
        ? {}
        : { travel: { ...travel, teams: travel.teams.filter((p) => askedIds.has(p.teamId)) } }),
    };
    if ((await store.leftTeamsOfSeason(input.seasonId, teamIds)).length > 0) {
      return fail({ code: 'team-left' });
    }
    if (teamIds.length < 2) return fail({ code: 'too-few-teams' });
    for (const court of inputs.courts) {
      const refused = await checkSlotPlace(tx, court);
      if (refused !== undefined)
        return fail({ code: refused.code === 'unknown-venue' ? 'unknown-venue' : 'unknown-court' });
    }
    if (inputs.lockedGameIds.length > 0) {
      const published = await store.loadSchedule(input.seasonId);
      const sofar = applyDraft(published, document.changes, []).state;
      const held = new Set(sofar.games.map((g) => g.id));
      if (inputs.lockedGameIds.some((id) => !held.has(id))) {
        return fail({ code: 'unknown-locked-game' });
      }
    }

    const next: DraftDocument = {
      ...document,
      generation: {
        id: input.generationId,
        status: 'waiting',
        requestedBy: context.accountId,
        inputs,
      },
    };
    if (new TextEncoder().encode(JSON.stringify(next)).length > maxDraftBytes) {
      return fail({ code: 'draft-too-large' });
    }
    let draftId: string;
    let version: number;
    if (draft === undefined) {
      const inserted = await store.insertDraft(input.seasonId, next, latest);
      if (inserted === 'no-season') return fail({ code: 'season-not-found' });
      if (inserted === 'exists') return fail({ code: 'changed-since-read' });
      ({ id: draftId, version } = inserted);
    } else {
      const saved = await store.updateDraft(input.seasonId, draft.id, next, draft.version);
      if (saved === undefined) return fail({ code: 'changed-since-read' });
      draftId = draft.id;
      version = saved;
    }
    await tx.jobs.enqueue({
      type: scheduleGenerateJob,
      leagueId: context.leagueId,
      ids: { seasonId: input.seasonId, generationId: input.generationId },
      dedupeKey: input.generationId,
    });
    await recordActivity(tx, context, {
      action: 'scheduling.start_schedule_generation',
      target: { type: 'season', id: input.seasonId },
    });
    return ok({ draftId, version, basedOnRevision: latest, generationId: input.generationId });
  },
});
