// Step 2.289 fix 2 (the step's look, M1, M2, L1) on the real database.
//
// M1: public.leagues_started_today (0052) reads every league's activity log, which the
// league fence hides. Run by the app's fenced role, it gets the true count (the function's
// owner sees past the fence). Owned by a role the fence still holds, it must refuse, never
// answer 0: a 0 would let every start through. Without require_view_of_every_league() in
// its body, the second case answers 0 and fails here.
// L1: the lock-then-count is right only at read committed; at any other level it refuses.
// M2: what our staff's removal tool (remove_draft_league, scripts/remove-league.mjs) does
// with a league a person started themselves, its owner signed in: fresh, and after one
// change of the set-up (S-284 says which it takes).
import { setLeagueName, startLeague, type CommandDeps, type LeaguesTx } from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  commandTransaction,
  divisionsStore,
  jobsStore,
  leaguesStore,
  connectPostgresDriver,
  openLeagueMakingTarget,
  previewLeagueRemoval,
  removeLeague,
  type PostgresDriver,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, ca, fresh, makeMadeUpLeague, ownerSession, server } from './server.ts';

const db = appDatabase(2);
let owner: PostgresDriver;
let app: PostgresDriver;

beforeAll(async () => {
  owner = await ownerSession();
  app = await connectPostgresDriver(server.appUrl, { ca });
}, 120_000);
afterAll(async () => {
  await app.close();
  await owner.close();
  await db.close();
});

const deps: CommandDeps<LeaguesTx> = {
  transaction: commandTransaction<LeaguesTx>(db, (scope) => ({
    jobs: jobsStore(scope),
    leagues: leaguesStore(scope),
    divisions: divisionsStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  })),
  events: [],
  log: () => {},
  now: () => 0,
};

const ownerOf = async (league: string) =>
  (
    await owner.query<{ id: string }>(
      'select owner_account_id as id from public.leagues where id = $1',
      [league],
    )
  ).rows[0]!.id;

async function started(person: string, word: string): Promise<{ id: string; slug: string }> {
  const id = randomUUID();
  const slug = `self-${word}`;
  const result = await startLeague(
    { leagueId: id, accountId: person, requestId: randomUUID() },
    {
      slug,
      name: `Made-up Self ${word}`,
      timeZone: 'America/Chicago',
      sportKey: 'basketball',
      perDay: 50,
    },
    deps,
  );
  expect(result).toMatchObject({ ok: true });
  return { id, slug };
}

/**
 * Runs `statements` then the day's count in one transaction of `session`, then rolls it all
 * back. The transaction is set to `person` and to a league of nobody's.
 */
async function countIn(
  session: PostgresDriver,
  person: string,
  statements: readonly string[] = [],
  isolation = 'read committed',
): Promise<number> {
  await session.exec(`begin isolation level ${isolation}`);
  try {
    for (const statement of statements) await session.exec(statement);
    await session.query("select set_config('app.account_id', $1, true)", [person]);
    await session.query("select set_config('app.league_id', $1, true)", [randomUUID()]);
    const { rows } = await session.query<{ n: number }>(
      'select public.leagues_started_today() as n',
    );
    return rows[0]!.n;
  } finally {
    await session.exec('rollback');
  }
}

describe("the day's count and the league fence (M1, L1 of the step's look)", () => {
  it('run by the fenced app role, it counts the starts in every league', async () => {
    const person = await ownerOf(await makeMadeUpLeague(`count-${fresh()}`));
    await started(person, fresh());
    await started(person, fresh());
    // app_login, the app's own login: fenced to the league the transaction set.
    expect(await countIn(app, person)).toBe(2);
  }, 120_000);

  it('owned by a role the fence holds, it refuses rather than count 0', async () => {
    const person = await ownerOf(await makeMadeUpLeague(`fenced-${fresh()}`));
    await started(person, fresh());
    // A role of its own the fence holds (no superuser, no bypassrls), able to read the
    // log as the app can, made the function's owner; all of it rolled back.
    const role = `made_up_fenced_${fresh()}`;
    const answer = countIn(owner, person, [
      `create role ${role} nologin`,
      `grant ${role} to current_user`,
      `grant usage, create on schema public to ${role}`,
      `grant select on public.activity_log to ${role}`,
      `grant execute on function public.current_account_id() to ${role}`,
      `grant execute on function public.current_league_id() to ${role}`,
      `grant execute on function public.require_view_of_every_league() to ${role}`,
      `alter function public.leagues_started_today() owner to ${role}`,
      `set local role ${role}`,
    ]);
    await expect(answer).rejects.toMatchObject({
      code: '42501',
      message: expect.stringContaining('fenced by row-level security'),
    });
  }, 120_000);

  it('at repeatable read it refuses: the count after the lock could miss a start', async () => {
    const person = await ownerOf(await makeMadeUpLeague(`level-${fresh()}`));
    await expect(countIn(app, person, [], 'repeatable read')).rejects.toMatchObject({
      code: '25000',
    });
  }, 120_000);
});

describe('our staff’s removal tool and a league a person started (M2, S-284)', () => {
  async function removal(slug: string, staffEmail: string) {
    const opened = await openLeagueMakingTarget({
      kind: 'hosted',
      migration: { url: server.ownerUrl, ca },
      app: { url: server.appUrl, ca },
    });
    if (!opened.ok) throw new Error(`refused: ${JSON.stringify(opened.problem)}`);
    try {
      const preview = await previewLeagueRemoval(opened.target, { slug, staffEmail });
      if (!preview.ready || preview.league === undefined) {
        throw new Error(`no plan: ${JSON.stringify(preview)}`);
      }
      const outcome = await removeLeague(opened.target, {
        slug,
        staffEmail,
        typedSlug: slug,
        shown: {
          leagueId: preview.league.leagueId,
          version: preview.league.version,
          createdAt: preview.league.createdAt,
        },
        typedOwnerEmail: preview.league.ownerEmail,
      });
      return { problems: preview.league.problems, outcome };
    } finally {
      await opened.target.close();
    }
  }

  const stillThere = async (id: string) =>
    (await owner.query('select 1 from public.leagues where id = $1', [id])).rows.length === 1;

  /** A person who has signed in, owning one made-up league; and our staff member's email. */
  async function signedInPerson() {
    const word = fresh();
    const person = await ownerOf(await makeMadeUpLeague(`squat-${word}`));
    await owner.query('update public.accounts set sign_in_id = $2 where id = $1', [
      person,
      `made-up-sign-in-${word}`,
    ]);
    return { person, staffEmail: `staff-squat-${word}@example.test` };
  }

  it('takes a freshly started league, its owner’s email typed', async () => {
    const { person, staffEmail } = await signedInPerson();
    const league = await started(person, fresh());
    const { problems, outcome } = await removal(league.slug, staffEmail);
    expect(problems).toEqual([]);
    expect(outcome).toMatchObject({ ok: true });
    expect(await stillThere(league.id)).toBe(false);
  }, 120_000);

  it('refuses one changed once by its owner (a set-up step), and leaves it whole', async () => {
    const { person, staffEmail } = await signedInPerson();
    const league = await started(person, fresh());
    expect(
      await setLeagueName(
        { leagueId: league.id, accountId: person, requestId: randomUUID() },
        { name: 'Made-up Renamed In Set-up', version: 1 },
        deps,
      ),
    ).toMatchObject({ ok: true });
    const { problems, outcome } = await removal(league.slug, staffEmail);
    expect(problems.length).toBeGreaterThan(0);
    expect(outcome).toMatchObject({ ok: false, problem: { kind: 'in-use' } });
    expect(await stillThere(league.id)).toBe(true);
  }, 120_000);
});
