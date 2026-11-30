// A coin flip recorded in the made-up world is stamped by the world's own clock, not this
// computer's (step 2.222's fix round): the public note's date is the day the world records it.
import { describe, expect, it } from 'vitest';
import type { LeagueWorld } from './stand-in-world-state.ts';
import { worldStandingsStore } from './stand-in-world-standings.ts';
import { testWorld } from './stand-in-world.test-helper.ts';

describe('the made-up world’s coin flips', () => {
  it('records a flip at the world’s clock', async () => {
    const worldNow = new Date('2031-03-04T05:06:07.000Z');
    let league: LeagueWorld | undefined;
    testWorld(
      undefined,
      () => worldNow,
      (leagues) => {
        league = leagues.find((l) => l.teams.length >= 2);
      },
    );
    if (league === undefined) throw new Error('no league with two teams');
    const [first] = league.teams;
    const second = league.teams.find((t) => t.seasonId === first?.seasonId && t.id !== first?.id);
    if (first === undefined || second === undefined) throw new Error('no two teams of a season');
    const store = worldStandingsStore(league, () => worldNow);
    await store.addCoinFlip(first.seasonId, {
      teamIds: [first.id, second.id],
      method: 'drawn',
      note: null,
      accountId: 'made-up-owner',
    });
    expect(league.coinFlips.at(-1)?.recordedAt).toBe(worldNow.toISOString());
  });
});
