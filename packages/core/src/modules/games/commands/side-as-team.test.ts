// The tracker's door with a side kept as a team (step 2.233, T-770, S-202): the transfer
// brings the other side's plays in under stand-ins, which are no one's people, so the
// door takes them only with the transfer's `sideAsTeam`, writes no line for one, keeps
// the mark on the game's state, and a reopening later writes none either.
import { seasonRulesPreset, type TrackerCommand } from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import { describe, expect, it } from 'vitest';
import {
  awayTeamId,
  game,
  gameUuid,
  homeTeamId,
  schedulerGrant,
  schedulerId,
  scorekeeperGrant,
  scorekeeperId,
  seasonId,
} from '../memory-games.test-helper.ts';
import { sessionUuid, startOfTest } from '../memory-scoring.test-helper.ts';
import { memoryTracker } from '../memory-tracker.test-helper.ts';
import type { GamePlayer } from '../ports.ts';
import { leaseMs } from '../scoring-session.ts';
import { applyTrackerCommands } from './apply-tracker-commands.ts';
import { correctTrackedBoxScore } from './correct-tracked-box-score.ts';
import { readTrackedBoxScore } from './read-tracked-box-score.ts';
import { readTrackerRosters } from './read-tracker-rosters.ts';
import { reopenGame } from './reopen-game.ts';

const gameId = gameUuid(1);
const sessionId = sessionUuid(1);
const id = (team: number, n: number) =>
  `01900000-0000-7000-8000-0000000${team}${String(n).padStart(4, '0')}`;
const homeIds = [1, 2, 3, 4, 5].map((n) => id(1, n));
/** The other side's stand-ins: on no roster, no one's people. */
const standIns = [1, 2, 3, 4, 5].map((n) => id(9, n));
const commandUuid = (n: number) => `01900000-0000-7000-8000-0000c2${String(n).padStart(6, '0')}`;

const roster: GamePlayer[] = homeIds.map((personId, i) => ({
  personId,
  teamId: homeTeamId,
  jerseyNumber: String(i + 10),
  onGameDay: true,
}));

function setUp(holder: string) {
  return memoryTracker({
    seasons: [{ id: seasonId, programId: 'p1', rules: seasonRulesPreset('high-school') }],
    games: [game(1, { captureMode: 'live' })],
    grants: [scorekeeperGrant, schedulerGrant],
    sessions: [
      {
        id: sessionId,
        gameId,
        accountId: holder,
        deviceId: 'tracker-transfer',
        since: startOfTest,
        heldUntil: startOfTest + leaseMs,
      },
    ],
    players: roster,
  });
}

type Input = TrackerCommand['input'];
let next = 0;
const taps = (inputs: readonly Input[]): TrackerCommand[] =>
  inputs.map((input) => {
    next += 1;
    return { commandId: commandUuid(next), at: startOfTest + next, input };
  });

const [scorer = '', fouler = ''] = homeIds;
const [standIn = ''] = standIns;
const played: Input[] = [
  { type: 'lineup', side: 'home', playerIds: homeIds },
  { type: 'lineup', side: 'away', playerIds: standIns },
  { type: 'start' },
  { type: 'score', side: 'home', playerId: scorer, points: 2 },
  { type: 'score', side: 'away', playerId: standIn, points: 3 },
  { type: 'foul', side: 'away', playerId: standIn },
  { type: 'foul', side: 'home', playerId: fouler },
  { type: 'end' },
];
const batch = (inputs: readonly Input[], sideAsTeam?: 'home' | 'away') => ({
  gameId,
  protocolVersion: 2,
  sessionId,
  withoutMercyOrLastMinutes: true as const,
  ...(sideAsTeam === undefined ? {} : { sideAsTeam }),
  commands: taps(inputs),
});

describe('a side kept as a team (the transfer, T-770)', () => {
  it('takes the stand-ins’ plays, ends the game, and writes no line for a stand-in', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    const result = await applyTrackerCommands(t.as(schedulerId), batch(played, 'away'), t.deps);
    expect(result.ok && result.value.results.map((r) => r.status)).toEqual(
      Array(played.length).fill('accepted'),
    );
    expect(t.db.state.games[0]).toMatchObject({ status: 'final', homeScore: 2, awayScore: 3 });
    // Lines for the home side's people only: none names a stand-in.
    const people = t.db.state.liveLines.map((line) => line.personId);
    expect(people.length).toBeGreaterThan(0);
    expect(people.every((p) => homeIds.includes(p))).toBe(true);
    expect(t.db.state.liveLines.every((line) => line.teamId === homeTeamId)).toBe(true);
    // The side's plays are the engine's: its totals are read from the state.
    const saved = t.db.state.states.find((s) => s.gameId === gameId);
    expect(saved?.sideAsTeam).toBe('away');
    const derived = basketball.derive(saved?.state as basketball.GameState);
    const away = Object.values(derived.players).filter((line) => line.side === 'away');
    expect(away.reduce((sum, line) => sum + line.points, 0)).toBe(3);
    expect(away.reduce((sum, line) => sum + line.fouls, 0)).toBe(1);

    // Reopened later (a correction): still no line for a stand-in, and the mark stays.
    const version = t.db.state.games[0]?.version ?? 0;
    const reopened = await reopenGame(
      t.as(schedulerId),
      { gameId, version, reason: 'A made-up correction' },
      t.deps,
    );
    expect(reopened.ok).toBe(true);
    expect(t.db.state.liveLines.every((line) => homeIds.includes(line.personId))).toBe(true);
    expect(t.db.state.states.find((s) => s.gameId === gameId)?.sideAsTeam).toBe('away');
    expect(awayTeamId).not.toBe(homeTeamId);
  });

  it('without it, a stand-in’s play is refused as a player not on the team', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    const result = await applyTrackerCommands(t.as(schedulerId), batch(played), t.deps);
    const statuses = result.ok ? result.value.results.map((r) => r.status) : [];
    expect(statuses[1]).toBe('refused');
    expect(statuses[4]).toBe('refused');
    expect(t.db.state.states.find((s) => s.gameId === gameId)?.sideAsTeam).toBeUndefined();
  });

  it('only on the side it names: a stranger on the home side is still refused', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    const stranger: Input[] = [{ type: 'lineup', side: 'home', playerIds: standIns }];
    const result = await applyTrackerCommands(t.as(schedulerId), batch(stranger, 'away'), t.deps);
    expect(result.ok && result.value.results[0]?.status).toBe('refused');
  });

  it('is only for whoever may also correct the game: a scorekeeper is refused', async () => {
    const t = setUp(scorekeeperId);
    t.clock.advance(100);
    const { withoutMercyOrLastMinutes: _off, ...plain } = batch(played, 'away');
    const result = await applyTrackerCommands(t.as(scorekeeperId), plain, t.deps);
    expect(result).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    expect(t.db.state.events).toEqual([]);
  });

  it('reopened, takes a scorer’s plays for the stand-ins already in it, and no one new (T-772)', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    await applyTrackerCommands(t.as(schedulerId), batch(played, 'away'), t.deps);
    const version = t.db.state.games[0]?.version ?? 0;
    const reopened = await reopenGame(
      t.as(schedulerId),
      { gameId, version, reason: 'A made-up correction' },
      t.deps,
    );
    expect(reopened.ok).toBe(true);
    // The scoring screen's own batch: no transfer flag, the game's stored mark only.
    const { withoutMercyOrLastMinutes: _off, ...plain } = batch([
      { type: 'score', side: 'away', playerId: standIn, points: 2 },
      { type: 'score', side: 'away', playerId: id(9, 77), points: 2 },
      { type: 'score', side: 'home', playerId: standIn, points: 2 },
      { type: 'score', side: 'home', playerId: scorer, points: 1 },
    ]);
    t.clock.advance(100);
    const result = await applyTrackerCommands(t.as(schedulerId), plain, t.deps);
    expect(result.ok && result.value.results.map((r) => r.status)).toEqual([
      'accepted',
      'refused',
      'refused',
      'accepted',
    ]);
    // Still no line for a stand-in, and the mark stays.
    expect(t.db.state.liveLines.every((line) => homeIds.includes(line.personId))).toBe(true);
    expect(t.db.state.states.find((s) => s.gameId === gameId)?.sideAsTeam).toBe('away');
  });

  it('reopened, the rosters read lists the stand-ins as players of their team, to be picked (S-393)', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    const before = await readTrackerRosters(t.as(scorekeeperId), { gameId }, t.deps);
    expect(before.ok && before.value.players).toEqual([]);
    await applyTrackerCommands(t.as(schedulerId), batch(played, 'away'), t.deps);
    const version = t.db.state.games[0]?.version ?? 0;
    await reopenGame(
      t.as(schedulerId),
      { gameId, version, reason: 'A made-up correction' },
      t.deps,
    );
    const read = await readTrackerRosters(t.as(scorekeeperId), { gameId }, t.deps);
    if (!read.ok) throw new Error(read.error.code);
    // Written out by hand: each stand-in once, in the order it first played, on the away
    // team, no name, no number, a place each; not left, not added at a table.
    expect(read.value.players).toEqual(
      standIns.map((personId, i) => ({
        teamId: awayTeamId,
        personId,
        firstName: '',
        lastName: '',
        ordinal: i + 1,
        jerseyNumber: null,
        left: false,
        addedAtGameId: null,
        needsReview: false,
      })),
    );
    // One picked from that list is taken from the scorer's own batch.
    const picked = read.value.players[0]?.personId ?? '';
    const { withoutMercyOrLastMinutes: _off, ...plain } = batch([
      { type: 'score', side: 'away', playerId: picked, points: 2 },
    ]);
    t.clock.advance(100);
    const result = await applyTrackerCommands(t.as(schedulerId), plain, t.deps);
    expect(result.ok && result.value.results.map((r) => r.status)).toEqual(['accepted']);
  });

  it('a game with both sides people lists no one beyond its rosters', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    const homeOnly: Input[] = [{ type: 'lineup', side: 'home', playerIds: homeIds }];
    const { withoutMercyOrLastMinutes: _off, ...plain } = batch(homeOnly);
    await applyTrackerCommands(t.as(schedulerId), plain, t.deps);
    expect(t.db.state.states.find((s) => s.gameId === gameId)).toBeDefined();
    const read = await readTrackerRosters(t.as(scorekeeperId), { gameId }, t.deps);
    expect(read.ok && read.value.players).toEqual([]);
  });

  it('the mark is set once: a batch naming the other side is refused in plain words, and nothing changes', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    await applyTrackerCommands(t.as(schedulerId), batch(played, 'away'), t.deps);
    const version = t.db.state.games[0]?.version ?? 0;
    const reopened = await reopenGame(
      t.as(schedulerId),
      { gameId, version, reason: 'A made-up correction' },
      t.deps,
    );
    expect(reopened.ok).toBe(true);
    const events = t.db.state.events.length;
    const lines = structuredClone(t.db.state.liveLines);
    // A crafted call by a holder of `games.correct`: the home side as a team, then the end.
    t.clock.advance(100);
    const result = await applyTrackerCommands(
      t.as(schedulerId),
      batch([{ type: 'end' }], 'home'),
      t.deps,
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'side-as-team-fixed', message: expect.stringContaining('cannot be changed') },
    });
    expect(t.db.state.states.find((s) => s.gameId === gameId)?.sideAsTeam).toBe('away');
    expect(t.db.state.events).toHaveLength(events);
    expect(t.db.state.liveLines).toEqual(lines);
    expect(t.db.state.games[0]?.status).toBe('live');
    // The same side again is the transfer's own rerun: taken.
    const again = await applyTrackerCommands(
      t.as(schedulerId),
      batch([{ type: 'end' }], 'away'),
      t.deps,
    );
    expect(again.ok && again.value.results.map((r) => r.status)).toEqual(['accepted']);
    expect(t.db.state.liveLines.every((line) => homeIds.includes(line.personId))).toBe(true);
  });

  it('a game already played with both sides as people takes no mark later', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    const { withoutMercyOrLastMinutes: _off, ...plain } = batch([
      { type: 'lineup', side: 'home', playerIds: homeIds },
      { type: 'start' },
      { type: 'score', side: 'home', playerId: scorer, points: 2 },
    ]);
    const first = await applyTrackerCommands(t.as(schedulerId), plain, t.deps);
    expect(first.ok && first.value.results.every((r) => r.status === 'accepted')).toBe(true);
    const events = t.db.state.events.length;
    t.clock.advance(100);
    const result = await applyTrackerCommands(
      t.as(schedulerId),
      batch([{ type: 'lineup', side: 'away', playerIds: standIns }], 'away'),
      t.deps,
    );
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'side-as-team-fixed',
        message: expect.stringContaining('both sides as people'),
      },
    });
    expect(t.db.state.states.find((s) => s.gameId === gameId)?.sideAsTeam).toBeUndefined();
    expect(t.db.state.events).toHaveLength(events);
  });

  it('a game with no mark takes no stand-in from a scorer either', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    const { withoutMercyOrLastMinutes: _off, ...plain } = batch([
      { type: 'lineup', side: 'home', playerIds: homeIds },
      { type: 'lineup', side: 'away', playerIds: standIns },
    ]);
    const result = await applyTrackerCommands(t.as(schedulerId), plain, t.deps);
    expect(result.ok && result.value.results.map((r) => r.status)).toEqual(['accepted', 'refused']);
  });

  it('the box score grid refuses a stand-in’s line in plain words, and writes nothing (T-771)', async () => {
    const t = setUp(schedulerId);
    t.clock.advance(100);
    await applyTrackerCommands(t.as(schedulerId), batch(played, 'away'), t.deps);
    const version = t.db.state.games[0]?.version ?? 0;
    await reopenGame(t.as(schedulerId), { gameId, version, reason: 'A made-up fix' }, t.deps);
    const read = await readTrackedBoxScore(t.as(schedulerId), { gameId }, t.deps);
    if (!read.ok) throw new Error('setup: the grid was not read');
    // The grid lists no stand-in at all.
    expect(JSON.stringify(read.value)).not.toContain(standIn);
    const events = t.db.state.events.length;
    const save = (personId: string, teamId: string) =>
      correctTrackedBoxScore(
        t.as(schedulerId),
        { gameId, sequence: read.value.sequence, lines: [{ teamId, personId, fouls: 3 }] },
        t.deps,
      );
    expect(await save(standIn, awayTeamId)).toMatchObject({
      ok: false,
      error: { code: 'side-kept-as-team' },
    });
    expect(t.db.state.events).toHaveLength(events);
    // A home player's line is still corrected.
    expect((await save(fouler, homeTeamId)).ok).toBe(true);
  });
});
