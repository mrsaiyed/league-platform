// What "Start a league" does apart from Next.js (step 2.289): the day's limit, the id it
// picks, and that a refusal makes nothing. The command itself is tested in core, and the
// whole path in a real browser (tests/browser/start-a-league-test.mjs).
import type { CommandDeps, LeaguesTx, OwnedLeague } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { madeAtOf, startLeagueFor, timeOrderedId } from './start-league.ts';

const now = Date.UTC(2026, 11, 2, 12);
const hour = 60 * 60 * 1000;
const owned = (at: number): OwnedLeague => ({ leagueId: timeOrderedId(at), slug: 's', name: 'n' });
const fields = { name: 'Lakeside Schools', shortName: '', timeZone: 'America/Chicago' };

/** Command deps that fail the test when any transaction is opened: nothing may be made. */
const nothingMade: CommandDeps<LeaguesTx> = {
  transaction: () => {
    throw new Error('a transaction was opened');
  },
  events: [],
  log: () => {},
  now: () => 0,
};

const deps = (running: readonly OwnedLeague[], restorable: readonly OwnedLeague[] = []) => ({
  commands: nothingMade,
  ownAccount: { ownedLeagues: async () => ({ running, restorable }) },
  perDay: 2,
  now: () => now,
  newRequestId: () => 'request',
});

describe('timeOrderedId', () => {
  it('is a UUID version 7 that says when it was made', () => {
    const id = timeOrderedId(now);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(madeAtOf(id)).toBe(now);
    expect(madeAtOf('00000000-0000-4000-8000-000000000001')).toBeUndefined();
  });
});

describe('startLeagueFor', () => {
  it('refuses the day’s limit before anything is made, counting deleted leagues too', async () => {
    expect(
      await startLeagueFor('account', fields, deps([owned(now - hour)], [owned(now - 2 * hour)])),
    ).toEqual({ kind: 'refused', codes: ['too-many'] });
  });

  it('does not count leagues made more than a day ago, or ids that tell no time', async () => {
    const old = deps([
      owned(now - 25 * hour),
      { leagueId: crypto.randomUUID(), slug: 's', name: 'n' },
    ]);
    await expect(startLeagueFor('account', fields, old)).rejects.toThrow(
      'a transaction was opened',
    );
  });

  it('refuses a missing name and time zone together, making nothing', async () => {
    expect(
      await startLeagueFor('account', { name: ' ', shortName: '', timeZone: '' }, deps([])),
    ).toEqual({ kind: 'refused', codes: ['name-missing', 'time-zone'] });
  });
});
