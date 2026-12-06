// LOCAL_SIDE_AS_TEAM (step 2.342). FOR LOCAL WORK AND TESTS ONLY. Gives the named made-up
// league one tracked game brought over as the Al-Hadi transfer brings one (step 2.233,
// T-770): its away side kept as a team, its plays naming stand-ins who are no one, and the
// game ended. No screen makes such a game (only the transfer does), so this is how a
// browser test reopens one and picks a stand-in (S-393). The game is a copy of one still to
// be played, between the same teams; its plays go through the tracker's own door.
import {
  applyTrackerCommands,
  openScoringSession,
  releaseScoringSession,
  type CommandDeps,
  type TrackerTx,
} from '@srleagues/core';

import type { LeagueWorld } from './stand-in-world-state.ts';

/** The made-up game's id: fixed, so a test can find it. */
export const sideAsTeamGameId = '0a0d0a7e-0000-4000-8000-000000000342';

/** The away side's stand-ins, in the order they first play: no one's ids. */
export const sideAsTeamStandIns = [1, 2, 3, 4, 5].map(
  (n) => `0a0d0a7e-0000-4000-8000-00000034200${n}`,
);

const commandId = (n: number) => `0a0d0a7e-0000-4000-8000-0000003421${String(n).padStart(2, '0')}`;

/**
 * Adds the game, still to be played, and gives back how to play it once the world is made;
 * a league that is not there, or has no game to come with five numbered home players, stops
 * the app.
 */
export function addSideAsTeamGame(
  leagues: LeagueWorld[],
  slug: string,
): { readonly leagueId: string; readonly homeIds: readonly string[] } {
  const league = leagues.find((l) => l.slug === slug);
  const seasonId = league?.currentSeasonId ?? null;
  const homeOf = (teamId: string) =>
    (league?.roster ?? [])
      .filter((r) => r.teamId === teamId && r.leftOn === null && r.jerseyNumber !== null)
      .map((r) => r.personId);
  const model = league?.games.find(
    (g) =>
      g.seasonId === seasonId &&
      !g.binned &&
      g.status === 'scheduled' &&
      homeOf(g.homeTeamId).length >= 5,
  );
  if (league === undefined || model === undefined) {
    throw new Error(
      `LOCAL_SIDE_AS_TEAM: no made-up league "${slug}" with a game to come and five home players.`,
    );
  }
  league.games = [...league.games, { ...model, id: sideAsTeamGameId, number: null }];
  return { leagueId: league.leagueId, homeIds: homeOf(model.homeTeamId).slice(0, 5) };
}

/** Plays the game through the tracker's door as the transfer does, the away side a team, to its end. */
export async function playSideAsTeamGame(
  deps: CommandDeps<TrackerTx>,
  accountId: string,
  game: { readonly leagueId: string; readonly homeIds: readonly string[] },
): Promise<void> {
  const context = { leagueId: game.leagueId, accountId, requestId: 'side-as-team' };
  const gameId = sideAsTeamGameId;
  const opened = await openScoringSession(context, { gameId, deviceId: 'tracker-transfer' }, deps);
  if (!opened.ok || opened.value.status !== 'held-by-you') {
    throw new Error('LOCAL_SIDE_AS_TEAM: the made-up game could not be held.');
  }
  const [scorer = '', fouler = ''] = game.homeIds;
  const [standIn = ''] = sideAsTeamStandIns;
  const inputs = [
    { type: 'lineup', side: 'home', playerIds: [...game.homeIds] },
    { type: 'lineup', side: 'away', playerIds: sideAsTeamStandIns },
    { type: 'start' },
    { type: 'score', side: 'home', playerId: scorer, points: 2 },
    { type: 'score', side: 'away', playerId: standIn, points: 3 },
    { type: 'foul', side: 'home', playerId: fouler },
    { type: 'end' },
  ] as const;
  const at = Date.now();
  const result = await applyTrackerCommands(
    context,
    {
      gameId,
      protocolVersion: 2,
      sessionId: opened.value.sessionId,
      withoutMercyOrLastMinutes: true,
      sideAsTeam: 'away',
      commands: inputs.map((input, i) => ({ commandId: commandId(i + 1), at: at + i, input })),
    },
    deps,
  );
  if (!result.ok || result.value.results.some((r) => r.status !== 'accepted')) {
    throw new Error('LOCAL_SIDE_AS_TEAM: the made-up game’s plays were not all taken.');
  }
  // Let go of, so the scorer's device finds the game free and not held by another.
  const released = await releaseScoringSession(
    context,
    { gameId, sessionId: opened.value.sessionId },
    deps,
  );
  if (!released.ok) throw new Error('LOCAL_SIDE_AS_TEAM: the made-up game was not let go of.');
}
