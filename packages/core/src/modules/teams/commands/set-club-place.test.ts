import { describe, expect, it } from 'vitest';
import { club, clubUuid, withPlaces } from '../memory-places.test-helper.ts';
import {
  memoryTeams,
  ownerId,
  programAdminGrant,
  programAdminId,
  schedulerGrant,
  schedulerId,
} from '../memory-teams.test-helper.ts';
import { setClubPlace } from './set-club-place.ts';

function setUp() {
  const memory = memoryTeams({ grants: [schedulerGrant, programAdminGrant] });
  const { deps, places } = withPlaces(memory.deps, {
    clubs: [club(1), club(2, { binned: true })],
  });
  return { ...memory, deps, places };
}

const at = (placeText: string | null, clubId = clubUuid(1), version = 1) => ({
  clubId,
  version,
  placeText,
});

describe('teams.set_club_place: where a school is (step 2.353, S-415)', () => {
  it('finds a ZIP code or a town once, keeps it as typed, and logs no place', async () => {
    const { db, deps, as, places } = setUp();
    expect(await setClubPlace(as(ownerId), at('  Testville,   ZZ '), deps)).toEqual({
      ok: true,
      value: { version: 2 },
    });
    expect(await setClubPlace(as(ownerId), at('00501'), deps)).toMatchObject({ ok: true });
    expect(await setClubPlace(as(ownerId), at(null), deps)).toMatchObject({ ok: true });
    expect(places.writes).toEqual([
      {
        setClubPlace: {
          clubId: clubUuid(1),
          place: { text: 'Testville, ZZ', point: { lat: 3, lon: 4 } },
          version: 1,
        },
      },
      {
        setClubPlace: {
          clubId: clubUuid(1),
          place: { text: '00501', point: { lat: 1, lon: 2 } },
          version: 1,
        },
      },
      { setClubPlace: { clubId: clubUuid(1), place: null, version: 1 } },
    ]);
    expect(db.state.activity.map((a) => a.details)).toEqual([
      { typed: true },
      { typed: true },
      { typed: false },
    ]);
  });

  it('refuses an unknown place, naming it', async () => {
    const { deps, as, places } = setUp();
    expect(await setClubPlace(as(ownerId), at('Nowhere, QQ'), deps)).toEqual({
      ok: false,
      error: { code: 'place-not-found', text: 'Nowhere, QQ' },
    });
    expect(places.writes).toEqual([]);
  });

  it('refuses an unclear town with its matches', async () => {
    const { deps, as, places } = setUp();
    expect(await setClubPlace(as(ownerId), at('Twinton'), deps)).toEqual({
      ok: false,
      error: {
        code: 'place-has-choices',
        text: 'Twinton',
        choices: ['Twinton, AA', 'Twinton, BB'],
      },
    });
    expect(places.writes).toEqual([]);
  });

  it("refuses a school not found (another league's), one in the bin, and an old version", async () => {
    const { deps, as, places } = setUp();
    expect(await setClubPlace(as(ownerId), at('00501', clubUuid(7)), deps)).toEqual({
      ok: false,
      error: { code: 'club-not-found' },
    });
    expect(await setClubPlace(as(ownerId), at('00501', clubUuid(2)), deps)).toEqual({
      ok: false,
      error: { code: 'club-not-found' },
    });
    expect(await setClubPlace(as(ownerId), at('00501', clubUuid(1), 5), deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(places.writes).toEqual([]);
  });

  it('is not for someone without teams permission, nor an admin of one program (S-427)', async () => {
    const { db, deps, as, places } = setUp();
    for (const who of [schedulerId, programAdminId]) {
      expect((await setClubPlace(as(who), at('00501'), deps)).ok).toBe(false);
    }
    db.state.status = 'archived';
    expect((await setClubPlace(as(ownerId), at('00501'), deps)).ok).toBe(false);
    expect(places.writes).toEqual([]);
  });
});
