import { describe, expect, it } from 'vitest';
import type { BracketGame, PlacedSlot } from '../bracket.ts';
import {
  gameUuid,
  memoryScheduling,
  ownerId,
  schedulerGrant,
  schedulerId,
  seasonId,
  teamUuid,
} from '../memory-scheduling.test-helper.ts';
import { getBracket } from './get-bracket.ts';
import { setBracket } from './set-bracket.ts';

const [a, b, c, d] = [1, 2, 3, 4].map(teamUuid) as [string, string, string, string];

// Four teams: seeds 1 v 4 and 2 v 3, the winners in the final.
const fourTeams: PlacedSlot[] = [
  {
    round: 1,
    position: 1,
    home: { kind: 'seed', seed: 1 },
    away: { kind: 'seed', seed: 4 },
    gameId: gameUuid(1),
  },
  {
    round: 1,
    position: 2,
    home: { kind: 'seed', seed: 2 },
    away: { kind: 'seed', seed: 3 },
    gameId: gameUuid(2),
  },
  {
    round: 2,
    position: 1,
    home: { kind: 'winner', round: 1, position: 1 },
    away: { kind: 'winner', round: 1, position: 2 },
    gameId: gameUuid(3),
  },
];

const game = (
  n: number,
  home: string,
  away: string,
  fields: Partial<BracketGame> = {},
): BracketGame => ({
  id: gameUuid(n),
  status: 'scheduled',
  homeTeamId: home,
  awayTeamId: away,
  homeScore: null,
  awayScore: null,
  ...fields,
});
const final = (homeScore: number, awayScore: number) =>
  ({ status: 'final', homeScore, awayScore }) as const;

function world() {
  return memoryScheduling({
    teamIds: [a, b, c, d],
    seeds: [a, b, c, d],
    bracketGames: [game(1, a, d), game(2, b, c), game(3, a, b)],
  });
}

describe('setBracket and getBracket', () => {
  it('lays out a four-team bracket that fills itself as games go final', async () => {
    const { db, deps, as } = world();
    expect(await setBracket(as(ownerId), { seasonId, slots: fourTeams }, deps)).toMatchObject({
      ok: true,
      value: { slots: 3 },
    });
    const read = async () => {
      const result = await getBracket(as(ownerId), { seasonId }, deps);
      if (!result.ok) throw new Error('not read');
      return result.value.filled.map((f) => [f.slotId, f.home, f.away, f.winner]);
    };
    expect(await read()).toEqual([
      ['1-1', a, d, null],
      ['1-2', b, c, null],
      ['2-1', null, null, null],
    ]);
    db.state.bracketGames = [
      game(1, a, d, final(50, 40)),
      game(2, b, c, final(30, 41)),
      game(3, a, c),
    ];
    expect(await read()).toEqual([
      ['1-1', a, d, a],
      ['1-2', b, c, c],
      ['2-1', a, c, null],
    ]);
    db.state.bracketGames[2] = game(3, a, c, final(60, 61));
    expect((await read())[2]).toEqual(['2-1', a, c, c]);
    expect(db.state.activity.map((e) => e.action)).toEqual(['scheduling.set_bracket']);
  });

  it('empties the slot after a reopened game and says so when that slot was already played', async () => {
    const { db, deps, as } = world();
    await setBracket(as(ownerId), { seasonId, slots: fourTeams }, deps);
    db.state.bracketGames = [
      game(1, a, d, final(50, 40)),
      game(2, b, c),
      game(3, a, c, final(60, 61)),
    ];
    const result = await getBracket(as(ownerId), { seasonId }, deps);
    expect(result.ok && result.value.filled[2]).toEqual({
      slotId: '2-1',
      home: a,
      away: null,
      winner: null,
    });
    expect(result.ok && result.value.waitingAfterReopen).toEqual(['2-1']);
  });

  it('refuses a layout that feeds a slot from its own round, a stranger team or game', async () => {
    const { db, deps, as } = world();
    const loop: PlacedSlot[] = [
      { ...fourTeams[0]!, home: { kind: 'winner', round: 1, position: 2 } },
      fourTeams[1]!,
    ];
    expect(await setBracket(as(ownerId), { seasonId, slots: loop }, deps)).toMatchObject({
      error: { code: 'bracket-unsound', problems: [{ code: 'slot-not-earlier', slotId: '1-1' }] },
    });
    const stranger = teamUuid(9);
    const withStranger: PlacedSlot[] = [
      { ...fourTeams[0]!, home: { kind: 'team', teamId: stranger } },
    ];
    expect(await setBracket(as(ownerId), { seasonId, slots: withStranger }, deps)).toMatchObject({
      error: { code: 'team-not-in-season', teamId: stranger },
    });
    const withGame: PlacedSlot[] = [{ ...fourTeams[0]!, gameId: gameUuid(9) }];
    expect(await setBracket(as(ownerId), { seasonId, slots: withGame }, deps)).toMatchObject({
      error: { code: 'game-not-in-season', gameId: gameUuid(9) },
    });
    expect(db.state.bracket).toEqual([]);
  });

  it('refuses an archived season, an archived league, and people without the permission', async () => {
    const archived = world();
    archived.db.state.seasons = [{ id: seasonId, programId: 'p', status: 'completed' }];
    expect(
      await setBracket(archived.as(ownerId), { seasonId, slots: fourTeams }, archived.deps),
    ).toMatchObject({ error: { code: 'season-archived' } });
    expect(archived.db.state.bracket).toEqual([]);
    const league = world();
    league.db.state.status = 'archived';
    expect(
      await setBracket(league.as(ownerId), { seasonId, slots: [] }, league.deps),
    ).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(await getBracket(league.as(ownerId), { seasonId }, league.deps)).toMatchObject({
      ok: true,
    });
    const { deps, as } = memoryScheduling({
      grants: [{ ...schedulerGrant, scope: { type: 'program', id: 'another-program' } }],
    });
    expect(await setBracket(as(schedulerId), { seasonId, slots: [] }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(await getBracket(as(schedulerId), { seasonId }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
    expect(await getBracket(as('someone'), { seasonId }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
  });

  it('takes the bracket away with an empty layout', async () => {
    const { db, deps, as } = world();
    await setBracket(as(ownerId), { seasonId, slots: fourTeams }, deps);
    await setBracket(as(ownerId), { seasonId, slots: [] }, deps);
    expect(db.state.bracket).toEqual([]);
  });
});
