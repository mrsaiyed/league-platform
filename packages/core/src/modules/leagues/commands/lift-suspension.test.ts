import { describe, expect, it } from 'vitest';
import {
  leagueOwnerId,
  memoryStaffLeague,
  staffMemberId,
} from '../memory-staff-league.test-helper.ts';
import { liftSuspension } from './lift-suspension.ts';

const asked = { typedSlug: 'made-up-hoops', reason: 'Fees paid' };

describe('liftSuspension (step 2.136, U-9)', () => {
  it('puts a suspended league back in draft, never live, with the security log entry', async () => {
    const { deps, as, state } = memoryStaffLeague({ status: 'suspended' });
    expect(await liftSuspension(as(staffMemberId), asked, deps)).toMatchObject({ ok: true });
    expect(state().league).toMatchObject({ status: 'draft', version: 5 });
    expect(state().log).toEqual([
      expect.objectContaining({
        kind: 'league.suspension_lifted',
        reason: 'Fees paid',
        details: { to: 'draft' },
        accountId: staffMemberId,
      }),
    ]);
    expect(state().activity).toEqual([{ action: 'leagues.lift_suspension', details: {} }]);
  });

  it('refuses the owner and nobody signed in', async () => {
    for (const who of [leagueOwnerId, null]) {
      const { deps, as, state } = memoryStaffLeague({ status: 'suspended' });
      expect(await liftSuspension(as(who), asked, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
      expect(state().league.status).toBe('suspended');
    }
  });

  it('refuses a league that is not suspended and a short name typed differently', async () => {
    for (const status of ['draft', 'live', 'archived'] as const) {
      const { deps, as, state } = memoryStaffLeague({ status });
      expect(await liftSuspension(as(staffMemberId), asked, deps)).toMatchObject({
        error: { code: 'illegal-transition' },
      });
      expect(state().league.status).toBe(status);
    }
    const { deps, as } = memoryStaffLeague({ status: 'suspended' });
    expect(
      await liftSuspension(as(staffMemberId), { ...asked, typedSlug: 'other' }, deps),
    ).toMatchObject({ error: { code: 'short-name-differs' } });
  });
});
