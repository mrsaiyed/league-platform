// GET /api/v1/leagues/{leagueId}/scoring?games={id},{id}… (step 2.153; S-38, S-50; P7 §5.1):
// which of the games a public page shows the person signed in on this device may score, each
// with its two ways to score it (S-222: "Live" and "Fill in stats") and where they lead,
// and the buttons' words. The page's own script asks after the page has arrived
// (features/schedule-pages/scoring-offers.ts), so the page is the same for everyone who opens it and holds no trace of a button (T5 §4).
//
// The league comes from the address and the account from the session (league-api.ts), never
// from the request; the ids asked are only a question. A league its visitor may not see (a
// draft or a suspended one, mayOpenLeague, U-9) is "not found", exactly the answer for a
// league that does not exist or is in the bin, and the same as the other public read's (the
// snapshot, game-snapshot-endpoint.ts), so the answer never tells anyone a hidden league is
// there. Which games is games.list_scoring_offers' rule, the one the scoring commands enforce.
// A visitor, a session that no longer works, and anyone who scores nowhere in the league get
// no games and no words; nothing is said about a game the person may not score, nor whether
// it exists. Always private, never kept by a cache.
//
// With `correct={id}` (step 2.56, H5: the public pencil) it also says whether the person may
// put that one decided game right, and where: "Correct this result", leading to the game's
// reopen form in Games, the same door step 2.154 put on the games list (reopen-view.ts).
// Only the public game page asks it, after the page has arrived, so no page anyone could be
// served carries the pencil; whoever may not reopen the game hears nothing of it.
import {
  getBoxScoreSheet,
  gameAnchor,
  leagueUrl,
  listScoringOffers,
  readReopenOffer,
  mayOpenLeague,
  mayOpenTracker,
  scoringOffersLimit,
  type AccessHolder,
  type CommandContext,
  type ScoringOffer,
} from '@srleagues/core';
import type { CommandDeps, LeagueAddressee, TrackerTx } from '@srleagues/core';
import { sheetNeedsOffer, sheetReopenViewOf } from '../features/games-area/reopen-view.ts';
import type { ScoringOfferReply } from '../features/schedule-pages/index.ts';
import { commandContextOf, type LeagueRequestContext } from './context.ts';
import { isGameIdFormat, refusalAnswer, type ApiAnswer, type ApiRefusal } from './league-api.ts';
import { t } from './messages.ts';

const privately = { 'Cache-Control': 'private, no-store' } as const;
const answer = (body: ScoringOfferReply): ApiAnswer => ({ status: 200, body, headers: privately });

/**
 * "Not found", for a league that is not there, is in the bin, or may not be seen by this
 * person: the very answer the snapshot gives a hidden league (game-snapshot-endpoint.ts),
 * so this read and that one say the same.
 */
const notFound: ApiAnswer = {
  status: 404,
  body: { error: 'not-found' },
  headers: { 'Cache-Control': 'no-store' },
};

/** What the read needs from the web app's ports. */
export type ScoringOffersPorts = {
  /** What the account holds in the league, read fresh (T-75). */
  readonly accessOf: (context: CommandContext) => Promise<AccessHolder | undefined>;
  /** What the games commands run on, reached only once there is someone to ask for. */
  readonly games: () => CommandDeps<TrackerTx>;
};

/** A way to score a game, as the reply names it, and where it leads. */
type Way = { readonly kind: 'score' | 'enter'; readonly href: string };

/**
 * The two ways to score a game (S-222): "Live" leads to the tracker's opening screen,
 * "Fill in stats" to the game's box score grid in Games. The main one is the way the game
 * is set to be recorded (S-245): "Live" for a game set to live, else "Fill in stats". A game
 * being played offers "Live" only (it is ended in the tracker, S-46); a game still to play
 * whose day has passed offers "Fill in stats" only.
 */
export function offerWays(
  league: LeagueAddressee,
  offer: ScoringOffer,
): { readonly main: Way; readonly also: Way | undefined } {
  const live: Way = { kind: 'score', href: leagueUrl(league, 'score', { game: offer.gameId }) };
  const fill: Way = {
    kind: 'enter',
    // A sport with no tracker keeps no sheet (step 2.291): its score boxes on Games.
    href: offer.finalScoreOnly
      ? `${leagueUrl(league, 'admin-area', { area: 'games' })}#${gameAnchor(offer.gameId)}`
      : leagueUrl(league, 'admin-area', { area: 'games', subpath: [offer.gameId] }),
  };
  if (offer.live && (offer.recording === 'live' || !offer.fill)) {
    return { main: live, also: offer.fill ? fill : undefined };
  }
  return { main: fill, also: offer.live ? live : undefined };
}

/** The ids asked about, as the address gives them: games' ids only, at most the read's limit. */
export function askedGameIds(games: string | null): readonly string[] {
  const ids = (games ?? '')
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter(isGameIdFormat);
  return [...new Set(ids)].slice(0, scoringOffersLimit);
}

/**
 * The answer to the read, from the league request as league-api.ts resolved it with the
 * ports beside it (or why there is none), and the address's `games`.
 */
export async function scoringOffersRequest(
  resolved:
    | {
        readonly ok: true;
        readonly context: LeagueRequestContext;
        readonly ports: ScoringOffersPorts;
      }
    | { readonly ok: false; readonly refusal: ApiRefusal },
  games: string | null,
  correct: string | null = null,
): Promise<ApiAnswer> {
  // Every answer is private and never kept. "Not found" is the one exception: it says
  // exactly what the snapshot's says for a hidden league (no-store), so the two public
  // reads cannot be told apart.
  if (!resolved.ok) {
    if (resolved.refusal.status === 404) return notFound;
    return { ...refusalAnswer(resolved.refusal), headers: privately };
  }
  const { context, ports } = resolved;
  const holder =
    context.account === null ? undefined : await ports.accessOf(commandContextOf(context));
  // The league gate, as for the league's pages and the snapshot (U-9).
  if (!mayOpenLeague(context.league.status, holder)) return notFound;
  const none = answer({ games: [] });
  // Someone who holds no permission to score anywhere in the league (games.score, the one
  // games.list_scoring_offers asks for) is told nothing, and the games area is not reached:
  // every signed-in person's page asks, a coach's and a fan's too.
  if (context.account === null || !mayOpenTracker(holder)) return none;
  const gameIds = askedGameIds(games);
  const [corrected] = askedGameIds(correct);
  const pencil =
    corrected === undefined ? undefined : await correction(context, corrected, ports.games);
  if (gameIds.length === 0) return pencil === undefined ? none : answer({ games: [], pencil });
  const offers = await scoringOffers(context, gameIds, ports.games);
  if (pencil === undefined) return offers;
  return { ...offers, body: { ...(offers.body as ScoringOfferReply), pencil } };
}

/**
 * "Correct this result" on a decided game's public page, for someone who may reopen it by
 * either door (reopen-view.ts: the games list's own rule), leading to its reopen form; else
 * nothing. Every refusal (a game not theirs to score, not this league's, not decided) is
 * nothing too, so the answer never tells one game from another.
 */
async function correction(
  context: LeagueRequestContext,
  gameId: string,
  deps: () => CommandDeps<TrackerTx>,
): Promise<ScoringOfferReply['pencil']> {
  const command = commandContextOf(context);
  const read = await getBoxScoreSheet(command, { gameId }, deps());
  if (!read.ok) return undefined;
  const sheet = read.value;
  if (sheet.game.status !== 'final' && sheet.game.status !== 'forfeit') return undefined;
  const offer = sheetNeedsOffer(sheet)
    ? await readReopenOffer(command, { gameId }, deps()).then((o) => (o.ok ? o.value : undefined))
    : undefined;
  const view = sheetReopenViewOf(sheet, offer);
  // An overturned result leads to its page too, which says where to go (S-85).
  if (view.kind !== 'correct' && !(view.kind === 'who' && view.because === 'overturned')) {
    return undefined;
  }
  return {
    gameId,
    href: leagueUrl(context.league, 'admin-area', { area: 'games', subpath: [gameId] }),
    label: t('admin.games.correct'),
  };
}

/** The read for someone who may see the league and scores somewhere in it. */
async function scoringOffers(
  context: LeagueRequestContext,
  gameIds: readonly string[],
  deps: () => CommandDeps<TrackerTx>,
): Promise<ApiAnswer> {
  const none = answer({ games: [] });
  const listed = await listScoringOffers(commandContextOf(context), { gameIds }, deps());
  if (!listed.ok || listed.value.games.length === 0) return none;
  const league = context.league;
  return answer({
    games: listed.value.games.map((offer) => {
      const { main, also } = offerWays(league, offer);
      return { gameId: offer.gameId, ...main, ...(also === undefined ? {} : { also }) };
    }),
    words: {
      score: t('schedule.offer.score'),
      enter: t('schedule.offer.enter'),
      which: t('schedule.offer.which', { action: '{action}', away: '{away}', home: '{home}' }),
    },
  });
}
