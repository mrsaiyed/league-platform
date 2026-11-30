// What a shared link to a game previews with (step 2.134; P5 C-12): both teams, the score
// and the league's name. Read as a visitor, as the game's page is (T-87), so the preview
// says no more than the page does; a league the visitor may not see, or a game it does not
// have, gives nothing of its own (the layout's and the site's words stand). The picture with
// both teams waits for uploads (stage 3). No time is in it, so no time is written here
// (game-when.ts is the one place that writes one).
import type { PublicGameTruth } from '@srleagues/core';
import type { Metadata } from 'next';
import { isGameIdFormat } from '../../server/league-api.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { leagueView } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { notTherePreview } from '../shell/index.ts';
import { gameTitle, gameTruthOf } from './build-game.ts';
import { gamePageReadOf } from './game-page-read.ts';

/** A team as the preview names it: its name, and its score while the game is under way. */
export type PreviewSide = { readonly name: string; readonly score?: number | null | undefined };

/**
 * The preview's sentence, saying what the game's page says (review M1, M2, L7): the result
 * once decided, a forfeit as a forfeit, a game being corrected with its result as it stood
 * (S-47), a cancelled or postponed game as such, the score while under way, else the teams.
 */
export function gamePreviewSentence(
  scoreboard: { readonly away: PreviewSide; readonly home: PreviewSide },
  truth: PublicGameTruth,
  leagueName: string,
): string {
  const { away, home } = scoreboard;
  const teams = { away: away.name, home: home.name, league: leagueName };
  switch (truth.state) {
    case 'forfeit':
      return t('page.preview.gameForfeit', teams);
    case 'cancelled':
      return t('page.preview.gameCancelled', teams);
    case 'postponed':
      return t('page.preview.gamePostponed', teams);
    default:
      break;
  }
  if (truth.result !== null) {
    const scores = { ...teams, awayScore: truth.result.away, homeScore: truth.result.home };
    return truth.state === 'being-corrected'
      ? t('page.preview.gameCorrected', scores)
      : t('page.preview.gameFinal', scores);
  }
  if (truth.state === 'live' && typeof away.score === 'number' && typeof home.score === 'number') {
    return t('page.preview.gameLive', { ...teams, awayScore: away.score, homeScore: home.score });
  }
  return t('page.preview.game', teams);
}

/**
 * The game page's metadata: "Away at Home · League" as the whole title (`absolute`, so no
 * template can garble a name, review L4), and its preview. The game is read once with the
 * page itself (game-page-read.ts), and its truth worked out as the page works it out.
 */
export async function gamePreview(league: string, game: string): Promise<Metadata> {
  const view = await leagueView(league, 'site');
  if (view === null) return {};
  if (!isGameIdFormat(game)) return notTherePreview;
  const addressee = view.context.league;
  const [read, site] = await Promise.all([
    gamePageReadOf(addressee.id, game),
    siteOfThisRequest(addressee.id, addressee.slug),
  ]);
  if (read === null) return notTherePreview;
  const title = t('page.title', { page: gameTitle(read.page), league: site.name });
  const sentence = gamePreviewSentence(
    read.page.scoreboard,
    gameTruthOf(read.page, read.clock, read.listed?.localDate ?? null),
    site.name,
  );
  return {
    title: { absolute: title },
    description: sentence,
    openGraph: { title, description: sentence, siteName: site.name, type: 'website' },
    twitter: { card: 'summary', title, description: sentence },
  };
}
