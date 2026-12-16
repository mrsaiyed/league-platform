import { describe, expect, it } from 'vitest';
import { club, withPlaces } from '../memory-places.test-helper.ts';
import {
  memoryTeams,
  ownerId,
  programAdminGrant,
  programAdminId,
  schedulerGrant,
  schedulerId,
} from '../memory-teams.test-helper.ts';
import { createClub } from './create-club.ts';

function setUp(grants = [schedulerGrant, programAdminGrant] as const) {
  const memory = memoryTeams({ grants: [...grants] });
  const { deps, places } = withPlaces(memory.deps, { clubs: [club(1)], takenSlugs: ['north'] });
  return { ...memory, deps, places };
}

describe('teams.create_club: a school of the league (step 2.353, fix 1, S-428)', () => {
  it('is made by the league owner, its name trimmed, and logged', async () => {
    const { db, deps, as, places } = setUp();
    const made = await createClub(as(ownerId), { name: '  South High ', shortName: 'south' }, deps);
    expect(made).toEqual({ ok: true, value: { clubId: expect.any(String) } });
    expect(places.writes).toEqual([{ createClub: { name: 'South High', slug: 'south' } }]);
    expect(db.state.activity.map((a) => [a.action, a.details])).toEqual([
      ['teams.create_club', { name: 'South High' }],
    ]);
  });

  it('is refused when the short name is taken among the schools', async () => {
    const { db, deps, as, places } = setUp();
    expect(await createClub(as(ownerId), { name: 'North High', shortName: 'north' }, deps)).toEqual(
      { ok: false, error: { code: 'club-short-name-taken' } },
    );
    expect(places.writes).toEqual([]);
    expect(db.state.activity).toEqual([]);
  });

  it('is not for someone without teams permission, nor an admin of one program (S-427)', async () => {
    const { deps, as, places } = setUp();
    for (const who of [schedulerId, programAdminId]) {
      const made = await createClub(as(who), { name: 'East High', shortName: 'east' }, deps);
      expect(made.ok).toBe(false);
    }
    expect(places.writes).toEqual([]);
  });

  it('is refused while the league is archived (U-9)', async () => {
    const { db, deps, as, places } = setUp();
    db.state.status = 'archived';
    const made = await createClub(as(ownerId), { name: 'East High', shortName: 'east' }, deps);
    expect(made.ok).toBe(false);
    expect(places.writes).toEqual([]);
  });

  it('refuses an empty name', async () => {
    const { deps, as } = setUp();
    const made = await createClub(as(ownerId), { name: '   ', shortName: 'east' }, deps);
    expect(made).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
  });
});
