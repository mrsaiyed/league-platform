// The people import on the database ports (step 2.75 fix 2, review M5): a file uploaded,
// read as the made-up database's own worker turn (made-up-import-read.ts), its preview,
// applying it with the admin's duplicate choice and undoing it, through the web app's own
// database ports (databasePorts: fixtureImport) on the seeded made-up database, with real
// teams, people and roster rows. Running apply or undo again changes nothing, and another
// league's admin is refused the import by its id, whichever command they try.
import {
  applyPeopleImport,
  fail,
  getPeopleImport,
  ok,
  startPeopleImport,
  undoPeopleImport,
  type CommandContext,
} from '@srleagues/core';
import * as database from '@srleagues/database';
import { createLocalBotCheck } from '@srleagues/providers';
import type { SessionIdentity, SignInService } from '@srleagues/providers';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { peopleAskOf, readPeopleList } from '../features/people-area/people-view.ts';
import { databasePorts } from './database-ports.ts';
import { madeUpImportRead } from './made-up-import-read.ts';
import { identifyNamed } from './named-identify.test-helper.ts';
import type { WebPorts } from './ports.ts';
import type { SignInMail } from './sign-in/sign-in-mail.ts';

let made: database.MadeUpDatabase;
let db: database.DatabaseHandle;
let ports: WebPorts;
let leagueId: string;
let otherLeagueId: string;
let ownerId: string;
let otherAdminId: string;
let seasonId: string;
let read: ReturnType<typeof madeUpImportRead>;

const sessions = new Map<string, SessionIdentity>();
async function accountFor(email: string): Promise<string> {
  const token = `token-${randomUUID()}`;
  sessions.set(token, {
    accountId: randomUUID(),
    email,
    emailConfirmed: true,
    sessionId: `session-${token}`,
    hasPassword: true,
    passwordEnteredAt: null,
    lastSignInAt: new Date('2026-11-01T10:00:00Z'),
  });
  const who = await identifyNamed(ports, token);
  if (!who.ok) throw new Error(`${email} not signed in: ${who.error.code}`);
  return who.value.accountId;
}

const owner = (): CommandContext => ({ leagueId, accountId: ownerId, requestId: randomUUID() });
const deps = () => ports.fixtureImport.deps;

/** The names on the league's People list matching `search`, as its owner reads it. */
async function namesOf(search: string): Promise<string[]> {
  const list = await readPeopleList(owner(), peopleAskOf({ q: search }), ports.adminPeople.deps);
  return list.ok ? list.rows.map((row) => row.name) : [];
}

/** The season's teams by name, as the import screen names them. */
async function teamNames(): Promise<string[]> {
  return Object.values((await ports.fixtureImport.namesOf(leagueId, seasonId)).teams).sort();
}

/** Uploads the file as the owner, then does the worker's turn, as the made-up app does. */
async function uploaded(fileText: string): Promise<string> {
  const started = await startPeopleImport(
    owner(),
    { seasonId, fileName: 'people.csv', fileText },
    deps(),
  );
  if (!started.ok) throw new Error(`upload refused: ${started.error.code}`);
  await read.read(leagueId, started.value.importId);
  return started.value.importId;
}

const file = [
  'First name,Last name,Birth date,Team,Number,Role',
  'Avery,Importwell,1994-03-04,Import Hawks,7,player',
  'Quinn,Sample,,Import Hawks,8,player',
].join('\n');

beforeAll(async () => {
  made = await database.madeUpDatabase({ underWay: true });
  db = database.createDatabase(made.source);
  const lakeside = made.leagues.find((l) => l.slug === 'lakeside');
  const maple = made.leagues.find((l) => l.slug === 'maple-street');
  if (lakeside === undefined || maple === undefined) throw new Error('no seed leagues');
  leagueId = lakeside.leagueId;
  otherLeagueId = maple.leagueId;
  ownerId = lakeside.ownerAccountId;
  ports = databasePorts({
    database,
    db,
    botCheck: createLocalBotCheck({ appEnv: 'test' }),
    signIn: {
      identify: async ({ accessToken }: { accessToken: string }) => {
        const who = sessions.get(accessToken);
        return who === undefined ? fail({ code: 'session-ended' as const }) : ok(who);
      },
    } as unknown as SignInService,
    signInMail: {} as SignInMail,
    log: () => undefined,
    warn: () => undefined,
  });
  read = madeUpImportRead({
    transaction: database.commandTransaction(db, (scope) => ({
      jobs: database.jobsStore(scope),
      imports: database.importsStore(scope),
      scheduling: database.schedulingStore(scope),
      access: database.accessStore(scope),
      activity: database.activityLogStore(scope),
    })),
  });
  otherAdminId = await accountFor('admin@maple.example.test');
  const season = await ports.fixtureImport.currentSeasonOf(leagueId);
  if (season === undefined) throw new Error('lakeside has no current season');
  seasonId = season.id;
}, 180_000);

afterAll(async () => {
  await db.close();
  await made.close();
});

describe('a people import on the database (step 2.75 fix 2, M5)', () => {
  it('previews, applies, undoes; again changes nothing; another league is refused', async () => {
    const before = await teamNames();
    const importId = await uploaded(file);

    // The preview: one new person, the person already there offered, the team to make.
    const preview = await getPeopleImport(owner(), { importId }, deps());
    if (!preview.ok) throw new Error(`preview refused: ${preview.error.code}`);
    expect(preview.value).toMatchObject({
      status: 'ready',
      seasonId,
      rowsRead: 2,
      teamsToCreate: ['Import Hawks'],
    });
    expect(preview.value.duplicates).toHaveLength(1);
    const duplicate = preview.value.duplicates[0];
    if (duplicate === undefined) throw new Error('no duplicate shown');
    const quinn = duplicate.matches[0];
    expect(quinn?.name).toBe('Quinn Sample');
    if (quinn === undefined) throw new Error('no match');

    // Another league's admin, in their own league, finds no such import by its id.
    const other: CommandContext = {
      leagueId: otherLeagueId,
      accountId: otherAdminId,
      requestId: randomUUID(),
    };
    expect(await getPeopleImport(other, { importId }, deps())).toMatchObject({ ok: false });
    const applyInput = {
      importId,
      version: preview.value.version,
      shownDuplicates: [duplicate.rowNumber],
      duplicates: [{ rowNumber: duplicate.rowNumber, personId: quinn.id }],
      agesConfirmed: false,
    };
    expect(await applyPeopleImport(other, applyInput, deps())).toMatchObject({ ok: false });
    expect(
      await undoPeopleImport(other, { importId, version: preview.value.version }, deps()),
    ).toMatchObject({ ok: false });
    expect(await namesOf('Importwell')).toEqual([]);

    // Applied: a person and a team made, two roster places, Quinn used, not copied.
    const applied = await applyPeopleImport(owner(), applyInput, deps());
    expect(applied).toMatchObject({
      ok: true,
      value: { peopleAdded: 1, teamsAdded: 1, entriesAdded: 2, refused: [] },
    });
    expect(await namesOf('Importwell')).toEqual(['Avery Importwell']);
    expect(await namesOf('Sample')).toEqual(['Quinn Sample']);
    expect(await teamNames()).toEqual([...before, 'Import Hawks'].sort());

    // Applied again (the same press twice): refused, nothing more made.
    expect(await applyPeopleImport(owner(), applyInput, deps())).toMatchObject({ ok: false });
    expect(await namesOf('Importwell')).toEqual(['Avery Importwell']);

    // Undone: the person and the team it made are gone, Quinn stays.
    const done = await getPeopleImport(owner(), { importId }, deps());
    if (!done.ok) throw new Error('applied import not found');
    expect(done.value).toMatchObject({ status: 'applied', rows: [] });
    // The other league's admin cannot undo it either, by the applied import's version.
    expect(
      await undoPeopleImport(other, { importId, version: done.value.version }, deps()),
    ).toMatchObject({ ok: false });
    expect(await namesOf('Importwell')).toEqual(['Avery Importwell']);
    const undone = await undoPeopleImport(
      owner(),
      { importId, version: done.value.version },
      deps(),
    );
    expect(undone).toMatchObject({ ok: true, value: { peopleRemoved: 1, teamsRemoved: 1 } });
    expect(await namesOf('Importwell')).toEqual([]);
    expect(await namesOf('Sample')).toEqual(['Quinn Sample']);
    expect(await teamNames()).toEqual(before);

    // Undone again: refused, and nothing else is removed.
    expect(
      await undoPeopleImport(owner(), { importId, version: done.value.version }, deps()),
    ).toMatchObject({ ok: false });
    const after = await getPeopleImport(owner(), { importId }, deps());
    expect(after).toMatchObject({ ok: true, value: { status: 'undone' } });
    expect(
      await undoPeopleImport(
        owner(),
        { importId, version: after.ok ? after.value.version : 0 },
        deps(),
      ),
    ).toMatchObject({ ok: false, error: { code: 'not-applied' } });
    expect(await namesOf('Sample')).toEqual(['Quinn Sample']);
    expect(await teamNames()).toEqual(before);
  }, 120_000);

  it('reads an upload once: the worker turn twice changes nothing', async () => {
    const importId = await uploaded(file);
    const first = await getPeopleImport(owner(), { importId }, deps());
    await read.read(leagueId, importId);
    const second = await getPeopleImport(owner(), { importId }, deps());
    expect(second).toEqual(first);
  }, 60_000);
});
