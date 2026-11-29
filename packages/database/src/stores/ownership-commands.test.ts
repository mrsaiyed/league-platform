// Step 2.133 part 3 against the real database (O-7, R-17, 0042): the owner offers the
// league to another of its admins, who accepts; until then nothing changes, and the
// database itself refuses any other move of the owner (the trigger, T-707). League B,
// with an offer of its own open, comes out of every command on league A unchanged; B's
// admin cannot answer A's offer; and leaving ends my access to A alone.
import type { PGlite } from '@electric-sql/pglite';
import {
  acceptOwnership,
  declineOwnership,
  leaveLeague,
  offerOwnership,
  withdrawOwnershipOffer,
  type CommandDeps,
  type OwnershipTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import {
  freshSchema,
  newAccount,
  newLeague,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { jobsStore } from './jobs-store.ts';
import { ownershipStore } from './ownership-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<OwnershipTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction<OwnershipTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
    ownership: ownershipStore(scope),
  }));
  deps = { transaction, events: [], log: () => {}, now: () => 0 };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const as = (leagueId: string, accountId: string | null) => ({
  leagueId,
  accountId,
  requestId: 'r-ownership',
});

async function grant(leagueId: string, accountId: string, role = 'admin'): Promise<void> {
  await pglite.query(`insert into role_grants (league_id, account_id, role) values ($1, $2, $3)`, [
    leagueId,
    accountId,
    role,
  ]);
}

type LeagueRow = {
  owner_account_id: string;
  ownership_offered_to_account_id: string | null;
  ownership_offer_owner_stays_admin: boolean | null;
};
async function leagueRow(leagueId: string): Promise<LeagueRow> {
  const { rows } = await pglite.query<LeagueRow>(
    `select owner_account_id, ownership_offered_to_account_id, ownership_offer_owner_stays_admin
     from leagues where id = $1`,
    [leagueId],
  );
  const row = rows[0];
  if (row === undefined) throw new Error('no such league');
  return row;
}

async function activeRoles(leagueId: string, accountId: string): Promise<string[]> {
  const { rows } = await pglite.query<{ role: string }>(
    `select role from role_grants where league_id = $1 and account_id = $2
       and revoked_at is null order by role`,
    [leagueId, accountId],
  );
  return rows.map((row) => row.role);
}

async function actions(leagueId: string): Promise<string[]> {
  const { rows } = await pglite.query<{ action: string }>(
    `select action from activity_log where league_id = $1 and action like 'access.%ownership%'
       or league_id = $1 and action = 'access.leave_league' order by at, id`,
    [leagueId],
  );
  return rows.map((row) => row.action);
}

/** League A with an admin, and league B with an admin and B's own offer open to them. */
async function twoLeagues(): Promise<{
  a: MadeLeague;
  aAdmin: string;
  b: MadeLeague;
  bAdmin: string;
}> {
  const a = await newLeague(pglite);
  const b = await newLeague(pglite);
  const aAdmin = await newAccount(pglite);
  const bAdmin = await newAccount(pglite);
  await grant(a.leagueId, aAdmin);
  await grant(b.leagueId, bAdmin);
  expect(
    await offerOwnership(
      as(b.leagueId, b.ownerId),
      { toAccountId: bAdmin, ownerStaysAdmin: false },
      deps,
    ),
  ).toMatchObject({ ok: true });
  return { a, aAdmin, b, bAdmin };
}

describe('handing a league over, on the real schema (O-7, 0042)', () => {
  it('offers, then the named admin accepts: one owner, the old one an admin, B untouched', async () => {
    const { a, aAdmin, b, bAdmin } = await twoLeagues();
    const bBefore = await leagueRow(b.leagueId);
    const offered = await offerOwnership(
      as(a.leagueId, a.ownerId),
      { toAccountId: aAdmin, ownerStaysAdmin: true },
      deps,
    );
    expect(offered).toMatchObject({ ok: true });
    // Until it is accepted nothing changes but the offer.
    expect(await leagueRow(a.leagueId)).toEqual({
      owner_account_id: a.ownerId,
      ownership_offered_to_account_id: aAdmin,
      ownership_offer_owner_stays_admin: true,
    });
    expect(await acceptOwnership(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({ ok: true });
    expect(await leagueRow(a.leagueId)).toEqual({
      owner_account_id: aAdmin,
      ownership_offered_to_account_id: null,
      ownership_offer_owner_stays_admin: null,
    });
    expect(await activeRoles(a.leagueId, aAdmin)).toEqual([]);
    expect(await activeRoles(a.leagueId, a.ownerId)).toEqual(['admin']);
    expect(await actions(a.leagueId)).toEqual([
      'access.offer_ownership',
      'access.accept_ownership',
    ]);
    expect(await leagueRow(b.leagueId)).toEqual(bBefore);
    expect(await activeRoles(b.leagueId, bAdmin)).toEqual(['admin']);
  });

  it("refuses another league's admin, a second offer, and an offer to a non-admin", async () => {
    const { a, aAdmin, b, bAdmin } = await twoLeagues();
    const editor = await newAccount(pglite);
    await grant(a.leagueId, editor, 'editor');
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: bAdmin }, deps),
    ).toMatchObject({ ok: false, error: { code: 'not-an-admin' } });
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: editor }, deps),
    ).toMatchObject({ ok: false, error: { code: 'not-an-admin' } });
    // Only the owner offers.
    expect(
      await offerOwnership(as(a.leagueId, aAdmin), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: true });
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: false, error: { code: 'offer-open' } });
    // B's admin, whom B's own offer names, cannot take A's; nor can the owner.
    for (const who of [bAdmin, a.ownerId, null]) {
      expect(await acceptOwnership(as(a.leagueId, who), {}, deps)).toMatchObject({ ok: false });
      expect(await declineOwnership(as(a.leagueId, who), {}, deps)).toMatchObject({ ok: false });
    }
    expect((await leagueRow(a.leagueId)).owner_account_id).toBe(a.ownerId);
    expect((await leagueRow(b.leagueId)).owner_account_id).toBe(b.ownerId);
    // Declined or withdrawn, the offer is gone and the owner is the same.
    expect(await declineOwnership(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({ ok: true });
    expect(await acceptOwnership(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({ ok: false });
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: true });
    expect(await withdrawOwnershipOffer(as(a.leagueId, a.ownerId), {}, deps)).toMatchObject({
      ok: true,
    });
    expect(await leagueRow(a.leagueId)).toMatchObject({
      owner_account_id: a.ownerId,
      ownership_offered_to_account_id: null,
    });
    expect((await leagueRow(b.leagueId)).ownership_offered_to_account_id).toBe(bAdmin);
  });

  it('the database refuses a bare change of owner, and a hand-over to one no longer an admin', async () => {
    const { a, aAdmin } = await twoLeagues();
    await expect(
      pglite.query(`update leagues set owner_account_id = $1 where id = $2`, [aAdmin, a.leagueId]),
    ).rejects.toThrow(/owner changes only to the admin its open offer names/);
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: true });
    await pglite.query(
      `update role_grants set revoked_at = now() where league_id = $1 and account_id = $2`,
      [a.leagueId, aAdmin],
    );
    await expect(
      pglite.query(
        `update leagues set owner_account_id = $1, ownership_offered_to_account_id = null,
           ownership_offered_at = null, ownership_offer_owner_stays_admin = null
         where id = $2`,
        [aAdmin, a.leagueId],
      ),
    ).rejects.toThrow(/owner changes only to the admin its open offer names/);
    expect(await acceptOwnership(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-an-admin' },
    });
    expect((await leagueRow(a.leagueId)).owner_account_id).toBe(a.ownerId);
  });
});

describe('leaving a league, on the real schema (R-17)', () => {
  it('ends my grants and the offer to me in this league only; the owner cannot leave', async () => {
    const { a, aAdmin, b } = await twoLeagues();
    await grant(b.leagueId, aAdmin, 'editor');
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: true });
    expect(await leaveLeague(as(a.leagueId, a.ownerId), {}, deps)).toMatchObject({
      ok: false,
      error: { code: 'owner-cannot-leave' },
    });
    expect(await leaveLeague(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({
      ok: true,
      value: { endedGrants: 1, endedOffer: true },
    });
    expect(await activeRoles(a.leagueId, aAdmin)).toEqual([]);
    expect((await leagueRow(a.leagueId)).ownership_offered_to_account_id).toBeNull();
    expect(await activeRoles(b.leagueId, aAdmin)).toEqual(['editor']);
    expect(await actions(a.leagueId)).toEqual(['access.offer_ownership', 'access.leave_league']);
  });
});
