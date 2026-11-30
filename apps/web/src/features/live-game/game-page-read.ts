// A game's page and its link preview read the game once per request (step 2.134, review
// M3): the page's `generateMetadata` and the page itself both call `gamePageReadOf`, and
// React's `cache` hands the second call the first one's answer within the same request.
// Nothing is kept between requests, so nothing can go stale or cross leagues: the key is
// the league's id and the game's id, read as a visitor (T-87).
import { publicViewer, readGamePage, readGameSnapshot } from '@srleagues/core';
import { cache } from 'react';
import { webPorts } from '../../server/container.ts';
import { publicPlayerKey } from '../../server/player-key.ts';

/** The game, its snapshot, the league's clock and the schedule's facts of the game: one read. */
export const gamePageReadOf = cache(async (leagueId: string, game: string) => {
  const { tracker, publicSchedule } = await webPorts();
  // The game and the league's name settings in one snapshot (record 076), the snapshot
  // and the page one after another, as they share its one connection.
  const read = tracker.gameReadsOf(leagueId, async ({ store, audience, policy }) => {
    const viewing = { leagueId, viewer: publicViewer(leagueId), audience, policy };
    const shown = await readGameSnapshot(
      store,
      { gameId: game },
      viewing,
      tracker.clock.now(),
      publicPlayerKey,
    );
    return {
      snapshot: shown,
      page: await readGamePage(store, { gameId: game }, viewing, publicPlayerKey),
    };
  });
  const [{ snapshot, page }, clock, reopenMinutes] = await Promise.all([
    read,
    publicSchedule.clockOf(leagueId),
    publicSchedule.reopenMinutesOf(leagueId),
  ]);
  if (!snapshot.ok || !page.ok) return null;
  // Where the game is played and its number are the published schedule's to say (step
  // 2.39), as on the game's card; a game the schedule does not list shows neither. Only
  // this game's facts are read, not its whole season: this page is read again at every
  // "Show newer plays" of a game under way.
  const listed = await publicSchedule.gameFactsOf(
    leagueId,
    page.value.game.seasonId,
    page.value.game.id,
  );
  return { snapshot: snapshot.value, page: page.value, clock, reopenMinutes, listed };
});
