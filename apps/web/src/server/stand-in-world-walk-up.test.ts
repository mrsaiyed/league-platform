import { describe, expect, it } from 'vitest';
import { standInSeedCast } from './stand-in-cast.ts';
import { walkUpIn } from './stand-in-world-clock.ts';
import { addWalkUp, walkUpPersonId } from './stand-in-world-walk-up.ts';
import { madeUpLeagues } from './stand-in-world-seed.ts';

describe('LOCAL_WALK_UP (step 2.129 part 2)', () => {
  it('gives the named league one walk-up of unknown age on a team of its current season', () => {
    const leagues = madeUpLeagues(standInSeedCast, new Date('2026-11-20T12:00:00Z'));
    const league = leagues.find((l) => l.slug === 'north-valley');
    expect(league?.people.filter((p) => walkUpIn(p, league.roster))).toEqual([]);
    addWalkUp(leagues, 'north-valley');
    const walkUps = league?.people.filter((p) => walkUpIn(p, league.roster)) ?? [];
    expect(walkUps.map((p) => p.id)).toEqual([walkUpPersonId]);
    const place = league?.roster.find((e) => e.personId === walkUpPersonId);
    const team = league?.teams.find((t) => t.id === place?.teamId);
    expect(team?.seasonId).toBe(league?.currentSeasonId);
    // A box score line in the game they were added at: the bin is refused (S-261).
    expect(league?.lines.filter((l) => l.personId === walkUpPersonId).map((l) => l.gameId)).toEqual(
      [place?.addedAtGameId],
    );
    // No other league is given one.
    const other = leagues.find((l) => l.slug !== 'north-valley');
    expect(other?.people.some((p) => p.id === walkUpPersonId)).toBe(false);
  });

  it('stops the app for a league that is not there', () => {
    const leagues = madeUpLeagues(standInSeedCast, new Date('2026-11-20T12:00:00Z'));
    expect(() => addWalkUp(leagues, 'no-such-league')).toThrow(/LOCAL_WALK_UP/);
  });
});
