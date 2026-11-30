// What a shared link to a game previews with (step 2.134; P5 C-12): both teams, the score
// and the league's name. Read as a visitor, as the game's page is (T-87), so the preview
// says no more than the page does; a league the visitor may not see, or a game it does not
// have, gives nothing of its own (the layout's and the site's words stand). The picture with
// both teams waits for uploads (stage 3). No time is in it, so no time is written here
// (game-when.ts is the one place that writes one).
import { publicViewer, readGamePage, type PublicGameTruth } from '@srleagues/core';
import type { Metadata } from 'next';
import { webPorts } from '../../server/container.ts';
import { isGameIdFormat } from '../../server/league-api.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { leagueView } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { publicPlayerKey } from '../../server/player-key.ts';
import { gameTitle, gameTruthOf } from './build-game.ts';

/** A team as the preview names it: its name, and its score while the game is under way. */
export type PreviewSide = { readonly name: string; readonly score?: number | null | undefined };

/** The preview's sentence: the result once decided, the score while under way, else the two teams. */
export function gamePreviewSentence(
  scoreboard: { readonly away: PreviewSide; readonly home: PreviewSide },
  truth: PublicGameTruth,
  leagueName: string,
): string {
  const { away, home } = scoreboard;
  const teams = { away: away.name, home: home.name, league: leagueName };
  if (truth.result !== null) {
    return t('page.preview.gameFinal', {
      ...teams,
      awayScore: truth.result.away,
      homeScore: truth.result.home,
    });
  }
  if (truth.state === 'live' && typeof away.score === 'number' && typeof home.score === 'number') {
    return t('page.preview.gameLive', { ...teams, awayScore: away.score, homeScore: home.score });
  }
  return t('page.preview.game', teams);
}

/** The game page's metadata: "Away at Home" before the league's name, and its preview. */
export async function gamePreview(league: string, game: string): Promise<Metadata> {
  const view = await leagueView(league, 'site');
  if (view === null || !isGameIdFormat(game)) return {};
  const addressee = view.context.league;
  const { tracker, publicSchedule } = await webPorts();
  const [page, clock, site] = await Promise.all([
    tracker.gameReadsOf(addressee.id, ({ store, audience, policy }) =>
      readGamePage(
        store,
        { gameId: game },
        { leagueId: addressee.id, viewer: publicViewer(addressee.id), audience, policy },
        publicPlayerKey,
      ),
    ),
    publicSchedule.clockOf(addressee.id),
    siteOfThisRequest(addressee.id, addressee.slug),
  ]);
  if (!page.ok) return {};
  const name = gameTitle(page.value);
  const title = t('page.title', { page: name, league: site.name });
  const sentence = gamePreviewSentence(
    page.value.scoreboard,
    gameTruthOf(page.value, clock),
    site.name,
  );
  return {
    title: name,
    description: sentence,
    openGraph: { title, description: sentence, siteName: site.name, type: 'website' },
    twitter: { card: 'summary', title, description: sentence },
  };
}
