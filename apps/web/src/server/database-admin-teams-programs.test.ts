// Admin → Teams in a league of two programs, on the database ports (step 2.293, T-928):
// the seed league's Summer Camp program is given a season of its own with a team, and an
// admin limited to the default program (program one) is granted, as Settings → Access
// would. Who may see what is written out here from the spec (P4 §4: teams are managed at
// their season's program), never read from core. The program-one admin is told of program
// one's season only, is given none of the camp season's teams or divisions, cannot add a
// team there, and is refused the camp team itself; the owner sees both seasons, each with
// its own teams, and adds a team to the camp season it chose.
import {
  createSeason,
  createTeam,
  listTablePlayers,
  setCurrentSeason,
  startSeason,
  type CommandContext,
  type Scope,
} from '@srleagues/core';
import * as database from '@srleagues/database';
import {
  createLocalBotCheck,
  type SessionIdentity,
  type SignInService,
} from '@srleagues/providers';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  tablePlayersOfCurrentSeasons,
  teamsOfCurrentSeasons,
} from '../features/people-area/teams-of-people.ts';
import { newTeamInput } from '../features/teams-area/form-input.ts';
import { chooseTeamsSeason } from '../features/teams-area/teams-season.ts';
import { formSeasonId, teamWithSeason } from './admin-team-season.ts';
import { databasePorts } from './database-ports.ts';
import { identifyNamed } from './named-identify.test-helper.ts';
import type { WebPorts } from './ports.ts';
import type { SignInMail } from './sign-in/sign-in-mail.ts';

let made: database.MadeUpDatabase;
let db: database.DatabaseHandle;
let ports: WebPorts;
let leagueId: string;
let owner: string;
let programOneAdmin: string;
let campAdmin: string;
let winterId: string;
let campSeasonId: string;
let campTeamId: string;
let winterTeamId: string;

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
const must = <T>(what: string, result: { ok: true; value: T } | { ok: false; error: unknown }) => {
  if (!result.ok) throw new Error(`${what}: ${JSON.stringify(result.error)}`);
  return result.value;
};
const as = (accountId: string): CommandContext => ({
  leagueId,
  accountId,
  requestId: randomUUID(),
});

beforeAll(async () => {
  made = await database.madeUpDatabase({ underWay: true });
  db = database.createDatabase(made.source);
  const lakeside = made.leagues.find((l) => l.slug === 'lakeside');
  if (lakeside === undefined) throw new Error('no seed league');
  leagueId = lakeside.leagueId;
  owner = lakeside.ownerAccountId;
  ports = databasePorts({
    database,
    db,
    signIn: {
      identify: async ({ accessToken }: { accessToken: string }) => {
        const who = sessions.get(accessToken);
        return who === undefined
          ? { ok: false as const, error: { code: 'session-ended' as const } }
          : { ok: true as const, value: who };
      },
    } as unknown as SignInService,
    signInMail: {} as SignInMail,
    botCheck: createLocalBotCheck({ appEnv: 'test' }),
    log: () => undefined,
    warn: () => undefined,
  });
  const asOwner = { leagueId, accountId: owner };
  const programs = await database.withTransaction(db, asOwner, database.listPrograms);
  const camp = programs.find((p) => p.slug === 'summer-camp');
  const main = programs.find((p) => p.isDefault);
  if (camp === undefined || main === undefined) throw new Error('the seed has no two programs');
  winterId = (await ports.adminTeams.currentSeason(as(owner)))?.id ?? '';
  // The camp program's own season, made current in its program, with one team.
  const leagues = ports.adminSettings.seasons;
  campSeasonId = must(
    'camp season',
    await createSeason(
      as(owner),
      { programId: camp.id, slug: 'camp-2026', name: 'Camp 2026' },
      leagues,
    ),
  ).seasonId;
  must(
    'camp current',
    await setCurrentSeason(as(owner), { seasonId: campSeasonId, version: 1 }, leagues),
  );
  campTeamId = must(
    'camp team',
    await createTeam(
      as(owner),
      newTeamInput({ name: 'Camp Cranes', shortName: 'cranes' }, campSeasonId),
      ports.adminTeams.deps,
    ),
  ).teamId;
  winterTeamId = (await ports.adminTeams.teams(as(owner), winterId))[0]?.id ?? '';
  const grant = async (email: string, scope: Scope) => {
    const accountId = await accountFor(email);
    const given = await database.withTransaction(db, asOwner, (s) =>
      database
        .accessStore(s)
        .createGrant({ accountId, role: 'admin', scope, grantedByAccountId: owner }),
    );
    if (given === 'already-held') throw new Error(`${email} already held admin`);
    return accountId;
  };
  programOneAdmin = await grant(`one-${randomUUID()}@example.test`, {
    type: 'program',
    id: main.id,
  });
  campAdmin = await grant(`camp-${randomUUID()}@example.test`, { type: 'program', id: camp.id });
}, 180_000);

afterAll(async () => {
  await db.close();
  await made.close();
});

describe('Admin → Teams in a league of two programs (step 2.293)', () => {
  it('lists both seasons to the owner, each with its own program and teams', async () => {
    const seasons = await ports.adminTeams.seasons(as(owner));
    expect(seasons.map((s) => [s.slug, s.programName, s.isCurrent])).toEqual(
      expect.arrayContaining([
        ['winter-seed', expect.any(String), true],
        ['camp-2026', 'Summer Camp', true],
      ]),
    );
    const choice = chooseTeamsSeason(seasons, 'camp-2026');
    expect(choice).toMatchObject({ kind: 'season', season: { id: campSeasonId } });
    const camp = await ports.adminTeams.teams(as(owner), campSeasonId);
    expect(camp.map((t) => t.name)).toEqual(['Camp Cranes']);
    expect((await ports.adminTeams.teams(as(owner), winterId)).map((t) => t.name)).not.toContain(
      'Camp Cranes',
    );
  });

  it("gives an admin of program one only program one's season, and none of the camp's rows", async () => {
    const seasons = await ports.adminTeams.seasons(as(programOneAdmin));
    expect(seasons.map((s) => s.id)).toEqual([winterId]);
    // The camp season asked by its address: said not theirs, nothing of it shown.
    expect(chooseTeamsSeason(seasons, 'camp-2026')).toEqual({ kind: 'not-yours' });
    expect(await ports.adminTeams.teams(as(programOneAdmin), campSeasonId)).toEqual([]);
    expect(await ports.adminTeams.divisions(as(programOneAdmin), campSeasonId)).toEqual([]);
    // Their own season's teams are theirs: the refusal above is not an empty league.
    expect((await ports.adminTeams.teams(as(programOneAdmin), winterId)).length).toBeGreaterThan(0);
    // The camp team itself: refused, its season not found for any of their forms.
    expect(await teamWithSeason(as(programOneAdmin), ports.adminTeams, campTeamId)).toBeUndefined();
    expect(await formSeasonId(as(programOneAdmin), ports.adminTeams, campTeamId)).toBe(winterId);
    expect(await teamWithSeason(as(programOneAdmin), ports.adminTeams, winterTeamId)).toMatchObject(
      {
        team: { id: winterTeamId },
        season: { id: winterId },
      },
    );
  });

  it('refuses an admin of program one a team added to the camp season, and changes nothing', async () => {
    const before = await ports.adminTeams.teams(as(owner), campSeasonId);
    const refused = await createTeam(
      as(programOneAdmin),
      newTeamInput({ name: 'Sneaky Larks', shortName: 'sneaky' }, campSeasonId),
      ports.adminTeams.deps,
    );
    expect(refused).toEqual({ ok: false, error: { code: 'not-allowed' } });
    expect(await ports.adminTeams.teams(as(owner), campSeasonId)).toEqual(before);
  });

  it('gives the camp admin the camp team with its season, and adds a team there', async () => {
    const found = await teamWithSeason(as(campAdmin), ports.adminTeams, campTeamId);
    expect(found).toMatchObject({ season: { id: campSeasonId, programName: 'Summer Camp' } });
    expect((await ports.adminTeams.seasons(as(campAdmin))).map((s) => s.id)).toEqual([
      campSeasonId,
    ]);
    expect(await teamWithSeason(as(campAdmin), ports.adminTeams, winterTeamId)).toBeUndefined();
    const added = must(
      'camp admin adds',
      await createTeam(
        as(campAdmin),
        newTeamInput({ name: 'Camp Herons', shortName: 'camp-herons' }, campSeasonId),
        ports.adminTeams.deps,
      ),
    );
    const camp = await ports.adminTeams.teams(as(owner), campSeasonId);
    expect(camp.map((t) => t.id)).toContain(added.teamId);
    expect((await ports.adminTeams.teams(as(owner), winterId)).map((t) => t.id)).not.toContain(
      added.teamId,
    );
  });

  it("refuses a season short name another program's season has, to the owner too (T-929)", async () => {
    const leagues = ports.adminSettings.seasons;
    const before = await ports.adminTeams.seasons(as(owner));
    expect(
      await createSeason(as(owner), { slug: 'camp-2026', name: 'Camp again' }, leagues),
    ).toEqual({ ok: false, error: { code: 'season-slug-in-other-program' } });
    expect(
      await startSeason(
        as(owner),
        { slug: 'camp-2026', name: 'Camp again', carry: 'nothing' },
        leagues,
      ),
    ).toEqual({ ok: false, error: { code: 'season-slug-in-other-program' } });
    expect(await ports.adminTeams.seasons(as(owner))).toEqual(before);
  });

  it('reads People for every current season the person manages, and no other (fix 1)', async () => {
    const teamsOf = async (who: string) =>
      (await teamsOfCurrentSeasons(as(who), ports.adminTeams)).map((t) => t.id);
    expect(await teamsOf(owner)).toEqual(expect.arrayContaining([winterTeamId, campTeamId]));
    expect(await teamsOf(programOneAdmin)).toContain(winterTeamId);
    expect(await teamsOf(programOneAdmin)).not.toContain(campTeamId);
    expect(await teamsOf(campAdmin)).toContain(campTeamId);
    expect(await teamsOf(campAdmin)).not.toContain(winterTeamId);
    const tableOf = async (who: string) =>
      (await tablePlayersOfCurrentSeasons(as(who), ports.adminTeams))?.seasonIds;
    expect(await tableOf(owner)).toEqual(expect.arrayContaining([winterId, campSeasonId]));
    expect(await tableOf(programOneAdmin)).toEqual([winterId]);
    expect(await tableOf(campAdmin)).toEqual([campSeasonId]);
    // The camp season's table list itself: refused to the program-one admin by the command.
    expect(
      await listTablePlayers(
        as(programOneAdmin),
        { seasonId: campSeasonId },
        ports.adminTeams.deps,
      ),
    ).toEqual({ ok: false, error: { code: 'not-allowed' } });
  });
});
