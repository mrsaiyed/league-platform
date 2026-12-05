import { getFixtureImport, type AccessReader, type Grant } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { standInFixtureImport } from '../../server/stand-in-fixture-import.ts';
import { testWorld } from '../../server/stand-in-world.test-helper.ts';
import { leftOutRowsOf, runImportAction } from './run-import-action.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const otherLeagueId = '01900000-0000-7000-8000-000000000002';
const owner = '01900000-0000-7000-8000-0000000000a1';
const scheduler = '01900000-0000-7000-8000-0000000000a2';
const coach = '01900000-0000-7000-8000-0000000000a3';
const grantOf = (n: number, accountId: string, role: Grant['role']): Grant => ({
  id: `01900000-0000-7000-8000-0000000000d${n}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: owner,
  revokedAt: null,
});
const grants = [grantOf(1, scheduler, 'scheduler'), grantOf(2, coach, 'coach')];
const access: AccessReader = {
  ownerAccountId: async () => owner,
  leagueStatus: async () => 'live',
  activeGrantsOf: async (account) => grants.filter((g) => g.accountId === account),
};

/** A made-up file: three good games, one unknown team and one bad date. */
const file = {
  name: 'fixtures.csv',
  text: [
    'Date,Time,Home,Away,Venue,Court,Home score,Away score',
    '2027-01-09,18:00,Lions,Tigers,Central Gym,Court 1,,',
    '2027-01-09,19:30,Hawks,Bears,Central Gym,Court 2,,',
    '2027-01-16,18:00,Lions,Comets,Central Gym,Court 1,,',
    '2027-02-30,18:00,Tigers,Hawks,Central Gym,Court 1,,',
    '2027-01-16,19:30,Bears,Lions,Central Gym,Court 2,52,47',
  ].join('\n'),
};

function setup() {
  const ports = standInFixtureImport(testWorld(() => access));
  const as = (accountId: string, league = leagueId) => ({
    leagueId: league,
    accountId,
    requestId: 'r1',
  });
  const seasonOf = async (league = leagueId) => (await ports.currentSeasonOf(league))?.id;
  const view = async (importId: string, accountId = scheduler) => {
    const found = await getFixtureImport(as(accountId), { importId }, ports.deps);
    if (!found.ok) throw new Error(found.error.code);
    return found.value;
  };
  const upload = async (accountId = scheduler) =>
    runImportAction('upload', { text: {}, file }, as(accountId), ports.deps, await seasonOf());
  return { ports, as, seasonOf, view, upload };
}

describe('the fixture import screen actions', () => {
  it('uploads a file with two bad rows, applies it into the draft and undoes it', async () => {
    const { ports, as, seasonOf, view, upload } = setup();
    const season = (await seasonOf()) ?? '';
    const started = await upload();
    expect(started.ok).toBe(true);
    const importId = started.ok ? started.importId : '';

    // The stand-in's worker has read it: a report with every bad row in plain words.
    const report = await view(importId);
    expect(report).toMatchObject({ status: 'ready', gameCount: 3, scoreCount: 1, rowsRead: 5 });
    expect(report.problems.map((p) => p.rowNumber)).toEqual([4, 5]);
    expect(report.problems.every((p) => p.message.length > 0)).toBe(true);
    expect(await ports.draftChangeCount(as(scheduler), season)).toBe(0);

    const version = { importId, version: String(report.version) };
    const applied = await runImportAction(
      'apply',
      { text: version },
      as(scheduler),
      ports.deps,
      season,
    );
    expect(applied).toEqual({ ok: true, importId, clashCount: 0 });
    expect(await ports.draftChangeCount(as(scheduler), season)).toBe(3);
    // The count applies the role itself (step 2.227): the owner is told it, a coach (who may
    // not read the draft) and someone of another league are told nothing.
    expect(await ports.draftChangeCount(as(owner), season)).toBe(3);
    expect(await ports.draftChangeCount(as(coach), season)).toBe(0);
    expect(await ports.draftChangeCount(as(scheduler, otherLeagueId), season)).toBe(0);
    const after = await view(importId);
    expect(after).toMatchObject({ status: 'applied', scoresWaiting: 1 });

    // The same page sent again is refused: the import moved on.
    expect(
      await runImportAction('apply', { text: version }, as(scheduler), ports.deps, season),
    ).toEqual({ ok: false, code: 'changed-since-read', importId });

    const undone = await runImportAction(
      'undo',
      { text: { importId, version: String(after.version) } },
      as(scheduler),
      ports.deps,
      season,
    );
    expect(undone).toEqual({ ok: true, importId });
    expect(await ports.draftChangeCount(as(scheduler), season)).toBe(0);
    expect((await view(importId)).status).toBe('undone');
  });

  it('refuses a person without the import permission, and another league', async () => {
    const { as, ports, seasonOf, upload } = setup();
    expect(await upload(coach)).toEqual({ ok: false, code: 'not-allowed' });
    const started = await upload(owner);
    const importId = started.ok ? started.importId : '';
    // Another league's context never finds this league's import or season: it has its own.
    expect(await seasonOf(otherLeagueId)).not.toBe(await seasonOf());
    const elsewhere = await getFixtureImport(as(owner, otherLeagueId), { importId }, ports.deps);
    expect(elsewhere.ok).toBe(false);
    expect(
      await runImportAction(
        'undo',
        { text: { importId, version: '2' } },
        as(owner, otherLeagueId),
        ports.deps,
        undefined,
      ),
    ).toMatchObject({ ok: false });
  });

  it("refuses to add, undo or forget an import that is not the current season's", async () => {
    const { as, ports, seasonOf, upload, view } = setup();
    const season = (await seasonOf()) ?? '';
    const started = await upload();
    const importId = started.ok ? started.importId : '';
    const version = String((await view(importId)).version);
    const otherSeason = '01900000-0000-7000-8000-0000000000f9';
    for (const action of ['apply', 'undo', 'discard'] as const) {
      for (const current of [otherSeason, undefined]) {
        expect(
          await runImportAction(
            action,
            { text: { importId, version } },
            as(scheduler),
            ports.deps,
            current,
          ),
        ).toEqual({ ok: false, code: 'import-not-found', importId });
      }
    }
    // Nothing was changed: the import still waits and the draft is empty.
    expect((await view(importId)).status).toBe('ready');
    expect(await ports.draftChangeCount(as(scheduler), season)).toBe(0);
  });

  it('says plainly when there is no file or no season', async () => {
    const { as, ports, seasonOf } = setup();
    const season = await seasonOf();
    expect(
      await runImportAction('upload', { text: {} }, as(scheduler), ports.deps, season),
    ).toEqual({ ok: false, code: 'no-file' });
    expect(
      await runImportAction('upload', { text: {}, file }, as(scheduler), ports.deps, undefined),
    ).toEqual({ ok: false, code: 'no-season' });
  });

  it('forgets a file that is still waiting to be read only while it is', async () => {
    const { as, ports, seasonOf, upload } = setup();
    const started = await upload();
    const importId = started.ok ? started.importId : '';
    // The stand-in read it at once, so there is nothing left to forget.
    expect(
      await runImportAction(
        'discard',
        { text: { importId } },
        as(scheduler),
        ports.deps,
        await seasonOf(),
      ),
    ).toEqual({ ok: false, code: 'not-reading', importId });
  });
});

// Step 2.298 (2.296 review L3): each kind's discard is its own action and reads only its
// own kind, so a fixtures discard never reaches a people import, nor the other way round.
describe('the two discards', () => {
  const peopleFile = { name: 'people.csv', text: 'First name,Last name\nMadeup,Person' };

  it('forgets a people upload only by its own action, and a fixtures one only by its own', async () => {
    const { as, ports, seasonOf, upload } = setup();
    const season = await seasonOf();
    const people = await runImportAction(
      'upload-people',
      { text: {}, file: peopleFile },
      as(owner),
      ports.deps,
      season,
    );
    expect(people.ok).toBe(true);
    const peopleId = people.ok ? people.importId : '';
    const fixtures = await upload(owner);
    const fixturesId = fixtures.ok ? fixtures.importId : '';
    const discard = (action: 'discard' | 'discard-people', importId: string) =>
      runImportAction(action, { text: { importId } }, as(owner), ports.deps, season);
    // Each reached its own command: the stand-in read both at once, so neither is reading.
    expect(await discard('discard-people', peopleId)).toEqual({
      ok: false,
      code: 'not-reading',
      importId: peopleId,
    });
    expect(await discard('discard', fixturesId)).toEqual({
      ok: false,
      code: 'not-reading',
      importId: fixturesId,
    });
    // The wrong kind is not found, never tried as the other kind.
    expect(await discard('discard', peopleId)).toEqual({
      ok: false,
      code: 'import-not-found',
      importId: peopleId,
    });
    expect(await discard('discard-people', fixturesId)).toEqual({
      ok: false,
      code: 'import-not-found',
      importId: fixturesId,
    });
  });
});

describe('the rows left out of a fixtures import (step 2.326)', () => {
  it('sends each ticked row the preview named, or all of them, and nothing else', () => {
    const flagged = '2,4,7';
    expect(leftOutRowsOf({ flagged })).toEqual([]);
    expect(leftOutRowsOf({ flagged, 'leaveOut-4': 'yes', 'leaveOut-9': 'yes' })).toEqual([4]);
    expect(leftOutRowsOf({ flagged, leaveOutAll: 'yes' })).toEqual([2, 4, 7]);
    expect(leftOutRowsOf({ flagged: '2,x,99999999', leaveOutAll: 'yes' })).toEqual([2]);
  });
});
