// What every schedule draft edit shares (P7 §4.3, A-8, A-9): the checks that the edit
// is based on what the admin saw, the one change applied with the clash rules of step
// 2.9, and the draft saved with its version. The commands in ./commands each build one
// change and hand it here.
import { z } from 'zod';
import { recordActivity } from '../access/index.ts';
import { fail, ok, type CommandContext, type Result } from '../../command/index.ts';
import {
  emptyDraft,
  maxDraftBytes,
  parseDraftDocument,
  type DraftDocument,
} from './draft-document.ts';
import type { SchedulingTx } from './ports.ts';
import { applyDraft } from './rules/apply-draft.ts';
import { applyDraftChange } from './rules/apply-change.ts';
import { findClashes } from './rules/find-clashes.ts';
import type {
  ChangeError,
  Clash,
  DraftChange,
  ScheduleSlot,
  ScheduleState,
} from './rules/schedule-types.ts';

/**
 * What an edit says it was based on: the season, the schedule revision the admin was
 * looking at (null if none was published yet) and the draft's version (null if there was
 * no draft yet) with its id. All must still be current, or the edit is refused.
 */
export const draftBasis = {
  seasonId: z.uuid(),
  basedOnRevision: z.number().int().positive().nullable(),
  version: z.number().int().positive().nullable(),
  /** Which draft the version belongs to (null if there was none): a new draft after a discard is another. */
  draftId: z.uuid().nullable(),
};

export type DraftEditError =
  | {
      readonly code:
        | 'season-not-found'
        /** The draft was saved by someone else since the admin read it, or was discarded. */
        | 'changed-since-read'
        /** A schedule revision was published since: the draft must be read again or discarded. */
        | 'revision-out-of-date'
        | 'draft-unreadable'
        | 'draft-too-large'
        | 'unknown-team'
        | 'unknown-venue'
        | 'unknown-court'
        /**
         * A game the draft does not hold is in the round: one with no date yet (steps
         * 2.160 and 2.181). A game in the bin, or one the draft removes, does not hold it.
         */
        | 'round-in-use';
    }
  /** A team of the new game has left the league (S-87): no new game is made for it. */
  | { readonly code: 'team-left'; readonly teamIds: readonly string[] }
  | { readonly code: 'change-refused'; readonly reason: ChangeError };

export type DraftEditValue = {
  /** The draft's id and version after this edit: what the next edit names. */
  readonly draftId: string;
  readonly version: number;
  readonly basedOnRevision: number | null;
  /** The clashes the edit causes, among the games it touched. */
  readonly clashes: readonly Clash[];
};

/** Venue and court of a slot must be there: a venue not in the bin, and one of its courts by name. */
export async function checkSlotPlace(
  tx: SchedulingTx,
  slot: Pick<ScheduleSlot, 'venueId' | 'court'>,
): Promise<DraftEditError | undefined> {
  if (slot.venueId === null) {
    return slot.court === null ? undefined : { code: 'unknown-court' };
  }
  const venue = await tx.scheduling.findVenue(slot.venueId);
  if (venue === undefined || venue.binned) return { code: 'unknown-venue' };
  if (slot.court === null) return undefined;
  const courts = await tx.scheduling.listCourts(venue.id);
  return courts.some((c) => c.name === slot.court) ? undefined : { code: 'unknown-court' };
}

/** One change or more, saved as one edit. */
type DraftChanges = readonly [DraftChange, ...DraftChange[]];

const isChangeList = (change: DraftChange | DraftChanges): change is DraftChanges =>
  Array.isArray(change);

/**
 * `CheckError`: what a command's own `check` may refuse with besides (step 2.237 fix 1: a
 * move naming its game); named at the call, never inferred.
 */
export async function editDraft<CheckError extends { readonly code: string } = never>(args: {
  context: CommandContext;
  tx: SchedulingTx;
  action: string;
  input: {
    seasonId: string;
    basedOnRevision: number | null;
    version: number | null;
    draftId: string | null;
  };
  /**
   * The change, or how to make it from the published schedule (a take-back copies it), or
   * several changes saved as one edit (step 2.237: many games put in rounds at once). All
   * of them fit, or none is saved.
   */
  change: DraftChange | DraftChanges | ((published: ScheduleState) => DraftChange | DraftEditError);
  /**
   * Further checks on what the change names, run once the basis is known to be current,
   * on the schedule as the draft so far leaves it (and as it is published).
   */
  check?: (
    sofar: ScheduleState,
    published: ScheduleState,
  ) => Promise<DraftEditError | NoInfer<CheckError> | undefined>;
}): Promise<Result<DraftEditValue, DraftEditError | CheckError>> {
  const { context, tx, input } = args;
  const store = tx.scheduling;
  if ((await store.findSeason(input.seasonId)) === undefined) {
    return fail({ code: 'season-not-found' });
  }
  const latest = await store.latestRevision(input.seasonId);
  if (input.basedOnRevision !== latest) return fail({ code: 'revision-out-of-date' });

  const draft = await store.findDraft(input.seasonId);
  let document: DraftDocument = emptyDraft;
  if (draft === undefined) {
    if (input.version !== null || input.draftId !== null) {
      return fail({ code: 'changed-since-read' });
    }
  } else {
    if (input.draftId !== draft.id || input.version !== draft.version) {
      return fail({ code: 'changed-since-read' });
    }
    if (draft.basedOnRevision !== latest) return fail({ code: 'revision-out-of-date' });
    const parsed = parseDraftDocument(draft.changes);
    if (parsed === undefined) return fail({ code: 'draft-unreadable' });
    document = parsed;
  }

  // The draft so far is replayed on the published schedule; the new change must fit on it.
  const published = await store.loadSchedule(input.seasonId);
  const sofar = applyDraft(published, document.changes, []).state;
  const refused = await args.check?.(sofar, published);
  if (refused !== undefined) return fail(refused);

  let changes: DraftChanges;
  if (typeof args.change === 'function') {
    const made = args.change(published);
    if ('code' in made) return fail(made);
    changes = [made];
  } else {
    changes = isChangeList(args.change) ? args.change : [args.change];
  }
  changes = withSeen(sofar, changes);
  const [first] = changes;
  let clashes: readonly Clash[];
  if (changes.length === 1) {
    const applied = applyDraftChange(sofar, first, []);
    if (!applied.ok) return fail({ code: 'change-refused', reason: applied.error });
    clashes = applied.clashes;
  } else {
    // Many changes: each must fit on the ones before it; the clashes are found once, among
    // the games they touched.
    let state = sofar;
    const touched = new Set<string>();
    for (const change of changes) {
      const applied = applyDraftChange(state, change, [], false);
      if (!applied.ok) return fail({ code: 'change-refused', reason: applied.error });
      state = applied.state;
      if ('gameId' in change) touched.add(change.gameId);
    }
    clashes = findClashes(state.games, [], touched);
  }

  // The generator's request and its report stay with the draft (T-847). A request still
  // waiting is kept but marked: its job then answers that the draft changed meanwhile.
  const generation =
    document.generation?.status === 'waiting'
      ? { ...document.generation, draftChanged: true as const }
      : document.generation;
  const next: DraftDocument = {
    ...document,
    changes: [...document.changes, ...changes],
    ...(generation === undefined ? {} : { generation }),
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

  await recordActivity(tx, context, {
    action: args.action,
    target: { type: 'season', id: input.seasonId },
    details:
      changes.length === 1 ? { change: first.kind } : { change: first.kind, count: changes.length },
  });
  return ok({ draftId, version, basedOnRevision: latest, clashes });
}

/**
 * Each move and swap keeps the status its games have as it is made (step 2.326), so a game
 * postponed or called off afterwards is not moved by it when the draft is published.
 */
function withSeen(state: ScheduleState, changes: DraftChanges): DraftChanges {
  const statusOf = (id: string) => state.games.find((g) => g.id === id)?.status;
  const [head, ...rest] = changes.map((change): DraftChange => {
    if (change.kind === 'move-game') {
      const seen = statusOf(change.gameId);
      return seen === undefined ? change : { ...change, seen };
    }
    if (change.kind === 'swap-games') {
      const seen = statusOf(change.gameId);
      const otherSeen = statusOf(change.otherGameId);
      return {
        ...change,
        ...(seen === undefined ? {} : { seen }),
        ...(otherSeen === undefined ? {} : { otherSeen }),
      };
    }
    return change;
  });
  return head === undefined ? changes : [head, ...rest];
}
