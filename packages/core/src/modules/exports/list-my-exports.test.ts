import { describe, expect, it } from 'vitest';
import { listMyExports } from './list-my-exports.ts';
import { memoryExportsLeague, people } from './memory-exports.test-helper.ts';
import { requestExport } from './request-export.ts';

describe('exports.list_mine', () => {
  it("lists the asker's own exports only, each in its state, the newest first", async () => {
    const league = memoryExportsLeague();
    const first = await requestExport(league.as(people.owner), { requestKey: 'a' }, league.deps);
    await requestExport(league.as(people.admin), { requestKey: 'b' }, league.deps);
    const second = await requestExport(league.as(people.owner), { requestKey: 'c' }, league.deps);
    if (!first.ok || !second.ok) throw new Error('not asked');
    league.markReady(first.value.exportId);
    const listed = await listMyExports(league.as(people.owner), {}, league.deps);
    expect(listed.ok && listed.value.map((e) => [e.id, e.state])).toEqual([
      [second.value.exportId, 'preparing'],
      [first.value.exportId, 'ready'],
    ]);
  });

  it('shows a ready export expired once its 24 hours have ended', async () => {
    const league = memoryExportsLeague();
    const asked = await requestExport(league.as(people.owner), { requestKey: 'a' }, league.deps);
    if (!asked.ok) throw new Error('not asked');
    league.markReady(asked.value.exportId);
    league.advanceHours(24);
    const listed = await listMyExports(league.as(people.owner), {}, league.deps);
    expect(listed.ok && listed.value.map((e) => e.state)).toEqual(['expired']);
  });

  it('refuses a scorekeeper and someone signed out', async () => {
    const league = memoryExportsLeague();
    for (const who of [people.scorekeeper, null]) {
      const listed = await listMyExports(league.as(who), {}, league.deps);
      expect(listed.ok ? 'listed' : listed.error.code).toBe('not-allowed');
    }
  });
});
