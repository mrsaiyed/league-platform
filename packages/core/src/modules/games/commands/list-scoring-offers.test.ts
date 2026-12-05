// Step 2.153: which of a public page's games the signed-in person may score. The button on
// a card must follow exactly the rule the scoring commands enforce, so the last test asks
// the commands' own policy (mayScoreGame) and the one rule (mayScoreUnder) about every
// role, program and assignment, under both of the league's choices, and compares.
import { describe, expect, it } from 'vitest';
import { accessOfAccount, type Grant } from '../../access/index.ts';
import {
  editorGrant,
  editorId,
  finalGame,
  game,
  gameUuid,
  liveStatsSwitch,
  memoryGames,
  otherSeasonId,
  ownerId,
  programAdminGrant,
  programAdminId,
  programScorekeeperGrant,
  programScorekeeperId,
  schedulerGrant,
  schedulerId,
  scorekeeperGrant,
  scorekeeperId,
  scoringRule,
  type MemoryGames,
} from '../memory-games.test-helper.ts';
import type { GameRecord } from '../ports.ts';
import { mayScoreGame } from '../policy.ts';
import { mayScoreUnder, scoringRuleOf } from '../scoring-access.ts';
import { listScoringOffers, scoringOffersLimit } from './list-scoring-offers.ts';

const grants = [
  scorekeeperGrant,
  schedulerGrant,
  editorGrant,
  programAdminGrant,
  programScorekeeperGrant,
];
const games = [
  game(1, { captureMode: 'live' }),
  game(2, { captureMode: 'final' }),
  game(3, { captureMode: 'box', status: 'live' }),
  // Never offered: decided, put off, called off, in the bin.
  finalGame(4, { captureMode: 'live' }),
  game(5, { captureMode: 'live', status: 'postponed' }),
  game(6, { captureMode: 'live', status: 'cancelled' }),
  game(7, { captureMode: 'live', binned: true }),
  game(8, { captureMode: 'final', status: 'forfeit' }),
  // Of the other season's program, p2.
  game(9, { captureMode: 'live', seasonId: otherSeasonId }),
];
const every = games.map((g) => g.id);

async function offers(account: string | null, gameIds: readonly string[], state = {}) {
  const { deps, as } = memoryGames({ games, grants, ...state });
  const result = await listScoringOffers(as(account), { gameIds }, deps);
  return result.ok ? result.value.games : result.error.code;
}

describe('listScoringOffers', () => {
  it('offers no game of an archived season (O-12, T-381)', async () => {
    const { deps, as, db } = memoryGames({ games, grants });
    expect((await listScoringOffers(as(ownerId), { gameIds: every }, deps)).ok).toBe(true);
    db.state.seasons = db.state.seasons.map((x) => ({ ...x, status: 'completed' }));
    expect(await listScoringOffers(as(ownerId), { gameIds: every }, deps)).toEqual({
      ok: true,
      value: { games: [], liveStatsOff: false },
    });
  });

  it('offers a game of an archived season while a correction is open, only to someone who may correct games there (T-389)', async () => {
    const reopened = {
      gameId: gameUuid(1),
      accountId: ownerId,
      reason: 'The score was wrong',
      before: { version: 1, status: 'final', homeScore: 50, awayScore: 48 },
      after: { version: 1, status: 'scheduled', homeScore: null, awayScore: null },
    } as const;
    const { deps, as, db } = memoryGames({ games, grants, corrections: [reopened] });
    db.state.seasons = db.state.seasons.map((x) => ({ ...x, status: 'completed' }));
    const ids = async (account: string) => {
      const result = await listScoringOffers(as(account), { gameIds: every }, deps);
      return result.ok ? result.value.games.map((g) => g.gameId) : result.error.code;
    };
    expect(await ids(ownerId)).toEqual([gameUuid(1)]);
    expect(await ids(schedulerId)).toEqual([gameUuid(1)]);
    // A scorekeeper, the league's or the program's, is refused there (season-archived).
    expect(await ids(scorekeeperId)).toEqual([]);
    expect(await ids(programScorekeeperId)).toEqual([]);
  });

  it('offers the games still to be decided, in the order asked, with how each is recorded', async () => {
    expect(await offers(scorekeeperId, [gameUuid(3), ...every])).toEqual([
      {
        gameId: gameUuid(3),
        recording: 'box-score',
        finalScoreOnly: false,
        live: true,
        fill: false,
      },
      { gameId: gameUuid(1), recording: 'live', finalScoreOnly: false, live: true, fill: true },
      {
        gameId: gameUuid(2),
        recording: 'final-score',
        finalScoreOnly: false,
        live: true,
        fill: true,
      },
      { gameId: gameUuid(9), recording: 'live', finalScoreOnly: false, live: true, fill: true },
    ]);
    // A scorekeeper of the other program only is offered that program's game only.
    expect(await offers(programScorekeeperId, every)).toEqual([
      { gameId: gameUuid(9), recording: 'live', finalScoreOnly: false, live: true, fill: true },
    ]);
  });

  it('answers for ids in any case, once each, and leaves out ids of no game here', async () => {
    const unknown = '01900000-0000-7000-8000-0000000bffff';
    expect(await offers(scorekeeperId, [gameUuid(1).toUpperCase(), gameUuid(1), unknown])).toEqual([
      { gameId: gameUuid(1), recording: 'live', finalScoreOnly: false, live: true, fill: true },
    ]);
    expect(await offers(scorekeeperId, [])).toEqual([]);
  });

  it('refuses a visitor and anyone who scores nowhere here, and so says nothing of any game', async () => {
    expect(await offers(null, every)).toBe('not-allowed');
    expect(await offers(editorId, every)).toBe('not-allowed');
  });

  it('offers nothing while the league is archived or suspended', async () => {
    for (const status of ['archived', 'suspended']) {
      expect(await offers(ownerId, every, { status })).toEqual([]);
    }
  });

  it('gives a scorekeeper only their assigned games where only assigned ones may score', async () => {
    const state = {
      settings: scoringRule('assignedOnly'),
      assignments: [{ gameId: gameUuid(2), accountId: scorekeeperId }],
    };
    expect(await offers(scorekeeperId, every, state)).toEqual([
      {
        gameId: gameUuid(2),
        recording: 'final-score',
        finalScoreOnly: false,
        live: true,
        fill: true,
      },
    ]);
    // A scheduler and the owner score any game, assigned or not.
    expect(await offers(schedulerId, every, state)).toHaveLength(4);
    expect(await offers(ownerId, every, state)).toHaveLength(4);
  });

  describe("from the start of the game's own day in the league's time zone (S-70)", () => {
    /** Which of `day`'s games are offered to the owner with the clock at `now` in `timeZone`. */
    async function offeredAt(timeZone: string, now: string, day: readonly GameRecord[]) {
      const listed = await offers(
        ownerId,
        day.map((g) => g.id),
        { games: day, timeZone, now },
      );
      return Array.isArray(listed) ? listed.map((o) => o.gameId) : listed;
    }
    const at = (n: number, startsAt: string | null, fields: Partial<GameRecord> = {}) =>
      game(n, { captureMode: 'live', startsAt, ...fields });

    it('offers a game at 23:50 tonight all day, and one at 00:10 tomorrow not before its day', async () => {
      // Chicago in December is six hours behind UTC: 23:50 there is the next day in UTC.
      const tonight = at(1, '2026-12-07T05:50:00.000Z');
      const tomorrow = at(2, '2026-12-07T06:10:00.000Z');
      const zone = 'America/Chicago';
      // Just after the league's midnight, at noon, and at 23:55, when UTC's day is already the 7th.
      for (const now of [
        '2026-12-06T06:01:00.000Z',
        '2026-12-06T18:00:00.000Z',
        '2026-12-07T05:55:00.000Z',
      ]) {
        expect(await offeredAt(zone, now, [tonight, tomorrow]), now).toEqual([tonight.id]);
      }
      // From the league's midnight, tomorrow's game is today's.
      expect(await offeredAt(zone, '2026-12-07T06:00:00.000Z', [tonight, tomorrow])).toEqual([
        tonight.id,
        tomorrow.id,
      ]);
    });

    it("offers yesterday's game that still has no result, and never one days ahead or with no date", async () => {
      const zone = 'America/Chicago';
      const yesterday = at(1, '2026-12-06T01:00:00.000Z'); // 19:00 on the 5th there
      const lastWeek = at(2, '2026-11-29T01:00:00.000Z', { captureMode: 'final' });
      const live = at(3, '2026-12-05T02:00:00.000Z', { status: 'live' });
      const noDate = at(4, null);
      const liveNoDate = at(5, null, { status: 'live' });
      const inThreeDays = at(6, '2026-12-09T18:00:00.000Z');
      const decided = finalGame(7, { captureMode: 'live', startsAt: '2026-12-06T01:00:00.000Z' });
      const day = [yesterday, lastWeek, live, noDate, liveNoDate, inThreeDays, decided];
      expect(await offeredAt(zone, '2026-12-06T18:00:00.000Z', day)).toEqual([
        yesterday.id,
        lastWeek.id,
        live.id,
        liveNoDate.id,
      ]);
    });

    it('offers both ways on a game of today, Live only on one under way, and only Fill in stats once its day has passed (S-222)', async () => {
      const zone = 'America/Chicago';
      const tonight = at(1, '2026-12-07T01:00:00.000Z'); // 19:00 on the 6th there
      const yesterday = at(2, '2026-12-06T01:00:00.000Z', { captureMode: 'box' });
      const live = at(3, '2026-12-05T02:00:00.000Z', { status: 'live' });
      const day = [tonight, yesterday, live];
      const listed = await offers(
        ownerId,
        day.map((g) => g.id),
        { games: day, timeZone: zone, now: '2026-12-06T18:00:00.000Z' },
      );
      expect(
        Array.isArray(listed) ? listed.map((o) => [o.gameId, o.live, o.fill]) : listed,
      ).toEqual([
        [tonight.id, true, true],
        [yesterday.id, false, true],
        [live.id, true, false],
      ]);
    });

    it('keeps Live, not Fill in stats, on a game with line-ups set before midnight, and lets a late game go Live until 06:00 (T-851)', async () => {
      const zone = 'America/Chicago';
      const lineups = at(1, '2026-12-06T05:40:00.000Z'); // 23:40 on the 5th there
      const late = at(2, '2026-12-06T05:00:00.000Z', { captureMode: 'final' }); // 23:00
      const ahead = at(3, '2026-12-09T01:00:00.000Z');
      const day = [lineups, late, ahead];
      const ask = async (now: string, anyDay?: true) => {
        const { deps, as } = memoryGames({
          games: day,
          grants,
          tracked: [lineups.id],
          timeZone: zone,
          now,
        });
        const ids = day.map((g) => g.id);
        const listed = await listScoringOffers(as(ownerId), { gameIds: ids, anyDay }, deps);
        if (!listed.ok) throw new Error('refused');
        return listed.value.games.map((o) => [o.gameId, o.live, o.fill]);
      };
      // 00:30 on the 6th there: both still go Live; the one with line-ups only Live.
      expect(await ask('2026-12-06T06:30:00.000Z')).toEqual([
        [lineups.id, true, false],
        [late.id, true, true],
      ]);
      // 06:00: the late game's day has passed; the one with line-ups is still under way.
      expect(await ask('2026-12-06T12:00:00.000Z')).toEqual([
        [lineups.id, true, false],
        [late.id, false, true],
      ]);
      // The tracker's address asks of any day: the game ahead is in the reply too.
      expect(await ask('2026-12-06T12:00:00.000Z', true)).toEqual([
        [lineups.id, true, false],
        [late.id, false, true],
        [ahead.id, true, true],
      ]);
    });

    // Step 2.174 (S-331): live stats switched off, a game not yet under way offers only
    // "Fill in stats"; one with line-ups set, or being played, is still finished live.
    it('offers no game Live while live stats are off, but one already under way, and again once on', async () => {
      const zone = 'America/Chicago';
      const tonight = at(1, '2026-12-07T01:00:00.000Z');
      const lineups = at(2, '2026-12-07T00:00:00.000Z');
      const live = at(3, '2026-12-05T02:00:00.000Z', { status: 'live' });
      const day = [tonight, lineups, live];
      const ask = async (on: boolean) => {
        const { deps, as } = memoryGames({
          games: day,
          grants,
          tracked: [lineups.id],
          timeZone: zone,
          now: '2026-12-06T18:00:00.000Z',
          settings: liveStatsSwitch(on),
        });
        const ids = day.map((g) => g.id);
        const listed = await listScoringOffers(as(ownerId), { gameIds: ids }, deps);
        if (!listed.ok) throw new Error('refused');
        return [listed.value.liveStatsOff, listed.value.games.map((o) => [o.live, o.fill])];
      };
      expect(await ask(false)).toEqual([
        true,
        [
          [false, true],
          [true, false],
          [true, false],
        ],
      ]);
      expect(await ask(true)).toEqual([
        false,
        [
          [true, true],
          [true, false],
          [true, false],
        ],
      ]);
    });

    it('keeps to the league’s own day on the day its clocks go back', async () => {
      // 1 November 2026 in Chicago: 02:00 summer time becomes 01:00 winter time, so the day
      // is 25 hours long; its midnight is 05:00 UTC and the next one 06:00 UTC.
      const zone = 'America/Chicago';
      const early = at(1, '2026-11-01T05:30:00.000Z'); // 00:30 summer time
      const late = at(2, '2026-11-02T05:50:00.000Z'); // 23:50 winter time
      const next = at(3, '2026-11-02T06:10:00.000Z'); // 00:10 on the 2nd
      const games = [early, late, next];
      // At 00:05 summer time and at 23:55 winter time, both the 1st there.
      for (const now of ['2026-11-01T05:05:00.000Z', '2026-11-02T05:55:00.000Z']) {
        expect(await offeredAt(zone, now, games), now).toEqual([early.id, late.id]);
      }
      // Not before the league's midnight: at 23:55 on 31 October, nothing of the 1st.
      expect(await offeredAt(zone, '2026-11-01T04:55:00.000Z', games)).toEqual([]);
    });

    it('takes the league’s day, not UTC’s, east of UTC too', async () => {
      // Tokyo is nine hours ahead: 01:00 on the 7th there is still the 6th in UTC.
      const zone = 'Asia/Tokyo';
      const now = '2026-12-06T16:00:00.000Z';
      const todayThere = at(1, '2026-12-07T10:00:00.000Z'); // 19:00 on the 7th there
      const tomorrowThere = at(2, '2026-12-07T15:10:00.000Z'); // 00:10 on the 8th there
      expect(await offeredAt(zone, now, [todayThere, tomorrowThere])).toEqual([todayThere.id]);
      // With UTC as the league's zone, the same moment offers neither: both are days ahead.
      expect(await offeredAt('UTC', now, [todayThere, tomorrowThere])).toEqual([]);
    });
  });

  it('takes no more games than its limit at once', async () => {
    const many = Array.from({ length: scoringOffersLimit + 1 }, (_, i) => gameUuid(100 + i));
    expect(await offers(ownerId, many)).toBe('invalid-input');
  });

  it("follows the scoring commands' own rule for every role, program and assignment", async () => {
    const revoked: Grant = { ...scorekeeperGrant, revokedAt: '2026-12-06T17:00:00.000Z' };
    const coachId = '01900000-0000-7000-8000-0000000000a5';
    const coachGrant: Grant = {
      ...scorekeeperGrant,
      id: '01900000-0000-7000-8000-0000000000f6',
      accountId: coachId,
      role: 'coach',
      scope: { type: 'team', id: 't1' },
    };
    // Both programs' games, still to be played, recorded live.
    const open = [game(1, { captureMode: 'live' }), game(9, { seasonId: otherSeasonId })];
    const accounts = [
      ownerId,
      scorekeeperId,
      schedulerId,
      editorId,
      programAdminId,
      programScorekeeperId,
      coachId,
    ];
    let compared = 0;
    for (const rule of ['anyScorekeeper', 'assignedOnly'] as const) {
      for (const withRevoked of [false, true]) {
        for (const assignedTo of [[], [1], [9], [1, 9]]) {
          for (const account of accounts) {
            const state: Partial<MemoryGames> = {
              games: open,
              grants: [
                ...grants.filter((g) => !(withRevoked && g === scorekeeperGrant)),
                ...(withRevoked ? [revoked] : []),
                coachGrant,
              ],
              settings: scoringRule(rule),
              assignments: assignedTo.map((n) => ({ gameId: gameUuid(n), accountId: account })),
            };
            const { deps, as } = memoryGames(state);
            const listed = await listScoringOffers(
              as(account),
              { gameIds: open.map((g) => g.id) },
              deps,
            );
            const offered = listed.ok ? listed.value.games.map((o) => o.gameId) : [];
            for (const g of open) {
              const label = `${account} ${rule} revoked:${withRevoked} assigned:${assignedTo} ${g.id}`;
              const [commands, oneRule] = await deps.transaction(as(account), async (tx) => {
                const holder = await accessOfAccount(tx, account);
                const programId = g.seasonId === otherSeasonId ? 'p2' : 'p1';
                return [
                  await mayScoreGame(as(account), tx, g.id),
                  holder !== undefined &&
                    mayScoreUnder(
                      holder,
                      { type: 'program', id: programId },
                      await scoringRuleOf(tx),
                      assignedTo.includes(g.id === gameUuid(1) ? 1 : 9),
                    ),
                ] as const;
              });
              expect(offered.includes(g.id), label).toBe(commands);
              expect(oneRule, label).toBe(commands);
              compared += 1;
            }
          }
        }
      }
    }
    expect(compared).toBe(2 * 2 * 4 * accounts.length * open.length);
  });
});
