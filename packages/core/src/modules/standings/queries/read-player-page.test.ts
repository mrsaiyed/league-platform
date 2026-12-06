// The player's page (step 2.131, T-758) on a hand-made league: what each viewer sees, and
// that every number is the box score lines added up. The demo-shaped league against the
// real database is in packages/database (stores/player-page-store.test.ts).
import { describe, expect, it } from 'vitest';
import { defaultNamePolicy, publicViewer, type Viewer } from '../../people/index.ts';
import type {
  PersonDisplayRecord,
  PlayerGameRecord,
  PlayerPageStore,
  PlayerTeamLink,
  SeasonTeamRow,
} from '../read-ports.ts';
import { playerNameOf, teamSetting, type StatisticsViewing } from '../statistics-source.ts';
import type { PlayerPagesState } from '../../leagues/index.ts';
import { playerPageShown, readPlayerPage } from './read-player-page.ts';

const league = 'league-a';
const [oldSeason, newSeason] = ['season-old', 'season-new'];
const team = (
  id: string,
  statsVisibility: string,
  removed = false,
  rosterVisibility = 'shown',
): SeasonTeamRow => ({
  id,
  name: `Team ${id}`,
  slug: id,
  color: null,
  divisionId: null,
  statsVisibility,
  rosterVisibility,
  removed,
});
const teamsOf: Record<string, SeasonTeamRow[]> = {
  [oldSeason]: [team('open-old', 'everyone'), team('rival-old', 'everyone')],
  [newSeason]: [
    team('open', 'everyone'),
    team('staffonly', 'staff'),
    team('gone', 'everyone', true),
  ],
};
const linksOf: Record<string, PlayerTeamLink[]> = {
  [oldSeason]: [
    { personId: 'p-ada', teamId: 'open-old', jerseyNumber: '4' },
    { personId: 'p-mixed', teamId: 'open-old', jerseyNumber: '9' },
  ],
  [newSeason]: [
    { personId: 'p-ada', teamId: 'open', jerseyNumber: '12' },
    { personId: 'p-hidden', teamId: 'staffonly', jerseyNumber: '7' },
    { personId: 'p-mixed', teamId: 'staffonly', jerseyNumber: '23' },
    { personId: 'p-off', teamId: 'open', jerseyNumber: '3' },
    { personId: 'p-walk', teamId: 'open', jerseyNumber: '8' },
    // Step 2.329: one player on two teams of a season whose settings differ (2.131's
    // distrusted case): a public team and a staff-only one, and a team in the bin and a
    // public one.
    { personId: 'p-two', teamId: 'open', jerseyNumber: '5' },
    { personId: 'p-two', teamId: 'staffonly', jerseyNumber: '55' },
    { personId: 'p-binned', teamId: 'gone', jerseyNumber: '6' },
    { personId: 'p-binned', teamId: 'open', jerseyNumber: '16' },
  ],
};
const person = (id: string, first: string, visibility = 'none', isMinor = false) =>
  ({
    id,
    firstName: first,
    lastName: 'Example',
    isMinor,
    visibility,
  }) satisfies PersonDisplayRecord;
const people = [
  person('p-ada', 'Ada'),
  person('p-hidden', 'Hana', 'none', true),
  person('p-mixed', 'Max'),
  person('p-off', 'Otto', 'removed'),
  // A walk-up of unknown age (S-136): shown as a child until an admin marks them.
  { ...person('p-walk', 'Wally'), isMinor: null, walkUp: true as const },
  person('p-two', 'Tove'),
  person('p-binned', 'Bea'),
];
let gameNo = 0;
const line = (
  seasonId: string,
  personId: string,
  teamId: string,
  opponent: string,
  stats: Record<string, number>,
  extra: Partial<PlayerGameRecord> = {},
): PlayerGameRecord & { personId: string } => ({
  personId,
  gameId: `g-${(gameNo += 1)}`,
  seasonId,
  status: 'final',
  captureMode: 'box',
  startsAt: `2026-0${gameNo % 9 || 1}-0${(gameNo % 8) + 1}T18:00:00.000Z`,
  homeTeamId: teamId,
  awayTeamId: opponent,
  homeScore: 50,
  awayScore: 40,
  teamId,
  played: true,
  secondsPlayed: 600,
  stats,
  ...extra,
});
const lines = [
  line(oldSeason, 'p-ada', 'open-old', 'rival-old', { points: 10, fouls: 2 }),
  line(oldSeason, 'p-ada', 'open-old', 'rival-old', { points: 4 }, { secondsPlayed: null }),
  line(newSeason, 'p-ada', 'open', 'gone', { points: 21, fouls: 1 }),
  line(
    newSeason,
    'p-ada',
    'open',
    'staffonly',
    { points: 7 },
    { homeTeamId: 'staffonly', awayTeamId: 'open', homeScore: 30, awayScore: 33 },
  ),
  // Neither counts: a forfeit's line and a line of a player who did not come on (S-11, P7 §5.6).
  line(newSeason, 'p-ada', 'open', 'staffonly', { points: 99 }, { status: 'forfeit' }),
  line(newSeason, 'p-ada', 'open', 'staffonly', { points: 99 }, { played: false }),
  line(newSeason, 'p-hidden', 'staffonly', 'open', { points: 15 }),
  line(oldSeason, 'p-mixed', 'open-old', 'rival-old', { points: 6 }),
  line(newSeason, 'p-mixed', 'staffonly', 'open', { points: 30 }),
  line(newSeason, 'p-off', 'open', 'staffonly', { points: 2 }),
  line(newSeason, 'p-walk', 'open', 'staffonly', { points: 5 }),
  line(newSeason, 'p-two', 'open', 'gone', { points: 11 }),
  line(newSeason, 'p-two', 'staffonly', 'open', { points: 44 }),
  line(newSeason, 'p-binned', 'gone', 'open', { points: 13 }),
  line(newSeason, 'p-binned', 'open', 'staffonly', { points: 3 }),
];

const store: PlayerPageStore = {
  seasons: async () => [
    { id: newSeason, name: '2026–27' },
    { id: oldSeason, name: '2025–26' },
  ],
  findSeason: async (id) =>
    id === newSeason || id === oldSeason
      ? { id, name: id === newSeason ? '2026–27' : '2025–26', rules: {} }
      : undefined,
  seasonStatKeys: async (id) => (id in teamsOf ? ['points', 'fouls'] : undefined),
  teams: async (id) => teamsOf[id] ?? [],
  playerTeams: async (id) => linksOf[id] ?? [],
  people: async (ids) => people.filter((p) => ids.includes(p.id)),
  playerGames: async (personId) =>
    lines.filter((l) => l.personId === personId).map(({ personId: _, ...record }) => record),
};
const viewing = (
  viewer: Viewer = publicViewer(league),
  names = defaultNamePolicy,
): StatisticsViewing => ({
  leagueId: league,
  viewer,
  audience: 'adult',
  policy: names,
});
const coach = (teamId: string): Viewer => ({
  leagueId: league,
  leagueAdmin: false,
  staffOfTeamIds: [teamId],
});
const read = (personId: string, v = viewing(), pages: PlayerPagesState = 'onByChoice') =>
  readPlayerPage(store, { personId, pages, viewing: v });
const notFound = { ok: false, error: { code: 'player-not-found' } };

describe('readPlayerPage (step 2.131)', () => {
  it("shows a player's name, team and number, every final game they played, and totals", async () => {
    const page = await read('p-ada');
    if (!page.ok) throw new Error(page.error.code);
    expect(page.value.name).toEqual({ text: 'Ada Example', hiddenBecause: null, number: null });
    expect(page.value.seasons.map((s) => s.seasonName)).toEqual(['2026–27', '2025–26']);
    const [now, before] = page.value.seasons;
    expect(now!.teams).toEqual([{ teamId: 'open', name: 'Team open', slug: 'open', number: '12' }]);
    expect(
      now!.games.map((g) => [g.stats, g.teamScore, g.opponentScore, g.home, g.opponentName]),
    ).toEqual([
      [{ points: 21, fouls: 1 }, 50, 40, true, null],
      [{ points: 7 }, 33, 30, false, 'Team staffonly'],
    ]);
    expect(now!.totals.gamesPlayed).toBe(2);
    expect(now!.totals.stats['points']).toEqual({ total: 28, gamesRecorded: 2, average: 14 });
    expect(before!.games.map((g) => g.seconds)).toEqual([600, null]);
    expect(before!.totals.seconds).toEqual({ total: 600, gamesRecorded: 1, average: 600 });
    expect(page.value.career).toEqual({
      statKeys: ['points', 'fouls'],
      gamesPlayed: 4,
      seconds: { total: 1800, gamesRecorded: 3, average: 600 },
      stats: {
        points: { total: 42, gamesRecorded: 4, average: 10.5 },
        fouls: { total: 3, gamesRecorded: 2, average: 1.5 },
      },
    });
  });

  it('adds each season up from the same lines it lists, game by game', async () => {
    const page = await read('p-ada');
    if (!page.ok) throw new Error(page.error.code);
    for (const season of page.value.seasons) {
      const summed = season.games.reduce((n, g) => n + (g.stats['points'] ?? 0), 0);
      expect(season.totals.stats['points']?.total).toBe(summed);
      expect(season.totals.gamesPlayed).toBe(season.games.length);
    }
  });

  it("is not found to a visitor for a staff-only team's player, and shown to its coach and admins", async () => {
    expect(await read('p-hidden')).toEqual(notFound);
    expect(await read('p-hidden', viewing(coach('open')))).toEqual(notFound);
    const coachSees = await read('p-hidden', viewing(coach('staffonly')));
    expect(coachSees).toMatchObject({ ok: true, value: { name: { text: 'Hana E.' } } });
    const admin = await read(
      'p-hidden',
      viewing({ leagueId: league, leagueAdmin: true, staffOfTeamIds: [] }),
    );
    expect(admin.ok).toBe(true);
  });

  it('is not found to a visitor for a player of a roster kept to its staff, its numbers public (S-259)', async () => {
    const kept = teamsOf[newSeason] ?? [];
    teamsOf[newSeason] = kept.map((t) =>
      t.id === 'staffonly' ? { ...t, statsVisibility: 'everyone', rosterVisibility: 'staff' } : t,
    );
    try {
      expect(await read('p-hidden')).toEqual(notFound);
      expect(await read('p-hidden', viewing(coach('open')))).toEqual(notFound);
      expect(await read('p-hidden', viewing(coach('staffonly')))).toMatchObject({ ok: true });
      const admin = viewing({ leagueId: league, leagueAdmin: true, staffOfTeamIds: [] });
      expect((await read('p-hidden', admin)).ok).toBe(true);
      // A player also on a shown team keeps that team's page, without the kept one's number.
      const mixed = JSON.stringify(await read('p-mixed'));
      expect(mixed).not.toContain('"23"');
      expect(mixed).not.toContain('staffonly');
    } finally {
      teamsOf[newSeason] = kept;
    }
  });

  it('leaves out a hidden team whole: its season, name, number and lines', async () => {
    const page = await read('p-mixed');
    if (!page.ok) throw new Error(page.error.code);
    expect(page.value.seasons.map((s) => s.seasonId)).toEqual([oldSeason]);
    const text = JSON.stringify(page.value);
    for (const leak of ['staffonly', '23', '30', newSeason]) expect(text).not.toContain(leak);
    expect(page.value.career.stats['points']?.total).toBe(6);
    const coachSees = await read('p-mixed', viewing(coach('staffonly')));
    if (!coachSees.ok) throw new Error(coachSees.error.code);
    expect(coachSees.value.career.stats['points']?.total).toBe(36);
  });

  it('is not found with the feature off, for anyone', async () => {
    expect(await read('p-ada', viewing(), 'off')).toEqual(notFound);
    const admin = viewing({ leagueId: league, leagueAdmin: true, staffOfTeamIds: [] });
    expect(await read('p-ada', admin, 'off')).toEqual(notFound);
  });

  it('is not found for a person taken off public pages, an unknown id, or a viewer of another league', async () => {
    expect(await read('p-off')).toEqual(notFound);
    expect(await read('p-nobody')).toEqual(notFound);
    expect(await read('p-ada', viewing(publicViewer('league-b')))).toEqual(notFound);
  });

  it('is not found for a stand-in of a side kept as a team (step 2.233), to an admin too, even with a line', async () => {
    // A stand-in id (imports/stand-in-id.ts) is no person's: it has no page, and the page
    // links nobody but people. Even a line under it, which is never written, makes none.
    const standIn = '1f0c2a9b-77d4-8e21-9a3c-5b6d7e8f9a0b';
    const withStandInLine: PlayerPageStore = {
      ...store,
      playerGames: async (personId) =>
        personId === standIn
          ? [line(newSeason, standIn, 'rival-old', 'open', { points: 8 })].map(
              ({ personId: _, ...record }) => record,
            )
          : store.playerGames(personId),
    };
    const admin = viewing({ leagueId: league, leagueAdmin: true, staffOfTeamIds: [] });
    for (const v of [viewing(), admin]) {
      expect(
        await readPlayerPage(withStandInLine, {
          personId: standIn,
          pages: 'onByChoice',
          viewing: v,
        }),
      ).toEqual(notFound);
    }
    expect(JSON.stringify(await read('p-ada', admin))).not.toContain(standIn);
  });

  it('is not found for a name the league hides (S-198), to an admin too: the public name is the one shown', async () => {
    const hidden = { ...defaultNamePolicy, names: 'hidden' as const };
    expect(await read('p-ada', viewing(publicViewer(league), hidden))).toEqual(notFound);
    const admin: Viewer = { leagueId: league, leagueAdmin: true, staffOfTeamIds: [] };
    expect(await read('p-ada', viewing(admin, hidden))).toEqual(notFound);
    expect(await read('p-ada', viewing(admin))).toMatchObject({
      ok: true,
      value: { name: { text: 'Ada Example', hiddenBecause: null } },
    });
  });

  it("gives a child a page only by the admin's on, never by the starting setting (S-199)", async () => {
    const admin = viewing({ leagueId: league, leagueAdmin: true, staffOfTeamIds: [] });
    const staffOnlyCoach = viewing(coach('staffonly'));
    expect(await read('p-ada', viewing(), 'onByStart')).toMatchObject({ ok: true });
    expect(await read('p-hidden', staffOnlyCoach, 'onByStart')).toEqual(notFound);
    expect(await read('p-hidden', admin, 'onByStart')).toEqual(notFound);
    expect(await read('p-walk', viewing(), 'onByStart')).toEqual(notFound);
    expect(await read('p-walk', admin, 'onByStart')).toEqual(notFound);
    expect(await read('p-hidden', staffOnlyCoach, 'onByChoice')).toMatchObject({ ok: true });
    expect(await read('p-walk', viewing(), 'onByChoice')).toMatchObject({
      ok: true,
      value: { name: { text: 'Wally E.', child: true } },
    });
  });
});

describe('playerPageShown: the one rule of the page and its links (step 2.131)', () => {
  const adult = { hiddenBecause: null };
  const child = { hiddenBecause: null, child: true } as const;
  it('shows a named adult while pages are on, by the start or by choice, never while off', () => {
    expect(playerPageShown('onByStart', adult)).toBe(true);
    expect(playerPageShown('onByChoice', adult)).toBe(true);
    expect(playerPageShown('off', adult)).toBe(false);
  });
  it("shows a child only by the admin's choice (S-199)", () => {
    expect(playerPageShown('onByStart', child)).toBe(false);
    expect(playerPageShown('onByChoice', child)).toBe(true);
    expect(playerPageShown('off', child)).toBe(false);
  });
  it('shows no name taken off or not recorded (R-17, S-198)', () => {
    for (const hiddenBecause of ['removed', 'no_name'] as const) {
      expect(playerPageShown('onByChoice', { hiddenBecause })).toBe(false);
    }
  });
});

describe('readPlayerPage by stage (step 2.303, S-298)', () => {
  const playoffLine = line(
    newSeason,
    'p-ada',
    'open',
    'staffonly',
    { points: 13, fouls: 3 },
    {
      playoff: true,
    },
  );
  const staged: PlayerPageStore = {
    ...store,
    playerGames: async (personId) =>
      [...lines, playoffLine]
        .filter((l) => l.personId === personId)
        .map(({ personId: _, ...record }) => record),
  };
  const page = async (stage: 'regular' | 'playoff' | 'all') => {
    const read = await readPlayerPage(staged, {
      personId: 'p-ada',
      pages: 'onByChoice',
      viewing: viewing(),
      stage,
    });
    if (!read.ok) throw new Error(read.error.code);
    return read.value;
  };

  it('shows a playoff game and its points only under Playoffs and All', async () => {
    const [regular, playoff, all] = [
      await page('regular'),
      await page('playoff'),
      await page('all'),
    ];
    const games = (p: typeof all) => p.seasons[0]!.games.map((g) => g.gameId);
    expect(games(regular)).not.toContain(playoffLine.gameId);
    expect(games(playoff)).toEqual([playoffLine.gameId]);
    expect(games(all)).toContain(playoffLine.gameId);
    expect(regular.seasons[0]!.totals.stats['points']?.total).toBe(28);
    expect(playoff.seasons[0]!.totals.stats['points']?.total).toBe(13);
    expect(all.seasons[0]!.totals.stats['points']?.total).toBe(41);
  });

  it("adds a season's regular season and playoffs up to all, game for game", async () => {
    const [regular, playoff, all] = [
      await page('regular'),
      await page('playoff'),
      await page('all'),
    ];
    for (const at of [0, 1]) {
      const [r, p, a] = [regular, playoff, all].map((x) => x.seasons[at]!.totals);
      expect(r!.gamesPlayed + p!.gamesPlayed).toBe(a!.gamesPlayed);
      expect(r!.seconds.total + p!.seconds.total).toBe(a!.seconds.total);
      for (const key of Object.keys(a!.stats)) {
        expect((r!.stats[key]?.total ?? 0) + (p!.stats[key]?.total ?? 0)).toBe(
          a!.stats[key]!.total,
        );
      }
    }
    expect(regular.career.stats['points']!.total + playoff.career.stats['points']!.total).toBe(
      all.career.stats['points']!.total,
    );
  });
});

// Step 2.329 part 3 (from 2.131): a player on two teams whose settings differ. A table row
// names a player by one of their teams (statistics-source.ts, `nameTeamId`) and links by
// playerPageShown; the page names them by a team this viewer is shown. Whatever team a row
// names them by, a row that would link always reaches a page that is there, under the same
// name: no page links to a player page its reader would be refused.
describe('a player on two teams with different settings (step 2.329)', () => {
  const viewers: [string, Viewer][] = [
    ['visitor', publicViewer(league)],
    ['coach of the staff-only team', coach('staffonly')],
    ['coach of the public team', coach('open')],
    ['admin', { leagueId: league, leagueAdmin: true, staffOfTeamIds: [] }],
  ];

  it('links a row only to a page its reader is given, by whichever team the row names them', async () => {
    let linked = 0;
    for (const personId of ['p-two', 'p-binned', 'p-mixed']) {
      const found = people.find((p) => p.id === personId);
      for (const [who, viewer] of viewers) {
        const v = viewing(viewer);
        const page = await read(personId, v);
        for (const season of [oldSeason, newSeason]) {
          for (const link of linksOf[season] ?? []) {
            if (link.personId !== personId) continue;
            const row = (teamsOf[season] ?? []).find((t) => t.id === link.teamId);
            const name = playerNameOf(
              found,
              row === undefined ? undefined : teamSetting(league, row),
              v,
              link.jerseyNumber ?? undefined,
            );
            if (!playerPageShown('onByChoice', name)) continue;
            linked += 1;
            const at = `${personId} by ${link.teamId}, ${who}`;
            expect(page.ok, at).toBe(true);
            if (page.ok) expect(page.value.name.text, at).toBe(name.text);
          }
        }
      }
    }
    // The case is there: rows do link (not a test that passes on no link at all).
    expect(linked).toBeGreaterThan(6);
  });

  it("shows a visitor only the public team's lines, never the staff-only team's or the bin's", async () => {
    const two = await read('p-two');
    if (!two.ok) throw new Error('not found');
    expect(two.value.seasons.map((s) => s.teams.map((t) => t.teamId))).toEqual([['open']]);
    expect(JSON.stringify(two.value)).not.toMatch(/staffonly|"55"|44/);
    const binned = await read('p-binned');
    if (!binned.ok) throw new Error('not found');
    expect(binned.value.seasons[0]?.teams.map((t) => t.teamId)).toEqual(['open']);
    expect(binned.value.seasons[0]?.totals.stats['points']?.total).toBe(3);
    // The staff-only team's coach is given both of that player's teams.
    const coached = await read('p-two', viewing(coach('staffonly')));
    expect(coached.ok && coached.value.seasons[0]?.teams.map((t) => t.teamId)).toEqual([
      'open',
      'staffonly',
    ]);
  });
});
