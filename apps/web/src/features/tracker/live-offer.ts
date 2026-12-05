// What the tracker's address does with the answer of games.list_scoring_offers, asked of any
// day (T-851, M2 of the 2.265 review): open the tracker when "Live" is offered; send a game
// whose day has passed to "Fill in stats" (S-222); and refuse, with the same address again,
// when the read failed or left the game out, so a failed read never lets the tracker open.
// With live stats switched off (step 2.174, S-331) a game not under way says so instead.
import type { CommandError, Result } from '@srleagues/core';

/** The part of an offer this reads. */
type Offer = { readonly gameId: string; readonly live: boolean };

/** The way on that a refusal shows: an address and the words of its link. */
export type LiveOfferWay = {
  readonly href: string;
  readonly label: 'tracker.offerRetry' | 'admin.games.way.fill';
};

export type LiveOfferStep =
  | { readonly open: true }
  | {
      readonly open: false;
      readonly key: 'tracker.offerUnknown' | 'tracker.dayPassed' | 'tracker.liveStatsOff';
      readonly way: LiveOfferWay;
    };

/** The step for `gameId`; `trackerHref` is its own address, `fillHref` its "Fill in stats". */
export function liveOfferStep(
  listed: Result<
    { readonly games: readonly Offer[]; readonly liveStatsOff?: boolean },
    CommandError
  >,
  gameId: string,
  trackerHref: string,
  fillHref: string,
): LiveOfferStep {
  const offer = listed.ok ? listed.value.games.find((g) => g.gameId === gameId) : undefined;
  if (offer === undefined) {
    return {
      open: false,
      key: 'tracker.offerUnknown',
      way: { href: trackerHref, label: 'tracker.offerRetry' },
    };
  }
  if (offer.live) return { open: true };
  return {
    open: false,
    // Live stats switched off before the game began (step 2.174, S-331): said as such.
    key:
      listed.ok && listed.value.liveStatsOff === true
        ? 'tracker.liveStatsOff'
        : 'tracker.dayPassed',
    way: { href: fillHref, label: 'admin.games.way.fill' },
  };
}
