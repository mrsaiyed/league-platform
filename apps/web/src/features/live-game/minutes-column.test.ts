// Minutes on the game page and the statistics page, and the mark for a player at the foul
// limit (step 2.197, the numbers audit's M1 and L6), played through core's own commands on
// the made-up world and read by the pages' own builders. The audit's walk, case 3: two
// halves of 15:00 on a running clock, seven a side; the Ravens' 3 plays the first 3:00 and
// their 6 the other 27:00, the Wolves' 2 plays 22:00 and their 6 the last 8:00; each 7
// never comes on. The Wolves' 6 has five fouls: the season's limit.
import {
  addDraftGame,
  addDraftRound,
  addToRoster,
  applyTrackerCommands,
  createPerson,
  createTeam,
  defaultNamePolicy,
  getScheduleDraft,
  openScoringSession,
  publicViewer,
  publishSchedule,
  readGamePage,
  rulesOfGame,
  type CommandContext,
  type GamePage,
} from '@srleagues/core';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { standInPeople, standInSeedCast } from '../../server/stand-in-cast.ts';
import { standInGames } from '../../server/stand-in-games.ts';
import { startingNamePolicy } from '../../server/name-policy-of.ts';
import { standInPublicStats } from '../../server/stand-in-public-stats.ts';
import { dayIn } from '../../server/stand-in-world-clock.ts';
import { worldGameSnapshot } from '../../server/stand-in-world-reads.ts';
import { adultTimeZone, standInSeasonIds } from '../../server/stand-in-world-seed.ts';
import { testWorld } from '../../server/stand-in-world.test-helper.ts';
import { loadStatsPage } from '../stats-pages/build-stats.ts';
import { buildBoxScores } from './build-game.ts';
import { playedTime } from './clock.ts';

const leagueId = standInSeedCast.emptyLeague.id;
const seasonId = standInSeasonIds.empty;
const as: CommandContext = {
  leagueId,
  accountId: standInPeople.owner.accountId,
  requestId: 'minutes-walk',
};

const ok = <T>(
  what: string,
  result: { ok: true; value: T } | { ok: false; error: { code: string } },
): T => {
  if (!result.ok) throw new Error(`${what}: ${result.error.code}`);
  return result.value;
};

const firstNames = ['Ann', 'Ben', 'Cal', 'Dee', 'Eli', 'Fay', 'Gus'] as const;

async function walk(statistics: 'standard' | 'points-fouls') {
  const world = testWorld(undefined, undefined, (leagues) => {
    const league = leagues.find((l) => l.leagueId === leagueId);
    if (league === undefined) throw new Error('no league');
    league.seasons = league.seasons.map((s) => {
      if (s.id !== seasonId) return s;
      const rules = rulesOfGame(null, s.rules);
      return {
        ...s,
        rules: {
          ...rules,
          statistics,
          gameFormat: { ...rules.gameFormat, periods: 2, periodSeconds: 900 },
          clock: { ...rules.clock, mode: 'running' },
          fouls: { ...rules.fouls, playerFoulLimit: 5 },
        },
        statKeys: [],
      };
    });
  });
  const { deps } = world;
  const today = dayIn(world.now(), adultTimeZone);
  const team = new Map<string, string>();
  const player = new Map<string, string>();
  for (const name of ['Ravens', 'Wolves']) {
    const teamId = ok(
      name,
      await createTeam(as, { seasonId, name, shortName: name.toLowerCase() }, deps),
    ).teamId;
    team.set(name, teamId);
    for (const [n, first] of firstNames.entries()) {
      const person = ok(
        'person',
        await createPerson(as, { firstName: first, lastName: name, isMinor: false }, deps),
      );
      ok(
        'roster',
        await addToRoster(
          as,
          { teamId, personId: person.personId, jerseyNumber: String(n + 1) },
          deps,
        ),
      );
      player.set(`${name[0] ?? ''}${n + 1}`, person.personId);
    }
  }
  const id = (who: string) => player.get(who) ?? '';
  const gameId = randomUUID();
  const basis = async () => {
    const draft = ok('draft', await getScheduleDraft(as, { seasonId }, deps));
    return {
      seasonId,
      basedOnRevision: draft.latestRevision,
      draftId: draft.draft?.id ?? null,
      version: draft.draft?.version ?? null,
    };
  };
  const roundId = randomUUID();
  ok(
    'round',
    await addDraftRound(as, { ...(await basis()), roundId, label: 'Week 1', date: today }, deps),
  );
  ok(
    'game',
    await addDraftGame(
      as,
      {
        ...(await basis()),
        gameId,
        homeTeamId: team.get('Ravens') ?? '',
        awayTeamId: team.get('Wolves') ?? '',
        roundId,
        date: today,
        time: '20:00',
        venueId: null,
        court: null,
      },
      deps,
    ),
  );
  const published = await basis();
  ok(
    'publish',
    await publishSchedule(
      as,
      { ...published, draftId: published.draftId ?? '', version: published.version ?? 0 },
      deps,
    ),
  );
  const ports = standInGames(world, {
    people: {},
    namesShownOf: async () => ({ audience: 'adult', policy: defaultNamePolicy }),
  });
  const session = ok(
    'session',
    await openScoringSession(as, { gameId, deviceId: 'minutes-tablet' }, ports.deps),
  );
  if (session.status !== 'held-by-you') throw new Error(session.status);
  const tipOff = world.now().getTime() - 60 * 60_000;
  const foul = { type: 'foul', side: 'away', playerId: id('W6') };
  const taps: readonly (readonly [number, unknown])[] = [
    [-30, { type: 'lineup', side: 'home', playerIds: ['R1', 'R2', 'R3', 'R4', 'R5'].map(id) }],
    [-29, { type: 'lineup', side: 'away', playerIds: ['W1', 'W2', 'W3', 'W4', 'W5'].map(id) }],
    [0, { type: 'start' }],
    [60, { type: 'score', side: 'home', playerId: id('R1'), points: 2 }],
    // 3:00 gone in the first half: the Ravens' 6 for their 3.
    [180, { type: 'sub', side: 'home', inId: id('R6'), outId: id('R3') }],
    [900, { type: 'period', period: 2 }],
    [910, { type: 'start' }],
    // 7:00 gone in the second half (22:00 in all): the Wolves' 6 for their 2.
    [1330, { type: 'sub', side: 'away', inId: id('W6'), outId: id('W2') }],
    [1400, foul],
    [1410, foul],
    [1420, foul],
    [1430, foul],
    [1440, foul],
    [1500, { type: 'score', side: 'away', playerId: id('W1'), points: 3 }],
    [1820, { type: 'end' }],
  ];
  const applied = ok(
    'taps',
    await applyTrackerCommands(
      as,
      {
        gameId,
        protocolVersion: 1,
        sessionId: session.sessionId,
        commands: taps.map(([second, input]) => ({
          commandId: randomUUID(),
          at: tipOff + second * 1000,
          input,
        })),
      },
      ports.deps,
    ),
  );
  const refused = applied.results.filter((r) => r.status !== 'accepted');
  if (refused.length > 0) throw new Error(`refused: ${JSON.stringify(refused)}`);
  const viewing = {
    leagueId,
    viewer: publicViewer(leagueId),
    audience: 'adult' as const,
    policy: defaultNamePolicy,
  };
  const page = ok(
    'game page',
    await readGamePage(
      worldGameSnapshot(() => world.read(leagueId), world.now),
      { gameId },
      viewing,
    ),
  );
  const stats = standInPublicStats(world, startingNamePolicy);
  const statsPageBy = async (by: 'total' | 'average') => {
    const built = await loadStatsPage(
      stats.readStoreOf(leagueId),
      await stats.settingsOf(leagueId),
      { leagueId, seasonId, by },
    );
    if ('code' in built) throw new Error(built.code);
    return built;
  };
  return { page, total: await statsPageBy('total'), average: await statsPageBy('average') };
}

const tablesOf = (page: GamePage) => {
  const built = buildBoxScores(page);
  if (built.kind !== 'tables') throw new Error(built.kind);
  return built.tables;
};

describe('minutes and the foul-limit mark, the audit walk case 3 (step 2.197)', async () => {
  const standard = await walk('standard');
  const pointsAndFouls = await walk('points-fouls');

  it('writes time on the court as minutes and seconds, as saved', () => {
    expect([0, 59.9, 180, 1620, 2590].map(playedTime)).toEqual([
      '0:00',
      '0:59',
      '3:00',
      '27:00',
      '43:10',
    ]);
  });

  it("gives the box score a minutes column: R1 30:00, R3 3:00, R6 27:00, W2 22:00, W6 8:00, nothing for each 7, each team's 150:00", () => {
    const tables = tablesOf(standard.page);
    const minutes = (teamName: string) => {
      const table = tables.find((x) => x.teamName === teamName);
      if (table === undefined || table.players === null) throw new Error(`no ${teamName}`);
      expect(table.columns[0]?.key).toBe('minutes');
      return {
        players: table.players.map((p) => [p.jersey, p.cells['minutes'] ?? p.note ?? null]),
        total: table.totals['minutes'],
      };
    };
    expect(minutes('Ravens')).toEqual({
      players: [
        ['1', '30:00'],
        ['2', '30:00'],
        ['3', '3:00'],
        ['4', '30:00'],
        ['5', '30:00'],
        ['6', '27:00'],
        ['7', 'Did not play'],
      ],
      total: '150:00',
    });
    expect(minutes('Wolves')).toEqual({
      players: [
        ['1', '30:00'],
        ['2', '22:00'],
        ['3', '30:00'],
        ['4', '30:00'],
        ['5', '30:00'],
        ['6', '8:00'],
        ['7', 'Did not play'],
      ],
      total: '150:00',
    });
  });

  it('marks the player at the foul limit, in words a screen reader reads, and no one else', () => {
    const marked = tablesOf(standard.page).flatMap((table) =>
      (table.players ?? []).flatMap((p) => (p.mark === undefined ? [] : [[p.name, p.mark]])),
    );
    expect(marked).toEqual([['Fay Wolves', 'At the foul limit: 5 fouls']]);
    // A season with no limit marks no one.
    const noLimit = { ...standard.page, game: { ...standard.page.game, playerFoulLimit: null } };
    expect(tablesOf(noLimit).some((t) => (t.players ?? []).some((p) => p.mark))).toBe(false);
  });

  it('shows no minutes in a season that keeps points and fouls only, on either page', () => {
    for (const table of tablesOf(pointsAndFouls.page)) {
      expect(table.columns.map((c) => c.key)).toEqual(['points', 'fouls']);
      expect(table.totals['minutes']).toBeUndefined();
    }
    expect(pointsAndFouls.total.playerColumns.map((c) => c.key)).not.toContain('minutes');
    // The foul limit is still marked: the season keeps fouls.
    const wolves = tablesOf(pointsAndFouls.page).find((t) => t.teamName === 'Wolves');
    expect(wolves?.players?.find((p) => p.name === 'Fay Wolves')?.mark).toBeDefined();
  });

  it('keeps a hidden team hidden in the minutes column: no lines, and no Total of minutes', () => {
    const hidden: GamePage = {
      ...standard.page,
      boxScores: standard.page.boxScores.map((box) =>
        box.name === 'Wolves' ? { ...box, playerLinesShown: false, players: [] } : box,
      ) as unknown as GamePage['boxScores'],
    };
    const wolves = tablesOf(hidden).find((t) => t.teamName === 'Wolves');
    expect(wolves?.players).toBeNull();
    expect(wolves?.totals['minutes']).toBeUndefined();
    const ravens = tablesOf(hidden).find((t) => t.teamName === 'Ravens');
    expect(ravens?.totals['minutes']).toBe('150:00');
  });

  it('shows minutes on the statistics page, in total and per game, never as a leaders card or a team column', () => {
    const row = (page: typeof standard.total, name: string) =>
      page.playerRows.find((r) => r.cells['player'] === name)?.cells['minutes'];
    expect(standard.total.playerColumns.map((c) => c.key)).toContain('minutes');
    expect(
      ['Ann Ravens', 'Cal Ravens', 'Fay Ravens', 'Ben Wolves', 'Fay Wolves'].map((n) =>
        row(standard.total, n),
      ),
    ).toEqual(['30', '3', '27', '22', '8']);
    expect(row(standard.average, 'Ann Ravens')).toBe('30.0');
    expect(row(standard.average, 'Fay Wolves')).toBe('8.0');
    // Each 7 never came on: no minutes to their name.
    expect(row(standard.total, 'Gus Ravens') ?? null).toBeNull();
    expect(standard.total.teamColumns.map((c) => c.key)).not.toContain('minutes');
    expect(standard.total.leaders.map((b) => b.key)).not.toContain('minutes');
  });
});
