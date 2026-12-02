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
  readOwnershipOffer,
  revokeGrant,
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
  newGame,
  newLeague,
  newProgram,
  newSeason,
  newStage,
  newTeam,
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
  site_show_contact_email: boolean;
};
async function leagueRow(leagueId: string): Promise<LeagueRow> {
  const { rows } = await pglite.query<LeagueRow>(
    `select owner_account_id, ownership_offered_to_account_id, ownership_offer_owner_stays_admin,
       site_show_contact_email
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
    // Both leagues show their contact email; only A's is unticked by A's hand-over (S-290).
    await pglite.query(`update leagues set site_show_contact_email = true where id in ($1, $2)`, [
      a.leagueId,
      b.leagueId,
    ]);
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
      site_show_contact_email: true,
    });
    expect(await acceptOwnership(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({ ok: true });
    expect(await leagueRow(a.leagueId)).toEqual({
      owner_account_id: aAdmin,
      ownership_offered_to_account_id: null,
      ownership_offer_owner_stays_admin: null,
      site_show_contact_email: false,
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
    // No longer in the league, and the offer to them reads as none (T-715): refused.
    expect(await acceptOwnership(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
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

  it('leaving ends an offer naming me even when it reads as none (my admin grant gone)', async () => {
    const { a, aAdmin } = await twoLeagues();
    await grant(a.leagueId, aAdmin, 'editor');
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: true });
    // Their league-wide admin grant ends without touching the league row: the offer now
    // reads as none (T-715), but its columns still name them.
    await pglite.query(
      `update role_grants set revoked_at = now()
       where league_id = $1 and account_id = $2 and role = 'admin'`,
      [a.leagueId, aAdmin],
    );
    expect(await readOwnershipOffer(as(a.leagueId, a.ownerId), {}, deps)).toMatchObject({
      value: { offer: null },
    });
    expect(await leaveLeague(as(a.leagueId, aAdmin), {}, deps)).toMatchObject({
      ok: true,
      value: { endedGrants: 1, endedOffer: true },
    });
    expect((await leagueRow(a.leagueId)).ownership_offered_to_account_id).toBeNull();
  });

  it('a scorer leaving mid-game: off their games, the lease given up, what they scored kept (T-716)', async () => {
    const { a, aAdmin } = await twoLeagues();
    const scorer = await newAccount(pglite);
    await grant(a.leagueId, scorer, 'scorekeeper');
    const seasonId = await newSeason(pglite, a.leagueId, await newProgram(pglite, a.leagueId));
    const teams = {
      leagueId: a.leagueId,
      seasonId,
      stageId: await newStage(pglite, a.leagueId, seasonId),
      homeTeamId: await newTeam(pglite, a.leagueId, seasonId),
      awayTeamId: await newTeam(pglite, a.leagueId, seasonId),
    };
    const live = await newGame(pglite, { ...teams, columns: { capture_mode: 'live' } });
    const later = await newGame(pglite, { ...teams, columns: {} });
    for (const [game, who] of [
      [live, scorer],
      [later, scorer],
      [later, aAdmin],
    ] as const) {
      await pglite.query(
        'insert into game_assignments (league_id, game_id, account_id) values ($1, $2, $3)',
        [a.leagueId, game, who],
      );
    }
    await pglite.query(
      `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
       values ($1, $2, $3, 'tablet', now() + interval '2 minutes')`,
      [a.leagueId, live, scorer],
    );
    expect(await leaveLeague(as(a.leagueId, scorer), {}, deps)).toMatchObject({
      ok: true,
      value: { endedGrants: 1, endedAssignments: 2, endedLeases: 1 },
    });
    const left = await pglite.query<{ account_id: string }>(
      'select account_id from game_assignments where league_id = $1',
      [a.leagueId],
    );
    expect(left.rows).toEqual([{ account_id: aAdmin }]);
    const leases = await pglite.query('select id from scoring_sessions where game_id = $1', [live]);
    expect(leases.rows).toEqual([]);
    // Another scorer can take the game over at once: the one lease per game is free.
    await pglite.query(
      `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
       values ($1, $2, $3, 'phone', now() + interval '2 minutes')`,
      [a.leagueId, live, aAdmin],
    );
    const games = await pglite.query('select id from games where id = $1', [live]);
    expect(games.rows).toHaveLength(1);
  });
});

describe('removing a scorer ends their scoring in that league only (step 2.63 fix B, T-716)', () => {
  it("revoking A's last scoring right ends A's assignments and lease, B's stay", async () => {
    const { a, aAdmin, b } = await twoLeagues();
    const scorer = await newAccount(pglite);
    await grant(a.leagueId, scorer, 'scorekeeper');
    await grant(b.leagueId, scorer, 'scorekeeper');
    const gameIn = async (leagueId: string): Promise<string> => {
      const seasonId = await newSeason(pglite, leagueId, await newProgram(pglite, leagueId));
      const game = await newGame(pglite, {
        leagueId,
        seasonId,
        stageId: await newStage(pglite, leagueId, seasonId),
        homeTeamId: await newTeam(pglite, leagueId, seasonId),
        awayTeamId: await newTeam(pglite, leagueId, seasonId),
        columns: { capture_mode: 'live' },
      });
      await pglite.query(
        'insert into game_assignments (league_id, game_id, account_id) values ($1, $2, $3)',
        [leagueId, game, scorer],
      );
      await pglite.query(
        `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
         values ($1, $2, $3, 'tablet', now() + interval '2 minutes')`,
        [leagueId, game, scorer],
      );
      return game;
    };
    await gameIn(a.leagueId);
    await gameIn(b.leagueId);
    const { rows } = await pglite.query<{ id: string }>(
      'select id from role_grants where league_id = $1 and account_id = $2',
      [a.leagueId, scorer],
    );
    const grantId = rows[0]?.id ?? '';
    expect(await revokeGrant(as(a.leagueId, aAdmin), { grantId }, deps)).toMatchObject({
      ok: true,
      value: { grantId, endedAssignments: 1, endedLeases: 1 },
    });
    const count = async (table: string, leagueId: string): Promise<number> =>
      (
        await pglite.query(`select 1 from ${table} where league_id = $1 and account_id = $2`, [
          leagueId,
          scorer,
        ])
      ).rows.length;
    expect(await count('game_assignments', a.leagueId)).toBe(0);
    expect(await count('scoring_sessions', a.leagueId)).toBe(0);
    // League B's assignment and lease are untouched: removal in A reaches A alone.
    expect(await count('game_assignments', b.leagueId)).toBe(1);
    expect(await count('scoring_sessions', b.leagueId)).toBe(1);
  });

  it("a scorer of two programs removed from one: only that program's games end (fix D, S-271)", async () => {
    const { a, aAdmin } = await twoLeagues();
    const scorer = await newAccount(pglite);
    const scoredIn = async (programId: string): Promise<string> => {
      const { rows } = await pglite.query<{ id: string }>(
        `insert into role_grants (league_id, account_id, role, scope_type, scope_id)
         values ($1, $2, 'scorekeeper', 'program', $3) returning id`,
        [a.leagueId, scorer, programId],
      );
      const seasonId = await newSeason(pglite, a.leagueId, programId);
      const game = await newGame(pglite, {
        leagueId: a.leagueId,
        seasonId,
        stageId: await newStage(pglite, a.leagueId, seasonId),
        homeTeamId: await newTeam(pglite, a.leagueId, seasonId),
        awayTeamId: await newTeam(pglite, a.leagueId, seasonId),
        columns: { capture_mode: 'live' },
      });
      await pglite.query(
        'insert into game_assignments (league_id, game_id, account_id) values ($1, $2, $3)',
        [a.leagueId, game, scorer],
      );
      await pglite.query(
        `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
         values ($1, $2, $3, 'tablet', now() + interval '2 minutes')`,
        [a.leagueId, game, scorer],
      );
      return rows[0]?.id ?? '';
    };
    await scoredIn(await newProgram(pglite, a.leagueId));
    const lost = await scoredIn(await newProgram(pglite, a.leagueId));
    expect(await revokeGrant(as(a.leagueId, aAdmin), { grantId: lost }, deps)).toMatchObject({
      ok: true,
      value: { grantId: lost, endedAssignments: 1, endedLeases: 1 },
    });
    const left = async (table: string): Promise<string[]> =>
      (
        await pglite.query<{ program_id: string }>(
          `select s.program_id from ${table} t join games g on g.id = t.game_id
           join seasons s on s.id = g.season_id where t.league_id = $1 and t.account_id = $2`,
          [a.leagueId, scorer],
        )
      ).rows.map((row) => row.program_id);
    const kept = (
      await pglite.query<{ scope_id: string }>(
        'select scope_id from role_grants where account_id = $1 and revoked_at is null',
        [scorer],
      )
    ).rows.map((row) => row.scope_id);
    expect(kept).toHaveLength(1);
    expect(await left('game_assignments')).toEqual(kept);
    expect(await left('scoring_sessions')).toEqual(kept);
  });
});

describe('an offer ends with what should end it (T-715)', () => {
  it('removing the named admin ends the offer in the same transaction', async () => {
    const { a, aAdmin } = await twoLeagues();
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: true });
    const { rows } = await pglite.query<{ id: string }>(
      'select id from role_grants where league_id = $1 and account_id = $2',
      [a.leagueId, aAdmin],
    );
    const grantId = rows[0]?.id ?? '';
    expect(await revokeGrant(as(a.leagueId, a.ownerId), { grantId }, deps)).toMatchObject({
      ok: true,
    });
    expect((await leagueRow(a.leagueId)).ownership_offered_to_account_id).toBeNull();
  });

  it('an offer whose admin is gone by other means reads as none and can be replaced', async () => {
    const { a, aAdmin } = await twoLeagues();
    const other = await newAccount(pglite);
    await grant(a.leagueId, other);
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: aAdmin }, deps),
    ).toMatchObject({ ok: true });
    // As an erasure ends the grants, without touching the league row.
    await pglite.query(
      'update role_grants set revoked_at = now() where league_id = $1 and account_id = $2',
      [a.leagueId, aAdmin],
    );
    expect(await readOwnershipOffer(as(a.leagueId, a.ownerId), {}, deps)).toMatchObject({
      ok: true,
      value: { isOwner: true, offer: null },
    });
    expect(await withdrawOwnershipOffer(as(a.leagueId, a.ownerId), {}, deps)).toMatchObject({
      error: { code: 'no-open-offer' },
    });
    expect(
      await offerOwnership(as(a.leagueId, a.ownerId), { toAccountId: other }, deps),
    ).toMatchObject({ ok: true });
    expect((await leagueRow(a.leagueId)).ownership_offered_to_account_id).toBe(other);
  });
});
