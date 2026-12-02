import { afterEach, describe, expect, it } from 'vitest';
import { standInLeagues } from './stand-in-cast.ts';
import { forgetStandInStatuses, standInStatusOf } from './stand-in-league-states.ts';
import { lockStandInLeague } from './stand-in-world-locked-league.ts';

const leagues = Object.values(standInLeagues);

describe('LOCAL_LOCKED_LEAGUE (step 2.167 fix 2)', () => {
  afterEach(() => forgetStandInStatuses());

  it('archives or suspends the named live league, the others as they were', () => {
    const others = leagues.filter((l) => l.slug !== 'north-valley').map(standInStatusOf);
    lockStandInLeague(leagues, 'north-valley:archived');
    expect(standInStatusOf(standInLeagues.live)).toBe('archived');
    expect(leagues.filter((l) => l.slug !== 'north-valley').map(standInStatusOf)).toEqual(others);
    forgetStandInStatuses();
    lockStandInLeague(leagues, 'north-valley:suspended');
    expect(standInStatusOf(standInLeagues.live)).toBe('suspended');
  });

  it('stops the app for a league that is not there, not live, or a state that is not a lock', () => {
    expect(() => lockStandInLeague(leagues, 'no-such-league:archived')).toThrow(
      /LOCAL_LOCKED_LEAGUE/,
    );
    expect(() => lockStandInLeague(leagues, 'quiet-pines:archived')).toThrow(/LOCAL_LOCKED_LEAGUE/);
    expect(() => lockStandInLeague(leagues, 'north-valley:draft')).toThrow(/LOCAL_LOCKED_LEAGUE/);
    expect(standInStatusOf(standInLeagues.live)).toBe('live');
  });
});
