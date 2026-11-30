// Tests of what the season's roster rules do (S-41, step 2.138) on the module's in-memory
// storage: the largest size refuses growth, the lock date leaves rosters to the owner and
// admins, the smallest size only warns. The same against the real database, with the
// walk-up from the scorer's table and the race, are in packages/database.
import { defaultSeasonRules } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { Grant } from '../access/index.ts';
import {
  entry,
  entryUuid,
  memoryTeams,
  ownerId,
  person,
  personUuid,
  programAdminGrant,
  programAdminId,
  seasonId,
  seasons,
  team,
  teamUuid,
} from './memory-teams.test-helper.ts';
import { addToRoster } from './commands/add-to-roster.ts';
import { changeRosterEntry } from './commands/change-roster-entry.ts';
import { markLeft } from './commands/mark-left.ts';
import { putBackOnRoster } from './commands/put-back-on-roster.ts';
import { reorderRoster } from './commands/reorder-roster.ts';
import { belowSmallest, lockedOn, rosterSize } from './roster-rules.ts';

const captainId = '01900000-0000-7000-8000-0000000000b7';
/** A captain: holds `rosters.manage` but not `season.settings` (P4 §4). */
const captainGrant: Grant = {
  id: '01900000-0000-7000-8000-0000000000f7',
  accountId: captainId,
  role: 'captain',
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
};

function withRosters(rosters: { minSize?: number; maxSize?: number; locksOn?: string }) {
  const d = defaultSeasonRules();
  const rules = { ...d, rosters: { ...d.rosters, ...rosters } };
  return seasons.map((s) => (s.id === seasonId ? { ...s, rules } : s));
}

const world = (rosters: Parameters<typeof withRosters>[0], roster = [entry(1), entry(2)]) =>
  memoryTeams({
    seasons: withRosters(rosters),
    teams: [team(1)],
    people: [person(1), person(2), person(3), person(4)],
    roster,
    grants: [programAdminGrant, captainGrant],
  });

describe('the largest roster size (S-41)', () => {
  it('refuses a player past it, for the owner too, and lets a coach on', async () => {
    const { db, deps, as } = world({ maxSize: 2 });
    const add = (personN: number, role?: 'player' | 'coach') =>
      addToRoster(
        as(ownerId),
        { teamId: teamUuid(1), personId: personUuid(personN), ...(role ? { role } : {}) },
        deps,
      );
    expect(await add(3)).toMatchObject({ ok: false, error: { code: 'roster-full' } });
    expect(await add(3, 'coach')).toMatchObject({ ok: true });
    expect(db.state.roster).toHaveLength(3);
    // The coach does not count; making them a player would grow the roster past it.
    const coach = db.state.roster[2]!;
    expect(
      await changeRosterEntry(
        as(ownerId),
        { rosterEntryId: coach.id, version: coach.version, role: 'player' },
        deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'roster-full' } });
  });

  it('counts only those still on the team, and refuses putting one back past it', async () => {
    const { deps, as } = world({ maxSize: 2 }, [
      entry(1),
      entry(2, { leftOn: '2026-10-01' }),
      entry(3),
    ]);
    expect(
      await putBackOnRoster(
        as(ownerId),
        { teamId: teamUuid(1), rosterEntryId: entryUuid(2), version: 1 },
        deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'roster-full' } });
    const room = world({ maxSize: 3 }, [entry(1), entry(2, { leftOn: '2026-10-01' }), entry(3)]);
    expect(
      await putBackOnRoster(
        as(ownerId),
        { teamId: teamUuid(1), rosterEntryId: entryUuid(2), version: 1 },
        room.deps,
      ),
    ).toMatchObject({ ok: true });
  });

  it('under the smallest size is a warning only: leaving is not refused', async () => {
    const { deps, as } = world({ minSize: 2 });
    const left = await markLeft(
      as(ownerId),
      { rosterEntryId: entryUuid(1), version: 1, leftOn: '2026-11-01' },
      deps,
    );
    expect(left).toMatchObject({ ok: true });
    const rules = { minSize: 2, maxSize: null, locksOn: null };
    expect(belowSmallest(rosterSize([{ leftOn: null, role: 'player' }]), rules)).toBe(true);
    expect(belowSmallest(2, rules)).toBe(false);
    expect(belowSmallest(0, { ...rules, minSize: null })).toBe(false);
  });
});

describe('the lock date (S-41)', () => {
  it('is locked from the day after the lock date, in the league’s own day (S-194)', () => {
    const rules = { minSize: null, maxSize: null, locksOn: '2026-11-15' };
    expect(lockedOn(rules, '2026-11-14')).toBe(false);
    expect(lockedOn(rules, '2026-11-15')).toBe(false);
    expect(lockedOn(rules, '2026-11-16')).toBe(true);
    expect(lockedOn({ ...rules, locksOn: null }, '2030-01-01')).toBe(false);
  });

  it('leaves rosters to the owner and admins once locked; a captain is refused each change', async () => {
    const { db, deps, as } = world({ locksOn: '2026-11-14' });
    const captain = as(captainId);
    const add = { teamId: teamUuid(1), personId: personUuid(3) };
    expect(await addToRoster(captain, add, deps)).toMatchObject({
      error: { code: 'roster-locked' },
    });
    expect(
      await changeRosterEntry(
        captain,
        { rosterEntryId: entryUuid(1), version: 1, jerseyNumber: '7' },
        deps,
      ),
    ).toMatchObject({ error: { code: 'roster-locked' } });
    expect(
      await markLeft(
        captain,
        { rosterEntryId: entryUuid(1), version: 1, leftOn: '2026-11-15' },
        deps,
      ),
    ).toMatchObject({ error: { code: 'roster-locked' } });
    expect(
      await reorderRoster(
        captain,
        { teamId: teamUuid(1), rosterEntryIds: [entryUuid(2), entryUuid(1)] },
        deps,
      ),
    ).toMatchObject({ error: { code: 'roster-locked' } });
    expect(db.state.roster).toHaveLength(2);
    expect(db.state.activity).toEqual([]);
    // The owner and an admin of the season's program still change it.
    expect(await addToRoster(as(ownerId), add, deps)).toMatchObject({ ok: true });
    expect(
      await addToRoster(as(programAdminId), { teamId: teamUuid(1), personId: personUuid(4) }, deps),
    ).toMatchObject({ ok: true });
  });

  it('lets a captain change the roster the day before it locks', async () => {
    const { deps, as } = world({ locksOn: '2026-11-16' });
    expect(
      await addToRoster(as(captainId), { teamId: teamUuid(1), personId: personUuid(3) }, deps),
    ).toMatchObject({ ok: true });
  });
});
