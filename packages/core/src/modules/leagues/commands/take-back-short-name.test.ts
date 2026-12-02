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
    }
  });
});
