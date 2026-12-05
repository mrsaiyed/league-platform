// The web app's ports on the made-up database (step 2.93, record 055): leagues found
// by short name and id, the sign-in service's users turned into our accounts, and
// what they hold, read through packages/database as the app's login role. The
// sign-in service is a fake here: only who each token belongs to matters.
import {
  fail,
  leagueApiUrl,
  listGamesNeedingResult,
  mayOpenTracker,
  ok,
  publicViewer,
} from '@srleagues/core';
import * as database from '@srleagues/database';
import {
  createLocalBotCheck,
  type SessionIdentity,
  type SignInService,
} from '@srleagues/providers';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databasePorts, NotOnTheDatabaseYet } from './database-ports.ts';
import { GameNamesOnlyWithSettings } from './database-tracker.ts';
import { resolveLeagueApi } from './league-api.ts';
import type { LocalTools } from './local-tools.ts';
import type { WebPorts } from './ports.ts';
import { scoringOffersRequest } from './scoring-offers-endpoint.ts';
import type { SignInMail } from './sign-in/sign-in-mail.ts';

let made: database.MadeUpDatabase;
let db: database.DatabaseHandle;
let ports: WebPorts;
/** Who each made-up access token is, as the sign-in service would say. */
const sessions = new Map<string, SessionIdentity>();
/** The lines warn was given. */
const warnings: { message: string; fields: { signInUserId: string } }[] = [];
/** The ports' clock, moved on by hand. */
let clock = new Date('2026-11-14T10:00:00Z');

const signedIn = (email: string, signInId: string = randomUUID(), emailConfirmed = true) => {
  const token = `token-${randomUUID()}`;
  sessions.set(token, {
    accountId: signInId,
    email,
    emailConfirmed,
    sessionId: `session-${token}`,
    hasPassword: true,
    passwordEnteredAt: null,
    lastSignInAt: new Date('2026-11-01T10:00:00Z'),
  });
  return token;
};

// The session's account as linked or made, before the name gate (step 2.128): these tests
// are about linking, and a new account has given no name yet.
const accountOf = async (token: string) => {
  const accountId = await ports.ownName.accountOf(token);
  if (accountId === undefined) throw new Error('not signed in');
  return accountId;
};

/** The session's account, named, so identify answers with it (R-21, step 2.128). */
const namedAccountOf = async (token: string) => {
  const accountId = await accountOf(token);
  await ports.ownName.store.create(accountId, { firstName: 'Made-up', lastName: 'Person' });
  return accountId;
};

const seedLeague = (slug: string) => {
  const found = made.leagues.find((l) => l.slug === slug);
  if (found === undefined) throw new Error(`the seed has no ${slug} league`);
  return found;
};
const lakeside = () => seedLeague('lakeside');

beforeAll(async () => {
  made = await database.madeUpDatabase();
  db = database.createDatabase(made.source);
  const signIn = {
    identify: async ({ accessToken }: { accessToken: string }) => {
      const who = sessions.get(accessToken);
      return who === undefined ? fail({ code: 'session-ended' as const }) : ok(who);
    },
  } as unknown as SignInService;
  ports = databasePorts({
    database,
    db,
    signIn,
    signInMail: {} as SignInMail,
    botCheck: createLocalBotCheck({ appEnv: 'test' }),
    log: () => {},
    warn: (message, fields) => warnings.push({ message, fields }),
    now: () => clock,
  });
}, 120_000);

afterAll(async () => {
  await db.close();
  await made.close();
});

describe('databasePorts (record 055)', () => {
  it('asks a new account its name first: identify refuses it until it is given (step 2.128)', async () => {
    const token = signedIn(`nameless-${randomUUID()}@example.test`);
    const nameNeeded = fail({ code: 'account-problem', problem: 'name-needed' });
    expect(await ports.identify(token)).toEqual(nameNeeded);
    expect(await ports.identify(token)).toEqual(nameNeeded);
    const accountId = await namedAccountOf(token);
    const who = await ports.identify(token);
    expect(who.ok && who.value.accountId).toBe(accountId);
    expect(await ports.ownName.read(accountId)).toEqual({
      firstName: 'Made-up',
      lastName: 'Person',
    });
  });

  it('finds a seed league by its short name, and nothing for an unknown one', async () => {
    expect(await ports.findLeague('lakeside')).toMatchObject({
      leagueId: lakeside().leagueId,
      slug: 'lakeside',
      inBin: false,
      forwarded: false,
    });
    expect(await ports.findLeague('north-valley')).toBeUndefined();
  });

  it('finds a seed league by its id, and nothing for an unknown one', async () => {
    const { leagueId } = lakeside();
    expect(await ports.findLeagueById(leagueId)).toMatchObject({ id: leagueId, slug: 'lakeside' });
    expect(await ports.findLeagueById(randomUUID())).toBeUndefined();
    expect(await ports.findLeagueById(leagueId.toUpperCase())).toMatchObject({ id: leagueId });
  });

  it('finds nothing, and does not fail, for an id that is not a UUID', async () => {
    for (const id of ['', 'lakeside', 'not-a-uuid', `${lakeside().leagueId}x`, "1' or '1'='1"]) {
      expect(await ports.findLeagueById(id)).toBeUndefined();
    }
  });

  it('links the sign-in user to the account already made for its address (record 052)', async () => {
    const signInId = randomUUID();
    const owner = await accountOf(signedIn('OWNER@lakeside.example.test', signInId));
    expect(owner).toBe(lakeside().ownerAccountId);
    expect(owner).not.toBe(signInId);
    // A second session of the same user: the same account, found by its link.
    expect(await accountOf(signedIn('owner@lakeside.example.test', signInId))).toBe(owner);
  });

  it('makes an account of our own for a new address, never the service’s id', async () => {
    const signInId = randomUUID();
    const account = await accountOf(signedIn(`new-${randomUUID()}@example.test`, signInId));
    expect(account).not.toBe(signInId);
    expect(account).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  });

  it('passes the service’s refusal on', async () => {
    expect(await ports.identify('no-such-token')).toEqual(fail({ code: 'session-ended' }));
  });

  it('refuses, without throwing, an address linked to another sign-in user, and logs its id', async () => {
    const email = `twice-${randomUUID()}@example.test`;
    const firstSignIn = randomUUID();
    const first = await accountOf(signedIn(email, firstSignIn));
    const again = randomUUID();
    const token = signedIn(email, again);
    warnings.length = 0;
    const refused = fail({ code: 'account-problem', problem: 'sign-in-link-conflict' });
    // Every request answers the same, and never with the other user's account.
    expect(await ports.identify(token)).toEqual(refused);
    expect(await ports.identify(token)).toEqual(refused);
    expect(await ports.identify(token)).toEqual(refused);
    // Logged once an hour per sign-in user, not on every request.
    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.fields).toEqual({ signInUserId: again });
    clock = new Date(clock.getTime() + 61 * 60 * 1000);
    expect(await ports.identify(token)).toEqual(refused);
    expect(warnings).toHaveLength(2);
    expect(warnings[1]?.fields).toEqual({ signInUserId: again });
    for (const { message } of warnings) {
      expect(message).not.toContain(email);
      expect(message).not.toContain(token);
    }
    // The first user keeps their account.
    expect(await accountOf(signedIn(email, firstSignIn))).toBe(first);
  });

  it('answers a deleted account whose sign-in user waits to be removed as deleted, making nothing (T-699)', async () => {
    const email = `deleted-${randomUUID()}@example.test`;
    const signInId = randomUUID();
    const accountId = await accountOf(signedIn(email, signInId));
    expect(await database.ownAccountStore(db).erase(accountId)).toEqual({
      kind: 'erased',
      endedRestore: [],
    });
    // The old password still signs in at the service until the worker removes the user.
    const token = signedIn(email, signInId);
    const deleted = fail({ code: 'account-problem', problem: 'account-deleted' });
    expect(await ports.identify(token)).toEqual(deleted);
    expect(await ports.identify(token)).toEqual(deleted);
  });

  it('refuses, without throwing, an address the database refuses, and logs only the id', async () => {
    const refused = fail({ code: 'account-problem', problem: 'address-refused' });
    for (const email of [`${randomUUID()}@erased.invalid`, 'no-at-sign.example.test']) {
      const signInId = randomUUID();
      const token = signedIn(email, signInId);
      warnings.length = 0;
      // Every page answers the same refusal, which the account page explains.
      expect(await ports.identify(token)).toEqual(refused);
      expect(await ports.identify(token)).toEqual(refused);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]?.fields).toEqual({ signInUserId: signInId });
      expect(warnings[0]?.message).not.toContain(email);
    }
  });

  it('still throws when the database cannot be reached: a fault is not a refusal', async () => {
    const unreachable = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    const faulty = databasePorts({
      database: {
        ...database,
        accountForSignIn: () => Promise.reject(unreachable),
      },
      db,
      signIn: {
        identify: async ({ accessToken }: { accessToken: string }) => {
          const who = sessions.get(accessToken);
          return who === undefined ? fail({ code: 'session-ended' as const }) : ok(who);
        },
      } as unknown as SignInService,
      signInMail: {} as SignInMail,
      botCheck: createLocalBotCheck({ appEnv: 'test' }),
      log: () => {},
      warn: () => {},
    });
    await expect(faulty.identify(signedIn(`new-${randomUUID()}@example.test`))).rejects.toBe(
      unreachable,
    );
  });

  it('gives an address lower() folds into a plain one an account of its own (step 2.218)', async () => {
    const { leagueId } = lakeside();
    const holds = async (accountId: string) =>
      (await ports.accessOf({ leagueId, accountId, requestId: randomUUID() }))?.grants.length ?? 0;
    // The seed's scorekeeper, made before they signed in: scorer@lakeside.example.test.
    // U+212A, the Kelvin sign, which lower() and toLowerCase() fold into k: a mailbox at
    // that address is another mailbox, and gets an account of its own, never the
    // scorekeeper's, with no role anywhere.
    const kelvin = String.fromCharCode(0x212a);
    const lookAlikeEmail = `scorer@la${kelvin}eside.example.test`;
    expect(lookAlikeEmail.toLowerCase()).toBe('scorer@lakeside.example.test');
    const lookAlikeUser = randomUUID();
    warnings.length = 0;
    const lookAlike = await accountOf(signedIn(lookAlikeEmail, lookAlikeUser));
    expect(await holds(lookAlike)).toBe(0);
    expect(warnings).toEqual([]);
    // The scorekeeper's account was not linked: their own address, in any capitals,
    // still gets it, with their role in the league, and it is not the look-alike's.
    const scorerUser = randomUUID();
    const scorer = await accountOf(signedIn('SCORER@Lakeside.example.test', scorerUser));
    expect(scorer).not.toBe(lookAlike);
    expect(await holds(scorer)).toBeGreaterThan(0);
    // Neither signs in as the other, whichever address the service later gives.
    expect(await accountOf(signedIn('scorer@lakeside.example.test', lookAlikeUser))).toBe(
      lookAlike,
    );
    expect(await accountOf(signedIn(lookAlikeEmail, scorerUser))).toBe(scorer);
    // A third sign-in user at the look-alike address is a conflict, never either account.
    expect(await ports.identify(signedIn(lookAlikeEmail.toUpperCase()))).toEqual(
      fail({ code: 'account-problem', problem: 'sign-in-link-conflict' }),
    );
    // Any other address that is not plain ASCII is given its own account, once.
    const accented = `zo${String.fromCharCode(0xeb)}-${randomUUID()}@example.test`;
    const zoeUser = randomUUID();
    const zoe = await accountOf(signedIn(accented, zoeUser));
    expect(await accountOf(signedIn(accented.toUpperCase(), zoeUser))).toBe(zoe);
    expect(await ports.identify(signedIn(accented))).toEqual(
      fail({ code: 'account-problem', problem: 'sign-in-link-conflict' }),
    );
  });

  it('still refuses an address with a space, a control or an unseen character (T-987)', async () => {
    const refused = fail({ code: 'account-problem', problem: 'address-refused' });
    const characters = [
      0x20, 0x09, 0x7f, 0xa0, 0x200b, 0x202e, 0x2028, 0xe000, 0x034f, 0x3164, 0xfe0f, 0xffa0,
    ];
    for (const code of characters) {
      const email = `odd${String.fromCharCode(code)}-${randomUUID()}@example.test`;
      const signInId = randomUUID();
      warnings.length = 0;
      expect(await ports.identify(signedIn(email, signInId))).toEqual(refused);
      expect(warnings).toEqual([
        { message: expect.any(String), fields: { signInUserId: signInId } },
      ]);
      expect(warnings[0]?.message).not.toContain(email);
    }
  });

  it('makes one account, not two, for two first sign-ins at once of one address', async () => {
    const email = `at-once-${randomUUID()}@example.test`;
    const signInId = randomUUID();
    // The same new user twice at once (two tabs): one account.
    const [first, second] = await Promise.all([
      accountOf(signedIn(email, signInId)),
      accountOf(signedIn(email.toUpperCase(), signInId)),
    ]);
    expect(first).toBe(second);
    expect(await accountOf(signedIn(email, signInId))).toBe(first);
    // Two different users at once for one new address: one account, the other refused.
    const other = `at-once-${randomUUID()}@example.test`;
    const answers = await Promise.all([
      ports.identify(signedIn(other)),
      ports.identify(signedIn(other)),
    ]);
    // The one linked is a new account, which the name gate then asks its name (step 2.128).
    expect(answers).toHaveLength(2);
    expect(answers).toEqual(
      expect.arrayContaining([
        fail({ code: 'account-problem', problem: 'name-needed' }),
        fail({ code: 'account-problem', problem: 'sign-in-link-conflict' }),
      ]),
    );
    // A pre-made account (the seed's scheduler), two first sign-ins at once: linked
    // once, to that account, which holds the scheduler's role.
    const scheduler = randomUUID();
    const both = await Promise.all([
      accountOf(signedIn('scheduler@lakeside.example.test', scheduler)),
      accountOf(signedIn('scheduler@lakeside.example.test', scheduler)),
    ]);
    expect(both[0]).toBe(both[1]);
    expect(both[0]).not.toBe(scheduler);
    const held = await ports.accessOf({
      leagueId: lakeside().leagueId,
      accountId: both[0] ?? '',
      requestId: randomUUID(),
    });
    expect(held?.grants.length ?? 0).toBeGreaterThan(0);
  });

  it('links or makes no account for an address the service has not confirmed (record 055)', async () => {
    const { ownerAccountId } = seedLeague('maple-street');
    const owner = 'owner@maple.example.test';
    const signInId = randomUUID();
    const refused = fail({ code: 'account-problem', problem: 'address-not-confirmed' });
    // An account made for the address before its owner signed in is not handed over.
    expect(await ports.identify(signedIn(owner, signInId, false))).toEqual(refused);
    const fresh = `unconfirmed-${randomUUID()}@example.test`;
    const freshId = randomUUID();
    expect(await ports.identify(signedIn(fresh, freshId, false))).toEqual(refused);
    // Nothing was linked or made: once confirmed, the owner's account is linked, and the
    // new address gets an account of its own.
    expect(await accountOf(signedIn(owner, signInId))).toBe(ownerAccountId);
    const made = await accountOf(signedIn(fresh, freshId));
    expect(made).not.toBe(ownerAccountId);
    // A user already linked keeps their account whatever the service says later.
    expect(await accountOf(signedIn(owner, signInId, false))).toBe(ownerAccountId);
  });

  it('reads what the account holds in the league through the access module', async () => {
    const { leagueId, ownerAccountId } = lakeside();
    const context = { leagueId, accountId: ownerAccountId, requestId: randomUUID() };
    expect(await ports.accessOf(context)).toMatchObject({
      accountId: ownerAccountId,
      isOwner: true,
    });
    const stranger = await accountOf(signedIn(`stranger-${randomUUID()}@example.test`));
    const held = await ports.accessOf({ ...context, accountId: stranger });
    expect(held?.isOwner ?? false).toBe(false);
    expect(held?.grants ?? []).toEqual([]);
    expect(await ports.accessOf({ ...context, accountId: null })).toBeUndefined();
  });

  it('gives one league’s owner nothing in another league', async () => {
    const lake = lakeside();
    const maple = seedLeague('maple-street');
    expect(lake.ownerAccountId).not.toBe(maple.ownerAccountId);
    const inMaple = await ports.accessOf({
      leagueId: maple.leagueId,
      accountId: lake.ownerAccountId,
      requestId: randomUUID(),
    });
    expect(inMaple?.isOwner ?? false).toBe(false);
    expect(inMaple?.grants ?? []).toEqual([]);
    // Each owner holds their own league, and only it.
    expect(
      await ports.accessOf({
        leagueId: maple.leagueId,
        accountId: maple.ownerAccountId,
        requestId: randomUUID(),
      }),
    ).toMatchObject({ isOwner: true });
  });

  it('finds a league in the bin only as in the bin, and gives no one anything in it', async () => {
    const binnedMade = await database.madeUpDatabase({ inBin: ['maple-street'] });
    const binnedDb = database.createDatabase(binnedMade.source);
    try {
      const binnedPorts = databasePorts({
        database,
        db: binnedDb,
        signIn: {
          identify: async ({ accessToken }: { accessToken: string }) => {
            const who = sessions.get(accessToken);
            return who === undefined ? fail({ code: 'session-ended' as const }) : ok(who);
          },
        } as unknown as SignInService,
        signInMail: {} as SignInMail,
        botCheck: createLocalBotCheck({ appEnv: 'test' }),
        log: () => {},
        warn: () => {},
      });
      const maple = binnedMade.leagues.find((l) => l.slug === 'maple-street');
      if (maple === undefined) throw new Error('the seed has no maple-street league');
      expect(await binnedPorts.findLeague('maple-street')).toMatchObject({
        leagueId: maple.leagueId,
        inBin: true,
      });
      expect(await binnedPorts.findLeagueById(maple.leagueId)).toBeUndefined();
      // Every person the seed gives a role in the league: its owner and each member.
      const seeded = database.seedLeagues.find((l) => l.slug === 'maple-street');
      if (seeded === undefined) throw new Error('the seed has no maple-street league');
      expect(seeded.members.length).toBeGreaterThan(0);
      const holders = [maple.ownerAccountId];
      for (const member of seeded.members) {
        const who = await binnedPorts.ownName.accountOf(signedIn(member.email));
        if (who === undefined) throw new Error(`${member.role} not signed in`);
        holders.push(who);
        // Outside the bin the same member holds their role, so the bin is what ends it.
        const inPlace = await ports.accessOf({
          leagueId: seedLeague('maple-street').leagueId,
          accountId: await accountOf(signedIn(member.email)),
          requestId: randomUUID(),
        });
        expect(inPlace?.grants.length ?? 0, member.role).toBeGreaterThan(0);
      }
      expect(new Set(holders).size).toBe(seeded.members.length + 1);
      for (const accountId of holders) {
        expect(
          await binnedPorts.accessOf({
            leagueId: maple.leagueId,
            accountId,
            requestId: randomUUID(),
          }),
        ).toBeUndefined();
      }
      // The other league is untouched.
      expect(await binnedPorts.findLeague('lakeside')).toMatchObject({ inBin: false });
    } finally {
      await binnedDb.close();
      await binnedMade.close();
    }
  }, 120_000);

  it('has every area on the database: fixture import moved in step 2.75 fix 2', () => {
    // database-fixture-import.test.ts runs it; here, only that nothing refuses any more.
    expect(() => Reflect.get(ports.fixtureImport, 'deps')).not.toThrow(NotOnTheDatabaseYet);
    expect(ports.fixtureImport.readQueued).toBeNull();
  });

  it('runs the tracker on the database, with no live service: nothing is published (part 6)', async () => {
    const leagueId = lakeside().leagueId;
    // The tracker's commands run on the games area's one transaction (record 076).
    expect(ports.tracker.deps).toBe(ports.games.deps);
    // No live service yet: a saved play is published nowhere, and a watcher asks again.
    await expect(ports.publishPlays(leagueId, randomUUID())).resolves.toBeUndefined();
    expect(ports.liveFeed).toBeNull();
    // The league's own audience and name settings, alone and with a game's reads.
    expect(await ports.tracker.namesShownOf(leagueId)).toMatchObject({ audience: 'adult' });
    const read = await ports.tracker.gameReadsOf(leagueId, async ({ store, audience }) => ({
      audience,
      game: await store.findGame(randomUUID()),
    }));
    expect(read).toEqual({ audience: 'adult', game: undefined });
    // Each league's own audience, read from its row: the other seed league is a youth one.
    const youth = seedLeague('maple-street').leagueId;
    expect(await ports.tracker.namesShownOf(youth)).toMatchObject({ audience: 'youth' });
    expect(await ports.tracker.gameReadsOf(youth, async (r) => r.audience)).toBe('youth');
    // A person's name is read only with those settings, in the same snapshot.
    await expect(ports.tracker.snapshotStoreOf(leagueId).people([randomUUID()])).rejects.toThrow(
      GameNamesOnlyWithSettings,
    );
    // What another scorekeeper is shown of the holder: the account's own name, in this
    // league only.
    expect(await ports.tracker.displayNameOf(leagueId, lakeside().ownerAccountId)).toBe(
      'Ola Lakeside',
    );
    expect(
      await ports.tracker.displayNameOf(
        seedLeague('maple-street').leagueId,
        lakeside().ownerAccountId,
      ),
    ).toBe('');
    // The rest is database-tracker.test.ts.
  });

  it('runs the games area on the database: its commands and the names beside its games (part 6)', async () => {
    const leagueId = lakeside().leagueId;
    const owner = { leagueId, accountId: lakeside().ownerAccountId, requestId: randomUUID() };
    // The games commands' transaction is the league's own: the owner's list answers.
    const listed = await listGamesNeedingResult(owner, {}, ports.games.deps);
    expect(listed).toMatchObject({ ok: true, value: { seesEveryGame: true } });
    // The names beside the games a page shows, and only those (step 2.216, T-908): asked for
    // no game, it names nothing, though the league has teams and a season. Named games'
    // teams, seasons and scorekeepers are database-games.test.ts.
    const names = await ports.games.namesOf(leagueId, []);
    expect(names).toMatchObject({ teams: {}, seasons: {}, scorekeepers: {} });
    const teams = await database.withTransaction(db, { leagueId }, async (scope) => {
      const seasons = await database.listLeagueSeasons(scope);
      const current = seasons.find((x) => x.isCurrent)?.id ?? '';
      return database.listScheduleTeams(scope, current);
    });
    expect(teams.map((t) => t.name)).toContain('Lakeside Herons');
    // The rest is database-games.test.ts.
  });

  it('answers a public page\'s "Score this game" read with no games, never an error (step 2.153)', async () => {
    // The games area runs on the database (part 6): a scorekeeper's read reaches it and is
    // given no games for ids the league does not have; someone who scores nowhere in the
    // league is answered before it is reached.
    const parts = ['scoring'];
    const holdsToScore = async (token: string) =>
      mayOpenTracker(
        await ports.accessOf({
          leagueId: lakeside().leagueId,
          accountId: await accountOf(token),
          requestId: randomUUID(),
        }),
      );
    const askAs = async (token: string) => {
      // A seed member has given no name yet: they give it, as at their next sign-in (2.128).
      await namedAccountOf(token);
      const resolved = await resolveLeagueApi(
        {
          host: 'localhost:3000',
          path: leagueApiUrl({ id: lakeside().leagueId }, parts),
          session: await ports.identify(token),
        },
        parts,
        { ...ports, siteOrigin: 'http://localhost:3000' },
        'visitor',
      );
      // Asked as that person, never as a visitor.
      if (!resolved.ok || resolved.context.account === null) throw new Error('not signed in');
      const read = { accessOf: ports.accessOf, games: () => ports.games.deps };
      return scoringOffersRequest({ ...resolved, ports: read }, `${randomUUID()},${randomUUID()}`);
    };
    // A seed member signed in once already keeps their sign-in: another would be refused.
    // (Plain ASCII only: the Kelvin sign above folds into k, and is another mailbox.)
    const member = (email: string) =>
      [...sessions].find(
        ([, who]) => /^[\x20-\x7e]+$/.test(who.email) && who.email.toLowerCase() === email,
      )?.[0] ?? signedIn(email);
    const none = {
      status: 200,
      body: { games: [] },
      headers: { 'Cache-Control': 'private, no-store' },
    };
    const keeper = member('scorer@lakeside.example.test');
    expect(await holdsToScore(keeper)).toBe(true);
    expect(await askAs(keeper)).toEqual(none);
    const admin = member('admin@lakeside.example.test');
    expect(await holdsToScore(admin)).toBe(true);
    expect(await askAs(admin)).toEqual(none);
    // A person with no role here, as a coach or a fan is.
    expect(await askAs(signedIn(`fan-${randomUUID()}@example.test`))).toEqual(none);
  });

  it("reads the statistics' settings, a member's teams and the league's name (part 3)", async () => {
    expect((await ports.publicStats.settingsOf(lakeside().leagueId)).audience).toBe('adult');
    // A league that saved no minimum games for its leaders has the starting 0: ranked from
    // the first game (P7 §6, S-63 as changed, step 2.263).
    expect((await ports.publicStats.settingsOf(lakeside().leagueId)).minimumGames).toBe(0);
    expect(
      await ports.publicTeams.teamIdsOfAccount(lakeside().leagueId, randomUUID(), randomUUID()),
    ).toEqual([]);
    expect((await ports.leagueSites(lakeside().leagueId))?.name).toBe('Lakeside Hoops League');
  });

  it("reads every public page's data as one snapshot that writes nothing (record 070)", async () => {
    const asked: (database.TransactionOptions | undefined)[] = [];
    const withTransaction = ((
      handle: database.DatabaseHandle,
      context: database.LeagueContext,
      work: (scope: database.LeagueScope) => Promise<unknown>,
      options?: database.TransactionOptions,
    ) => {
      asked.push(options);
      return database.withTransaction(handle, context, work, options);
    }) as typeof database.withTransaction;
    const counted = databasePorts({
      database: { ...database, withTransaction },
      db,
      signIn: {} as SignInService,
      signInMail: {} as SignInMail,
      botCheck: createLocalBotCheck({ appEnv: 'test' }),
      log: () => {},
      warn: () => {},
      now: () => clock,
    });
    const leagueId = lakeside().leagueId;
    const seasonId = randomUUID();
    await counted.leagueSites(leagueId);
    await counted.publicStats.seasonsOf(leagueId);
    await counted.publicStats.settingsOf(leagueId);
    await counted.publicStats.readStoreOf(leagueId).teams(seasonId);
    await counted.publicStats.standingsOf(leagueId, seasonId);
    await counted.publicStats.statisticsOf(leagueId, async ({ store }) => store.teams(seasonId));
    await counted.publicSchedule.clockOf(leagueId);
    await counted.publicSchedule.scheduleOf(leagueId, seasonId, '2026-11-14');
    await counted.publicSchedule.gameFactsOf(leagueId, seasonId, randomUUID());
    await counted.publicTeams.startPageOf(leagueId);
    await counted.publicStats.statisticsOf(leagueId, ({ rosterOf }) =>
      rosterOf(randomUUID(), publicViewer(leagueId)),
    );
    await counted.publicTeams.teamIdsOfAccount(leagueId, seasonId, randomUUID());
    expect(asked.length).toBeGreaterThanOrEqual(12);
    expect(asked.every((options) => options?.snapshot === 'page')).toBe(true);
  });

  it('reads the public schedule and standings from the database (part 2)', async () => {
    // The seed's season is still being set up here, so a visitor is offered none, as a
    // season in set-up is hidden on the stand-in too.
    expect(await ports.publicStats.seasonsOf(lakeside().leagueId)).toEqual([]);
    expect((await ports.publicSchedule.clockOf(lakeside().leagueId)).timeZone).toBe(
      'America/Chicago',
    );
    expect(await ports.publicTeams.startPageOf(lakeside().leagueId)).toBe('leagueHome');
  });
});

// Review of step 2.96, M1: ports that carry the local tools (the kept emails' page and "be
// this made-up person") answer only requests made on this computer, as the stand-in's do,
// so no other computer on the network reaches them through the proxy. A real database's
// ports carry none and answer every request.
describe('databasePorts with the local tools (step 2.96)', () => {
  const tools: LocalTools = {
    keptEmails: async () => [],
    madeUpPeople: async () => [],
    madeUpSignInOf: () => undefined,
    watchForCode: () => ({ code: async () => undefined, stop: () => {} }),
  };
  const portsWith = (localTools: { tools: LocalTools; publicBaseUrl: string } | null) =>
    databasePorts({
      database,
      db,
      signIn: {} as SignInService,
      signInMail: {} as SignInMail,
      botCheck: createLocalBotCheck({ appEnv: 'test' }),
      log: () => {},
      warn: () => {},
      localTools,
    });
  const here = new Headers({ host: '127.0.0.1:3000', 'x-forwarded-for': '127.0.0.1' });
  const elsewhere = [
    new Headers({ host: '192.168.1.20:3000' }),
    new Headers({ host: 'leagues.example.com' }),
    new Headers({ host: '127.0.0.1:3000', 'x-forwarded-for': '192.168.1.30' }),
    new Headers({ host: '127.0.0.1:3000', via: '1.1 a-proxy' }),
  ];

  it('answers only requests made on this computer when it carries them', () => {
    const carrying = portsWith({ tools, publicBaseUrl: 'http://127.0.0.1:3000' });
    expect(carrying.localTools).toBe(tools);
    expect(carrying.answers(here)).toBe(true);
    for (const request of elsewhere) expect(carrying.answers(request)).toBe(false);
  });

  it('answers every request when it carries none, as a real database', () => {
    for (const none of [portsWith(null), ports]) {
      expect(none.localTools).toBeNull();
      for (const request of [here, ...elsewhere]) expect(none.answers(request)).toBe(true);
    }
  });
});
