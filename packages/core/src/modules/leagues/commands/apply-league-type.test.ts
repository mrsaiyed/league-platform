// applyLeagueType on a stand-in store; against the real database it is run by the role
// matrix and the set-up's store test (packages/database).
import { describe, expect, it } from 'vitest';
import { programAdminGrant, programAdminId } from '../division-test-data.test-helper.ts';
import { leagueId, memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { applyLeagueType } from './apply-league-type.ts';

function setUp(status: 'draft' | 'archived' | 'suspended' = 'draft') {
  const made = memoryLeagues({ grants: [programAdminGrant] });
  if (made.db.state.league !== undefined) {
    made.db.state.league = { ...made.db.state.league, status };
  }
  return made;
}

describe('applyLeagueType', () => {
  it("puts the kind's word for a group of teams in place, keeps the other words, records the kind", async () => {
    const { db, deps, as } = setUp();
    db.state.wording = { round: { one: 'Week' } };
    const result = await applyLeagueType(as(ownerId), { type: 'school', version: 3 }, deps);
    expect(result).toEqual({ ok: true, value: { version: 5, wordsChanged: true } });
    expect(db.state.wording).toEqual({
      round: { one: 'Week' },
      division: { one: 'District', many: 'Districts' },
    });
    expect(db.state.setup?.type).toBe('school');
    // Applying a kind is not finishing the set-up.
    expect(db.state.setup?.setUpAt).toBeNull();
    expect(db.state.activity).toMatchObject([
      {
        action: 'leagues.apply_type',
        targetId: leagueId,
        details: { type: 'school', wordsChanged: 'true' },
      },
    ]);
  });

  it('"I\'ll set it all myself" gives the word back to ours and changes nothing else', async () => {
    const { db, deps, as } = setUp();
    db.state.wording = { division: { one: 'Conference', many: 'Conferences' } };
    const audience = db.state.audience;
    const result = await applyLeagueType(as(ownerId), { type: 'own', version: 3 }, deps);
    expect(result).toMatchObject({ ok: true, value: { wordsChanged: true } });
    expect(db.state.wording).toEqual({});
    expect(db.state.audience).toBe(audience);
  });

  it('never changes who plays, even for a kind that suggests otherwise (S-234)', async () => {
    const { db, deps, as } = setUp();
    db.state.audience = 'adult';
    await applyLeagueType(as(ownerId), { type: 'youth', version: 3 }, deps);
    expect(db.state.audience).toBe('adult');
    expect(db.state.listed).toBe(memoryLeagues().db.state.listed);
  });

  it('choosing the same kind again leaves the words alone', async () => {
    const { db, deps, as } = setUp();
    db.state.wording = { division: { one: 'Conference', many: 'Conferences' } };
    const result = await applyLeagueType(as(ownerId), { type: 'recreational', version: 3 }, deps);
    expect(result).toEqual({ ok: true, value: { version: 4, wordsChanged: false } });
  });

  it('refuses a save that started from an older version', async () => {
    const { db, deps, as } = setUp();
    expect(await applyLeagueType(as(ownerId), { type: 'school', version: 2 }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(db.state.setup).toBeUndefined();
  });

  it('is refused in an archived or a suspended league (U-9)', async () => {
    for (const status of ['archived', 'suspended'] as const) {
      const { db, deps, as } = setUp(status);
      const result = await applyLeagueType(as(ownerId), { type: 'school', version: 3 }, deps);
      expect(result).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
      expect(db.state.setup).toBeUndefined();
    }
  });

  it('is refused to an admin limited to one program and to a stranger', async () => {
    const { db, deps, as } = setUp();
    for (const account of [programAdminId, '01900000-0000-7000-8000-0000000000d9']) {
      const result = await applyLeagueType(as(account), { type: 'school', version: 3 }, deps);
      expect(result).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    }
    expect(db.state.setup).toBeUndefined();
  });

  it('refuses a kind that is not offered', async () => {
    const { deps, as } = setUp();
    const result = await applyLeagueType(
      as(ownerId),
      { type: 'uil' as unknown as 'school', version: 3 },
      deps,
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
  });
});
