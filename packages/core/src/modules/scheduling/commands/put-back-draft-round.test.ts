import { describe, expect, it } from 'vitest';
import type { DraftDocument } from '../draft-document.ts';
import {
  draftUuid,
  gameUuid,
  memoryScheduling,
  ownerId,
  roundUuid,
  schedulerGrant,
  seasonId,
  teamUuid,
  venue,
  venueUuid,
  type MemoryScheduling,
} from '../memory-scheduling.test-helper.ts';
import type { DraftChange, ScheduleGame } from '../rules/schedule-types.ts';
import { getScheduleDraft } from './get-schedule-draft.ts';
import { previewSchedulePublish } from './preview-schedule-publish.ts';
import { putBackDraftRound } from './put-back-draft-round.ts';
import { removeDraftRound } from './remove-draft-round.ts';

const game = (n: number, over: Partial<ScheduleGame> = {}): ScheduleGame => ({
  id: gameUuid(n),
  roundId: roundUuid(1),
  date: '2026-10-04',
  time: '18:00',
  venueId: venueUuid(1),
  court: null,
  homeTeamId: teamUuid(1),
  awayTeamId: teamUuid(2),
  status: 'scheduled',
  recording: 'final-score',
  ...over,
});

/** Published: Week 1 with one game, Week 2 and Week 3 with none. Revision 1. */
const world = (changes: DraftChange[] = [], state: Partial<MemoryScheduling> = {}) =>
  memoryScheduling({
    venues: [venue(1)],
    teamIds: [teamUuid(1), teamUuid(2)],
    grants: [schedulerGrant],
    latestRevision: 1,
    schedule: {
      rounds: [
        { id: roundUuid(1), number: 1, label: 'Week 1', date: '2026-10-04' },
        { id: roundUuid(2), number: 2, label: 'Week 2', date: '2026-10-11' },
        { id: roundUuid(3), number: 3, label: 'Week 3', date: '2026-10-18' },
      ],
      games: [game(1)],
    },
    draft: {
      id: draftUuid(1),
      seasonId,
      changes: { version: 1, changes } satisfies DraftDocument,
      basedOnRevision: 1,
      version: 1,
    },
    ...state,
  });

const basis = { seasonId, basedOnRevision: 1, version: 1, draftId: draftUuid(1) };

describe('putting a removed round back in the schedule draft (step 2.183)', () => {
  it('brings back the round with its own number, name and date, so the draft would publish no change to rounds', async () => {
    const { db, deps, as } = world();
    const removed = await removeDraftRound(as(ownerId), { ...basis, roundId: roundUuid(2) }, deps);
    expect(removed.ok).toBe(true);
    const back = await putBackDraftRound(
      as(ownerId),
      { ...basis, version: 2, roundId: roundUuid(2) },
      deps,
    );
    expect(back).toMatchObject({ ok: true, value: { version: 3 } });
    const read = await getScheduleDraft(as(ownerId), { seasonId }, deps);
    if (!read.ok) throw new Error('the draft could not be read');
    expect(read.value.result.rounds.find((r) => r.id === roundUuid(2))).toEqual({
      id: roundUuid(2),
      number: 2,
      label: 'Week 2',
      date: '2026-10-11',
    });
    expect(read.value.result.removedRounds ?? []).toEqual([]);
    const preview = await previewSchedulePublish(as(ownerId), { seasonId }, deps);
    expect(preview).toMatchObject({
      ok: true,
      value: { summary: { roundsRemoved: [], roundsAdded: [] } },
    });
    expect(db.state.activity.map((a) => a.action)).toEqual([
      'scheduling.remove_draft_round',
      'scheduling.put_back_draft_round',
    ]);
  });

  it('refuses a round the draft does not remove, and saves nothing', async () => {
    const { db, deps, as } = world();
    const result = await putBackDraftRound(as(ownerId), { ...basis, roundId: roundUuid(2) }, deps);
    expect(result).toEqual({
      ok: false,
      error: { code: 'change-refused', reason: { code: 'round-exists', roundId: roundUuid(2) } },
    });
    expect(db.state.draft?.version).toBe(1);
  });

  it('refuses a round the season never had', async () => {
    const { db, deps, as } = world();
    const result = await putBackDraftRound(as(ownerId), { ...basis, roundId: roundUuid(9) }, deps);
    expect(result).toEqual({
      ok: false,
      error: { code: 'change-refused', reason: { code: 'unknown-round', roundId: roundUuid(9) } },
    });
    expect(db.state.draft?.version).toBe(1);
  });

  // Brief rule 17 (step 2.183 fix 1): an archived season is read-only (O-12).
  it('puts nothing back in an archived season', async () => {
    const { db, deps, as } = world([{ kind: 'remove-round', roundId: roundUuid(2) }]);
    db.state.seasons = db.state.seasons.map((x) => ({ ...x, status: 'completed' }));
    expect(await putBackDraftRound(as(ownerId), { ...basis, roundId: roundUuid(2) }, deps)).toEqual(
      { ok: false, error: { code: 'season-archived' } },
    );
    expect(db.state.draft?.version).toBe(1);
    expect(db.state.draft?.changes).toEqual({
      version: 1,
      changes: [{ kind: 'remove-round', roundId: roundUuid(2) }],
    });
  });
});
