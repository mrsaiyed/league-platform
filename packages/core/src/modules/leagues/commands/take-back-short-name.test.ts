import { describe, expect, it } from 'vitest';
import {
  leagueOwnerId,
  memoryStaffLeague,
  staffMemberId,
} from '../memory-staff-league.test-helper.ts';
import { takeBackShortName } from './take-back-short-name.ts';

const asked = {
  typedSlug: 'made-up-hoops',
  newSlug: 'made-up-hoops-2',
  reason: 'Impersonates another organization',
};

describe('takeBackShortName (step 2.136, S-269)', () => {
  it('gives the league the new short name and logs both names with the reason', async () => {
    const { deps, as, state } = memoryStaffLeague();
    expect(await takeBackShortName(as(staffMemberId), asked, deps)).toMatchObject({ ok: true });
    expect(state().league).toMatchObject({ slug: 'made-up-hoops-2', status: 'live', version: 5 });
    expect(state().log).toEqual([
      expect.objectContaining({
        kind: 'league.short_name_taken_back',
        reason: 'Impersonates another organization',
        details: { from: 'made-up-hoops', to: 'made-up-hoops-2' },
      }),
    ]);
    // Kept from this league only (S-269), and a line in its own log without the reason (S-272).
    expect(state().withheld).toEqual(['made-up-hoops']);
    expect(state().activity).toEqual([
      {
        action: 'leagues.take_back_short_name',
        details: { name: 'made-up-hoops', slug: 'made-up-hoops-2' },
      },
    ]);
  });

  it('takes back a former name that still forwards: drops the forward, keeps the address', async () => {
    const { deps, as, state } = memoryStaffLeague({}, ['made-up-old', 'made-up-older']);
    const result = await takeBackShortName(
      as(staffMemberId),
      { typedSlug: 'made-up-old', reason: 'Impersonates another organization' },
      deps,
    );
    expect(result).toMatchObject({ ok: true, value: { version: 4 } });
    expect(state().league).toMatchObject({ slug: 'made-up-hoops', version: 4 });
    expect(state().forwards).toEqual(['made-up-older']);
    expect(state().withheld).toEqual(['made-up-old']);
    expect(state().log).toEqual([
      expect.objectContaining({
        kind: 'league.short_name_taken_back',
        details: { forward: 'made-up-old' },
      }),
    ]);
    expect(state().activity).toEqual([
      {
        action: 'leagues.take_back_short_name',
        details: { name: 'made-up-old', slug: 'made-up-hoops' },
      },
    ]);
  });

  it('asks a new name for the current one and none for a former one', async () => {
    const cases = [
      [{ typedSlug: 'made-up-hoops' }, 'new-short-name-needed'],
      [{ typedSlug: 'made-up-old', newSlug: 'made-up-new' }, 'new-short-name-not-needed'],
    ] as const;
    for (const [change, code] of cases) {
      const { deps, as, state } = memoryStaffLeague({}, ['made-up-old']);
      expect(
        await takeBackShortName(
          as(staffMemberId),
          { reason: 'Impersonates another organization', ...change },
          deps,
        ),
      ).toMatchObject({ error: { code } });
      expect(state()).toMatchObject({ forwards: ['made-up-old'], withheld: [], activity: [] });
    }
  });

  it('refuses the owner and nobody signed in', async () => {
    for (const who of [leagueOwnerId, null]) {
      const { deps, as, state } = memoryStaffLeague();
      expect(await takeBackShortName(as(who), asked, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
      expect(state().league.slug).toBe('made-up-hoops');
    }
  });

  it('refuses a name another league holds, a blocked one, the same one and a mistyped old one', async () => {
    const cases = [
      [{ newSlug: 'taken-name' }, 'short-name-taken'],
      [{ newSlug: 'admin' }, 'short-name-blocked'],
      [{ newSlug: 'made-up-hoops' }, 'same-short-name'],
      [{ typedSlug: 'made-up-hoop' }, 'short-name-differs'],
    ] as const;
    for (const [change, code] of cases) {
      const { deps, as, state } = memoryStaffLeague();
      expect(
        await takeBackShortName(as(staffMemberId), { ...asked, ...change }, deps),
      ).toMatchObject({ error: { code } });
      expect(state().league.slug).toBe('made-up-hoops');
      expect(state().log).toEqual([]);
      expect(state().withheld).toEqual([]);
    }
  });
});
