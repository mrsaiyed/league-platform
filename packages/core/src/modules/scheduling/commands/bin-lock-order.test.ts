// T-780 (step 2.230): a court goes to the bin only after its row is held; a publication
// holds the teams and courts its games are given, then plans again, so every read of its
// plan (where the bin is checked) is made again after the hold.
import { describe, expect, it } from 'vitest';
import { aroundTheLock } from '../../../command/testing/around-the-lock.test-helper.ts';
import { recordingTransaction, testDeps } from '../../../command/testing/memory-transaction.ts';
import {
  court,
  courtUuid,
  draftUuid,
  gameUuid,
  memoryScheduling,
  ownerId,
  seasonId,
  teamUuid,
  venue,
  venueUuid,
  type MemoryScheduling,
} from '../memory-scheduling.test-helper.ts';
import { publishSchedule } from './publish-schedule.ts';
import { removeCourt } from './remove-court.ts';

function recorded(state: Partial<MemoryScheduling>) {
  const { deps, as } = memoryScheduling(state);
  const calls: string[] = [];
  return { deps: testDeps(recordingTransaction(deps.transaction, calls)), as, calls };
}

describe('the schedule saves take their T-780 lock before they read (T-780)', () => {
  it('a court to the bin: the court is held before it and its games are read', async () => {
    const { deps, as, calls } = recorded({ venues: [venue(1)], courts: [court(1, 1)] });
    expect(await removeCourt(as(ownerId), { courtId: courtUuid(1) }, deps)).toMatchObject({
      ok: true,
    });
    const { before, after } = aroundTheLock(calls, 'scheduling.lockCourtToBin');
    expect(before).not.toContain('scheduling.placeGames');
    expect(after).toEqual(
      expect.arrayContaining(['scheduling.findCourt', 'scheduling.placeGames']),
    );
  });

  it('a publication: every read of the plan is made again after the hold', async () => {
    const added = {
      id: gameUuid(1),
      roundId: null,
      date: '2026-10-04',
      time: '18:00',
      venueId: venueUuid(1),
      court: 'Court 1',
      homeTeamId: teamUuid(1),
      awayTeamId: teamUuid(2),
      status: 'scheduled' as const,
      recording: 'final-score' as const,
    };
    const { deps, as, calls } = recorded({
      venues: [venue(1)],
      courts: [court(1, 1)],
      teamIds: [1, 2].map(teamUuid),
      latestRevision: 1,
      draft: {
        id: draftUuid(1),
        seasonId,
        changes: { version: 1, changes: [{ kind: 'add-game', game: added }] },
        basedOnRevision: 1,
        version: 3,
      },
    });
    const input = { seasonId, basedOnRevision: 1, draftId: draftUuid(1), version: 3 };
    expect(await publishSchedule(as(ownerId), input, deps)).toMatchObject({ ok: true });
    const { before, after } = aroundTheLock(calls, 'scheduling.lockPlacesShared');
    const planned = before.slice(before.lastIndexOf('scheduling.latestRevision') + 1);
    expect(planned.length).toBeGreaterThan(0);
    for (const read of planned) expect(after, read).toContain(read);
  });
});
