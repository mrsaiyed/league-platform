import { defaultSeasonRules } from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import { defaultNamePolicy, publicViewer, type Viewer } from '../../people/index.ts';
import { engineRulesOf } from '../engine-rules.ts';
import type { GamesReadStore } from '../read-ports.ts';
import { readGamePage, type GameViewing } from './read-game-page.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const gameId = '01900000-0000-7000-8000-0000000b0001';
const home = '01900000-0000-7000-8000-0000000a0001';
const away = '01900000-0000-7000-8000-0000000a0002';
const homePlayer = '01900000-0000-7000-8000-00000000f001';
const awayPlayer = '01900000-0000-7000-8000-00000000f002';

const store = (over: Partial<GamesReadStore> = {}): GamesReadStore => ({
  findGame: async (id) =>
    id === gameId
      ? {
          id,
          seasonId: 's',
          homeTeamId: home,
          awayTeamId: away,
          startsAt: '2026-12-06T18:00:00.000Z',
          status: 'final',
          captureMode: 'live',
          homeScore: 52,
          awayScore: 48,
          overtimePeriods: null,
          finalizedAt: '2026-12-06T19:30:00.000Z',
          binned: false,
          rules: null,
        }
      : undefined,
  seasonStatistics: async (id) => (id === 's' ? { statKeys: [], rules: null } : undefined),
  teams: async () => [
    {
      id: home,
      name: 'Home',
      slug: 'h',
      color: null,
      statsVisibility: 'everyone',
      rosterVisibility: 'shown',
    },
    {
      id: away,
      name: 'Away',
      slug: 'a',
      color: null,
      statsVisibility: 'staff',
      rosterVisibility: 'shown',
    },
  ],
  state: async () => ({
    version: 1,
    status: 'final',
    rules: { periods: 4 },
    clock: { remainingMs: 0, running: false, anchorAt: 0 },
    plays: [
      { type: 'period', period: 1 },
      { type: 'score', side: 'home', playerId: homePlayer, points: 2, period: 1, clockMs: 400000 },
      { type: 'score', side: 'away', playerId: awayPlayer, points: 3, period: 1, clockMs: 390000 },
      { type: 'foul', side: 'away', playerId: awayPlayer },
      { type: 'sub', side: 'away', inId: awayPlayer, outId: awayPlayer },
      { type: 'secret-new-kind', side: 'home' },
    ],
  }),
  lines: async () => [
    {
      teamId: home,
      personId: homePlayer,
      jerseyNumber: '4',
      played: true,
      secondsPlayed: 600,
      stats: { points: 2 },
    },
    {
      teamId: away,
      personId: awayPlayer,
      jerseyNumber: '31',
      played: true,
      secondsPlayed: 700,
      stats: { points: 41, fouls: 1 },
    },
  ],
  people: async (ids) =>
    ids.map((id) => ({
      id,
      firstName: id === homePlayer ? 'Hana' : 'Avery',
      lastName: 'Player',
      isMinor: false,
      visibility: 'none',
    })),
  correctedOn: async () => '2026-12-07',
  resultBeingCorrected: async () => undefined,
  ...over,
});

const viewing = (viewer: Viewer): GameViewing => ({
  leagueId,
  viewer,
  audience: 'adult',
  policy: defaultNamePolicy,
});

describe('readGamePage', () => {
  it("orders a box score's equal or missing numbers by the name shown, then by the player's key, never by the person's id (step 2.225)", async () => {
    const id = (n: number) => `01900000-0000-7000-8000-00000000f1${String(n).padStart(2, '0')}`;
    // Two share number 7; three have none: one named, two removed (no name shown).
    const roster: [string, string | null, string, string][] = [
      [id(1), '7', 'Zed', 'none'],
      [id(2), '7', 'Abe', 'none'],
      [id(3), null, 'Rem', 'removed'],
      [id(4), null, 'Rem', 'removed'],
      [id(5), null, 'Cy', 'none'],
    ];
    const lines = store({
      lines: async () =>
        roster.map(([personId, jerseyNumber]) => ({
          teamId: home,
          personId,
          jerseyNumber,
          played: true,
          secondsPlayed: 60,
          stats: { points: 1 },
        })),
      people: async (ids) =>
        ids.map((pid) => {
          const [, , firstName, visibility] = roster.find(([r]) => r === pid) ?? [];
          return {
            id: pid,
            firstName: firstName ?? 'X',
            lastName: 'Player',
            isMinor: false,
            visibility: visibility ?? 'none',
          };
        }),
    });
    // The keys order 4 before 3, against their ids' order.
    const keyOf = (_game: string, personId: string) => (personId === id(3) ? 'k-b' : 'k-a');
    const result = await readGamePage(lines, { gameId }, viewing(publicViewer(leagueId)), keyOf);
    if (!result.ok) throw new Error('expected a page');
    const box = result.value.boxScores.find((b) => b.side === 'home');
    expect(box?.players.map((p) => [p.jersey, p.name])).toEqual([
      ['7', 'Abe Player'],
      ['7', 'Zed Player'],
      [null, 'Cy Player'],
      [null, null],
      [null, null],
    ]);
    expect(box?.players.map((p) => p.personId)).toEqual([id(2), id(1), id(5), id(4), id(3)]);
  });

  it('says a basket taken back where it was taken back, and the score after it no longer counts it (T-432)', async () => {
    const plays = [
      { type: 'period', period: 1 },
      { id: 'b1', type: 'score', side: 'home', playerId: homePlayer, points: 2, period: 1 },
      { id: 'b2', type: 'score', side: 'home', playerId: homePlayer, points: 3, period: 1 },
      { type: 'unscore', side: 'home', playerId: homePlayer, points: 2, playId: 'b1', period: 1 },
    ];
    const live = store({ state: async () => ({ status: 'live', rules: { periods: 4 }, plays }) });
    const result = await readGamePage(live, { gameId }, viewing(publicViewer(leagueId)));
    if (!result.ok) throw new Error('expected a page');
    expect(result.value.plays.map((p) => [p.type, p.points, p.score.home])).toEqual([
      ['period', null, 0],
      ['score', 2, 2],
      ['score', 3, 5],
      ['unscore', 2, 3],
    ]);
    expect(result.value.plays.at(-1)?.player?.name).toBe('Hana Player');
  });

  it('says a basket moved to a teammate as a correction with its period, and a basket the grid added as one (step 2.250)', async () => {
    const plays = [
      { type: 'period', period: 1 },
      { id: 'b1', type: 'score', side: 'home', playerId: 'someone-else', points: 2, period: 1 },
      { type: 'period', period: 4 },
      {
        id: 'm1',
        type: 'move-score',
        side: 'home',
        playerId: homePlayer,
        fromId: 'someone-else',
        points: 2,
        playId: 'b1',
        period: 4,
      },
      {
        id: 'b2',
        type: 'score',
        side: 'home',
        playerId: homePlayer,
        points: 1,
        period: 4,
        source: 'correction',
      },
    ];
    const live = store({ state: async () => ({ status: 'live', rules: { periods: 4 }, plays }) });
    const result = await readGamePage(live, { gameId }, viewing(publicViewer(leagueId)));
    if (!result.ok) throw new Error('expected a page');
    const said = result.value.plays.map((p) => [
      p.type,
      p.points,
      p.score.home,
      p.correction ?? false,
    ]);
    expect(said).toEqual([
      ['period', null, 0, false],
      ['score', 2, 2, false],
      ['period', null, 2, false],
      ['move-score', 2, 2, true],
      ['score', 1, 3, true],
    ]);
    const moved = result.value.plays[3];
    expect(moved?.basketPeriod).toBe(1);
    expect(moved?.player?.name).toBe('Hana Player');
    expect(moved?.playerFrom?.name).toBe('Avery Player');
  });

  it("shows a visitor the staff-only team's totals, no player lines, and no names in the plays", async () => {
    const result = await readGamePage(store(), { gameId }, viewing(publicViewer(leagueId)));
    if (!result.ok) throw new Error('expected a page');
    const page = result.value;
    expect(page.scoreboard.home.score).toBe(52);
    const [homeBox, awayBox] = page.boxScores;
    expect(homeBox.players.map((p) => p.name)).toEqual(['Hana Player']);
    expect(awayBox.playerLinesShown).toBe(false);
    expect(awayBox.players).toEqual([]);
    // The Total's points are the game's score, 48 (S-26 as changed by step 2.196). What
    // the hidden players' points add to (41) is not handed to this visitor; the team's
    // coach gets it, below, where the lines show.
    expect(awayBox.totals).toEqual({ points: 48, fouls: 1 });
    expect(awayBox.playersPoints).toBeNull();
    expect(JSON.stringify(page)).not.toContain('41');
    expect(awayBox.teamTurnovers).toBe(0);
    const text = JSON.stringify(page);
    expect(text).not.toContain(awayPlayer);
    expect(text).not.toContain('Avery');
    expect(text).not.toContain('"31"');
    // Their points still count in the team's score and the plays stay, nameless.
    const away3 = page.plays.find((p) => p.side === 'away' && p.type === 'score');
    expect(away3).toMatchObject({ points: 3, player: null, score: { home: 2, away: 3 } });
    expect(page.plays.some((p) => p.type === 'sub')).toBe(false);
    expect(page.plays.some((p) => p.player?.name === 'Hana Player')).toBe(true);
    expect(page.game.correctedOn).toBe('2026-12-07');
    expect(page.game.recording).toBe('live');
    expect(page.scoreboard.clock).toEqual({ state: 'stopped', remainingMs: 0 });
  });

  it("shows the team's coach and an admin the player lines, and another team's coach does not get them", async () => {
    const withLines = async (viewer: Viewer) => {
      const r = await readGamePage(store(), { gameId }, viewing(viewer));
      return r.ok && r.value.boxScores[1].players.map((p) => p.name);
    };
    expect(await withLines({ leagueId, leagueAdmin: false, staffOfTeamIds: [away] })).toEqual([
      'Avery Player',
    ]);
    expect(await withLines({ leagueId, leagueAdmin: true, staffOfTeamIds: [] })).toEqual([
      'Avery Player',
    ]);
    expect(await withLines({ leagueId, leagueAdmin: false, staffOfTeamIds: [home] })).toEqual([]);
    // The team's coach sees the lines, so is told what they add to beside the score's 48.
    const coach = await readGamePage(
      store(),
      { gameId },
      viewing({ leagueId, leagueAdmin: false, staffOfTeamIds: [away] }),
    );
    expect(coach.ok && coach.value.boxScores[1]).toMatchObject({
      totals: { points: 48 },
      playersPoints: 41,
    });
  });

  it("sends no one but its staff and the league's admins a staff-only roster's names or numbers (S-259)", async () => {
    // Its numbers are public (S-22: everyone); its roster is not.
    const hidden = store({
      teams: async () => [
        {
          id: home,
          name: 'Home',
          slug: 'h',
          color: null,
          statsVisibility: 'everyone',
          rosterVisibility: 'shown',
        },
        {
          id: away,
          name: 'Away',
          slug: 'a',
          color: null,
          statsVisibility: 'everyone',
          rosterVisibility: 'staff',
        },
      ],
    });
    const pageFor = async (viewer: Viewer) => {
      const r = await readGamePage(hidden, { gameId }, viewing(viewer));
      if (!r.ok) throw new Error('expected a page');
      return r.value;
    };
    for (const viewer of [
      publicViewer(leagueId),
      { leagueId, leagueAdmin: false, staffOfTeamIds: [home] },
    ]) {
      const page = await pageFor(viewer);
      expect(page.boxScores[0].players.map((p) => p.name)).toEqual(['Hana Player']);
      expect(page.boxScores[1].playerLinesShown).toBe(false);
      expect(page.boxScores[1].players).toEqual([]);
      expect(page.boxScores[1].totals).toEqual({ points: 48, fouls: 1 });
      const text = JSON.stringify(page);
      expect(text).not.toContain(awayPlayer);
      expect(text).not.toContain('Avery');
      expect(text).not.toContain('"31"');
    }
    for (const viewer of [
      { leagueId, leagueAdmin: false, staffOfTeamIds: [away] },
      { leagueId, leagueAdmin: true, staffOfTeamIds: [] },
    ]) {
      expect((await pageFor(viewer)).boxScores[1].players.map((p) => p.name)).toEqual([
        'Avery Player',
      ]);
    }
  });

  it('sends a visitor neither side when both teams keep their roster to staff (S-259, fix 2)', async () => {
    const both = store({
      teams: async () =>
        [
          { id: home, name: 'Home', slug: 'h' },
          { id: away, name: 'Away', slug: 'a' },
        ].map((team) => ({
          ...team,
          color: null,
          statsVisibility: 'everyone',
          rosterVisibility: 'staff',
        })),
    });
    const pageFor = async (viewer: Viewer) => {
      const r = await readGamePage(both, { gameId }, viewing(viewer));
      if (!r.ok) throw new Error('expected a page');
      return r.value;
    };
    const visitor = await pageFor(publicViewer(leagueId));
    for (const box of visitor.boxScores) {
      expect(box.playerLinesShown).toBe(false);
      expect(box.rosterShared).toBe(false);
      expect(box.players).toEqual([]);
    }
    expect(visitor.boxScores.map((box) => box.totals.points)).toEqual([52, 48]);
    const text = JSON.stringify(visitor);
    for (const name of ['Hana', 'Avery', awayPlayer]) expect(text).not.toContain(name);
    expect(text).not.toContain('"31"');
    // Each team's own staff gets its own side only; the league's admins both.
    const homeStaff = await pageFor({ leagueId, leagueAdmin: false, staffOfTeamIds: [home] });
    expect(homeStaff.boxScores.map((box) => box.players.map((p) => p.name))).toEqual([
      ['Hana Player'],
      [],
    ]);
    expect(JSON.stringify(homeStaff)).not.toContain('Avery');
    const admin = await pageFor({ leagueId, leagueAdmin: true, staffOfTeamIds: [] });
    expect(admin.boxScores.map((box) => box.players.map((p) => p.name))).toEqual([
      ['Hana Player'],
      ['Avery Player'],
    ]);
  });

  it('marks a side whose team is in the bin, which has no page to lead to (step 2.164)', async () => {
    const binned = store({
      teams: async () => [
        {
          id: home,
          name: 'Home',
          slug: 'h',
          color: null,
          statsVisibility: 'everyone',
          rosterVisibility: 'shown',
        },
        {
          id: away,
          name: 'Away',
          slug: 'a',
          binned: true,
          color: null,
          statsVisibility: 'staff',
          rosterVisibility: 'shown',
        },
      ],
    });
    const result = await readGamePage(binned, { gameId }, viewing(publicViewer(leagueId)));
    if (!result.ok) throw new Error('expected a page');
    expect(result.value.scoreboard.away.removed).toBe(true);
    expect(result.value.scoreboard.home.removed).toBeUndefined();
  });

  it('keeps a person who asked to be removed nameless and finds no binned or missing game', async () => {
    const removed = store({
      people: async (ids) =>
        ids.map((id) => ({
          id,
          firstName: 'A',
          lastName: 'B',
          isMinor: false,
          visibility: 'removed',
        })),
    });
    const r = await readGamePage(removed, { gameId }, viewing(publicViewer(leagueId)));
    // S-398 (step 2.346): nameless, and no number either, anywhere in the page's JSON.
    expect(r.ok && r.value.boxScores[0].players[0]).toMatchObject({ name: null, jersey: null });
    if (JSON.stringify(r).includes('"jersey":"4"')) {
      throw new Error("a removed person's number is in the game page's JSON");
    }
    expect(await readGamePage(store(), { gameId: 'x' }, viewing(publicViewer(leagueId)))).toEqual({
      ok: false,
      error: { code: 'game-not-found' },
    });
  });

  it("counts case 18's turnover charged to the team in the team's Total: 2, not 1", async () => {
    const full = { ...defaultSeasonRules(), statistics: 'full' as const };
    const taps: basketball.Command[] = [
      { type: 'lineup', side: 'home', playerIds: [homePlayer] },
      { type: 'lineup', side: 'away', playerIds: [awayPlayer] },
      { type: 'start' },
      { type: 'score', side: 'home', playerId: homePlayer, points: 2 },
      { type: 'team-turnover', side: 'away' },
      { type: 'turnover', side: 'away', playerId: awayPlayer },
      { type: 'end' },
    ];
    const state = taps.reduce(
      (s, command, i) => basketball.apply(s, command, { id: `c${i}`, now: 1_000 * (i + 1) }),
      basketball.newGame(engineRulesOf(full)),
    );
    // The lines the server saves from that state: its players' only (live-game.ts, linesOf).
    const lines = Object.entries(basketball.derive(state).players).map(([personId, line]) => ({
      teamId: line.side === 'home' ? home : away,
      personId,
      jerseyNumber: null,
      played: line.appeared,
      secondsPlayed: Math.floor(line.ms / 1000),
      stats: { points: line.points, fouls: line.fouls, turnovers: line.turnovers },
    }));
    const played = store({
      findGame: async (id) =>
        id === gameId
          ? {
              id,
              seasonId: 's',
              homeTeamId: home,
              awayTeamId: away,
              startsAt: null,
              status: 'final',
              captureMode: 'live',
              homeScore: 2,
              awayScore: 0,
              overtimePeriods: 0,
              finalizedAt: '2026-12-06T19:30:00.000Z',
              binned: false,
              rules: full,
            }
          : undefined,
      seasonStatistics: async () => ({ statKeys: [], rules: full }),
      state: async () => state,
      lines: async () => lines,
    });
    const r = await readGamePage(played, { gameId }, viewing(publicViewer(leagueId)));
    if (!r.ok) throw new Error('expected a page');
    const awayBox = r.value.boxScores[1];
    // The engine counts 2; the player's line holds 1; the team's own is the other.
    expect(basketball.derive(state).teams.away.turnovers).toBe(2);
    expect(lines.reduce((sum, l) => sum + l.stats.turnovers, 0)).toBe(1);
    expect(awayBox.teamTurnovers).toBe(1);
    expect(awayBox.totals).toMatchObject({ turnovers: 2, points: 0 });
    expect(r.value.boxScores[0].totals).toMatchObject({ turnovers: 0, points: 2 });
    // A season keeping the full set keeps turnovers, so the page may show the column.
    expect(r.value.game.statKeys).toContain('turnovers');
    expect(r.value.plays.filter((p) => p.type === 'team-turnover')).toHaveLength(1);
  });

  it("shows case 40's typed score as the Total's points, and what the players' points add to", async () => {
    const boxScore = store({
      findGame: async (id) =>
        id === gameId
          ? {
              id,
              seasonId: 's',
              homeTeamId: home,
              awayTeamId: away,
              startsAt: null,
              status: 'final',
              captureMode: 'box',
              homeScore: 50,
              awayScore: 45,
              overtimePeriods: null,
              finalizedAt: '2026-12-06T19:30:00.000Z',
              binned: false,
              rules: null,
            }
          : undefined,
      state: async () => undefined,
      lines: async () =>
        [20, 16, 12].map((points, i) => ({
          teamId: home,
          personId: `01900000-0000-7000-8000-00000000f10${i}`,
          jerseyNumber: String(i + 1),
          played: true,
          secondsPlayed: null,
          stats: { points, fouls: 1 },
        })),
    });
    const r = await readGamePage(boxScore, { gameId }, viewing(publicViewer(leagueId)));
    if (!r.ok) throw new Error('expected a page');
    const homeBox = r.value.boxScores[0];
    expect(r.value.scoreboard.home.score).toBe(50);
    expect(homeBox.totals).toEqual({ points: 50, fouls: 3 });
    expect(homeBox.playersPoints).toBe(48);
    // The other team has no lines: no Total to explain, and none made up.
    expect(r.value.boxScores[1].totals).toEqual({});
    expect(r.value.boxScores[1].playersPoints).toBeNull();
  });

  it("gives the statistics the season keeps today, as the statistics page does, not the game's own fixed rules", async () => {
    const full = { ...defaultSeasonRules(), statistics: 'full' as const };
    const keysWith = async (seasonRules: unknown, statKeys: readonly string[]) => {
      const base = store();
      const s = store({
        // The game kept the full set when it was played (S-1); the season may differ now.
        findGame: async (id) => {
          const found = await base.findGame(id);
          return found === undefined ? undefined : { ...found, rules: full };
        },
        seasonStatistics: async () => ({ statKeys, rules: seasonRules }),
      });
      const r = await readGamePage(s, { gameId }, viewing(publicViewer(leagueId)));
      return r.ok ? r.value.game.statKeys : undefined;
    };
    // Minutes first where the season's set keeps them (step 2.197); none in points only.
    expect(await keysWith(defaultSeasonRules(), [])).toEqual([
      'minutes',
      'points',
      'fg3',
      'fg1',
      'fouls',
    ]);
    expect(await keysWith(full, [])).toContain('turnovers');
    // Points only is a season of box scores or final scores (a live game records fouls).
    const pointsOnly = {
      ...defaultSeasonRules(),
      recording: 'box-score' as const,
      statistics: 'points-only' as const,
    };
    expect(await keysWith(pointsOnly, [])).toEqual(['points']);
    expect(await keysWith({ ...pointsOnly, statistics: 'points-fouls' }, [])).toEqual([
      'points',
      'fouls',
    ]);
    expect(await keysWith(null, ['points', 'rebounds'])).toEqual(['points', 'rebounds']);
  });

  it("keeps a live game's Total at the score its plays add to", async () => {
    const live = store({
      findGame: async (id) => {
        const found = await store().findGame(id);
        return found === undefined
          ? undefined
          : { ...found, status: 'live', homeScore: null, awayScore: null };
      },
    });
    const r = await readGamePage(live, { gameId }, viewing(publicViewer(leagueId)));
    if (!r.ok) throw new Error('expected a page');
    expect(r.value.scoreboard.home.score).toBe(2);
    expect(r.value.boxScores[0].totals['points']).toBe(2);
    expect(r.value.boxScores[1].totals['points']).toBe(3);
  });

  it("gives the foul limit the game was judged by: its engine's, else its season's, none when off (T-128, step 2.197)", async () => {
    const limitWith = async (state: unknown, seasonRules: unknown) => {
      const s = store({
        state: async () => state,
        seasonStatistics: async () => ({ statKeys: [], rules: seasonRules }),
      });
      const r = await readGamePage(s, { gameId }, viewing(publicViewer(leagueId)));
      return r.ok ? r.value.game.playerFoulLimit : 'not read';
    };
    const six = {
      ...defaultSeasonRules(),
      fouls: { ...defaultSeasonRules().fouls, playerFoulLimit: 6 },
    };
    const off = { ...six, fouls: { ...six.fouls, playerFoulLimit: null } };
    // The engine's own rules win (S-1): the season may have changed since.
    expect(
      await limitWith({ status: 'final', rules: { periods: 2, playerFoulLimit: 4 } }, six),
    ).toBe(4);
    // The engine leaves the limit out when it is off (T-265).
    expect(await limitWith({ status: 'final', rules: { periods: 2 } }, six)).toBeNull();
    // A game with no engine state (a box score typed in): the season's.
    expect(await limitWith(undefined, six)).toBe(6);
    expect(await limitWith(undefined, off)).toBeNull();
    expect(await limitWith(undefined, null)).toBe(5);
  });

  it('shows a game with no live state and no lines as a score only', async () => {
    const bare = store({ state: async () => undefined, lines: async () => [] });
    const r = await readGamePage(bare, { gameId }, viewing(publicViewer(leagueId)));
    expect(r.ok && r.value.plays).toEqual([]);
    expect(r.ok && r.value.scoreboard.period).toBeNull();
  });

  it('gives a final game’s overtime periods as its result keeps them, and none for any other (step 2.200)', async () => {
    const withGame = (status: string, overtimePeriods: number | null) => {
      const base = store();
      return store({
        findGame: async (id) => {
          const found = await base.findGame(id);
          return found === undefined ? undefined : { ...found, status, overtimePeriods };
        },
      });
    };
    const read = async (status: string, count: number | null) => {
      const r = await readGamePage(
        withGame(status, count),
        { gameId },
        viewing(publicViewer(leagueId)),
      );
      return r.ok ? r.value.game.overtimePeriods : 'not found';
    };
    // Case 44: won in the first overtime.
    expect(await read('final', 1)).toBe(1);
    expect(await read('final', 2)).toBe(2);
    expect(await read('final', 0)).toBe(0);
    // Not known: a score typed in, a box score, a game final before the count was kept.
    expect(await read('final', null)).toBeNull();
    // Only a final game says it, whatever a store hands over.
    expect(await read('live', 1)).toBeNull();
    expect(await read('forfeit', 1)).toBeNull();
  });
});
