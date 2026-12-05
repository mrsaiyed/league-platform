// eraseAccount (record 052, T-52, T-220): the account set for the transaction is
// emptied in place; its own profiles, grants, game assignments, scoring sessions and
// sign-in rows go, its accepted invitations lose the address; nothing else changes.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newAccount,
  newGame,
  newLeague,
  newPerson,
  newRosterEntry,
  newSeason,
  newStage,
  newTeam,
  one,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { eraseAccount } from './erase-account.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let a: MadeLeague;
let b: MadeLeague;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  a = await newLeague(pglite);
  b = await newLeague(pglite);
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const erase = (accountId: string) =>
  withTransaction(db, { accountId }, (scope) => eraseAccount(scope));

async function profileFor(accountId: string, relation: 'self' | 'guardian', profileId?: string) {
  const id =
    profileId ??
    (
      await one<{ id: string }>(
        pglite,
        "insert into profiles (first_name, last_name) values ('Made', 'Up') returning id",
      )
    ).id;
  await pglite.query(
    'insert into profile_access (account_id, profile_id, relation) values ($1, $2, $3)',
    [accountId, id, relation],
  );
  return id;
}

const count = async (sql: string, params: unknown[]) =>
  (await one<{ n: number }>(pglite, `select count(*)::int as n from (${sql}) as rows`, params)).n;

/** A live game in the league, ready to be assigned and scored. */
async function liveGame(league: MadeLeague) {
  const seasonId = await newSeason(pglite, league.leagueId, league.defaultProgramId);
  return newGame(pglite, {
    leagueId: league.leagueId,
    seasonId,
    stageId: await newStage(pglite, league.leagueId, seasonId),
    homeTeamId: await newTeam(pglite, league.leagueId, seasonId),
    awayTeamId: await newTeam(pglite, league.leagueId, seasonId),
    columns: { status: 'live', capture_mode: 'live', home_score: 0, away_score: 0 },
  });
}

/** Assigns the account to the game and lets it hold the game's scoring session. */
async function scoring(league: MadeLeague, gameId: string, accountId: string) {
  await pglite.query(
    'insert into game_assignments (league_id, game_id, account_id) values ($1, $2, $3)',
    [league.leagueId, gameId, accountId],
  );
  await pglite.query(
    `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
     values ($1, $2, $3, 'tablet-1', now() + interval '2 minutes')`,
    [league.leagueId, gameId, accountId],
  );
}

let tokens = 0;
const tokenHash = () => (++tokens).toString(16).padStart(64, '0');

/** An invitation in the league to `email`, accepted by `acceptedBy` if given. */
async function invitation(league: MadeLeague, email: string, acceptedBy?: string) {
  return (
    await one<{ id: string }>(
      pglite,
      `insert into invitations (league_id, email, role, token_hash, expires_at,
         accepted_at, accepted_by_account_id)
       values ($1, $2, 'scorekeeper', $3, now() + interval '7 days',
         case when $4::uuid is null then null else now() end, $4::uuid)
       returning id`,
      [league.leagueId, email, tokenHash(), acceptedBy ?? null],
    )
  ).id;
}

/** The sign-in store's rows for one sign-in user and address, as the store would write them. */
async function signInRows(signInId: string, email: string, sessionId: string) {
  const [requestId, guessId, ticket] = [
    crypto.randomUUID(),
    crypto.randomUUID(),
    crypto.randomUUID(),
  ];
  await pglite.query(`insert into sign_in.users (user_id) values ($1)`, [signInId]);
  await pglite.query(`insert into sign_in.devices (user_id, device_id) values ($1, 'device-1')`, [
    signInId,
  ]);
  await pglite.query(
    `insert into sign_in.sessions (session_id, user_id, device_label, signed_in_at,
       last_active_at, last_sign_in_at, access_token_hash, access_expires_at, refresh_token_hash)
     values ($1, $2, 'Phone', now(), now(), now(), $1 || '-access', now(), $1 || '-refresh')`,
    [sessionId, signInId],
  );
  await pglite.query(
    `insert into sign_in.refresh_tokens (token_hash, session_id) values ($1 || '-refresh', $1)`,
    [sessionId],
  );
  await pglite.query(
    `insert into sign_in.codes (email, verify_type, expires_at, attempts_left)
     values ($1, 'recovery', now() + interval '10 minutes', 5)`,
    [email],
  );
  await pglite.query(
    `insert into sign_in.email_changes (user_id, new_email, code_hash, expires_at, attempts_left)
     values ($1, 'elsewhere@example.com', 'hash', now() + interval '10 minutes', 5)`,
    [signInId],
  );
  await pglite.query(
    `insert into sign_in.proofs (proof_hash, email, user_id, expires_at, access_token,
       refresh_token, access_expires_at, vendor_session_id)
     values ($1 || '-proof', $2, $3, now() + interval '15 minutes', 'a', 'r', now(), 'v')`,
    [sessionId, email, signInId],
  );
  await pglite.query(
    `insert into sign_in.code_requests (id, scope, subject, asked_at) values ($1, 'email', $2, now())`,
    [requestId, email],
  );
  await pglite.query(
    `insert into sign_in.guesses (id, ticket, scope, subject, counted_at)
     values ($1, $2, 'email', $3, now())`,
    [guessId, ticket, email],
  );
  await pglite.query(
    `insert into sign_in.guess_locks (scope, subject, locked_until, by_guess_id)
     values ('email', $1, now() + interval '15 minutes', $2)`,
    [email, guessId],
  );
}

/** A known device's count, guess and lock under its own subject (T-504). */
async function knownDeviceRows(subject: string) {
  const guessId = crypto.randomUUID();
  await pglite.query(
    `insert into sign_in.code_requests (id, scope, subject, asked_at) values ($1, 'email', $2, now())`,
    [crypto.randomUUID(), subject],
  );
  await pglite.query(
    `insert into sign_in.guesses (id, ticket, scope, subject, counted_at)
     values ($1, $2, 'email', $3, now())`,
    [guessId, crypto.randomUUID(), subject],
  );
  await pglite.query(
    `insert into sign_in.guess_locks (scope, subject, locked_until, by_guess_id)
     values ('email', $1, now() + interval '15 minutes', $2)`,
    [subject, guessId],
  );
}

const limitTables = ['code_requests', 'guesses', 'guess_locks'];

/** How many rows the sign-in store holds for the sign-in user, its session or the address. */
async function signInRowsLeft(signInId: string, email: string, sessionId: string) {
  const byUser = ['users', 'devices', 'sessions', 'proofs', 'email_changes'].map((table) =>
    count(`select 1 from sign_in.${table} where user_id = $1`, [signInId]),
  );
  const byEmail = ['codes', 'proofs'].map((table) =>
    count(`select 1 from sign_in.${table} where lower(email) = lower($1)`, [email]),
  );
  const bySubject = ['code_requests', 'guesses', 'guess_locks'].map((table) =>
    count(`select 1 from sign_in.${table} where scope = 'email' and lower(subject) = lower($1)`, [
      email,
    ]),
  );
  const tokensLeft = count('select 1 from sign_in.refresh_tokens where session_id = $1', [
    sessionId,
  ]);
  return (await Promise.all([...byUser, ...byEmail, ...bySubject, tokensLeft])).reduce(
    (sum, n) => sum + n,
    0,
  );
}

describe('eraseAccount (record 052)', () => {
  it('empties the row in place and removes what is the account’s alone', async () => {
    const signInId = crypto.randomUUID();
    const account = await newAccount(pglite, 'erase-me@example.test');
    await pglite.query(
      "update accounts set sign_in_id = $1, phone = '555-0100', last_seen_at = now() where id = $2",
      [signInId, account],
    );
    const self = await profileFor(account, 'self');
    const child = await profileFor(account, 'guardian');
    const otherParent = await newAccount(pglite);
    const shared = await profileFor(account, 'guardian');
    await profileFor(otherParent, 'guardian', shared);
    // Another account with the same kinds of rows, which must all stay.
    const otherSignInId = crypto.randomUUID();
    await pglite.query('update accounts set sign_in_id = $1 where id = $2', [
      otherSignInId,
      otherParent,
    ]);
    for (const league of [a, b]) {
      for (const holder of [account, otherParent]) {
        await pglite.query(
          "insert into role_grants (league_id, account_id, role) values ($1, $2, 'scorekeeper')",
          [league.leagueId, holder],
        );
        await scoring(league, await liveGame(league), holder);
      }
    }
    // The address it was invited at need not be its account's address.
    const accepted = await invitation(a, 'invited-at@example.test', account);
    const othersAccepted = await invitation(b, 'other-parent@example.test', otherParent);
    const pending = await invitation(b, 'erase-me@example.test');
    // The store's rows by address may be in any case (lower() in erase_account).
    await signInRows(signInId, 'Erase-Me@Example.test', 's-erase');
    await signInRows(otherSignInId, 'other-parent@example.test', 's-other');
    await pglite.query(
      `insert into sign_in.code_requests (id, scope, subject, asked_at)
       values ($1, 'network', '203.0.113.7', now())`,
      [crypto.randomUUID()],
    );

    const knownMine = 'known-device device-made-up-0000000001 Erase-Me@Example.test';
    const knownOthers = 'known-device device-made-up-0000000002 other-parent@example.test';
    // Ends like the address, but is another one.
    const lookalike = 'known-device device-made-up-0000000003 x-erase-me@example.test';
    for (const subject of [knownMine, knownOthers, lookalike]) await knownDeviceRows(subject);

    expect(await erase(account)).toBe('erased');

    expect(
      await one(
        pglite,
        'select email, display_name, phone, last_seen_at, sign_in_id from accounts where id = $1',
        [account],
      ),
    ).toEqual({
      email: `${account}@erased.invalid`,
      display_name: null,
      phone: null,
      last_seen_at: null,
      sign_in_id: null,
    });
    expect(await count('select 1 from profile_access where account_id = $1', [account])).toBe(0);
    expect(await count('select 1 from profiles where id = any($1)', [[self, child]])).toBe(0);
    // A child another account also acts for stays with that account.
    expect(await count('select 1 from profile_access where profile_id = $1', [shared])).toBe(1);
    expect(
      await count('select 1 from role_grants where account_id = $1 and revoked_at is null', [
        account,
      ]),
    ).toBe(0);
    expect(
      await count(
        'select 1 from role_grants where account_id = $1 and revoked_by_account_id = $1',
        [account],
      ),
    ).toBe(2);
    for (const table of ['game_assignments', 'scoring_sessions']) {
      expect(await count(`select 1 from ${table} where account_id = $1`, [account])).toBe(0);
    }
    expect(await one(pglite, 'select email from invitations where id = $1', [accepted])).toEqual({
      email: `${account}@erased.invalid`,
    });
    // An invitation not yet accepted no longer holds the address either (step 2.114,
    // T-529): it takes its own placeholder and is cancelled.
    expect(
      await one(
        pglite,
        'select email, cancelled_at is not null as cancelled from invitations where id = $1',
        [pending],
      ),
    ).toEqual({ email: `${pending}@erased.invalid`, cancelled: true });
    // Its proofs, by sign-in user and by address, its sessions, codes, code requests,
    // guesses and locks are gone; the network's counts stay.
    expect(await signInRowsLeft(signInId, 'erase-me@example.test', 's-erase')).toBe(0);
    expect(await count("select 1 from sign_in.code_requests where scope = 'network'", [])).toBe(1);
    // No limit row holds the address any more, a known device's included (T-504).
    for (const table of limitTables) {
      const holding = `select 1 from sign_in.${table}
        where position(' erase-me@example.test' in ' ' || lower(subject)) > 0`;
      expect(await count(holding, [])).toBe(0);
      for (const kept of [knownOthers, lookalike]) {
        expect(await count(`select 1 from sign_in.${table} where subject = $1`, [kept])).toBe(1);
      }
    }

    // The other parent's account and everything of theirs is untouched.
    expect(
      await count('select 1 from accounts where id = $1 and email like $2 and sign_in_id = $3', [
        otherParent,
        '%@example.test',
        otherSignInId,
      ]),
    ).toBe(1);
    expect(
      await count('select 1 from role_grants where account_id = $1 and revoked_at is null', [
        otherParent,
      ]),
    ).toBe(2);
    for (const table of ['game_assignments', 'scoring_sessions']) {
      expect(await count(`select 1 from ${table} where account_id = $1`, [otherParent])).toBe(2);
    }
    expect(
      await one(pglite, 'select email from invitations where id = $1', [othersAccepted]),
    ).toEqual({ email: 'other-parent@example.test' });
    expect(await signInRowsLeft(otherSignInId, 'other-parent@example.test', 's-other')).toBe(11);
    expect(
      await count('select 1 from sign_in.sessions where user_id = $1 and not ended', [
        otherSignInId,
      ]),
    ).toBe(1);
  });

  it('refuses, changing nothing, while the account owns a league', async () => {
    expect(await erase(a.ownerId)).toBe('owns-a-league');
    expect(
      await count("select 1 from accounts where id = $1 and email like '%@example.test'", [
        a.ownerId,
      ]),
    ).toBe(1);
  });

  it('erases a person on a roster with game lines: emptied in place, the lines and scores kept (T-529)', async () => {
    const address = 'on-a-roster@example.test';
    const account = await newAccount(pglite, address);
    const self = await profileFor(account, 'self');
    const child = await profileFor(account, 'guardian');
    const gameId = await liveGame(a);
    const game = await one<{ home_team_id: string; season_id: string }>(
      pglite,
      'select home_team_id, season_id from games where id = $1',
      [gameId],
    );
    const people = [
      await newPerson(pglite, a.leagueId, { profileId: self }),
      await newPerson(pglite, b.leagueId, { profileId: child }),
    ];
    await pglite.query(
      `update people set contact_email = $2, birth_date = '2012-03-04', public_name = 'Made',
         previous_first_name = 'Old', previous_last_name = 'Name' where id = $1`,
      [people[0], address],
    );
    // A duplicate merged into the person is the same person (T-527).
    const duplicate = await newPerson(pglite, a.leagueId);
    await pglite.query('update people set merged_into_id = $1 where id = $2', [
      people[0],
      duplicate,
    ]);
    await newRosterEntry(pglite, a.leagueId, game.home_team_id, people[0] ?? '', { jersey: '7' });
    await pglite.query(
      `insert into player_game_stats (league_id, game_id, team_id, person_id, played, stats)
       values ($1, $2, $3, $4, true, '{"points": 12}')`,
      [a.leagueId, gameId, game.home_team_id, people[0]],
    );
    await pglite.query('update games set home_score = 12, away_score = 9 where id = $1', [gameId]);
    const invite = (league: MadeLeague, email: string) =>
      one<{ id: string }>(
        pglite,
        `insert into invitations (league_id, email, role, token_hash, expires_at)
         values ($1, $2, 'editor', $3, now() + interval '7 days') returning id`,
        [league.leagueId, email, crypto.randomUUID().replaceAll('-', '').padEnd(64, 'b')],
      );
    const open = await invite(b, address);
    const someoneElse = await invite(b, 'someone-else@example.test');

    expect(await erase(account)).toBe('erased');

    for (const person of [...people, duplicate]) {
      expect(
        await one(
          pglite,
          `select first_name, last_name, public_name, previous_first_name, previous_last_name,
             contact_email, birth_date, profile_id, visibility from people where id = $1`,
          [person],
        ),
      ).toEqual({
        first_name: '',
        last_name: '',
        public_name: null,
        previous_first_name: null,
        previous_last_name: null,
        contact_email: null,
        birth_date: null,
        profile_id: null,
        visibility: 'removed',
      });
    }
    expect(
      await count('select 1 from roster_entries where person_id = $1 and jersey_number = $2', [
        people[0],
        '7',
      ]),
    ).toBe(1);
    expect(
      await one(pglite, 'select stats from player_game_stats where person_id = $1', [people[0]]),
    ).toEqual({ stats: { points: 12 } });
    expect(
      await one(pglite, 'select home_score, away_score from games where id = $1', [gameId]),
    ).toEqual({ home_score: 12, away_score: 9 });
    expect(
      await one(
        pglite,
        'select email, cancelled_at is not null as cancelled from invitations where id = $1',
        [open.id],
      ),
    ).toEqual({ email: `${open.id}@erased.invalid`, cancelled: true });
    expect(
      await one(pglite, 'select email, cancelled_at from invitations where id = $1', [
        someoneElse.id,
      ]),
    ).toEqual({ email: 'someone-else@example.test', cancelled_at: null });
    expect(await count('select 1 from profiles where id = any($1)', [[self, child]])).toBe(0);
    expect(
      await count(
        "select 1 from people where first_name || last_name || coalesce(contact_email, '') ilike '%on-a-roster%'",
        [],
      ),
    ).toBe(0);
  });

  it('lets no one put another address on an invitation never accepted (T-528)', async () => {
    const row = await one<{ id: string }>(
      pglite,
      `insert into invitations (league_id, email, role, token_hash, expires_at)
       values ($1, 'kept@example.test', 'editor', $2, now() + interval '7 days') returning id`,
      [a.leagueId, crypto.randomUUID().replaceAll('-', '').padEnd(64, 'c')],
    );
    await expect(
      pglite.query("update invitations set email = 'other@example.test' where id = $1", [row.id]),
    ).rejects.toThrow('email cannot be changed');
    await expect(
      pglite.query('update invitations set email = $2 where id = $1', [
        row.id,
        `${crypto.randomUUID()}@erased.invalid`,
      ]),
    ).rejects.toThrow('email cannot be changed');
  });

  it('leaves alone the address a Unicode lower() folds its own into (0067, step 2.218)', async () => {
    // U+212A, the Kelvin sign: this database's own lower() folds it into k.
    const kelvin = String.fromCharCode(0x212a);
    const plain = 'keep-erase@example.test';
    const lookAlike = plain.replace('k', kelvin);
    expect(
      await one(pglite, 'select lower($1::text) = lower($2::text) as same', [lookAlike, plain]),
    ).toEqual({ same: true });
    const account = await newAccount(pglite, lookAlike.toUpperCase());
    const othersPending = await invitation(b, plain);
    await pglite.query(
      `insert into sign_in.codes (email, verify_type, expires_at, attempts_left)
       values ($1, 'recovery', now() + interval '10 minutes', 5)`,
      [plain],
    );
    await pglite.query(
      `insert into sign_in.code_requests (id, scope, subject, asked_at)
       values ($1, 'email', $2, now())`,
      [crypto.randomUUID(), plain],
    );
    await expect(erase(account)).resolves.toBe('erased');
    // The other mailbox's invitation, code and count stay as they were.
    expect(
      await one(
        pglite,
        'select email, cancelled_at is null as open from invitations where id = $1',
        [othersPending],
      ),
    ).toEqual({ email: plain, open: true });
    expect(await count('select 1 from sign_in.codes where email = $1', [plain])).toBe(1);
    expect(await count('select 1 from sign_in.code_requests where subject = $1', [plain])).toBe(1);
  });

  it('needs the account set for the transaction', async () => {
    await expect(
      withTransaction(db, { leagueId: a.leagueId }, (scope) => eraseAccount(scope)),
    ).rejects.toThrow('needs a transaction opened for an account');
  });
});
