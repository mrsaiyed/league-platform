// restoreDeletedLeague's own rules (step 2.133 part 1): our staff only, and the
// database's answer passed on. The database's checks under its lock (deleted, within 30
// days, the short name exactly) are tested in packages/database
// (stores/delete-league-commands.test.ts).
import { describe, expect, it } from 'vitest';
import type { CommandDeps } from '../../../command/index.ts';
import type { DeletedLeagueRestore, LeagueRemovalTx } from '../ports.ts';
import { restoreDeletedLeague } from './restore-deleted-league.ts';

const staff = 'staff-1';

function deps(answer: DeletedLeagueRestore, asked: string[]): CommandDeps<LeagueRemovalTx> {
  return {
    transaction: async (context, work) =>
      work({
        jobs: { enqueue: async () => {} },
        leagues: { isPlatformStaff: async () => context.accountId === staff },
        leagueRemoval: {
          removeDraftLeague: async () => {
            throw new Error('not this one');
          },
          restoreDeletedLeague: async (typedSlug) => {
            asked.push(typedSlug);
            return answer;
          },
        },
      }),
    events: [],
    log: () => {},
    now: () => 0,
  };
}

const as = (accountId: string | null) => ({ leagueId: 'league-1', accountId, requestId: 'r' });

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
    expect(await restoreDeletedLeague(as(staff), { typedSlug: 'hoops' }, d)).toEqual({
      ok: true,
      value: { logEntryId: 'e-1' },
    });
    expect(asked).toEqual(['hoops']);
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
