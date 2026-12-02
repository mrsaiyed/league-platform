// The tracker's commands on the server (step 2.29): T6 §11's protocol tests (the same
// command twice, commands after a takeover, a long offline queue replayed, a refused
// command), the game's rules (S-1), the protocol versions (T-127), and forty games at
// once (T-112). The same command against the real database is in packages/database.
import {
  buildVersionRefusal,
  maxCommandsPerBatch,
  seasonRulesPreset,
  type CommandBatch,
  type TrackerCommand,
} from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import { engineRulesOf } from '../engine-rules.ts';
import { tieProblem } from '../live-game.ts';
import {
  awayTeamId,
  editorGrant,
  editorId,
  game,
  gameUuid,
  homeTeamId,
  leagueId,
  rules,
  scorekeeperGrant,
  scorekeeperId,
  seasonId,
} from '../memory-games.test-helper.ts';
import { sessionUuid, startOfTest } from '../memory-scoring.test-helper.ts';
import { leaseMs } from '../scoring-session.ts';
import {
  lockingTracker,
  memoryTracker,
  type MemoryTracker,
} from '../memory-tracker.test-helper.ts';
import type { GamePlayer, ScoringSession } from '../ports.ts';
import { applyTrackerCommands, batchReaders } from './apply-tracker-commands.ts';
import { takeOverScoring } from './take-over-scoring.ts';

const gameId = gameUuid(1);
const sessionId = sessionUuid(1);
const homeIds = [1, 2, 3, 4, 5, 6].map(
  (n) => `01900000-0000-7000-8000-00000001${String(n).padStart(4, '0')}`,
);
const awayIds = [1, 2, 3, 4, 5, 6].map(
  (n) => `01900000-0000-7000-8000-00000002${String(n).padStart(4, '0')}`,
);
/** Someone on neither team. */
const strangerId = '01900000-0000-7000-8000-000000030001';
const commandUuid = (n: number) => `01900000-0000-7000-8000-0000c0${String(n).padStart(6, '0')}`;

const roster: GamePlayer[] = [
  ...homeIds.map((personId, i) => ({
    personId,
    teamId: homeTeamId,
    jerseyNumber: String(i + 10),
    onGameDay: true,
  })),
  ...awayIds.map((personId, i) => ({
    personId,
    teamId: awayTeamId,
    jerseyNumber: String(i + 20),
    onGameDay: true,
  })),
];

const holdingSession = (fields: Partial<ScoringSession> = {}): ScoringSession => ({
  id: sessionId,
  gameId,
  accountId: scorekeeperId,
  deviceId: 'tablet',
  since: startOfTest,
  heldUntil: startOfTest + leaseMs,
  ...fields,
});

/** A league with one game to score, held by the scorekeeper's tablet. */
function setUp(state: Partial<MemoryTracker> = {}) {
  return memoryTracker({
    seasons: [{ id: seasonId, programId: 'p1', rules: seasonRulesPreset('high-school') }],
    games: [game(1, { captureMode: 'live' })],
    grants: [scorekeeperGrant, editorGrant],
    sessions: [holdingSession()],
    players: roster,
    ...state,
  });
}

type Input = TrackerCommand['input'];

/** Numbered commands, tapped a second apart from `from`. */
function taps(inputs: readonly Input[], first = 1, from = startOfTest): TrackerCommand[] {
  return inputs.map((input, i) => ({
    commandId: commandUuid(first + i),
    at: from + i * 1000,
    input,
  }));
}

const batchOf = (commands: TrackerCommand[], fields: Partial<CommandBatch> = {}) => ({
  gameId,
  protocolVersion: 1,
  sessionId,
  commands,
  ...fields,
});

const tipOff: Input[] = [
  { type: 'lineup', side: 'home', playerIds: homeIds.slice(0, 5) },
  { type: 'lineup', side: 'away', playerIds: awayIds.slice(0, 5) },
  { type: 'start' },
];

/** The high-school preset keeps the standard set, without turnovers; this one keeps them. */
const keepsTurnovers = { ...seasonRulesPreset('high-school'), statistics: 'full' as const };

const statuses = (result: Awaited<ReturnType<typeof applyTrackerCommands>>) =>
  result.ok ? result.value.results.map((r) => r.status) : result.error.code;

describe('applying the tracker’s commands (T-111, T6 §1)', () => {
  it('applies a batch in order and saves the events, the state, the score and the lines together', async () => {
    const t = setUp();
    t.clock.advance(60);
    const commands = taps(
      [...tipOff, { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 3 }],
      1,
      startOfTest + 50_000,
    );
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(commands), t.deps);
    expect(result).toEqual({
      ok: true,
      value: {
        protocolVersion: 1,
        sequence: 4,
        results: commands.map((c) => ({ commandId: c.commandId, status: 'accepted' })),
      },
    });
    const s = t.db.state;
    expect(s.events.map((e) => [e.seq, e.type, e.commandId])).toEqual(
      commands.map((c, i) => [i + 1, c.input.type, c.commandId]),
    );
    expect(s.events[0]).toEqual({
      gameId,
      seq: 1,
      commandId: commandUuid(1),
      type: 'lineup',
      payload: { side: 'home', playerIds: homeIds.slice(0, 5) },
      tappedAt: startOfTest + 50_000,
      accountId: scorekeeperId,
    });
    expect(s.states).toEqual([
      { gameId, seq: 4, state: expect.objectContaining({ status: 'live' }) },
    ]);
    expect(s.games[0]).toMatchObject({ status: 'live', homeScore: 3, awayScore: 0, version: 2 });
    // Every player on the floor has a line; the shooter's has the basket.
    expect(s.liveLines).toHaveLength(10);
    expect(s.liveLines.find((l) => l.personId === homeIds[0])).toEqual({
      gameId,
      teamId: homeTeamId,
      personId: homeIds[0],
      jerseyNumber: '10',
      played: true,
      secondsPlayed: 1,
      stats: { points: 3, fg1: 0, fg2: 0, fg3: 1, fouls: 0, turnovers: 0 },
    });
  });

  it('the same command sent twice is answered duplicate and counts once', async () => {
    const t = setUp();
    const basket = taps([
      ...tipOff,
      { type: 'score', side: 'away', playerId: awayIds[1] ?? '', points: 2 },
    ]);
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(basket), t.deps);
    const before = structuredClone(t.db.state);
    // The answer was lost; the tablet sends it all again, with one new tap.
    const again = [
      ...basket,
      ...taps([{ type: 'score', side: 'away', playerId: awayIds[1] ?? '', points: 2 }], 10),
    ];
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(again), t.deps);
    expect(statuses(result)).toEqual([
      'duplicate',
      'duplicate',
      'duplicate',
      'duplicate',
      'accepted',
    ]);
    expect(result).toMatchObject({ value: { sequence: 5 } });
    expect(t.db.state.games[0]).toMatchObject({ awayScore: 4 });
    expect(t.db.state.events).toHaveLength(5);
    // Sent once more: nothing at all changes.
    const third = await applyTrackerCommands(t.as(scorekeeperId), batchOf(again), t.deps);
    expect(statuses(third)).toEqual(Array(5).fill('duplicate'));
    expect(before.events).toHaveLength(4);
    expect(t.db.state.events).toHaveLength(5);
    expect(t.db.state.games[0]?.version).toBe(3);
  });

  it('a command ID twice in one batch is turned away before anything is applied', async () => {
    const t = setUp();
    const [first] = taps([{ type: 'start' }]);
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(first === undefined ? [] : [first, first]),
      t.deps,
    );
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    expect(t.db.state.events).toEqual([]);
  });

  it('a refused command gets its reason, and the rest of the batch still applies (T-113)', async () => {
    const t = setUp();
    const commands = taps([
      ...tipOff,
      // The sixth home player is on the bench: he cannot come off.
      { type: 'sub', side: 'home', inId: homeIds[0] ?? '', outId: homeIds[5] ?? '' },
      // Someone on neither team.
      { type: 'foul', side: 'away', playerId: strangerId },
      // A home player named for the away side.
      { type: 'score', side: 'away', playerId: homeIds[0] ?? '', points: 2 },
      { type: 'score', side: 'home', playerId: homeIds[1] ?? '', points: 2 },
    ]);
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(commands), t.deps);
    expect(result.ok && result.value.results.slice(3)).toEqual([
      {
        commandId: commandUuid(4),
        status: 'refused',
        reason: { code: 'rule', message: 'The player coming off is not on the floor.' },
      },
      {
        commandId: commandUuid(5),
        status: 'refused',
        reason: { code: 'rule', message: 'That player is not on this team. Reload the roster.' },
      },
      {
        commandId: commandUuid(6),
        status: 'refused',
        reason: { code: 'rule', message: 'That player is not on this team. Reload the roster.' },
      },
      { commandId: commandUuid(7), status: 'accepted' },
    ]);
    // Only the taken commands are events, numbered with no gaps.
    expect(t.db.state.events.map((e) => [e.seq, e.commandId])).toEqual([
      [1, commandUuid(1)],
      [2, commandUuid(2)],
      [3, commandUuid(3)],
      [4, commandUuid(7)],
    ]);
    expect(result).toMatchObject({ value: { sequence: 4 } });
    expect(t.db.state.games[0]).toMatchObject({ homeScore: 2, awayScore: 0 });
    // A refused command was never taken: sent again it is judged again, not a duplicate.
    const again = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(commands.slice(3, 4)),
      t.deps,
    );
    expect(statuses(again)).toEqual(['refused']);
  });

  it('a batch where nothing is taken changes nothing', async () => {
    const t = setUp();
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'pause' }])),
      t.deps,
    );
    expect(result).toMatchObject({
      value: {
        sequence: 0,
        results: [
          { status: 'refused', reason: { code: 'rule', message: 'The clock is not running.' } },
        ],
      },
    });
    expect(t.db.state.states).toEqual([]);
    expect(t.db.state.games[0]).toMatchObject({ status: 'scheduled', format: null, version: 1 });
  });

  it('the rules and reopening are not taken through the tracker’s door', async () => {
    const t = setUp();
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(
        taps([
          // The Al-Hadi tracker's halves, as its format picker sends them.
          { type: 'rules', rules: { ...basketball.HALVES } },
          { type: 'reopen' },
        ]),
      ),
      t.deps,
    );
    expect(
      result.ok && result.value.results.map((r) => r.status === 'refused' && r.reason),
    ).toEqual([
      { code: 'rule', message: 'The game’s rules come from the league’s settings.' },
      { code: 'rule', message: 'A final game is reopened by an admin, with a reason.' },
    ]);
  });

  it('a reset is not taken through the tracker’s door: the plays and lines stay', async () => {
    const t = setUp();
    const id = homeIds[0] ?? '';
    await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'score', side: 'home', playerId: id, points: 2 }])),
      t.deps,
    );
    const before = structuredClone(t.db.state);
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'reset' }], 2)),
      t.deps,
    );
    expect(
      result.ok && result.value.results.map((r) => r.status === 'refused' && r.reason),
    ).toEqual([
      { code: 'rule', message: 'A game is marked not started with its own button, not a tap.' },
    ]);
    expect(t.db.state).toEqual(before);
  });

  it('a player sent in capitals is the same player: one line, nothing wiped', async () => {
    const t = setUp();
    const id = homeIds[0] ?? '';
    await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(
        taps([
          { type: 'score', side: 'home', playerId: id.toUpperCase(), points: 2 },
          { type: 'score', side: 'home', playerId: id, points: 3 },
        ]),
      ),
      t.deps,
    );
    expect(t.db.state.liveLines).toHaveLength(1);
    expect(t.db.state.liveLines[0]).toMatchObject({ personId: id, stats: { points: 5 } });
    expect(t.db.state.events[0]?.payload).toMatchObject({ playerId: id });
  });

  it('undoing a player’s only play removes their line', async () => {
    const t = setUp();
    await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'score', side: 'home', playerId: homeIds[5] ?? '', points: 2 }])),
      t.deps,
    );
    expect(t.db.state.liveLines.map((l) => l.personId)).toEqual([homeIds[5]]);
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps([{ type: 'undo' }], 2)), t.deps);
    expect(t.db.state.liveLines).toEqual([]);
    expect(t.db.state.games[0]).toMatchObject({ status: 'live', homeScore: 0 });
  });

  it('a tap stamped later than the server’s clock counts as now', async () => {
    const t = setUp();
    await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'start' }], 1, startOfTest + 3_600_000)),
      t.deps,
    );
    expect(t.db.state.events[0]?.tappedAt).toBe(startOfTest);
  });
});

describe('one scorer at a time (T-116, T6 §5)', () => {
  it('after a takeover the first device’s new commands are refused, its saved ones still duplicate', async () => {
    const t = setUp({
      grants: [scorekeeperGrant, { ...scorekeeperGrant, id: 'g2', accountId: editorId }],
    });
    const first = taps(tipOff);
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(first), t.deps);
    t.clock.advance(30);
    const taken = await takeOverScoring(
      t.as(editorId),
      { gameId, deviceId: 'phone', confirmed: true, expectedHolderSince: startOfTest },
      t.deps,
    );
    const newSession =
      taken.ok && taken.value.status === 'held-by-you' ? taken.value.sessionId : '';
    expect(newSession).not.toBe('');
    // The tablet had not heard back about its first batch and had two taps queued.
    const queued = taps(
      [
        { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 },
        { type: 'foul', side: 'away', playerId: awayIds[0] ?? '' },
      ],
      10,
    );
    const late = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf([...first, ...queued]),
      t.deps,
    );
    expect(late.ok && late.value.results).toEqual([
      ...first.map((c) => ({ commandId: c.commandId, status: 'duplicate' })),
      ...queued.map((c) => ({
        commandId: c.commandId,
        status: 'refused',
        reason: { code: 'session-not-held', message: 'This device no longer holds the game.' },
      })),
    ]);
    expect(t.db.state.events).toHaveLength(3);
    // The new holder carries on from the server's state.
    const carried = await applyTrackerCommands(
      t.as(editorId),
      batchOf(queued, { sessionId: newSession }),
      t.deps,
    );
    expect(statuses(carried)).toEqual(['accepted', 'accepted']);
    expect(t.db.state.events.slice(3).map((e) => e.accountId)).toEqual([editorId, editorId]);
  });

  it('a session someone else’s account holds is refused, and so is a released one', async () => {
    const t = setUp({ sessions: [holdingSession({ accountId: editorId })] });
    const theirs = await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
    expect(statuses(theirs)).toEqual(['refused', 'refused', 'refused']);
    const none = setUp({ sessions: [] });
    const released = await applyTrackerCommands(
      none.as(scorekeeperId),
      batchOf(taps(tipOff)),
      none.deps,
    );
    expect(released).toMatchObject({
      value: { results: [{ status: 'refused', reason: { code: 'session-not-held' } }, {}, {}] },
    });
  });

  it('refuses a batch whose stated maker is not the account of its session: the session decides (T-327)', async () => {
    const t = setUp({ sessions: [holdingSession()] });
    const asV2 = { protocolVersion: 2 };
    // Taps the device kept for another person are never taken under this session.
    const theirs = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps(tipOff), { ...asV2, accountId: editorId }),
      t.deps,
    );
    expect(theirs).toMatchObject({
      value: { results: [{ status: 'refused', reason: { code: 'session-not-held' } }, {}, {}] },
    });
    expect(t.db.state.events).toHaveLength(0);
    // The stated maker grants nothing: someone else's session stays refused when it is named.
    const borrowed = setUp({ sessions: [holdingSession({ accountId: editorId })] });
    const named = await applyTrackerCommands(
      borrowed.as(scorekeeperId),
      batchOf(taps(tipOff), { ...asV2, accountId: editorId }),
      borrowed.deps,
    );
    expect(statuses(named)).toEqual(['refused', 'refused', 'refused']);
    // The session's own account, said or not, is taken.
    const own = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps(tipOff), { ...asV2, accountId: scorekeeperId }),
      t.deps,
    );
    expect(statuses(own)).toEqual(['accepted', 'accepted', 'accepted']);
  });

  it('a lease that ran out with nobody taking the game still carries the device’s taps (record 036)', async () => {
    const t = setUp();
    t.clock.advance(600);
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
    expect(statuses(result)).toEqual(['accepted', 'accepted', 'accepted']);
  });

  it('someone who may not score the game is not allowed', async () => {
    const t = setUp();
    expect(await applyTrackerCommands(t.as(editorId), batchOf(taps(tipOff)), t.deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
  });
});

describe('which games can be scored', () => {
  it.each(['final', 'forfeit', 'cancelled', 'postponed'])(
    'a %s game refuses every command',
    async (status) => {
      const t = setUp({
        games: [
          game(1, {
            status,
            captureMode: 'live',
            ...(status === 'final' || status === 'forfeit'
              ? {
                  homeScore: 2,
                  awayScore: 0,
                  format: rules(),
                  finalizedAt: '2026-12-06T20:00:00.000Z',
                }
              : {}),
          }),
        ],
      });
      const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
      expect(result).toMatchObject({
        value: {
          sequence: 0,
          results: [{ status: 'refused', reason: { code: 'game-not-live' } }, {}, {}],
        },
      });
    },
  );

  it('a game not in the league, or in the bin, is unknown', async () => {
    const t = setUp({ games: [game(1, { binned: true })] });
    for (const id of [gameId, gameUuid(99)]) {
      const result = await applyTrackerCommands(
        t.as(scorekeeperId),
        batchOf(taps([{ type: 'start' }]), { gameId: id } as Partial<CommandBatch>),
        t.deps,
      );
      expect(result).toMatchObject({
        value: { results: [{ status: 'refused', reason: { code: 'unknown-game' } }] },
      });
    }
  });
});

describe('the rules a game is played under (S-1)', () => {
  it('starting a game turns the season’s rules into the engine’s, and the game keeps them', async () => {
    const t = setUp();
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
    const state = t.db.state.states[0]?.state as basketball.GameState;
    expect(state.rules).toEqual(engineRulesOf(seasonRulesPreset('high-school')));
    expect(t.db.state.games[0]?.format).toEqual(seasonRulesPreset('high-school'));
    // The admin moves the season to halves: the game under way stays in quarters.
    const season = t.db.state.seasons[0];
    if (season !== undefined) season.rules = seasonRulesPreset('rec-league');
    await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'period', period: 2 }], 10)),
      t.deps,
    );
    const later = t.db.state.states[0]?.state as basketball.GameState;
    expect(later.rules.periods).toBe(4);
    expect(later.clock.remainingMs).toBe(8 * 60 * 1000);
    expect(t.db.state.games[0]?.format).toEqual(seasonRulesPreset('high-school'));
  });

  it('a game given rules of its own before it starts is played under them', async () => {
    const own = seasonRulesPreset('rec-league');
    const t = setUp({ games: [game(1, { captureMode: 'live', format: own })] });
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
    const state = t.db.state.states[0]?.state as basketball.GameState;
    expect(state.rules).toEqual(engineRulesOf(own));
    expect(basketball.clockModeOf(state.rules)).toBe('running');
  });

  it('line-ups alone do not fix the rules: a season change before tip-off still applies', async () => {
    const t = setUp();
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff.slice(0, 2))), t.deps);
    expect(t.db.state.games[0]).toMatchObject({
      status: 'scheduled',
      homeScore: null,
      format: null,
    });
    // The admin moves the season to halves before tip-off.
    const season = t.db.state.seasons[0];
    if (season !== undefined) season.rules = seasonRulesPreset('rec-league');
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps([{ type: 'start' }], 10)), t.deps);
    const state = t.db.state.states[0]?.state as basketball.GameState;
    expect(state.rules).toEqual(engineRulesOf(seasonRulesPreset('rec-league')));
    expect(state.clock.remainingMs).toBe(20 * 60 * 1000);
    expect(t.db.state.games[0]).toMatchObject({
      status: 'live',
      format: seasonRulesPreset('rec-league'),
    });
  });

  it('a clock the scorer set by hand before tip-off is kept when the rules change', async () => {
    const t = setUp();
    await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'set-clock', ms: 300_000 }])),
      t.deps,
    );
    const season = t.db.state.seasons[0];
    if (season !== undefined) season.rules = seasonRulesPreset('rec-league');
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps([{ type: 'start' }], 10)), t.deps);
    const state = t.db.state.states[0]?.state as basketball.GameState;
    expect(state.rules.periods).toBe(2);
    expect(state.clock.remainingMs).toBe(300_000);
  });
});

describe('protocol versions (T-127)', () => {
  it('every version the server says it takes has a reader', () => {
    for (const version of buildVersionRefusal().accepted) {
      expect(batchReaders[version], `version ${version}`).toBeDefined();
    }
  });

  it('a version the server does not take turns the whole batch away, naming the ones it does', async () => {
    const t = setUp();
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      { ...batchOf(taps(tipOff)), protocolVersion: 3, someNewField: true },
      t.deps,
    );
    expect(result).toEqual({
      ok: false,
      error: { code: 'unsupported-protocol-version', accepted: buildVersionRefusal().accepted },
    });
    expect(t.db.state.events).toEqual([]);
  });

  it('answers in the version the tracker spoke', async () => {
    const t = setUp();
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
    expect(result).toMatchObject({ value: { protocolVersion: 1 } });
  });
});

describe('the End game tap (step 2.30, T6 §7)', () => {
  /** Someone who was on the home team and has left it. */
  const leftId = '01900000-0000-7000-8000-000000019999';
  const withLeaver = [
    ...roster,
    { personId: leftId, teamId: homeTeamId, jerseyNumber: '99', onGameDay: false },
  ];

  it('ends the game in the batch’s transaction: final, lines settled, logged and announced', async () => {
    const t = setUp({ players: withLeaver });
    const commands = taps([
      ...tipOff,
      { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 3 },
      { type: 'foul', side: 'away', playerId: awayIds[1] ?? '' },
      { type: 'end' },
      { type: 'score', side: 'home', playerId: homeIds[1] ?? '', points: 2 },
    ]);
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(commands), t.deps);
    expect(result.ok && result.value.results.map((r) => r.status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'refused',
    ]);
    expect(result.ok && result.value.results[6]).toMatchObject({
      reason: { code: 'rule', message: 'This game is final. Reopen it to make changes.' },
    });
    const s = t.db.state;
    expect(s.events.map((e) => e.type)).toEqual([
      'lineup',
      'lineup',
      'start',
      'score',
      'foul',
      'end',
    ]);
    expect(s.states[0]).toMatchObject({ seq: 6, state: { status: 'final' } });
    expect(s.games[0]).toMatchObject({
      status: 'final',
      homeScore: 3,
      awayScore: 0,
      format: seasonRulesPreset('high-school'),
      version: 2,
    });
    expect(s.games[0]?.finalizedAt).not.toBeNull();
    // Ten who played, and the two on the benches as did-not-play; not the one who left.
    expect(s.liveLines.filter((l) => l.played)).toHaveLength(10);
    expect(s.liveLines.filter((l) => !l.played)).toEqual([
      {
        gameId,
        teamId: homeTeamId,
        personId: homeIds[5],
        jerseyNumber: '15',
        played: false,
        secondsPlayed: 0,
        stats: {},
      },
      {
        gameId,
        teamId: awayTeamId,
        personId: awayIds[5],
        jerseyNumber: '25',
        played: false,
        secondsPlayed: 0,
        stats: {},
      },
    ]);
    expect(s.activity.map((a) => a.action)).toEqual(['games.end_tracked_game']);
    expect(t.events).toEqual([{ type: 'games.finalized', leagueId, gameId, seasonId }]);
  });

  it('a level score is refused at the end unless the season allows ties', async () => {
    const level: Input[] = [
      ...tipOff,
      { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 },
      { type: 'score', side: 'away', playerId: awayIds[0] ?? '', points: 2 },
    ];
    const t = setUp();
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(level)), t.deps);
    const refused = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(taps([{ type: 'end' }], 10)),
      t.deps,
    );
    expect(refused.ok && refused.value.results[0]).toMatchObject({
      status: 'refused',
      reason: { code: 'rule', message: tieProblem },
    });
    expect(t.db.state.games[0]).toMatchObject({ status: 'live', homeScore: 2, awayScore: 2 });
    expect(t.events).toEqual([]);

    // Nothing recorded yet (line-ups only, 0–0): the engine's own refusal wins.
    const empty = setUp();
    const early = await applyTrackerCommands(
      empty.as(scorekeeperId),
      batchOf(taps([...tipOff.slice(0, 2), { type: 'end' }])),
      empty.deps,
    );
    expect(early.ok && early.value.results[2]).toMatchObject({
      status: 'refused',
      reason: { code: 'rule', message: 'Nothing is recorded for this game yet.' },
    });
    expect(empty.db.state.events.map((e) => e.type)).toEqual(['lineup', 'lineup']);

    const ties = setUp({
      seasons: [
        {
          id: seasonId,
          programId: 'p1',
          rules: { ...seasonRulesPreset('high-school'), allowTies: true },
        },
      ],
    });
    const ended = await applyTrackerCommands(
      ties.as(scorekeeperId),
      batchOf(taps([...level, { type: 'end' }])),
      ties.deps,
    );
    expect(ended.ok && ended.value.results.every((r) => r.status === 'accepted')).toBe(true);
    expect(ties.db.state.games[0]).toMatchObject({ status: 'final', homeScore: 2, awayScore: 2 });
  });

  it('when the standings cannot be worked out, nothing of the batch is saved', async () => {
    const failing = {
      type: 'games.finalized',
      handle: async () => {
        throw new Error('standings could not be saved');
      },
    };
    const t = memoryTracker(
      {
        seasons: [{ id: seasonId, programId: 'p1', rules: seasonRulesPreset('high-school') }],
        games: [game(1, { captureMode: 'live' })],
        grants: [scorekeeperGrant],
        sessions: [holdingSession()],
        players: roster,
      },
      [failing],
    );
    const before = structuredClone(t.db.state);
    await expect(
      applyTrackerCommands(
        t.as(scorekeeperId),
        batchOf(
          taps([
            ...tipOff,
            { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 },
            { type: 'end' },
          ]),
        ),
        t.deps,
      ),
    ).rejects.toThrow('standings could not be saved');
    expect(t.db.state).toEqual(before);
  });
});

/** A whole game as a scorer taps it: lineups, then baskets, fouls, subs and periods. */
function scriptedGame(count: number): Input[] {
  const inputs: Input[] = [...tipOff];
  const onFloor = { home: homeIds.slice(0, 5), away: awayIds.slice(0, 5) };
  const bench = { home: homeIds[5] ?? '', away: awayIds[5] ?? '' };
  for (let i = 0; inputs.length < count; i++) {
    const side = i % 2 === 0 ? 'home' : 'away';
    const player = onFloor[side][i % 5] ?? '';
    if (i % 37 === 36) {
      inputs.push({ type: 'sub', side, inId: bench[side], outId: player });
      onFloor[side] = onFloor[side].map((id) => (id === player ? bench[side] : id));
      bench[side] = player;
    } else if (i % 11 === 10) {
      inputs.push({ type: 'foul', side, playerId: player }, { type: 'start' });
    } else if (i % 53 === 52) {
      inputs.push({ type: 'turnover', side, playerId: player }, { type: 'undo' });
    } else {
      inputs.push({ type: 'score', side, playerId: player, points: ((i % 3) + 1) as 1 | 2 | 3 });
    }
  }
  return inputs.slice(0, count);
}

describe('a long offline queue replayed (T6 §4, §11)', () => {
  it('300 taps queued offline arrive in batches and give the same box score as the engine', async () => {
    // The scripted game has turnovers: a season that keeps them (S-93, step 2.241).
    const t = setUp({ seasons: [{ id: seasonId, programId: 'p1', rules: keepsTurnovers }] });
    const queue = taps(scriptedGame(300), 1, startOfTest + 60_000);
    // The tablet comes back online long after the last tap.
    t.clock.advance(3600);
    for (let i = 0; i < queue.length; i += maxCommandsPerBatch) {
      const result = await applyTrackerCommands(
        t.as(scorekeeperId),
        batchOf(queue.slice(i, i + maxCommandsPerBatch)),
        t.deps,
      );
      expect(result.ok && result.value.results.every((r) => r.status === 'accepted')).toBe(true);
    }
    // What the tablet itself worked out, tap by tap, with the same engine.
    let expected = basketball.newGame(engineRulesOf(seasonRulesPreset('high-school')), 0);
    for (const c of queue) {
      if (c.input.type === 'rules') continue;
      expected = basketball.apply(expected, c.input, { id: c.commandId, now: c.at });
    }
    const saved = t.db.state.states[0];
    expect(saved?.seq).toBe(300);
    expect(saved?.state).toEqual(expected);
    const players = basketball.derive(expected).players;
    expect(t.db.state.liveLines).toHaveLength(Object.keys(players).length);
    for (const line of t.db.state.liveLines) {
      const p = players[line.personId];
      expect(line.stats).toEqual({
        points: p?.points,
        fg1: p?.fg1,
        fg2: p?.fg2,
        fg3: p?.fg3,
        fouls: p?.fouls,
        turnovers: p?.turnovers,
      });
      expect(line.secondsPlayed).toBe(Math.floor((p?.ms ?? 0) / 1000));
    }
    const score = basketball.derive(expected).teams;
    expect(t.db.state.games[0]).toMatchObject({
      status: 'live',
      homeScore: score.home.score,
      awayScore: score.away.score,
    });
    // Minutes come from when each tap happened, not from when it arrived.
    expect(Math.max(...t.db.state.liveLines.map((l) => l.secondsPlayed ?? 0))).toBeLessThan(600);

    // The same queue again, from a saved copy on another device (T-129): all duplicates.
    const before = structuredClone(t.db.state);
    for (let i = 0; i < queue.length; i += maxCommandsPerBatch) {
      const result = await applyTrackerCommands(
        t.as(scorekeeperId),
        batchOf(queue.slice(i, i + maxCommandsPerBatch)),
        t.deps,
      );
      expect(result.ok && result.value.results.every((r) => r.status === 'duplicate')).toBe(true);
    }
    expect(t.db.state).toEqual(before);
  });
});

describe('forty games at once (T-112)', () => {
  const games = Array.from({ length: 40 }, (_, i) => game(i + 1, { captureMode: 'live' }));
  const sessions = games.map((g, i) => holdingSession({ id: sessionUuid(i + 1), gameId: g.id }));
  const batchFor = (n: number, first = 1) => ({
    gameId: gameUuid(n),
    protocolVersion: 1,
    sessionId: sessionUuid(n),
    commands: taps(tipOff, first + n * 1000),
  });

  it('batches for forty different games all hold their game at the same moment', async () => {
    let arrived = 0;
    let release = () => {};
    const all = new Promise<void>((resolve) => (release = resolve));
    const t = lockingTracker(
      { games, sessions, grants: [scorekeeperGrant], players: roster },
      async () => {
        // Each waits, holding its game, until all forty hold theirs. A lock shared
        // between games would leave the first holding it and the rest waiting forever.
        arrived += 1;
        if (arrived === games.length) release();
        await Promise.race([
          all,
          new Promise((_, reject) => setTimeout(() => reject(new Error('a game waited')), 2000)),
        ]);
      },
    );
    const results = await Promise.all(
      games.map((_, i) => applyTrackerCommands(t.as(scorekeeperId), batchFor(i + 1), t.deps)),
    );
    expect(
      results.every((r) => r.ok && r.value.results.every((x) => x.status === 'accepted')),
    ).toBe(true);
    expect(t.counts.mostHeld).toBe(40);
    expect(t.db.state.events).toHaveLength(40 * 3);
  });

  it('two batches for one game go one after the other', async () => {
    const order: string[] = [];
    const t = lockingTracker(
      {
        games: games.slice(0, 1),
        sessions: sessions.slice(0, 1),
        grants: [scorekeeperGrant],
        players: roster,
      },
      async () => {
        order.push('locked');
        await new Promise((resolve) => setTimeout(resolve, 5));
        order.push('working');
      },
    );
    const [a, b] = await Promise.all([
      applyTrackerCommands(t.as(scorekeeperId), batchFor(1), t.deps),
      applyTrackerCommands(
        t.as(scorekeeperId),
        {
          ...batchFor(1),
          commands: taps(
            [{ type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 }],
            9000,
          ),
        },
        t.deps,
      ),
    ]);
    expect(order).toEqual(['locked', 'working', 'locked', 'working']);
    expect(t.counts.mostHeld).toBe(1);
    expect([statuses(a), statuses(b)]).toEqual([
      ['accepted', 'accepted', 'accepted'],
      ['accepted'],
    ]);
    expect(t.db.state.events.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
  });
});

describe('a takeover and a batch at the same moment (T-111, T-116)', () => {
  it('a takeover holding the game makes a batch from the old session wait, then refuses it', async () => {
    let locks = 0;
    let takeoverHolds = () => {};
    const holding = new Promise<void>((resolve) => (takeoverHolds = resolve));
    let letGo = () => {};
    const gate = new Promise<void>((resolve) => (letGo = resolve));
    const t = lockingTracker(
      {
        games: [game(1, { captureMode: 'live' })],
        sessions: [holdingSession()],
        grants: [scorekeeperGrant, { ...scorekeeperGrant, id: 'g2', accountId: editorId }],
        players: roster,
      },
      async () => {
        locks += 1;
        // The first to lock is the takeover: it waits there until the batch is queued.
        if (locks === 1) {
          takeoverHolds();
          await gate;
        }
      },
    );
    const takeover = takeOverScoring(
      t.as(editorId),
      { gameId, deviceId: 'phone', confirmed: true, expectedHolderSince: startOfTest },
      t.deps,
    );
    await holding;
    const late = applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
    // Give the batch every chance to run: it must still be waiting for the game.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(t.db.state.events).toEqual([]);
    letGo();
    expect(await takeover).toMatchObject({ value: { status: 'held-by-you' } });
    expect(statuses(await late)).toEqual(['refused', 'refused', 'refused']);
    expect(t.counts.mostHeld).toBe(1);
    expect(t.db.state.events).toEqual([]);
  });

  it('a batch holding the game finishes before a takeover touches the session', async () => {
    let locks = 0;
    let batchHolds = () => {};
    const holding = new Promise<void>((resolve) => (batchHolds = resolve));
    let letGo = () => {};
    const gate = new Promise<void>((resolve) => (letGo = resolve));
    const t = lockingTracker(
      {
        games: [game(1, { captureMode: 'live' })],
        sessions: [holdingSession()],
        grants: [scorekeeperGrant, { ...scorekeeperGrant, id: 'g2', accountId: editorId }],
        players: roster,
      },
      async () => {
        locks += 1;
        if (locks === 1) {
          batchHolds();
          await gate;
        }
      },
    );
    const batch = applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff)), t.deps);
    await holding;
    const takeover = takeOverScoring(
      t.as(editorId),
      { gameId, deviceId: 'phone', confirmed: true, expectedHolderSince: startOfTest },
      t.deps,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(t.db.state.sessions.map((x) => x.accountId)).toEqual([scorekeeperId]);
    letGo();
    expect(statuses(await batch)).toEqual(['accepted', 'accepted', 'accepted']);
    expect(await takeover).toMatchObject({ value: { status: 'held-by-you' } });
    expect(t.db.state.sessions.map((x) => x.accountId)).toEqual([editorId]);
  });
});

describe('a play of a statistic the season does not keep (S-93, step 2.241, T-391)', () => {
  const turnover: Input = { type: 'turnover', side: 'home', playerId: homeIds[1] ?? '' };
  const teamTurnover: Input = { type: 'team-turnover', side: 'away' };
  const basket: Input = { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 2 };
  const reasons = (result: Awaited<ReturnType<typeof applyTrackerCommands>>) =>
    result.ok
      ? result.value.results.map((r) => (r.status === 'refused' ? r.reason : r.status))
      : result.error.code;
  const knows = { protocolVersion: 2, knownRefusals: ['statistic-not-kept' as const] };

  it('is refused with its own code to a tracker that reads it, and the plays after it are taken', async () => {
    const t = setUp();
    t.clock.advance(60);
    const commands = taps([...tipOff, turnover, teamTurnover, basket], 1, startOfTest + 50_000);
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(commands, knows),
      t.deps,
    );
    const notKept = { code: 'statistic-not-kept', message: '' };
    expect(reasons(result)).toEqual([
      'accepted',
      'accepted',
      'accepted',
      notKept,
      notKept,
      'accepted',
    ]);
    // Nothing of the two turnovers is kept: no event, nothing on the state or the lines.
    expect(t.db.state.events.map((e) => e.type)).toEqual(['lineup', 'lineup', 'start', 'score']);
    expect(t.db.state.events.map((e) => e.seq)).toEqual([1, 2, 3, 4]);
    expect(result.ok && result.value.sequence).toBe(4);
    const saved = t.db.state.states.find((x) => x.gameId === gameId);
    const plays = (saved?.state as basketball.GameState | undefined)?.plays ?? [];
    expect(plays.some((p) => p.type === 'turnover' || p.type === 'team-turnover')).toBe(false);
  });

  it('is refused as a game rule to a tracker that does not name the code, whatever its version', async () => {
    for (const fields of [{}, { protocolVersion: 2 }]) {
      const t = setUp();
      const commands = taps([...tipOff, turnover], 1, startOfTest);
      const result = await applyTrackerCommands(
        t.as(scorekeeperId),
        batchOf(commands, fields),
        t.deps,
      );
      expect(reasons(result)).toEqual([
        'accepted',
        'accepted',
        'accepted',
        { code: 'rule', message: '' },
      ]);
      // No sentence from here (T-187): the statistic, for the server to word.
      expect(result.ok && result.value.notKept).toEqual({
        [commands[3]?.commandId ?? '']: 'turnovers',
      });
    }
  });

  // Added by the reviewer of step 2.241: a turnover between two baskets, and the batch
  // sent again (its answer lost): each basket is taken once, in order, the turnover never.
  it('takes the baskets around it once each, in order, on a retry too', async () => {
    const t = setUp();
    const second: Input = { type: 'score', side: 'home', playerId: homeIds[0] ?? '', points: 3 };
    const commands = taps([...tipOff, basket, turnover, second], 1, startOfTest);
    const first = await applyTrackerCommands(t.as(scorekeeperId), batchOf(commands, knows), t.deps);
    expect(statuses(first)).toEqual([
      'accepted',
      'accepted',
      'accepted',
      'accepted',
      'refused',
      'accepted',
    ]);
    const again = await applyTrackerCommands(t.as(scorekeeperId), batchOf(commands, knows), t.deps);
    expect(statuses(again)).toEqual([
      'duplicate',
      'duplicate',
      'duplicate',
      'duplicate',
      'refused',
      'duplicate',
    ]);
    const scores = t.db.state.events.filter((e) => e.type === 'score');
    expect(scores.map((e) => e.seq)).toEqual([4, 5]);
    expect(t.db.state.events.some((e) => e.type === 'turnover')).toBe(false);
  });

  // Found by the reviewer of step 2.241 (T-394): a take-back is always taken, so a turnover
  // recorded while turnovers were kept can be undone after the admin turns them off;
  // otherwise it would stay in the game for good and be back on the public pages if they
  // turn turnovers on again.
  it('takes back a turnover recorded while turnovers were kept, after they are turned off', async () => {
    const t = setUp({ seasons: [{ id: seasonId, programId: 'p1', rules: keepsTurnovers }] });
    const kept = taps([...tipOff, turnover], 1, startOfTest);
    expect(
      statuses(await applyTrackerCommands(t.as(scorekeeperId), batchOf(kept, knows), t.deps)),
    ).toEqual(Array(4).fill('accepted'));
    t.db.state.seasons = [
      { id: seasonId, programId: 'p1', rules: seasonRulesPreset('high-school') },
    ];
    const back: Input = { type: 'unturnover', side: 'home', playerId: homeIds[1] ?? '' };
    const later = taps([back], 10, startOfTest + 5000);
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(later, knows), t.deps);
    expect(statuses(result)).toEqual(['accepted']);
  });

  it('is taken in a season that keeps turnovers, and so is taking one back', async () => {
    const t = setUp({ seasons: [{ id: seasonId, programId: 'p1', rules: keepsTurnovers }] });
    const back: Input = { type: 'unturnover', side: 'home', playerId: homeIds[1] ?? '' };
    const commands = taps([...tipOff, turnover, teamTurnover, back], 1, startOfTest);
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(commands, knows),
      t.deps,
    );
    expect(statuses(result)).toEqual(Array(6).fill('accepted'));
  });

  it('follows the season as it stands, not the rules the game kept when it went live', async () => {
    const t = setUp({ seasons: [{ id: seasonId, programId: 'p1', rules: keepsTurnovers }] });
    await applyTrackerCommands(t.as(scorekeeperId), batchOf(taps(tipOff, 1, startOfTest)), t.deps);
    // The admin turns turnovers off mid-game: the season keeps the standard set again.
    const standard = { id: seasonId, programId: 'p1', rules: seasonRulesPreset('high-school') };
    t.db.state.seasons = [standard];
    const later = taps([turnover], 10, startOfTest + 5000);
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(later, knows), t.deps);
    expect(statuses(result)).toEqual(['refused']);
  });
});

describe('a sport with no tracker (step 2.291 fix 1, T-933)', () => {
  const soccer = () =>
    setUp({
      seasons: [
        {
          id: seasonId,
          programId: 'p1',
          rules: seasonRulesPreset('high-school'),
          sportKey: 'soccer',
        },
      ],
    });

  it('takes no plays from a session held from before the league took such a sport', async () => {
    const t = soccer();
    const commands = taps(tipOff);
    const result = await applyTrackerCommands(t.as(scorekeeperId), batchOf(commands), t.deps);
    expect(statuses(result)).toEqual(['refused', 'refused', 'refused']);
    expect(result.ok && result.value.results[0]).toMatchObject({
      reason: { code: 'game-not-live' },
    });
    expect(t.db.state.events).toEqual([]);
    expect(t.db.state.games[0]).toMatchObject({ status: 'scheduled' });
  });

  it('takes no plays kept offline and sent afterwards ("Send these plays")', async () => {
    const t = soccer();
    const commands = taps(tipOff);
    const result = await applyTrackerCommands(
      t.as(scorekeeperId),
      batchOf(commands, { protocolVersion: 2, notSavedSince: 0 }),
      t.deps,
    );
    expect(statuses(result)).toEqual(['refused', 'refused', 'refused']);
    expect(result.ok && result.value.results[0]).toMatchObject({
      reason: { code: 'game-not-live' },
    });
    expect(t.db.state.events).toEqual([]);
  });
});
