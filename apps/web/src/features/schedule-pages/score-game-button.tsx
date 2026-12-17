'use client';
// "Live" and "Fill in stats" (step 2.153, step 2.265; S-38, S-50, S-222), drawn on this device only
// once the page's one private read says the person signed in here may score the game
// (scoring-offers.ts). The page as it arrives holds no trace of it, so it is the same for
// everyone (T5 §4); with scripts off there is no button, and the account menu's "My games
// to score" (step 2.127) is the way to the games. The shared button piece, the main kind.
import { useEffect, useState } from 'react';
import {
  noOffers,
  offerWhich,
  onReturn,
  pageScoringOffers,
  type OfferWords,
  type PageOffers,
  type ScoringOffer,
  type ScoringOfferReply,
  type SharedScoringOffers,
} from './scoring-offers.ts';

/** "Correct this result" and where it leads, as the private read gave it. */
export type Pencil = NonNullable<ScoringOfferReply['pencil']>;

/** A game a button can be offered on: one still to be played or being played. */
export const mayBeOffered = (status: string): boolean =>
  status === 'scheduled' || status === 'live';

/** What the page knows of these games' buttons at `address`; nothing until the read answers. */
export function useScoringOffers(
  address: string | undefined,
  gameIds: readonly string[],
  shared: SharedScoringOffers = pageScoringOffers,
): PageOffers {
  const [known, setKnown] = useState<PageOffers>(noOffers);
  const asked = gameIds.join(',');
  useEffect(() => {
    if (address === undefined || asked === '') return undefined;
    const stop = shared.ask(address, asked.split(','), setKnown);
    // Restored whole from the back-forward memory, or back in view: whoever is signed in
    // now may differ (a sign-out in another tab), so the page asks again (step 2.190).
    const stopWatching = onReturn(() => shared.readAgain());
    return () => {
      stopWatching();
      stop();
    };
  }, [address, asked, shared]);
  return known;
}

/** One way to score the game; `which` names the game for a screen reader where several are near. */
function WayButton({
  way,
  main,
  words,
  which,
}: {
  readonly way: Pick<ScoringOffer, 'kind' | 'href'>;
  readonly main: boolean;
  readonly words: OfferWords;
  readonly which: { readonly away: string; readonly home: string } | undefined;
}) {
  const label = way.kind === 'score' ? words.score : words.enter;
  return (
    <a
      className="ui-button"
      data-way={way.kind === 'score' ? 'live' : 'fill'}
      // The main way carries the offer's own mark, so a game has one however many ways it has.
      {...(main ? { 'data-kind': 'main', 'data-offer': way.kind } : {})}
      href={way.href}
    >
      {which === undefined ? (
        label
      ) : (
        <>
          {/* Seen: the words. Heard: the words and the game, as one sentence. */}
          <span aria-hidden="true">{label}</span>
          <span className="ui-visually-hidden" dir="auto">
            {offerWhich(words, way.kind, which.away, which.home)}
          </span>
        </>
      )}
    </a>
  );
}

/**
 * The game's ways to score it (S-222): the main one, then the other when it is offered too
 * ("Live" never once the game's day has passed).
 */
export function OfferButton({
  offer,
  words,
  which,
}: {
  readonly offer: ScoringOffer;
  readonly words: OfferWords;
  readonly which?: { readonly away: string; readonly home: string } | undefined;
}) {
  return (
    <>
      <WayButton way={offer} main words={words} which={which} />
      {offer.also === undefined ? null : (
        <>
          {' '}
          <WayButton way={offer.also} main={false} words={words} which={which} />
        </>
      )}
    </>
  );
}

/** A game page's button, under its title: nothing until the read says this person may score it. */
export function GameOffer({
  address,
  gameId,
  status,
}: {
  /** The scoring endpoint's address (leagueApiUrl). */
  readonly address: string;
  readonly gameId: string;
  /** The game's status as the page was drawn: only a game still to be decided is asked about. */
  readonly status: string;
}) {
  const open = mayBeOffered(status);
  const known = useScoringOffers(address, open ? [gameId] : []);
  const offer = known.offers.get(gameId);
  // A page drawn again as the game ends (record 051) keeps what it read, but offers nothing.
  if (!open || offer === undefined || known.words === undefined) return null;
  return (
    <p className="ui-page-sub" data-game-offer="">
      <OfferButton offer={offer} words={known.words} />
    </p>
  );
}

/** A game the pencil can be offered on: one decided. */
export const mayBeCorrected = (status: string): boolean =>
  status === 'final' || status === 'forfeit';

/** The pencil's one private read: "Correct this result" for this game, or nothing. */
export async function readPencil(address: string, gameId: string): Promise<Pencil | null> {
  const query = new URLSearchParams({ correct: gameId });
  const response = await fetch(`${address}?${query.toString()}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { accept: 'application/json' },
  }).catch(() => null);
  if (response === null || !response.ok) return null;
  const { scoringOfferReply } = await import('./scoring-offer-reply.ts');
  const parsed = scoringOfferReply.safeParse(await response.json().catch(() => null));
  const pencil = parsed.success ? parsed.data.pencil : undefined;
  return pencil !== undefined && pencil.gameId === gameId ? pencil : null;
}

/**
 * The public pencil (step 2.56, H5; P4 §1): on a decided game's page, "Correct this result"
 * for the signed-in person who may reopen it, leading to its reopen form in Games, as the
 * games list offers it (step 2.154). Drawn on this device only after the page has arrived,
 * from the private read, so the page itself is the same for everyone; nothing until then,
 * and nothing with scripts off.
 */
export function GameCorrection({
  address,
  gameId,
  status,
  read = readPencil,
}: {
  readonly address: string;
  readonly gameId: string;
  readonly status: string;
  readonly read?: (address: string, gameId: string) => Promise<Pencil | null>;
}) {
  const decided = mayBeCorrected(status);
  const [pencil, setPencil] = useState<Pencil | null>(null);
  useEffect(() => {
    setPencil(null);
    if (!decided) return undefined;
    let live = true;
    const ask = () => {
      void read(address, gameId).then((found) => {
        if (live) setPencil(found);
      });
    };
    ask();
    // Restored whole from the back-forward memory, or back in view: whoever is signed in
    // now may differ, so the page asks again, and an answer of none takes the pencil away,
    // as it does a scoring button (step 2.190).
    const stopWatching = onReturn(ask);
    return () => {
      live = false;
      stopWatching();
    };
  }, [address, gameId, decided, read]);
  if (!decided || pencil === null) return null;
  return (
    <p className="ui-page-sub" data-game-pencil="">
      <a className="ui-button" href={pencil.href}>
        {pencil.label}
      </a>
    </p>
  );
}
