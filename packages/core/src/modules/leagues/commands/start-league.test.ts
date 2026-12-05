// startLeague on a stand-in store; the database's own rules are tested in packages/database.
import { describe, expect, it } from 'vitest';
import { leagueId, memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { startLeague } from './start-league.ts';

const input = {
  slug: 'lakeside-schools',
  name: ' Lakeside Schools ',
  timeZone: 'America/Chicago',
  sportKey: 'basketball',
  perDay: 3,
};
const none = { league: undefined, programs: [] };

describe('startLeague', () => {
  it('makes a draft league owned by the person signed in, not set up, and says who did it', async () => {
    const { db, deps, as } = memoryLeagues(none);
    const result = await startLeague(as(ownerId), input, deps);
    expect(result).toMatchObject({
      ok: true,
      value: { id: leagueId, slug: 'lakeside-schools', name: 'Lakeside Schools', status: 'draft' },
    });
    expect(db.state.made).toMatchObject({
      ownerAccountId: ownerId,
      setUp: false,
      audience: 'youth',
    });
    expect(db.state.programs).toMatchObject([{ slug: 'main', isDefault: true }]);
    expect(db.state.activity).toMatchObject([
      {
        action: 'leagues.create',
        actorAccountId: ownerId,
        details: { forOwnerAccountId: ownerId, startedBy: 'owner' },
      },
    ]);
  });

  it('gives the new league a site (its first release, in the first starting design) for the set-up to fill (step 2.320)', async () => {
    const { db, deps, as } = memoryLeagues(none);
    await startLeague(as(ownerId), input, deps);
    expect(db.state.siteReleases).toMatchObject([
      { number: 1, startingDesign: 'crest', publishedByAccountId: ownerId },
    ]);
    expect(db.state.site).toMatchObject({ startingDesign: 'crest' });
  });

  it('takes no owner from the input: an owner given is not read', async () => {
    const { db, deps, as } = memoryLeagues(none);
    const other = '00000000-0000-4000-8000-0000000000ff';
    await startLeague(as(ownerId), { ...input, ownerAccountId: other } as typeof input, deps);
    expect(db.state.made).toMatchObject({ ownerAccountId: ownerId });
  });

  it('refuses nobody signed in, and makes nothing', async () => {
    const { db, deps, as } = memoryLeagues(none);
    expect(await startLeague(as(null), input, deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(db.state.league).toBeUndefined();
  });

  it('refuses a name with a line break or a direction override, and makes nothing (L5)', async () => {
    const { db, deps, as } = memoryLeagues(none);
    for (const name of ['Lake\nside', 'Lake\u202Eedisekal']) {
      expect(await startLeague(as(ownerId), { ...input, name }, deps)).toMatchObject({
        ok: false,
      });
    }
    expect(db.state.made).toBeUndefined();
  });

  it('refuses our own words and a taken short name, and a league id already in use', async () => {
    const { deps, as } = memoryLeagues(none);
    expect(await startLeague(as(ownerId), { ...input, slug: 'admin' }, deps)).toMatchObject({
      error: { code: 'short-name-blocked' },
    });
    expect(await startLeague(as(ownerId), { ...input, slug: 'taken-name' }, deps)).toMatchObject({
      error: { code: 'short-name-taken' },
    });
    const existing = memoryLeagues();
    expect(await startLeague(existing.as(ownerId), input, existing.deps)).toMatchObject({
      error: { code: 'league-exists' },
    });
  });

  it("refuses a start past the day's limit, and makes nothing", async () => {
    const { db, deps, as } = memoryLeagues({ ...none, startedToday: 3 });
    expect(await startLeague(as(ownerId), input, deps)).toEqual({
      ok: false,
      error: { code: 'too-many' },
    });
    expect(db.state.league).toBeUndefined();
    expect(db.state.activity).toEqual([]);
    const under = memoryLeagues({ ...none, startedToday: 2 });
    expect(await startLeague(under.as(ownerId), input, under.deps)).toMatchObject({ ok: true });
  });

  it("offers the set-up's sports: another sport keeps its typed name, a sport of the list none", async () => {
    const listed = memoryLeagues(none);
    const soccer = { ...input, sportKey: 'soccer' };
    expect(await startLeague(listed.as(ownerId), soccer, listed.deps)).toMatchObject({ ok: true });
    expect(listed.db.state.made?.defaultProgram).toMatchObject({
      sportKey: 'soccer',
      sportName: null,
    });
    const typed = memoryLeagues(none);
    const other = { ...input, sportKey: 'other', sportName: ' Kabaddi ' };
    expect(await startLeague(typed.as(ownerId), other, typed.deps)).toMatchObject({ ok: true });
    expect(typed.db.state.made?.defaultProgram).toMatchObject({
      sportKey: 'other',
      sportName: 'Kabaddi',
    });
  });

  it('refuses another sport with no name, a sport of the list with one, and an unknown sport', async () => {
    const { db, deps, as } = memoryLeagues(none);
    for (const wrong of [
      { ...input, sportKey: 'other' },
      { ...input, sportName: 'Kabaddi' },
      { ...input, sportKey: 'quidditch' },
    ]) {
      expect(await startLeague(as(ownerId), wrong, deps)).toMatchObject({ ok: false });
    }
    expect(db.state.league).toBeUndefined();
  });
});
