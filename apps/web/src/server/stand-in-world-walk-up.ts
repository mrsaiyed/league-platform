// LOCAL_WALK_UP (step 2.129 part 2). FOR LOCAL WORK AND TESTS ONLY. Gives the named made-up
// league one walk-up player as the world is made: a person added at a scorer's table, with
// no age recorded, on the first team of its current season. The made-up world has none
// unless a scorer adds one at the table, so this is how a browser test sees the admin
// home's "walk-up players to review" line.
import type { LeagueWorld } from './stand-in-world-state.ts';

/** The made-up walk-up's person id: fixed, so a test can find it. */
export const walkUpPersonId = '0a0d0a7e-0000-4000-8000-000000000229';

/** Adds the walk-up; a league that is not there, or has no team and game to join, stops the app. */
export function addWalkUp(leagues: LeagueWorld[], slug: string): void {
  const league = leagues.find((l) => l.slug === slug);
  const seasonId = league?.currentSeasonId ?? null;
  const team = league?.teams.find((t) => t.seasonId === seasonId && !t.binned);
  const game = league?.games.find(
    (g) =>
      g.seasonId === seasonId &&
      !g.binned &&
      (g.homeTeamId === team?.id || g.awayTeamId === team?.id),
  );
  if (league === undefined || team === undefined || game === undefined) {
    throw new Error(
      `LOCAL_WALK_UP: no made-up league "${slug}" with a team and a game in its current season.`,
    );
  }
  league.people = [
    ...league.people,
    {
      id: walkUpPersonId,
      firstName: 'Walker',
      lastName: 'Upton',
      publicName: null,
      visibility: 'none',
      binned: false,
      version: 1,
      sensitive: { contactEmail: null, birthDate: null, isMinor: null },
      accountId: null,
      addedAtTable: true,
    },
  ];
  const mine = league.roster.filter((e) => e.teamId === team.id);
  league.roster = [
    ...league.roster,
    {
      id: '0a0d0a7e-0000-4000-8000-000000000230',
      teamId: team.id,
      personId: walkUpPersonId,
      jerseyNumber: '99',
      role: 'player',
      joinedOn: null,
      leftOn: null,
      sort: Math.max(-1, ...mine.map((e) => e.sort)) + 1,
      version: 1,
      addedAtGameId: game.id,
      needsReview: true,
    },
  ];
}
