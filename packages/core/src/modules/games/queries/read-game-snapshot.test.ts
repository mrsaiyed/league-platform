import {
  defaultSeasonRules,
  GameSnapshot,
  LiveMessage,
  seasonRulesPreset,
} from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import {
  defaultNamePolicy,
  findPrivateFields,
  privateValuesOf,
  publicViewer,
  type Viewer,
} from '../../people/index.ts';
import type { GameSnapshotStore } from '../read-ports.ts';
import type { GameViewing } from './read-game-page.ts';
import {
  foulRulesOf,
  liveMessageOf,
  readGameSnapshot,
  type PlayerKeyOf,
} from './read-game-snapshot.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const gameId = '01900000-0000-7000-8000-0000000b0001';
const home = '01900000-0000-7000-8000-0000000a0001';
const away = '01900000-0000-7000-8000-0000000a0002';
const player = (n: number) => `01900000-0000-7000-8000-00000000f${n.toString().padStart(3, '0')}`;
const homeIds = [1, 2, 3, 4, 5].map(player);
const awayIds = [11, 12, 13, 14, 15].map(player);
const bench = player(6);
const now = 1_800_000_000_000;

/**
 * A stand-in for the server's keyed hash (T-462): a new UUID-shaped key for every game and
 * player, the same when asked again, and nothing of either id in it.
 */
function madeUpKeys(): PlayerKeyOf {
  const keys = new Map<string, string>();
  return (game, playerId) => {
    const asked = `${game}|${playerId}`;
    const made =
      keys.get(asked) ??
      `aaaaaaaa-bbbb-8ccc-8ddd-${(keys.size + 1).toString(16).padStart(12, '0')}`;
    keys.set(asked, made);
    return made;
  };
}
const keyOf = madeUpKeys();

/** A game tracked on the engine: line-ups, tip-off, a home basket and an away foul. */
function playedState(): basketball.GameState {
  let state = basketball.newGame(basketball.QUARTERS, 0);
  let n = 0;
  const tap = (command: basketball.Command, at: number) => {
    n += 1;
    state = basketball.apply(state, command, { id: `c${n}`, now: at });
  };
  tap({ type: 'lineup', side: 'home', playerIds: homeIds }, 1000);
  tap({ type: 'lineup', side: 'away', playerIds: awayIds }, 1000);
  tap({ type: 'start' }, 2000);
  tap({ type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 3 }, 5000);
  tap({ type: 'foul', side: 'away', playerId: awayIds[0] ?? '' }, 6000);
  return state;
}

const person = (id: string) => ({
  id,
  firstName: homeIds.includes(id) || id === bench ? 'Hana' : 'Avery',
  // The home team's other players share no name with the away team's: the live message
  // now carries the shown team's players, so a shared made-up name would read as leaked.
  lastName:
    id === homeIds[0] ? 'Shooter' : homeIds.includes(id) || id === bench ? 'Passer' : 'Fouler',
  isMinor: false,
  visibility: 'none',
});

function store(
  over: {
    status?: string;
    awayVisibility?: string;
    awayRoster?: string;
    state?: unknown;
    rules?: unknown;
    overtimePeriods?: number | null;
    season?: { statKeys: readonly string[]; rules: unknown };
  } = {},
): GameSnapshotStore {
  const state = 'state' in over ? over.state : playedState();
  return {
    findGame: async (id) =>
      id === gameId
        ? {
            id,
            seasonId: 's',
            homeTeamId: home,
            awayTeamId: away,
            startsAt: null,
            status: over.status ?? 'live',
            captureMode: 'live',
            homeScore: 3,
            awayScore: 0,
            overtimePeriods: over.overtimePeriods ?? null,
            finalizedAt: null,
            binned: false,
            rules: over.rules ?? null,
          }
        : undefined,
    // A snapshot asks only while the game is live: only then does it give whole lines
    // (T-754); a game not live shows points and fouls alone, as before.
    seasonStatistics: async () => {
      if ((over.status ?? 'live') !== 'live') {
        throw new Error('A snapshot of a game not live read the season’s statistics.');
      }
      return over.season ?? { statKeys: [], rules: null };
    },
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
        statsVisibility: over.awayVisibility ?? 'staff',
        rosterVisibility: over.awayRoster ?? 'shown',
      },
    ],
    state: async () => state,
    savedState: async () => (state === undefined ? undefined : { seq: 5, state }),
    lines: async () => [
      ...homeIds.map((personId, i) => ({
        teamId: home,
        personId,
        jerseyNumber: String(i + 4),
        played: true,
        secondsPlayed: 3,
        stats: {},
      })),
      ...awayIds.map((personId, i) => ({
        teamId: away,
        personId,
        jerseyNumber: String(i + 20),
        played: true,
        secondsPlayed: 3,
        stats: {},
      })),
    ],
    people: async (ids) => ids.map(person),
    correctedOn: async () => undefined,
    resultBeingCorrected: async () => undefined,
  };
}

const viewing = (viewer: Viewer): GameViewing => ({
  leagueId,
  viewer,
  audience: 'adult',
  policy: defaultNamePolicy,
});
const visitor = viewing(publicViewer(leagueId));

async function snapshot(s: GameSnapshotStore, v: GameViewing = visitor) {
  const result = await readGameSnapshot(s, { gameId }, v, now, keyOf);
  if (!result.ok) throw new Error('expected a snapshot');
  return result.value;
}

describe('readGameSnapshot', () => {
  // S-398 (step 2.346, fix round 1): a child a guardian had taken off public pages has no
  // number in the snapshot's JSON, in their line or in the latest play that names them.
  it('sends no jersey number for a removed child, in a line or a play', async () => {
    const scored = basketball.apply(
      playedState(),
      { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 },
      { id: 'c9', now: 7000 },
    );
    const open = store({ awayVisibility: 'everyone', state: scored });
    const removedChild: GameSnapshotStore = {
      ...open,
      people: async (ids) =>
        ids.map((id) =>
          id === homeIds[0] ? { ...person(id), isMinor: true, visibility: 'removed' } : person(id),
        ),
    };
    const shown = await snapshot(open);
    // The control: the same game with the child shown sends their number "4".
    expect(JSON.stringify(shown)).toContain('"jersey":"4"');
    const shot = await snapshot(removedChild);
    const text = JSON.stringify(shot);
    if (text.includes('"jersey":"4"')) throw new Error("a removed child's number is in the JSON");
    expect(shot.latestPlay).toMatchObject({ playerName: null, jersey: null });
    expect(shot.players.find((p) => p.name === null)?.jersey).toBeNull();
    // Everyone else keeps their number.
    expect(text).toContain('"jersey":"5"');
  });

  it('gives the game as it stands, in the contract shape', async () => {
    const shot = await snapshot(store({ awayVisibility: 'everyone' }));
    expect(GameSnapshot.parse(shot)).toEqual(shot);
    expect(shot).toMatchObject({
      gameId,
      sequence: 5,
      sentAt: now,
      status: 'live',
      score: { home: 3, away: 0 },
      period: 1,
      teamFouls: { home: 0, away: 1 },
      periods: 4,
      latestPlay: { type: 'foul', side: 'away', playerName: 'Avery Fouler', jersey: '20' },
    });
    expect(shot.clock).toMatchObject({ state: 'stopped' });
    expect(shot.players).toHaveLength(10);
    expect(shot.players[0]).toMatchObject({
      playerId: keyOf(gameId, homeIds[0] ?? ''),
      name: 'Hana Shooter',
      jersey: '4',
      points: 3,
      onCourt: true,
    });
  });

  it('gives a visitor no player of a staff-only team, and names nobody in the latest play', async () => {
    const shot = await snapshot(store());
    expect(shot.teams.away).toEqual({ name: 'Away', statsVisible: false });
    expect(shot.players.every((p) => p.side === 'home')).toBe(true);
    // The foul is the away team's: who committed it does not travel.
    expect(shot.latestPlay).toEqual({ type: 'foul', side: 'away', playerName: null, jersey: null });
    const text = JSON.stringify(shot);
    for (const id of awayIds) expect(text).not.toContain(id);
    expect(text).not.toContain('Avery');
    const privateValues = awayIds.flatMap((id) => {
      const p = person(id);
      // Shown nowhere: every form of the name is private here.
      return privateValuesOf(
        { firstName: p.firstName, lastName: p.lastName, nameRequest: 'removed' },
        { shown: false, why: 'restricted' },
      );
    });
    expect(findPrivateFields(liveMessageOf(shot), { privateValues })).toEqual([]);
  });

  it('names nobody in the latest play while either team is hidden, even the open team’s scorer', async () => {
    const state = playedState();
    const scored = basketball.apply(
      state,
      { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 },
      { id: 'c9', now: 7000 },
    );
    const shot = await snapshot(store({ state: scored }));
    expect(shot.latestPlay).toEqual({
      type: 'score',
      side: 'home',
      playerName: null,
      jersey: null,
      points: 2,
    });
    // The open team's own lines are still there.
    expect(shot.players.find((p) => p.playerId === keyOf(gameId, homeIds[0] ?? ''))?.points).toBe(
      5,
    );
  });

  it('gives a basket taken back as the latest play as a take-back, with its points (T-432)', async () => {
    const basket = { side: 'home', playerId: homeIds[0] ?? '', points: 2 } as const;
    const scored = basketball.apply(
      playedState(),
      { type: 'score', ...basket },
      { id: 'c9', now: 7000 },
    );
    const takenBack = basketball.apply(
      scored,
      { type: 'unscore', ...basket, playId: 'c9' },
      { id: 'c10', now: 8000 },
    );
    const hidden = await snapshot(store({ state: takenBack }));
    expect(hidden.latestPlay).toEqual({
      type: 'unscore',
      side: 'home',
      playerName: null,
      jersey: null,
      points: 2,
    });
    expect(hidden.players.find((p) => p.playerId === keyOf(gameId, homeIds[0] ?? ''))?.points).toBe(
      3,
    );
    const open = await snapshot(store({ state: takenBack, awayVisibility: 'everyone' }));
    expect(open.latestPlay?.type).toBe('unscore');
    expect(open.latestPlay?.playerName).toEqual(expect.any(String));
  });

  it('gives a visitor no name or number of a staff-only roster whose numbers are public (S-259)', async () => {
    const hidden = () => store({ awayVisibility: 'everyone', awayRoster: 'staff' });
    const shot = await snapshot(hidden());
    expect(shot.teams.away).toEqual({ name: 'Away', statsVisible: false });
    expect(shot.players.every((p) => p.side === 'home')).toBe(true);
    expect(shot.latestPlay).toEqual({ type: 'foul', side: 'away', playerName: null, jersey: null });
    const text = JSON.stringify(shot);
    expect(text).not.toContain('Avery');
    for (const id of awayIds) expect(text).not.toContain(id);
    // Its coach and the league's admin still get its players.
    for (const viewer of [
      { leagueId, leagueAdmin: true, staffOfTeamIds: [] },
      { leagueId, leagueAdmin: false, staffOfTeamIds: [away] },
    ]) {
      const seen = await snapshot(hidden(), viewing(viewer));
      expect(seen.players.filter((p) => p.side === 'away')).toHaveLength(5);
    }
  });

  it("shows the staff-only team's players to the league's admin", async () => {
    const admin = viewing({ leagueId, leagueAdmin: true, staffOfTeamIds: [] });
    const shot = await snapshot(store(), admin);
    expect(shot.teams.away.statsVisible).toBe(true);
    expect(shot.players.filter((p) => p.side === 'away')).toHaveLength(5);
    expect(shot.latestPlay?.playerName).toBe('Avery Fouler');
  });

  it("shows another league's viewer only the totals", async () => {
    const other = viewing({
      leagueId: '01900000-0000-7000-8000-000000000002',
      leagueAdmin: true,
      staffOfTeamIds: [],
    });
    const shot = await snapshot(store({ awayVisibility: 'everyone' }), other);
    expect(shot.players).toEqual([]);
    expect(shot.latestPlay?.playerName).toBeNull();
  });

  it('stands on the game row when there is no saved state', async () => {
    const shot = await snapshot(store({ state: undefined, status: 'final' }));
    expect(GameSnapshot.parse(shot)).toEqual(shot);
    expect(shot).toMatchObject({
      sequence: 0,
      status: 'final',
      score: { home: 3, away: 0 },
      period: 1,
      clock: { state: 'stopped', remainingMs: 0 },
      latestPlay: null,
      players: [],
    });
  });

  it("takes halves or quarters from the game's rules until the tracker has saved a state", async () => {
    const halves = seasonRulesPreset('rec-league');
    const quarters = seasonRulesPreset('high-school');
    expect((await snapshot(store({ state: undefined, rules: halves }))).periods).toBe(2);
    expect((await snapshot(store({ state: undefined, rules: quarters }))).periods).toBe(4);
    // No rules stored: the season follows the starting set, which is halves.
    expect((await snapshot(store({ state: undefined }))).periods).toBe(2);
    // Once the tracker has the game, its saved state says (here quarters, over halves rules).
    expect((await snapshot(store({ rules: halves }))).periods).toBe(4);
  });

  it('gives a final game the last period played as its result counts it (step 2.200)', async () => {
    // The saved state is of quarters and stands in the first quarter: a game reopened and
    // put right in an earlier period, or one whose screen stood on an empty overtime.
    expect((await snapshot(store({ status: 'final', overtimePeriods: 1 }))).period).toBe(5);
    expect((await snapshot(store({ status: 'final', overtimePeriods: 0 }))).period).toBe(4);
    expect((await snapshot(store({ status: 'final', overtimePeriods: 2 }))).period).toBe(6);
    // No count kept (typed in, or final before it was kept), or not final: as before.
    expect((await snapshot(store({ status: 'final', overtimePeriods: null }))).period).toBe(1);
    expect((await snapshot(store({ status: 'live' }))).period).toBe(1);
  });

  it('reads a state the engine cannot as no state', async () => {
    const shot = await snapshot(store({ state: { version: 1, status: 'final', plays: [] } }));
    expect(shot.players).toEqual([]);
    expect(shot.latestPlay).toBeNull();
  });

  it('answers game-not-found for a game that is not in this league', async () => {
    const result = await readGameSnapshot(
      store(),
      { gameId: '01900000-0000-7000-8000-0000000b0009' },
      visitor,
      now,
      keyOf,
    );
    expect(result).toEqual({ ok: false, error: { code: 'game-not-found' } });
  });

  it('keys each player by the key it is handed for this game, never by an id (T-462)', async () => {
    const asked: string[] = [];
    const recording: PlayerKeyOf = (game, playerId) => {
      asked.push(`${game} ${playerId}`);
      return keyOf(game, playerId);
    };
    const result = await readGameSnapshot(
      store({ awayVisibility: 'everyone' }),
      { gameId },
      visitor,
      now,
      recording,
    );
    if (!result.ok) throw new Error('expected a snapshot');
    const shot = result.value;
    expect(shot.players).toHaveLength(10);
    // Each key is the one made for this game and that player, once each.
    expect(asked.sort()).toEqual([...homeIds, ...awayIds].map((id) => `${gameId} ${id}`).sort());
    expect(new Set(shot.players.map((p) => p.playerId)).size).toBe(10);
    // The same game read twice gives the same keys.
    expect((await snapshot(store({ awayVisibility: 'everyone' }))).players).toEqual(shot.players);
    // No person's or team's id appears anywhere in the answer, nor in the live message.
    const served = JSON.stringify(shot);
    for (const id of [...homeIds, ...awayIds, bench, home, away]) {
      expect(served).not.toContain(id);
      expect(served).not.toContain(id.toUpperCase());
    }
    expect(JSON.stringify(liveMessageOf(shot))).not.toContain(homeIds[0]);
  });

  it('cuts the live message from the snapshot, in the contract shape', async () => {
    const shot = await snapshot(store());
    const message = liveMessageOf(shot);
    expect(LiveMessage.parse(message)).toEqual(message);
    // While live it carries what the snapshot lists, no more (T-753, T-754).
    expect(message.players).toEqual(shot.players);
    expect(message.recentPlays).toEqual(shot.recentPlays);
    expect(message.teamStatus).toEqual(shot.teamStatus);
  });

  it('cuts a final game’s live message without players, plays or team status', async () => {
    const message = liveMessageOf(await snapshot(store({ status: 'final' })));
    expect(LiveMessage.parse(message)).toEqual(message);
    for (const key of ['players', 'recentPlays', 'teamStatus']) {
      expect(Object.keys(message)).not.toContain(key);
    }
  });
});

describe('the recent plays, the teams and whole lines while live (step 2.104)', () => {
  /** The played game, then a home timeout, a sub and a taken-back basket (Undo). */
  function busierState(): basketball.GameState {
    let state = playedState();
    let n = 100;
    const tap = (command: basketball.Command, at: number) => {
      n += 1;
      state = basketball.apply(state, command, { id: `c${n}`, now: at });
    };
    tap({ type: 'timeout', side: 'home', seconds: 60 }, 7000);
    tap({ type: 'sub', side: 'home', inId: bench, outId: homeIds[4] ?? '' }, 8000);
    tap({ type: 'score', side: 'away', playerId: awayIds[1] ?? '', points: 2 }, 9000);
    tap({ type: 'undo' }, 9500);
    return state;
  }
  const both = { awayVisibility: 'everyone' };

  it('lists the plays oldest first with their IDs, period and clock, a play undone gone', async () => {
    const shot = await snapshot(store({ ...both, state: busierState() }));
    expect(GameSnapshot.parse(shot)).toEqual(shot);
    expect(shot.recentPlays?.map((p) => [p.type, p.playId])).toEqual([
      ['score', 'c4'],
      ['foul', 'c5'],
      ['timeout', 'c101'],
      ['sub', 'c102'],
    ]);
    expect(shot.recentPlays?.[0]).toEqual({
      type: 'score',
      side: 'home',
      playerName: 'Hana Shooter',
      jersey: '4',
      points: 3,
      playId: 'c4',
      period: 1,
      clockMs: expect.any(Number) as number,
    });
    // The latest play is the last of them, word for word.
    const { playId, period, clockMs, ...facts } = shot.recentPlays?.at(-1) ?? {
      playId: '',
      period: 0,
      clockMs: 0,
    };
    expect([playId, period, clockMs >= 0]).toEqual(['c102', 1, true]);
    expect(shot.latestPlay).toEqual(facts);
  });

  it('gives each take-back its own kind of play (T-763)', async () => {
    let state = busierState();
    const back: basketball.Command[] = [
      { type: 'untimeout', side: 'home' },
      { type: 'unfoul', side: 'away', playerId: awayIds[0] ?? '' },
      { type: 'team-turnover', side: 'away' },
      { type: 'team-unturnover', side: 'away' },
    ];
    back.forEach((command, i) => {
      state = basketball.apply(state, command, { id: `b${i}`, now: 9600 + i });
    });
    const shot = await snapshot(store({ ...both, state }));
    expect(GameSnapshot.parse(shot)).toEqual(shot);
    expect(shot.recentPlays?.slice(-4).map((p) => [p.type, p.side, p.playerName])).toEqual([
      ['untimeout', 'home', null],
      ['unfoul', 'away', null],
      ['turnover', 'away', null],
      ['unturnover', 'away', null],
    ]);
    expect(shot.latestPlay?.type).toBe('unturnover');
  });

  it('keeps only the latest plays, at most the contract’s number', async () => {
    let state = playedState();
    for (let i = 0; i < 40; i += 1) {
      state = basketball.apply(
        state,
        { type: 'score', side: 'home', playerId: homeIds[1] ?? '', points: 1 },
        { id: `f${i}`, now: 10_000 + i },
      );
    }
    const shot = await snapshot(store({ ...both, state }));
    expect(shot.recentPlays).toHaveLength(30);
    expect(shot.recentPlays?.at(-1)?.playId).toBe('f39');
    expect(shot.recentPlays?.[0]?.playId).toBe('f10');
  });

  it('gives each team’s bonus and timeouts left', async () => {
    const shot = await snapshot(store({ ...both, state: busierState() }));
    const engine = basketball.derive(busierState());
    expect(shot.teamStatus).toEqual({
      home: { bonus: engine.teams.home.bonus, timeoutsLeft: engine.teams.home.timeoutsLeft },
      away: { bonus: engine.teams.away.bonus, timeoutsLeft: engine.teams.away.timeoutsLeft },
    });
    // The home team took one.
    expect(shot.teamStatus?.home.timeoutsLeft.full).toBe(
      (shot.teamStatus?.away.timeoutsLeft.full ?? 0) - 1,
    );
  });

  it('gives a player’s whole line, each part as the season keeps it', async () => {
    const standard = await snapshot(store({ ...both }));
    const shooter = standard.players.find((p) => p.name === 'Hana Shooter');
    expect(shooter).toMatchObject({ points: 3, fg3: 1, fg2: 0, fg1: 0, turnovers: null });
    expect(typeof shooter?.seconds).toBe('number');
    const pointsFouls = await snapshot(
      store({ ...both, season: { statKeys: ['points', 'fouls'], rules: null } }),
    );
    const named = { ...defaultSeasonRules(), statistics: 'points-fouls' };
    const fewer = await snapshot(store({ ...both, season: { statKeys: [], rules: named } }));
    for (const shot of [pointsFouls, fewer]) {
      expect(shot.players.find((p) => p.name === 'Hana Shooter')).toMatchObject({
        points: 3,
        fouls: 0,
        fg3: null,
        fg2: null,
        fg1: null,
        turnovers: null,
      });
    }
    expect(fewer.players[0]?.seconds).toBeNull();
    const full = await snapshot(
      store({ ...both, season: { statKeys: ['points', 'fg3', 'fg1', 'turnovers'], rules: null } }),
    );
    expect(full.players[0]).toMatchObject({ turnovers: 0, fg3: 1 });
  });

  it('gives a final game neither plays nor team status nor the rest of the lines', async () => {
    const shot = await snapshot(store({ ...both, status: 'final' }));
    expect(shot.recentPlays).toBeUndefined();
    expect(shot.teamStatus).toBeUndefined();
    expect(Object.keys(shot.players[0] ?? {})).not.toContain('fg3');
  });

  it('keys each line by the game’s player key, never an id', async () => {
    const shot = await snapshot(store({ ...both, state: busierState() }));
    const text = JSON.stringify(liveMessageOf(shot));
    for (const id of [...homeIds, ...awayIds, bench]) expect(text).not.toContain(id);
    expect(shot.players.map((p) => p.playerId)).toContain(keyOf(gameId, bench));
  });

  it('names nobody in any recent play, and lists no player, of a staff-only team for a visitor', async () => {
    const shot = await snapshot(store({ state: busierState() }));
    const message = liveMessageOf(shot);
    expect(message.players?.every((p) => p.side === 'home')).toBe(true);
    // One channel carries every play to everyone: none names anyone while a team is hidden.
    expect(message.recentPlays?.length).toBeGreaterThan(0);
    for (const play of message.recentPlays ?? []) {
      expect([play.playerName, play.jersey]).toEqual([null, null]);
    }
    const text = JSON.stringify(message);
    for (const id of awayIds) expect(text).not.toContain(id);
    expect(text).not.toContain('Avery');
    expect(text).not.toContain('Fouler');
  });

  it('leaves a staff-only team’s substitutions out of the recent plays for a visitor', async () => {
    let state = busierState();
    state = basketball.apply(
      state,
      { type: 'sub', side: 'away', inId: player(16), outId: awayIds[1] ?? '' },
      { id: 'c900', now: 9800 },
    );
    const hidden = await snapshot(store({ state }));
    expect(hidden.recentPlays?.map((p) => p.playId)).not.toContain('c900');
    expect(hidden.recentPlays?.map((p) => p.playId)).toContain('c102'); // the open team's
    const open = await snapshot(store({ ...both, state }));
    expect(open.recentPlays?.at(-1)).toMatchObject({ type: 'sub', side: 'away', playId: 'c900' });
  });

  it('shows another league’s game to nobody: its plays never reach this league’s read', async () => {
    // Each league's store holds only its own games (the database scopes every read).
    const theirs = 'c0ffee00-0000-7000-8000-0000000b0009';
    let other = playedState();
    other = basketball.apply(
      other,
      { type: 'score', side: 'away', playerId: awayIds[2] ?? '', points: 2 },
      { id: 'their-play', now: 12_000 },
    );
    const scoped = store({ ...both });
    // Asked by the other game's id, the state would be theirs: the read never asks.
    const ours: GameSnapshotStore = {
      ...scoped,
      savedState: async (id) => (id === theirs ? { seq: 9, state: other } : scoped.savedState(id)),
    };
    const result = await readGameSnapshot(ours, { gameId: theirs }, visitor, now, keyOf);
    expect(result).toEqual({ ok: false, error: { code: 'game-not-found' } });
    const shot = await snapshot(ours);
    expect(JSON.stringify(shot)).not.toContain('their-play');
    expect(JSON.stringify(shot)).not.toContain(theirs);
  });
});

describe('the snapshot says how team fouls count, checked first (step 2.123, T-421)', () => {
  const withRules = (rules: Record<string, unknown>): basketball.GameState => {
    const state = playedState();
    // A stored state is data: it may hold a value no engine of today writes.
    return { ...state, rules: { ...state.rules, ...rules } as basketball.GameState['rules'] };
  };

  it('carries the way of counting and the bonus fouls the game started with', async () => {
    const shot = await snapshot(store({ state: withRules({ teamFoulsReset: 'half' }) }));
    expect(GameSnapshot.parse(shot)).toEqual(shot);
    expect(shot.foulRules).toEqual({ counted: 'half', bonusFouls: 5, doubleBonusFouls: null });
    expect(foulRulesOf(playedState())).toEqual({
      foulRules: { counted: 'period', bonusFouls: 5, doubleBonusFouls: null },
    });
  });

  it('leaves the field out for a stored value the contract does not take, and the snapshot still reads', async () => {
    for (const bad of [
      { teamFoulsReset: 'quarter' },
      { bonusFouls: 0 },
      { doubleBonusFouls: 2.5 },
    ]) {
      const shot = await snapshot(store({ state: withRules(bad) }));
      expect(GameSnapshot.safeParse(shot).success).toBe(true);
      expect(Object.hasOwn(shot, 'foulRules')).toBe(false);
      expect(shot.teamFouls).toEqual({ home: 0, away: 1 });
    }
  });
});
