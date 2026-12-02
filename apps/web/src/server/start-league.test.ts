// What "Start a league" does apart from Next.js (step 2.289): the id it picks, and that a
// refusal of the form makes nothing. The day's limit is the command's, counted in its own
// transaction (core's start-league.test.ts; the race on the real database in
// packages/database's start-league-race.test.ts); the whole path in a real browser
// (tests/browser/start-a-league-test.mjs).
import type { CommandDeps, LeaguesTx } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { startLeagueFor, timeOrderedId } from './start-league.ts';

const now = Date.UTC(2026, 11, 2, 12);

/** Command deps that fail the test when any transaction is opened: nothing may be made. */
const nothingMade: CommandDeps<LeaguesTx> = {
  transaction: () => {
    throw new Error('a transaction was opened');
  },
  events: [],
  log: () => {},
  now: () => 0,
};

const deps = { commands: nothingMade, perDay: 2, now: () => now, newRequestId: () => 'request' };

describe('timeOrderedId', () => {
  it('is a UUID version 7 whose first 48 bits are when it was made', () => {
    const id = timeOrderedId(now);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(Number.parseInt(id.replace(/-/g, '').slice(0, 12), 16)).toBe(now);
  });
});

describe('startLeagueFor', () => {
  it('refuses a missing name and time zone together, making nothing', async () => {
    expect(
      await startLeagueFor('account', { name: ' ', shortName: '', timeZone: '' }, deps),
    ).toEqual({ kind: 'refused', codes: ['name-missing', 'time-zone'] });
  });

  it('opens the command’s transaction for a form that passes, the count being the command’s', async () => {
    const fields = { name: 'Lakeside Schools', shortName: '', timeZone: 'America/Chicago' };
    await expect(startLeagueFor('account', fields, deps)).rejects.toThrow(
      'a transaction was opened',
    );
  });
});
