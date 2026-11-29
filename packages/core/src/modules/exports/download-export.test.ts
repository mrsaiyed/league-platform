// Collecting an export (step 2.132, T-86): only the account that asked, only within 24
// hours of it being ready (a clock the test moves), and each collection in the activity log.
import { describe, expect, it } from 'vitest';
import { downloadExport } from './download-export.ts';
import { memoryExportsLeague, people } from './memory-exports.test-helper.ts';
import { requestExport } from './request-export.ts';

async function readyExport() {
  const league = memoryExportsLeague();
  const asked = await requestExport(league.as(people.admin), { requestKey: 'k-1' }, league.deps);
  if (!asked.ok) throw new Error('not asked');
  league.markReady(asked.value.exportId);
  league.activity.length = 0;
  return { league, exportId: asked.value.exportId };
}

describe('exports.download (step 2.132, T-86)', () => {
  it('gives the account that asked its zip, and says so in the activity log', async () => {
    const { league, exportId } = await readyExport();
    league.advanceHours(23);
    const result = await downloadExport(league.as(people.admin), { exportId }, league.deps);
    expect(result).toEqual({
      ok: true,
      value: { fileName: 'export-2026-11-29.zip', file: new Uint8Array([80, 75]) },
    });
    expect(league.activity).toMatchObject([
      { actorAccountId: people.admin, action: 'exports.download', targetId: exportId },
    ]);
  });

  it('is not there for another admin of the same league, nor for the owner', async () => {
    const { league, exportId } = await readyExport();
    for (const who of [people.otherAdmin, people.owner]) {
      const result = await downloadExport(league.as(who), { exportId }, league.deps);
      expect(result).toEqual({ ok: false, error: { code: 'export-not-found' } });
    }
    expect(league.activity).toEqual([]);
  });

  it('has expired for the account that asked once its 24 hours are over', async () => {
    const { league, exportId } = await readyExport();
    league.advanceHours(24);
    const result = await downloadExport(league.as(people.admin), { exportId }, league.deps);
    expect(result).toEqual({ ok: false, error: { code: 'export-expired' } });
    expect(league.activity).toEqual([]);
  });

  // T-561 (S-144): an export whose file was emptied (an erasure in the league, T-563) is
  // gone for the account that asked, and still not found for anyone else.
  it('has expired for the account that asked once its file was emptied, and is unknown to others', async () => {
    const { league, exportId } = await readyExport();
    const found = league.stored.find((e) => e.id === exportId);
    if (found === undefined) throw new Error('no export');
    found.status = 'expired';
    const mine = await downloadExport(league.as(people.admin), { exportId }, league.deps);
    expect(mine).toEqual({ ok: false, error: { code: 'export-expired' } });
    const theirs = await downloadExport(league.as(people.otherAdmin), { exportId }, league.deps);
    expect(theirs).toEqual({ ok: false, error: { code: 'export-not-found' } });
    expect(league.activity).toEqual([]);
  });

  it('is refused to a signed-out caller and to a scorekeeper', async () => {
    const { league, exportId } = await readyExport();
    for (const who of [null, people.scorekeeper]) {
      const result = await downloadExport(league.as(who), { exportId }, league.deps);
      expect(result).toEqual({ ok: false, error: { code: 'not-allowed' } });
    }
  });

  it('is not there while it is still being prepared', async () => {
    const league = memoryExportsLeague();
    const asked = await requestExport(league.as(people.admin), { requestKey: 'k' }, league.deps);
    if (!asked.ok) throw new Error('not asked');
    const result = await downloadExport(
      league.as(people.admin),
      { exportId: asked.value.exportId },
      league.deps,
    );
    expect(result).toEqual({ ok: false, error: { code: 'export-not-found' } });
  });
});
