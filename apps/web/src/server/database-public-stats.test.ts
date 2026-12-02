// The public standings' and statistics' ports on the made-up database (step 2.93 parts 2
// and 3): the seasons a visitor may pick, the standings and the statistics, read as the
// app's login role from the seed leagues with their seasons under way; names only with
// the league's own settings, in one transaction with them (T-81, record 070).
import {
  defaultNamePolicy,
  leadersForFoulsAndTurnovers,
  minimumGamesToRank,
  publicViewer,
  setSetting,
  readStandings,
  readStatisticsTable,
  readTeamRecords,
} from '@srleagues/core';
import * as database from '@srleagues/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { homeLeadersOf, homeLeadersStateOf } from '../features/stats-pages/build-home-leaders.ts';
import { loadStatsPage } from '../features/stats-pages/build-stats.ts';
import { databasePublicStats, NamesOnlyWithSettings } from './database-public-stats.ts';
import type { PublicStatsPorts } from './public-stats.ts';

let made: database.MadeUpDatabase;
let db: database.DatabaseHandle;
let ports: PublicStatsPorts;

const league = (slug: string) => {
  const found = made.leagues.find((l) => l.slug === slug);
  if (found === undefined) throw new Error(`the seed has no ${slug} league`);
  return found.leagueId;
};
const seasonOf = async (slug: string) => {
  const [season] = await ports.seasonsOf(league(slug));
  if (season === undefined) throw new Error(`${slug} has no public season`);
  return season;
};

/** The ports, keeping the transaction (scope) each standings read was made in. */
const countingScopes = () => {
  const scopes: database.LeagueScope[] = [];
  const counted = databasePublicStats(
    {
      ...database,
      standingsReadStore: (scope) => {
        scopes.push(scope);
        return database.standingsReadStore(scope);
      },
    },
    db,
  );
  return { scopes, counted };
};

beforeAll(async () => {
  made = await database.madeUpDatabase({ underWay: true });
  db = database.createDatabase(made.source);
  ports = databasePublicStats(database, db);
}, 120_000);

afterAll(async () => {
  await db.close();
  await made.close();
});

describe('databasePublicStats', () => {
  it('offers the season a visitor may pick, with its id', async () => {
    expect(await ports.seasonsOf(league('lakeside'))).toEqual([
      {
        id: expect.any(String) as string,
        name: 'Winter Season',
        slug: 'winter-seed',
        isCurrent: true,
        completed: false,
        finalScoreOnly: false,
      },
    ]);
  });

  it('reads the standings by division, with the played game in them', async () => {
    const season = await seasonOf('lakeside');
    const standings = await readStandings(ports.readStoreOf(league('lakeside')), {
      seasonId: season.id,
    });
    if (!standings.ok) throw new Error(`no standings: ${standings.error.code}`);
    expect(standings.value.seasonName).toBe('Winter Season');
    expect(standings.value.tables.map((t) => t.division?.name)).toEqual(['North', 'South']);
    const lines = standings.value.tables.flatMap((t) => t.lines);
    expect(lines.map((l) => l.team.name).sort()).toEqual([
      'Lakeside Foxes',
      'Lakeside Gulls',
      'Lakeside Herons',
      'Lakeside Otters',
      'Lakeside Owls',
      'Lakeside Pines',
    ]);
    expect(lines.reduce((sum, l) => sum + l.wins, 0)).toBe(2);
    expect(lines.reduce((sum, l) => sum + l.losses, 0)).toBe(2);
    const records = await readTeamRecords(ports.readStoreOf(league('lakeside')), {
      seasonId: season.id,
    });
    expect(records.ok).toBe(true);
  });

  it('reads the standings as one snapshot: one transaction, set to the league', async () => {
    const season = await seasonOf('lakeside');
    const { scopes, counted } = countingScopes();
    const standings = await counted.standingsOf(league('lakeside'), season.id);
    expect(standings.ok).toBe(true);
    // Every read ran in the one transaction, and it is set to the page's league.
    expect(scopes.length).toBe(5);
    expect(new Set(scopes).size).toBe(1);
    expect(scopes[0]?.leagueId).toBe(league('lakeside'));
    // Read one by one through the store, the same reads take five transactions.
    const split = countingScopes();
    const oneByOne = await readStandings(split.counted.readStoreOf(league('lakeside')), {
      seasonId: season.id,
    });
    expect(new Set(split.scopes).size).toBe(5);
    expect(standings).toEqual(oneByOne);
  });

  it('finds no season for an id that is not a UUID, asking no database', async () => {
    const { scopes, counted } = countingScopes();
    expect(await counted.standingsOf(league('lakeside'), 'not-an-id')).toEqual({
      ok: false,
      error: { code: 'season-not-found' },
    });
    const store = counted.readStoreOf(league('lakeside'));
    expect(await store.findSeason('not-an-id')).toBeUndefined();
    expect(await store.teams('not-an-id')).toEqual([]);
    expect(await readStandings(store, { seasonId: 'winter-seed' })).toEqual({
      ok: false,
      error: { code: 'season-not-found' },
    });
    expect(scopes).toEqual([]);
  });

  it("finds no season of one league in another's", async () => {
    const season = await seasonOf('lakeside');
    const elsewhere = await readStandings(ports.readStoreOf(league('maple-street')), {
      seasonId: season.id,
    });
    expect(elsewhere).toEqual({ ok: false, error: { code: 'season-not-found' } });
    expect(await ports.standingsOf(league('maple-street'), season.id)).toEqual(elsewhere);
  });

  it("reads each league's own audience, name settings and minimum games (step 2.126, R-15, P7 §6)", async () => {
    // The seed saves 1 game for the leaders, through League settings' own command.
    expect(await ports.settingsOf(league('lakeside'))).toEqual({
      audience: 'adult',
      namePolicy: defaultNamePolicy,
      minimumGames: 1,
      leadersForFoulsAndTurnovers: false,
    });
    expect((await ports.settingsOf(league('maple-street'))).audience).toBe('youth');
  });

  it("reads the league's minimum games for leaders as its owner saves it, and ranks by it (P7 §6)", async () => {
    const owner = made.leagues.find((l) => l.slug === 'maple-street')?.ownerAccountId ?? '';
    const deps = {
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
        leagues: database.leaguesStore(scope),
        divisions: database.divisionsStore(scope),
      })),
      events: [],
      log: () => {},
      now: () => performance.now(),
    };
    const at = { leagueId: league('maple-street'), accountId: owner, requestId: 'minimum' };
    const leadersNow = async () =>
      homeLeadersOf(ports, {
        leagueId: league('maple-street'),
        seasonId: (await seasonOf('maple-street')).id,
      });
    expect(await leadersNow()).not.toEqual([]);
    // Every seed player has played one game: at 2, no one is ranked.
    const read = await deps.transaction(at, (tx) =>
      tx.leagues.settingRows(minimumGamesToRank.key, {}),
    );
    const saved = await setSetting(
      at,
      {
        level: 'league',
        key: minimumGamesToRank.key,
        value: 2,
        version: read.find((row) => row.level === 'league')?.version ?? null,
      },
      deps,
    );
    expect(saved.ok).toBe(true);
    expect((await ports.settingsOf(league('maple-street'))).minimumGames).toBe(2);
    expect(await leadersNow()).toEqual([]);
    // The home page then says when they appear (step 2.169, S-258): the season is still
    // being played, as the database port says it.
    expect((await seasonOf('maple-street')).completed).toBe(false);
    expect(
      (
        await homeLeadersStateOf(ports, {
          leagueId: league('maple-street'),
          seasonId: (await seasonOf('maple-street')).id,
        })
      ).waitFor,
    ).toBe(2);
    // The other league keeps its own.
    expect((await ports.settingsOf(league('lakeside'))).minimumGames).toBe(1);
    // Back as the seed left it, for the tests after this one.
    if (!saved.ok) throw new Error(saved.error.code);
    const back = await setSetting(
      at,
      { level: 'league', key: minimumGamesToRank.key, value: 1, version: saved.value.version },
      deps,
    );
    expect(back.ok).toBe(true);
    expect(await leadersNow()).not.toEqual([]);
  });

  it('reads Leaders for fouls and turnovers as the owner saves it, and draws the Fouls board then only (step 2.169, S-48)', async () => {
    const slug = 'maple-street';
    const owner = made.leagues.find((l) => l.slug === slug)?.ownerAccountId ?? '';
    const deps = {
      transaction: database.commandTransaction(db, (scope) => ({
        jobs: database.jobsStore(scope),
        access: database.accessStore(scope),
        activity: database.activityLogStore(scope),
        leagues: database.leaguesStore(scope),
        divisions: database.divisionsStore(scope),
      })),
      events: [],
      log: () => {},
      now: () => performance.now(),
    };
    const at = { leagueId: league(slug), accountId: owner, requestId: 'fouls-leaders' };
    const seasonId = (await seasonOf(slug)).id;
    const boards = async () =>
      ports.statisticsOf(league(slug), async ({ store, settings }) => {
        const data = await loadStatsPage(store, settings, {
          leagueId: league(slug),
          seasonId,
          by: 'total',
        });
        if ('code' in data) throw new Error(data.code);
        return {
          leaders: data.leaders.map((board) => board.key),
          columns: data.playerColumns.map((column) => column.key),
        };
      });
    expect((await ports.settingsOf(league(slug))).leadersForFoulsAndTurnovers).toBe(false);
    const off = await boards();
    expect(off.leaders).not.toContain('fouls');
    expect(off.columns).toContain('fouls');
    const saved = await setSetting(
      at,
      { level: 'league', key: leadersForFoulsAndTurnovers.key, value: true, version: null },
      deps,
    );
    if (!saved.ok) throw new Error(saved.error.code);
    expect((await ports.settingsOf(league(slug))).leadersForFoulsAndTurnovers).toBe(true);
    expect((await boards()).leaders).toContain('fouls');
    // The other league keeps its own.
    expect((await ports.settingsOf(league('lakeside'))).leadersForFoulsAndTurnovers).toBe(false);
    // Back as the seed left it, for the tests after this one.
    const back = await setSetting(
      at,
      {
        level: 'league',
        key: leadersForFoulsAndTurnovers.key,
        value: false,
        version: saved.value.version,
      },
      deps,
    );
    expect(back.ok).toBe(true);
    expect((await boards()).leaders).not.toContain('fouls');
  });

  it('reads the statistics and the settings as one snapshot: one transaction, set to the league', async () => {
    const { id } = await seasonOf('lakeside');
    const { scopes, counted } = countingScopes();
    const names = await counted.statisticsOf(league('lakeside'), async ({ store, settings }) => {
      const table = await readStatisticsTable(store, {
        seasonId: id,
        viewing: {
          leagueId: league('lakeside'),
          viewer: publicViewer(league('lakeside')),
          audience: settings.audience,
          policy: settings.namePolicy,
        },
      });
      if (!table.ok) throw new Error(table.error.code);
      return table.value.players.map((p) => [p.name.text, p.stats['points']?.total]);
    });
    // The seed's people, by the league's starting setting: the child Quinn with care.
    expect(Object.fromEntries(names)).toEqual({
      'Morgan Example': 10,
      'Quinn S.': 14,
      'Robin Placeholder': 18,
    });
    expect(scopes.length).toBeGreaterThan(1);
    expect(new Set(scopes).size).toBe(1);
    expect(scopes[0]?.leagueId).toBe(league('lakeside'));
  });

  it('reads no person through the read store alone: names only with the settings (T-81)', async () => {
    const store = ports.readStoreOf(league('lakeside'));
    const { id } = await seasonOf('lakeside');
    expect((await store.playerTotals(id)).length).toBe(3);
    expect(await store.seasonStatKeys(id)).toEqual([]);
    await expect(store.people([])).rejects.toThrow(NamesOnlyWithSettings);
    await expect(
      readStatisticsTable(store, {
        seasonId: id,
        viewing: {
          leagueId: league('lakeside'),
          viewer: publicViewer(league('lakeside')),
          audience: 'adult',
          policy: defaultNamePolicy,
        },
      }),
    ).rejects.toThrow(NamesOnlyWithSettings);
    // Ids that are not UUIDs are asked of no database.
    expect(await store.playerTotals('winter-seed')).toEqual([]);
    expect(await store.seasonStatKeys('winter-seed')).toBeUndefined();
  });

  it("shows the home page's leaders from the database, by points per game", async () => {
    const { id } = await seasonOf('lakeside');
    const leaders = await homeLeadersOf(ports, { leagueId: league('lakeside'), seasonId: id });
    expect(leaders.map((l) => [l.name, l.value])).toEqual([
      ['Robin Placeholder', '18.0'],
      ['Quinn S.', '14.0'],
      ['Morgan Example', '10.0'],
    ]);
  });
});
