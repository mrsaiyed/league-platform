// restoreDeletedLeague's own rules (step 2.133 part 1): our staff only, and the
// database's answer passed on. The database's checks under its lock (deleted, within 30
// days, the short name exactly) are tested in packages/database
// (stores/delete-league-commands.test.ts).
import { describe, expect, it } from 'vitest';
import type { CommandDeps, Job } from '../../../command/index.ts';
import type { DeletedLeagueRestore, LeagueRemovalTx } from '../ports.ts';
import type { UnfinishedWork } from '../restore-work.ts';
import { restoreDeletedLeague } from './restore-deleted-league.ts';

const staff = 'staff-1';

const work: UnfinishedWork = {
  invitationIds: ['01900000-0000-7000-8000-0000000000e1'],
  exportIds: [],
  importIds: ['01900000-0000-7000-8000-0000000000b1', '01900000-0000-7000-8000-0000000000b2'],
  generations: [
    {
      seasonId: '01900000-0000-7000-8000-0000000000c1',
      generationId: '01900000-0000-7000-8000-0000000000f1',
    },
  ],
};

function deps(
  answer: DeletedLeagueRestore,
  asked: string[],
  queued: Job[] = [],
): CommandDeps<LeagueRemovalTx> {
  return {
    transaction: async (context, run) =>
      run({
        jobs: { enqueue: async (job) => void queued.push(job) },
        leagues: { isPlatformStaff: async () => context.accountId === staff },
        leagueRemoval: {
          removeDraftLeague: async () => {
            throw new Error('not this one');
          },
          restoreDeletedLeague: async (typedSlug) => {
            asked.push(typedSlug);
            return answer;
          },
          unfinishedWork: async () => work,
        },
      }),
    events: [],
    log: () => {},
    now: () => 0,
  };
}

const leagueId = '01900000-0000-7000-8000-0000000000d1';
const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'r' });

describe('restoreDeletedLeague', () => {
  it('is for our staff only', async () => {
    const asked: string[] = [];
    const d = deps({ restored: true, logEntryId: 'e-1' }, asked);
    for (const who of ['owner-1', null]) {
      expect(await restoreDeletedLeague(as(who), { typedSlug: 'hoops' }, d)).toMatchObject({
        ok: false,
        error: { code: 'not-allowed' },
      });
    }
    expect(asked).toEqual([]);
    expect(await restoreDeletedLeague(as(staff), { typedSlug: 'hoops' }, d)).toMatchObject({
      ok: true,
      value: { logEntryId: 'e-1' },
    });
    expect(asked).toEqual(['hoops']);
  });

  it('queues the unfinished work again, kind by kind, and says which kind has nothing to redo', async () => {
    const queued: Job[] = [];
    const d = deps({ restored: true, logEntryId: 'e-1' }, [], queued);
    const result = await restoreDeletedLeague(as(staff), { typedSlug: 'hoops' }, d);
    expect(queued).toEqual([
      { type: 'email.send', leagueId, ids: { invitationId: work.invitationIds[0] } },
      { type: 'imports.run', leagueId, ids: { importId: work.importIds[0] } },
      { type: 'imports.run', leagueId, ids: { importId: work.importIds[1] } },
      { type: 'cache.clear', leagueId, ids: {} },
      { type: 'schedule.generate', leagueId, ids: work.generations[0] },
    ]);
    expect(result).toMatchObject({
      ok: true,
      value: {
        requeued: {
          queued: [
            { type: 'email.send', count: 1 },
            { type: 'exports.build', count: 0 },
            { type: 'imports.run', count: 2 },
            { type: 'cache.clear', count: 1 },
            { type: 'schedule.generate', count: 1 },
          ],
          nothingToRedo: [expect.stringContaining('bin.empty: nothing to redo')],
        },
      },
    });
  });

  it('queues nothing when the database refuses', async () => {
    const queued: Job[] = [];
    const d = deps({ restored: false, why: 'too-late' }, [], queued);
    expect(await restoreDeletedLeague(as(staff), { typedSlug: 'hoops' }, d)).toMatchObject({
      ok: false,
    });
    expect(queued).toEqual([]);
  });

  it('passes on each refusal of the database by its own code', async () => {
    const codes = {
      'not-found': 'league-not-found',
      'short-name-differs': 'short-name-differs',
      'not-deleted': 'league-not-deleted',
      'too-late': 'too-late',
    } as const;
    for (const [why, code] of Object.entries(codes)) {
      const d = deps({ restored: false, why: why as keyof typeof codes }, []);
      expect(await restoreDeletedLeague(as(staff), { typedSlug: 'hoops' }, d)).toMatchObject({
        ok: false,
        error: { code },
      });
    }
  });
});
