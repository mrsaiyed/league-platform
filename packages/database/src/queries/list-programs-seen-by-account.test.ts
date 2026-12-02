// listProgramsSeenByAccount (the look of step 2.292, finding 1): the isolation case of the
// sports read behind "Your leagues". A stranger's account asking about a draft league gets
// nothing; its owner, a role in force and a current roster place get its programs; anyone
// signed in gets a published or archived league's; no account gets nothing; and never a
// program of another league.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newAccount,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newTeam,
  one,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { listProgramsSeenByAccount } from './list-programs-seen-by-account.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let draft: MadeLeague;
let other: MadeLeague;
let stranger: string;
let admin: string;
let revoked: string;
let player: string;

const idsAs = async (accountId: string | null, leagueId: string) =>
  (
    await withTransaction(
      db,
      accountId === null ? { leagueId } : { leagueId, accountId },
      (scope) => listProgramsSeenByAccount(scope),
    )
  ).map((program) => program.id);

beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  draft = await newLeague(pglite);
  other = await newLeague(pglite);
  stranger = await newAccount(pglite);
  admin = await newAccount(pglite);
  revoked = await newAccount(pglite);
  player = await newAccount(pglite);
  await pglite.query(
    `insert into role_grants (league_id, account_id, role, revoked_at) values
       ($1, $2, 'admin', null), ($1, $3, 'admin', now()), ($4, $5, 'admin', null)`,
    [draft.leagueId, admin, revoked, other.leagueId, stranger],
  );
  const profile = await one<{ id: string }>(
    pglite,
    "insert into profiles (first_name, last_name) values ('Made-up', 'Player') returning id",
  );
  await pglite.query(
    "insert into profile_access (account_id, profile_id, relation) values ($1, $2, 'self')",
    [player, profile.id],
  );
  const season = await newSeason(pglite, draft.leagueId, draft.defaultProgramId);
  const team = await newTeam(pglite, draft.leagueId, season);
  const person = await newPerson(pglite, draft.leagueId, { profileId: profile.id });
  await newRosterEntry(pglite, draft.leagueId, team, person);
});

afterAll(async () => {
  await pglite.close();
});

describe('listProgramsSeenByAccount', () => {
  it("gives a stranger's account nothing of a draft league", async () => {
    // The stranger is an admin of another league, and of no role in this one.
    expect(await idsAs(stranger, draft.leagueId)).toEqual([]);
    expect(await idsAs(revoked, draft.leagueId)).toEqual([]);
    expect(await idsAs(null, draft.leagueId)).toEqual([]);
  });

  it('gives the owner, a role in force and a roster place the league’s programs', async () => {
    for (const account of [draft.ownerId, admin, player]) {
      expect(await idsAs(account, draft.leagueId)).toEqual([draft.defaultProgramId]);
    }
  });

  it('gives anyone signed in a published or archived league’s programs, not a suspended one’s', async () => {
    for (const status of ['live', 'archived']) {
      await pglite.query('update leagues set status = $1 where id = $2', [status, draft.leagueId]);
      expect(await idsAs(revoked, draft.leagueId)).toEqual([draft.defaultProgramId]);
    }
    await pglite.query("update leagues set status = 'suspended' where id = $1", [draft.leagueId]);
    expect(await idsAs(revoked, draft.leagueId)).toEqual([]);
    await pglite.query("update leagues set status = 'draft' where id = $1", [draft.leagueId]);
  });

  it('never gives a program of another league', async () => {
    expect(await idsAs(stranger, other.leagueId)).toEqual([other.defaultProgramId]);
    expect(await idsAs(admin, other.leagueId)).toEqual([]);
  });
});
