// Asking for an export (step 2.132): the row, the one job and the activity entry; the same
// request twice makes one; only the owner and admins may (every role, against the real
// database: the role matrix).
import { describe, expect, it } from 'vitest';
import { leagueId, memoryExportsLeague, people } from './memory-exports.test-helper.ts';
import { requestExport } from './request-export.ts';

describe('exports.request (step 2.132)', () => {
  it('makes the export for the account that asks and queues its building', async () => {
    const league = memoryExportsLeague();
    const result = await requestExport(league.as(people.admin), { requestKey: 'k-1' }, league.deps);
    expect(result.ok).toBe(true);
    expect(league.stored).toMatchObject([{ accountId: people.admin, status: 'preparing' }]);
    const id = league.stored[0]?.id;
    expect(result).toEqual({ ok: true, value: { exportId: id } });
    expect(league.jobs).toEqual([{ type: 'exports.build', leagueId, ids: { exportId: id } }]);
    expect(league.activity).toMatchObject([
      {
        actorAccountId: people.admin,
        action: 'exports.request',
        summary: 'activity.exports.request',
        targetType: 'export',
        targetId: id,
      },
    ]);
  });

  it('the same request sent twice makes one export, one job and one entry', async () => {
    const league = memoryExportsLeague();
    const first = await requestExport(league.as(people.owner), { requestKey: 'k-1' }, league.deps);
    const again = await requestExport(league.as(people.owner), { requestKey: 'k-1' }, league.deps);
    expect(again).toEqual(first);
    expect(league.stored).toHaveLength(1);
    expect(league.jobs).toHaveLength(1);
    expect(league.activity).toHaveLength(1);
  });

  it('is refused to a scorekeeper, to someone with no role and to a visitor', async () => {
    const league = memoryExportsLeague();
    for (const who of [people.scorekeeper, people.nobody, null]) {
      const result = await requestExport(league.as(who), { requestKey: 'k-1' }, league.deps);
      expect(result).toEqual({ ok: false, error: { code: 'not-allowed' } });
    }
    expect(league.stored).toEqual([]);
    expect(league.jobs).toEqual([]);
  });
});
