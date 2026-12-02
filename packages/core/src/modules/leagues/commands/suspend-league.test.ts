import { describe, expect, it } from 'vitest';
import {
  leagueOwnerId,
  memoryStaffLeague,
  staffMemberId,
} from '../memory-staff-league.test-helper.ts';
import { suspendLeague } from './suspend-league.ts';

const asked = { typedSlug: 'made-up-hoops', reason: 'Fees unpaid after two notices' };

describe('suspendLeague (step 2.136, U-9)', () => {
  it('lets our staff suspend a live league, with the reason in the security log', async () => {
    const { deps, as, state } = memoryStaffLeague();
    expect(await suspendLeague(as(staffMemberId), asked, deps)).toMatchObject({
      ok: true,
      value: { version: 5 },
    });
    expect(state().league).toMatchObject({ status: 'suspended', version: 5 });
    expect(state().log).toEqual([
      {
        kind: 'league.suspended',
        reason: 'Fees unpaid after two notices',
        details: { from: 'live' },
        leagueId: '01900000-0000-7000-8000-000000000201',
        accountId: staffMemberId,
      },
    ]);
    expect(state().jobs).toHaveLength(0);
    // The league's own log says it, without the reason (S-272).
    expect(state().activity).toEqual([{ action: 'leagues.suspend', details: {} }]);
  });

  it('suspends a draft and an archived league too', async () => {
    for (const status of ['draft', 'archived'] as const) {
      const { deps, as, state } = memoryStaffLeague({ status });
      expect(await suspendLeague(as(staffMemberId), asked, deps)).toMatchObject({ ok: true });
      expect(state().log[0]?.details).toEqual({ from: status });
    }
  });

  it('refuses the owner, an account that is not our staff and nobody signed in, with nothing written', async () => {
    for (const who of [leagueOwnerId, '01900000-0000-7000-8000-0000000002c1', null]) {
      const { deps, as, state } = memoryStaffLeague();
      expect(await suspendLeague(as(who), asked, deps)).toMatchObject({
        ok: false,
        error: { code: 'not-allowed' },
      });
      expect(state().league.status).toBe('live');
      expect(state().log).toEqual([]);
      expect(state().activity).toEqual([]);
    }
  });

  it('refuses a short name typed differently, a league already suspended and one not there', async () => {
    const live = memoryStaffLeague();
    expect(
      await suspendLeague(as2(live), { ...asked, typedSlug: 'Made-up-hoops' }, live.deps),
    ).toMatchObject({ error: { code: 'short-name-differs' } });
    const down = memoryStaffLeague({ status: 'suspended' });
    expect(await suspendLeague(as2(down), asked, down.deps)).toMatchObject({
      error: { code: 'illegal-transition' },
    });
    const gone = memoryStaffLeague({ deleted: true });
    expect(await suspendLeague(as2(gone), asked, gone.deps)).toMatchObject({
      error: { code: 'league-not-found' },
    });
    for (const m of [live, down, gone]) expect(m.state().log).toEqual([]);
  });

  it('refuses a missing or blank reason and one over 1000 characters', async () => {
    const { deps, as, state } = memoryStaffLeague();
    for (const reason of ['', '   ', 'x'.repeat(1001)]) {
      expect(await suspendLeague(as(staffMemberId), { ...asked, reason }, deps)).toMatchObject({
        error: { code: 'invalid-input' },
      });
    }
    expect(state().league.status).toBe('live');
  });
});

function as2(m: ReturnType<typeof memoryStaffLeague>) {
  return m.as(staffMemberId);
}
