import { describe, expect, it } from 'vitest';
import {
  editorGrant,
  editorId,
  finalGame,
  game,
  gameUuid,
  memoryGames,
  otherSeasonId,
  ownerId,
  programScorekeeperGrant,
  programScorekeeperId,
  scorekeeperGrant,
  scorekeeperId,
  scoringRule,
  seasonId,
  type MemoryGames,
} from '../memory-games.test-helper.ts';
import {
  earlierGamesPageSize,
  earlierRoundsLimit,
  listEarlierGames,
} from './list-earlier-games.ts';

// The league's today is 6 December (the stand-in keeps UTC).
const r1 = { id: '01900000-0000-7000-8000-0000000d0001', number: 1, label: null };
const r2 = { id: '01900000-0000-7000-8000-0000000d0002', number: 2, label: 'Week 2' };
const r9 = { id: '01900000-0000-7000-8000-0000000d0009', number: 1, label: null };
const games = [
  finalGame(1, { startsAt: '2026-11-08T18:00:00.000Z' }),
  finalGame(2, { startsAt: '2026-11-08T19:00:00.000Z' }),
  game(3, { startsAt: '2026-11-15T18:00:00.000Z', status: 'postponed' }),
  finalGame(4, { startsAt: '2026-11-15T19:00:00.000Z' }),
  // Still waiting for a result: under "Needs a result", not here.
  game(5, { startsAt: '2026-11-15T20:00:00.000Z' }),
  // A make-up game in no round; today's final; the other program's.
  finalGame(6, { startsAt: '2026-11-20T18:00:00.000Z' }),
  finalGame(7, { startsAt: '2026-12-06T09:00:00.000Z' }),
  finalGame(8, { startsAt: '2026-11-01T18:00:00.000Z', seasonId: otherSeasonId }),
];
const rounds = {
  [gameUuid(1)]: r1,
  [gameUuid(2)]: r1,
  [gameUuid(3)]: r2,
  [gameUuid(4)]: r2,
  [gameUuid(5)]: r2,
  [gameUuid(7)]: r2,
  [gameUuid(8)]: r9,
};
const grants = [scorekeeperGrant, editorGrant, programScorekeeperGrant];

async function earlier(
  account: string,
  round?: string,
  state: Partial<MemoryGames> = {},
  before?: string,
) {
  const { deps, as } = memoryGames({ games, grants, rounds, ...state });
  const input = {
    ...(round === undefined ? {} : { round }),
    ...(before === undefined ? {} : { before }),
  };
  const result = await listEarlierGames(as(account), input, deps);
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

describe('listEarlierGames', () => {
  it('offers the rounds of earlier games, latest played first, and shows every earlier game at once, newest first', async () => {
    const value = await earlier(ownerId);
    expect(value.round).toBeNull();
    expect(value.older).toBeNull();
    expect(value.games.map((g) => g.id)).toEqual([6, 4, 3, 2, 1, 8].map(gameUuid));
    expect(value.moreRounds).toBe(false);
    expect(value.rounds.map((r) => [r.key, r.games, r.firstDay, r.lastDay])).toEqual([
      [`s-${seasonId}`, 1, '2026-11-20', '2026-11-20'],
      [`r-${r2.id}`, 2, '2026-11-15', '2026-11-15'],
      [`r-${r1.id}`, 2, '2026-11-08', '2026-11-08'],
      [`r-${r9.id}`, 1, '2026-11-01', '2026-11-01'],
    ]);
    expect(value.rounds[1]).toMatchObject({ seasonId, roundId: r2.id, number: 2, label: 'Week 2' });
  });

  it('keeps the list to a round chosen, newest first, and to every round for a key it does not offer', async () => {
    const value = await earlier(ownerId, `r-${r2.id}`);
    expect(value.round?.key).toBe(`r-${r2.id}`);
    expect(value.games.map((g) => [g.id, g.status])).toEqual([
      [gameUuid(4), 'final'],
      [gameUuid(3), 'postponed'],
    ]);
    expect((await earlier(ownerId, `s-${seasonId}`)).games.map((g) => g.id)).toEqual([gameUuid(6)]);
    for (const wrong of ['', 'r-nothing', `r-${gameUuid(1)}`, `s-${otherSeasonId}`]) {
      const all = await earlier(ownerId, wrong);
      expect(all.round, wrong).toBeNull();
      expect(all.games, wrong).toHaveLength(6);
    }
  });

  it('pages by start then id, newest first, the next page older than the last one shown', async () => {
    // Two games at each minute, so the id decides between games that start together.
    const count = earlierGamesPageSize * 2 + 3;
    const many = Array.from({ length: count }, (_, i) =>
      finalGame(100 + i, {
        startsAt: new Date(Date.UTC(2026, 10, 1, 8) + Math.floor(i / 2) * 60_000).toISOString(),
      }),
    );
    const state = { games: many, rounds: Object.fromEntries(many.map((g) => [g.id, r1])) };
    const newestFirst = many.map((g) => g.id).reverse();
    const seen: string[] = [];
    let before: string | undefined;
    for (let page = 0; page < 3; page += 1) {
      const value = await earlier(ownerId, undefined, state, before);
      seen.push(...value.games.map((g) => g.id));
      expect(value.games.length).toBe(page < 2 ? earlierGamesPageSize : 3);
      expect(value.older).toBe(page < 2 ? (value.games.at(-1)?.id ?? 'none') : null);
      before = value.older ?? undefined;
    }
    expect(seen).toEqual(newestFirst);
    // With a round chosen too; and an id of no game gives an empty page, not the first.
    const inRound = await earlier(ownerId, `r-${r1.id}`, state, newestFirst[4]);
    expect(inRound.games.map((g) => g.id)).toEqual(newestFirst.slice(5, 5 + earlierGamesPageSize));
    expect((await earlier(ownerId, undefined, state, gameUuid(9999))).games).toEqual([]);
    // Anything that is not an id is read as no page asked for: the newest.
    expect((await earlier(ownerId, undefined, state, 'not-an-id')).games[0]?.id).toBe(
      newestFirst[0],
    );
  });

  it("gives a scorekeeper only what they may score, and a program's scorekeeper its program", async () => {
    const settings = scoringRule('assignedOnly');
    const assignments = [{ gameId: gameUuid(4), accountId: scorekeeperId }];
    const theirs = await earlier(scorekeeperId, `r-${r2.id}`, { settings, assignments });
    expect(theirs.rounds.map((r) => [r.key, r.games])).toEqual([[`r-${r2.id}`, 1]]);
    expect(theirs.games.map((g) => g.id)).toEqual([gameUuid(4)]);
    // A round with none of theirs is not offered: their games are listed, and only theirs.
    const notTheirs = await earlier(scorekeeperId, `r-${r1.id}`, { settings, assignments });
    expect(notTheirs.round).toBeNull();
    expect(notTheirs.games.map((g) => g.id)).toEqual([gameUuid(4)]);
    const program = await earlier(programScorekeeperId, `r-${r1.id}`);
    expect(program.rounds.map((r) => r.key)).toEqual([`r-${r9.id}`]);
    expect(program.round).toBeNull();
    expect(program.games.map((g) => g.id)).toEqual([gameUuid(8)]);
  });

  // The review's M1: the rounds are counted from the person's own games, then cut.
  it("still offers a program scorekeeper's older round behind more rounds than the limit of another program", async () => {
    const hours = (i: number) => new Date(Date.UTC(2026, 10, 1, 8) + i * 3_600_000).toISOString();
    const newer = Array.from({ length: earlierRoundsLimit }, (_, i) =>
      finalGame(100 + i, { startsAt: hours(i) }),
    );
    const roundOf = (i: number) => ({
      id: `01900000-0000-7000-8000-0000000e${String(i).padStart(4, '0')}`,
      number: i + 1,
      label: null,
    });
    const theirs = finalGame(950, {
      startsAt: '2026-10-01T18:00:00.000Z',
      seasonId: otherSeasonId,
    });
    const state = {
      games: [...newer, theirs],
      rounds: {
        ...Object.fromEntries(newer.map((g, i) => [g.id, roundOf(i)])),
        [theirs.id]: r9,
      },
    };
    const program = await earlier(programScorekeeperId, `r-${r9.id}`, state);
    expect(program.rounds.map((r) => [r.key, r.games])).toEqual([[`r-${r9.id}`, 1]]);
    expect(program.moreRounds).toBe(false);
    expect(program.games.map((g) => g.id)).toEqual([gameUuid(950)]);
    const owner = await earlier(ownerId, undefined, state);
    expect(owner.rounds).toHaveLength(earlierRoundsLimit);
    expect(owner.moreRounds).toBe(true);
  });

  it("still shows an assigned-only scorekeeper's game behind more games than a page", async () => {
    const many = Array.from({ length: earlierGamesPageSize + 3 }, (_, i) =>
      finalGame(100 + i, {
        startsAt: new Date(Date.UTC(2026, 10, 1, 8) + i * 60_000).toISOString(),
      }),
    );
    const first = gameUuid(100);
    const value = await earlier(scorekeeperId, `r-${r1.id}`, {
      games: many,
      rounds: Object.fromEntries(many.map((g) => [g.id, r1])),
      settings: scoringRule('assignedOnly'),
      assignments: [{ gameId: first, accountId: scorekeeperId }],
    });
    expect(value.rounds.map((r) => r.games)).toEqual([1]);
    expect(value.games.map((g) => g.id)).toEqual([first]);
    expect(value.older).toBeNull();
  });

  it('says whether the person sees every game, so an empty list speaks only of theirs', async () => {
    const settings = scoringRule('assignedOnly');
    expect((await earlier(ownerId)).seesEveryGame).toBe(true);
    expect((await earlier(scorekeeperId)).seesEveryGame).toBe(true);
    expect((await earlier(scorekeeperId, `r-${r1.id}`, { settings })).seesEveryGame).toBe(false);
    expect((await earlier(programScorekeeperId)).seesEveryGame).toBe(false);
  });

  it('refuses anyone who scores nowhere, and a visitor', async () => {
    const { deps, as } = memoryGames({ games, grants, rounds });
    expect(await listEarlierGames(as(editorId), {}, deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(await listEarlierGames(as(null), {}, deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
  });
});
