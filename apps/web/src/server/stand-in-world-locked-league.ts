// LOCAL_LOCKED_LEAGUE (step 2.167 fix 2). FOR LOCAL WORK AND TESTS ONLY. Archives or
// suspends the named made-up live league as the server starts, its current season and
// teams kept as they are: so a browser test sees a locked league that has something to
// lock (Teams' "Add a team", Schedule's rounds), which the cast's archived and suspended
// leagues, with no current season, do not show. Value: "<short name>:archived" or
// "<short name>:suspended". No screen can do it in one step.
import type { LeagueStatus } from '@srleagues/core';
import { setStandInStatus, standInStatusVersion } from './stand-in-league-states.ts';

type CastLeague = { readonly id: string; readonly slug: string; readonly status: LeagueStatus };

/** Locks the league; one that is not there, or is not live, stops the app. */
export function lockStandInLeague(leagues: readonly CastLeague[], value: string): void {
  const [slug, status] = value.split(':');
  const league = leagues.find((l) => l.slug === slug);
  if (league === undefined || league.status !== 'live') {
    throw new Error(`LOCAL_LOCKED_LEAGUE: no made-up live league "${String(slug)}" to lock.`);
  }
  if (status !== 'archived' && status !== 'suspended') {
    throw new Error(`LOCAL_LOCKED_LEAGUE: "${String(status)}" is not archived or suspended.`);
  }
  setStandInStatus(league.id, status, standInStatusVersion(league.id));
}
