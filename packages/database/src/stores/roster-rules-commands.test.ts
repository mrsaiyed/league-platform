// Step 2.138's roster rules against the real database (S-41): the season's largest size
// refuses growth for everyone, the lock date (in the league's own day) leaves rosters to
// the owner and admins (a program admin too), who still change them after it. The walk-up
// from the scorer's table, refused by
// neither, is in table-players-commands.test.ts; the race, on two connections, in
// tests/real-postgres/roster-size-race.test.ts.
import type { PGlite } from '@electric-sql/pglite';
import { defaultSeasonRules } from '@srleagues/contracts';
import {
  addToRoster,
  changeRosterEntry,
  markLeft,
  reorderRoster,
  type CommandDeps,
  type Job,
  type TeamsTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import {
  freshSchema,
  newAccount,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newTeam,
  one,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { teamsStore } from './teams-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<TeamsTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(db, (scope) => ({
    jobs: { enqueue: async (_job: Job) => {} },
    teams: teamsStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  deps = { transaction, events: [], log: () => {}, now: () => 0 };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

/** The league's today in its own time zone, as the database works it out. */
async function leagueToday(leagueId: string): Promise<string> {
  const row = await one<{ today: string }>(
    pglite,
    `select to_char((now() at time zone time_zone)::date, 'YYYY-MM-DD') as today
     from leagues where id = $1`,
    [leagueId],
  );
  return row.today;
}

async function grant(leagueId: string, role: string, scope: { type: string; id: string | null }) {
  const accountId = await newAccount(pglite);
  await pglite.query(
    `insert into role_grants (league_id, account_id, role, scope_type, scope_id)
     values ($1, $2, $3, $4, $5)`,
    [leagueId, accountId, role, scope.type, scope.id],
  );
  return accountId;
}

async function league(rosters: { maxSize?: number; locksOn?: 'today' | 'tomorrow' }) {
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const today = await leagueToday(made.leagueId);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  const d = defaultSeasonRules();
  const locksOn =
    rosters.locksOn === undefined ? null : rosters.locksOn === 'today' ? today : tomorrow;
  await pglite.query('update seasons set rules = $2 where id = $1', [
    seasonId,
    JSON.stringify({
      ...d,
      rosters: { ...d.rosters, maxSize: rosters.maxSize ?? null, locksOn },
    }),
  ]);
  const teamId = await newTeam(pglite, made.leagueId, seasonId);
  const entries: string[] = [];
  for (let n = 0; n < 2; n++) {
    const personId = await newPerson(pglite, made.leagueId);
    entries.push(await newRosterEntry(pglite, made.leagueId, teamId, personId));
  }
  const as = (accountId: string) => ({ leagueId: made.leagueId, accountId, requestId: 'r-1' });
  const newcomer = () => newPerson(pglite, made.leagueId);
  return { ...made, seasonId, teamId, entries, as, newcomer };
}

const rosterCount = async (teamId: string) =>
  (
    await one<{ n: number }>(
      pglite,
      'select count(*)::int as n from roster_entries where team_id = $1 and left_on is null',
      [teamId],
    )
  ).n;

const versionOf = async (entryId: string) =>
  (
    await one<{ version: number }>(pglite, 'select version from roster_entries where id = $1', [
      entryId,
    ])
  ).version;

describe('the roster rules on the database (S-41)', () => {
  it('refuses the owner a player past the largest size, and lets a coach on', async () => {
    const l = await league({ maxSize: 2 });
    const add = async (role: 'player' | 'coach') =>
      addToRoster(l.as(l.ownerId), { teamId: l.teamId, personId: await l.newcomer(), role }, deps);
    expect(await add('player')).toMatchObject({ ok: false, error: { code: 'roster-full' } });
    expect(await add('coach')).toMatchObject({ ok: true });
    expect(await rosterCount(l.teamId)).toBe(3);
  });

  it('from the lock date on, the owner, an admin and a program admin still change rosters', async () => {
    // Today no one else may change a roster at all: a coach's or captain's grant is for
    // their own team, which the roster commands do not yet accept (stage 4), and a club
    // admin's scope is not available yet (0004). Core's roster-rules.test.ts refuses one
    // who holds `rosters.manage` without `season.settings` once rosters are locked.
    const l = await league({ locksOn: 'today' });
    const admin = await grant(l.leagueId, 'admin', { type: 'league', id: null });
    const programAdmin = await grant(l.leagueId, 'admin', {
      type: 'program',
      id: l.defaultProgramId,
    });
    const who = l.as(admin);
    expect(
      await changeRosterEntry(
        who,
        { rosterEntryId: l.entries[0]!, version: 1, jerseyNumber: '9' },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect(
      await reorderRoster(
        who,
        { teamId: l.teamId, rosterEntryIds: [l.entries[1]!, l.entries[0]!] },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect(
      await markLeft(
        who,
        {
          rosterEntryId: l.entries[0]!,
          version: await versionOf(l.entries[0]!),
          leftOn: await leagueToday(l.leagueId),
        },
        deps,
      ),
    ).toMatchObject({ ok: true });
    for (const accountId of [l.ownerId, admin, programAdmin]) {
      const who = l.as(accountId);
      expect(
        await addToRoster(who, { teamId: l.teamId, personId: await l.newcomer() }, deps),
      ).toMatchObject({ ok: true });
    }
    expect(await rosterCount(l.teamId)).toBe(4);
  });
});
