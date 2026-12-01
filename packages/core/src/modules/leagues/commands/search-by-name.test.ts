import { describe, expect, it } from 'vitest';
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../../command/testing/memory-transaction.ts';
import type { Grant, Role } from '../../access/index.ts';
import type { NameSearchFound, NameSearchKinds, NameSearchTx } from '../ports.ts';
import { searchByName } from './search-by-name.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const ownerId = 'owner';

// Two programs: p1 and p2, one season and one team-and-game of each.
const found: NameSearchFound = {
  people: [{ id: 'person-1', firstName: 'Ada', lastName: "O'Neill" }],
  teams: [
    { id: 'team-p1', name: 'Hawks', seasonId: 's1', seasonName: 'Fall', programId: 'p1' },
    { id: 'team-p2', name: 'Hawks', seasonId: 's2', seasonName: 'Spring', programId: 'p2' },
  ],
  games: [
    {
      id: 'game-p1',
      seasonId: 's1',
      seasonName: 'Fall',
      programId: 'p1',
      startsAt: null,
      homeTeamName: 'Hawks',
      awayTeamName: 'Owls',
    },
    {
      id: 'game-p2',
      seasonId: 's2',
      seasonName: 'Spring',
      programId: 'p2',
      startsAt: '2026-12-01T18:00:00.000Z',
      homeTeamName: 'Hawks',
      awayTeamName: 'Bears',
    },
  ],
};

const grantOf = (accountId: string, role: Role, program?: string): Grant => ({
  id: `g-${accountId}`,
  accountId,
  role,
  scope: program === undefined ? { type: 'league' } : { type: 'program', id: program },
  grantedByAccountId: null,
  revokedAt: null,
});

const grants: Grant[] = [
  grantOf('admin', 'admin'),
  grantOf('registrar', 'registrar'),
  grantOf('scheduler', 'scheduler'),
  grantOf('editor', 'editor'),
  grantOf('scorekeeper', 'scorekeeper'),
  grantOf('program-admin', 'admin', 'p2'),
  grantOf('program-scheduler', 'scheduler', 'p2'),
  grantOf('program-registrar', 'registrar', 'p2'),
  { ...grantOf('revoked', 'admin'), revokedAt: '2026-01-01T00:00:00.000Z' },
];

/** The search as `who`: the ids it gives, and the words and kinds the store was asked. */
async function search(who: string | null, words = 'hawks') {
  const asked: { words: string; kinds: NameSearchKinds }[] = [];
  const db = memoryDatabase({});
  const transaction = memoryTransaction(
    db,
    (_s, jobs): NameSearchTx => ({
      jobs,
      access: {
        ownerAccountId: async () => ownerId,
        leagueStatus: async () => 'live',
        activeGrantsOf: async (account) =>
          grants.filter((g) => g.accountId === account && g.revokedAt === null),
      },
      activity: { record: async () => {}, list: async () => [] },
      search: {
        byName: async (w, kinds) => {
          asked.push({ words: w, kinds });
          return found;
        },
      },
    }),
  );
  const result = await searchByName(
    { leagueId, accountId: who, requestId: 'r-1' },
    { words },
    testDeps(transaction),
  );
  if (!result.ok) return { code: result.error.code, ids: [], asked };
  const v = result.value;
  return {
    code: 'ok',
    ids: [...v.people, ...v.teams, ...v.games].map((x) => x.id),
    asked,
  };
}

describe('searchByName (step 2.129, T-869)', () => {
  // Written by hand from P4 §3-4: people with people.read league-wide, a team with
  // teams.manage and a game with schedule.read, each at its season's program.
  it.each([
    [ownerId, ['person-1', 'team-p1', 'team-p2', 'game-p1', 'game-p2']],
    ['admin', ['person-1', 'team-p1', 'team-p2', 'game-p1', 'game-p2']],
    ['registrar', ['person-1']],
    ['scheduler', ['game-p1', 'game-p2']],
    ['program-admin', ['team-p2', 'game-p2']],
    ['program-scheduler', ['game-p2']],
    // People are read league-wide only: a registrar for one program finds nobody.
    ['program-registrar', []],
    ['editor', []],
    ['scorekeeper', []],
    ['revoked', []],
    ['someone-else', []],
  ])('gives %s only what they may read', async (who, ids) => {
    expect((await search(who)).ids).toEqual(ids);
  });

  it('reads no kind the person may read nowhere', async () => {
    expect((await search('registrar')).asked.map((a) => a.kinds)).toEqual([
      { people: true, teams: null, games: null },
    ]);
    expect((await search('program-scheduler')).asked.map((a) => a.kinds)).toEqual([
      { people: false, teams: null, games: ['p2'] },
    ]);
    expect((await search('editor')).asked).toEqual([]);
  });

  // T-870: the store is handed the programs, so its own limit counts only what the
  // person may see; a program-limited role is never given the whole league's rows.
  it('hands the store the programs the person may read teams and games in', async () => {
    expect((await search(ownerId)).asked.map((a) => a.kinds)).toEqual([
      { people: true, teams: 'every', games: 'every' },
    ]);
    expect((await search('scheduler')).asked.map((a) => a.kinds)).toEqual([
      { people: false, teams: null, games: 'every' },
    ]);
    expect((await search('program-admin')).asked.map((a) => a.kinds)).toEqual([
      { people: false, teams: ['p2'], games: ['p2'] },
    ]);
  });

  it('refuses a visitor', async () => {
    expect((await search(null)).code).toBe('not-allowed');
  });

  it('reads a curly apostrophe as a plain one, and trims the words', async () => {
    expect((await search(ownerId, '  o’neill ')).asked.map((a) => a.words)).toEqual(["o'neill"]);
  });

  it('refuses no words at all', async () => {
    expect((await search(ownerId, '   ')).code).not.toBe('ok');
  });
});
