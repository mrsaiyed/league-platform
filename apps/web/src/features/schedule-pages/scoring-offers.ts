// The "Live" and "Fill in stats" buttons of a public page (step 2.153, step 2.265; S-38, S-50, S-222), as the page's
// script reads them once the page has arrived: one small private read for the person signed
// in on this device (GET /api/v1/leagues/{leagueId}/scoring, scoring-offers-endpoint.ts). The
// buttons are never part of the page, which is the same for everyone who opens it (T5 §4):
// not their words, not where they lead. Every list of games on a page asks through the one
// shared reader, so a page makes one request (one per hundred games), a game asked by two
// lists is read once, and a game a list asks about later is read then. What it read lasts
// one view of the page only: once the page's last list has gone, it is dropped, so a page
// shown again (after Back, after signing out, by its link) asks again for whoever is signed
// in then. A read that fails leaves the page as it came, with no buttons; nothing on it
// waits for this. A page restored whole by the browser, or shown again, asks again, and an
// answer takes away a button it no longer gives (step 2.190).
import { z } from 'zod';
import { fill } from './game-link-text.ts';

/** Where a button leads: an address on this site, never another's. */
const ownAddress = z.string().refine((href) => href.startsWith('/') && !href.startsWith('//'));

/** The endpoint's answer: the games the person may score, and, with them, the buttons' words. */
export const scoringOfferReply = z.object({
  games: z.array(
    z.object({
      gameId: z.string(),
      /**
       * The main one of the two ways to score it (S-222, S-245). `score`: "Live", the
       * tracker's opening screen. `enter`: "Fill in stats", the game's box score grid in Games.
       */
      kind: z.enum(['score', 'enter']),
      href: ownAddress,
      /** The other way, when it is offered too: never "Live" once the game's day has passed. */
      also: z.object({ kind: z.enum(['score', 'enter']), href: ownAddress }).optional(),
    }),
  ),
  words: z.object({ score: z.string(), enter: z.string(), which: z.string() }).optional(),
  /**
   * Asked with `correct={id}` only (the public game page): "Correct this result" for the
   * person who may reopen that decided game, and where it leads (step 2.56, H5).
   */
  pencil: z.object({ gameId: z.string(), href: ownAddress, label: z.string() }).optional(),
});
export type ScoringOfferReply = z.infer<typeof scoringOfferReply>;
export type ScoringOffer = ScoringOfferReply['games'][number];
export type OfferWords = NonNullable<ScoringOfferReply['words']>;

/** What a page knows so far: the buttons by game id, and their words once any came. */
export type PageOffers = {
  readonly offers: ReadonlyMap<string, ScoringOffer>;
  readonly words: OfferWords | undefined;
};

export const noOffers: PageOffers = { offers: new Map(), words: undefined };

/** The most games one read asks about: what games.list_scoring_offers takes at once. */
export const offersAskedAtOnce = 100;

/** One read of the endpoint at `address` for these games: its answer, or null when it gave none. */
export type ReadOffers = (
  address: string,
  gameIds: readonly string[],
) => Promise<ScoringOfferReply | null>;

/** Hands a run to later, after the lists drawn at the same time have all asked. */
export type Later = (run: () => void) => void;

export type SharedScoringOffers = {
  /**
   * Asks for these games at `address` and hands `listener` what the page knows each time it
   * learns more (at once, when it already knows some). Returns the way to stop listening.
   */
  readonly ask: (
    address: string,
    gameIds: readonly string[],
    listener: (known: PageOffers) => void,
  ) => () => void;
  /**
   * Asks again about every game the page's lists still show (step 2.190): the page was
   * restored whole from the browser's back-forward memory, or came back into view, and the
   * person signed in may have changed. A game no longer offered loses its button.
   */
  readonly readAgain: () => void;
};

type Place = {
  readonly asked: Set<string>;
  readonly waiting: Set<string>;
  readonly offers: Map<string, ScoringOffer>;
  words: OfferWords | undefined;
  readonly listeners: Set<(known: PageOffers) => void>;
  planned: boolean;
};

/** The page's reader: one per page, shared by its lists. `read` is how one read is made. */
export function sharedScoringOffers(
  read: ReadOffers,
  later: Later = (run) => queueMicrotask(run),
): SharedScoringOffers {
  const places = new Map<string, Place>();
  const known = (place: Place): PageOffers => ({
    offers: new Map(place.offers),
    words: place.words,
  });
  async function readWaiting(address: string, place: Place) {
    place.planned = false;
    const ids = [...place.waiting];
    place.waiting.clear();
    let changed = false;
    for (let at = 0; at < ids.length; at += offersAskedAtOnce) {
      // Every list of this view has gone: nobody is left to read for.
      if (places.get(address) !== place) return;
      const piece = ids.slice(at, at + offersAskedAtOnce);
      const reply = await read(address, piece).catch(() => null);
      if (reply === null) continue;
      // The answer is the whole truth about the games it was asked: one it no longer offers
      // (signed out, a role lost, read again) loses its button (step 2.190).
      const offered = new Set(reply.games.map((offer) => offer.gameId));
      for (const id of piece) {
        if (!offered.has(id) && place.offers.delete(id)) changed = true;
      }
      for (const offer of reply.games) {
        if (JSON.stringify(place.offers.get(offer.gameId)) !== JSON.stringify(offer)) {
          changed = true;
        }
        place.offers.set(offer.gameId, offer);
      }
      if (reply.words !== undefined) place.words = reply.words;
    }
    // Told only of a change: a first read that offers nothing tells nobody.
    if (!changed || places.get(address) !== place) return;
    const now = known(place);
    for (const listener of [...place.listeners]) listener(now);
  }
  function plan(address: string, place: Place) {
    if (place.waiting.size > 0 && !place.planned) {
      place.planned = true;
      later(() => void readWaiting(address, place));
    }
  }
  return {
    ask(address, gameIds, listener) {
      let place = places.get(address);
      if (place === undefined) {
        place = {
          asked: new Set(),
          waiting: new Set(),
          offers: new Map(),
          words: undefined,
          listeners: new Set(),
          planned: false,
        };
        places.set(address, place);
      }
      const mine = place;
      mine.listeners.add(listener);
      for (const id of gameIds) {
        if (mine.asked.has(id)) continue;
        mine.asked.add(id);
        mine.waiting.add(id);
      }
      if (mine.offers.size > 0) listener(known(mine));
      plan(address, mine);
      return () => {
        mine.listeners.delete(listener);
        // The last list of this view has gone (another page, or the same page shown again,
        // after Back or a sign-out): what was read goes with it, so the next view asks
        // afresh, as whoever is signed in then, and is never handed offers read for another.
        if (mine.listeners.size === 0 && places.get(address) === mine) places.delete(address);
      };
    },
    readAgain() {
      for (const [address, place] of places) {
        for (const id of place.asked) place.waiting.add(id);
        plan(address, place);
      }
    },
  };
}

/** What `onReturn` listens on: the window's pageshow and the document's visibilitychange. */
export type ReturnTargets = {
  readonly window: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  readonly document: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
};

/**
 * Calls `again` when the page is restored whole from the back-forward memory or comes back
 * into view (step 2.190): whoever is signed in may have changed. Returns the way to stop.
 */
export function onReturn(
  again: () => void,
  targets: ReturnTargets = { window, document },
): () => void {
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted) again();
  };
  const shown = () => {
    if (targets.document.visibilityState === 'visible') again();
  };
  targets.window.addEventListener('pageshow', restored);
  targets.document.addEventListener('visibilitychange', shown);
  return () => {
    targets.window.removeEventListener('pageshow', restored);
    targets.document.removeEventListener('visibilitychange', shown);
  };
}

/** One read from this page, with the device's own sign-in, never kept by any cache. */
export const browserReadOffers: ReadOffers = async (address, gameIds) => {
  const query = new URLSearchParams({ games: gameIds.join(',') });
  const response = await fetch(`${address}?${query.toString()}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });
  if (!response.ok) return null;
  const parsed = scoringOfferReply.safeParse(await response.json());
  return parsed.success ? parsed.data : null;
};

/** The page's own: every list of games on a page asks through this one. */
export const pageScoringOffers = sharedScoringOffers(browserReadOffers);

/**
 * What a screen reader hears for a button where several are near, naming the game: "Live:
 * Bears against Hawks". The message's braces are filled in one pass, so a team
 * named with braces or $ patterns is said as it is named.
 */
export function offerWhich(
  words: OfferWords,
  kind: ScoringOffer['kind'],
  away: string,
  home: string,
): string {
  return fill(words.which, { action: kind === 'score' ? words.score : words.enter, away, home });
}
