import { describe, expect, it } from 'vitest';
import { standInSeedCast } from './stand-in-cast.ts';
import { madeUpLeagues } from './stand-in-world-seed.ts';
import { addUndatedGame, undatedGameId } from './stand-in-world-undated-game.ts';

const made = () => madeUpLeagues(standInSeedCast, new Date('2026-11-16T18:00:00Z'));

describe('LOCAL_UNDATED_GAME (step 2.129 fix 1)', () => {
  it('gives the named league one game in a round of its current season, with no time', () => {
    const leagues = made();
    const league = leagues.find((l) => l.slug === 'north-valley');
    if (league === undefined) throw new Error('no league');
    const before = league.games.length;
    const others = leagues.filter((l) => l !== league).map((l) => l.games.length);
    addUndatedGame(leagues, 'north-valley');
    expect(league.games).toHaveLength(before + 1);
    const game = league.games.find((g) => g.id === undatedGameId);
    expect(game?.seasonId).toBe(league.currentSeasonId);
    expect(league.rounds.some((r) => r.id === game?.roundId)).toBe(true);
    expect(game?.startsAt).toBeNull();
    expect(game?.binned).toBe(false);
    expect(leagues.filter((l) => l !== league).map((l) => l.games.length)).toEqual(others);
  });

  it('stops the app for a league that is not there', () => {
    expect(() => addUndatedGame(made(), 'no-such-league')).toThrow(/LOCAL_UNDATED_GAME/);
  });
});
