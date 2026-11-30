import type { Metadata } from 'next';
import {
  LeagueDeleted,
  LeagueNotFound,
  notTherePreview,
  PlatformNotFound,
} from '../../features/shell/index.ts';
import { leagueDeletedAtAddress, leagueViewOfAddress } from '../../server/load-league-page.ts';

/** A page not there previews as our site's name only, not as the page it would be (review L6). */
export const metadata: Metadata = notTherePreview;

/**
 * A page under a league's address that is not there. When the league may be shown to this
 * person (the league layout has drawn its frame), the message sits inside that frame and
 * leads back to the league home. When it may not (no such league, or one hidden from this
 * person), this is exactly the screen an address of no league gets, so a hidden league is
 * never given away (U-9).
 */
export default async function NotFoundInLeague() {
  const view = await leagueViewOfAddress();
  return view === null ? (
    <NotThere deleted={await leagueDeletedAtAddress()} />
  ) : (
    <LeagueNotFound league={view.context.league} />
  );
}

/** Step 2.133 (T-619): a deleted league's own people are told so; anyone else, not found. */
function NotThere({ deleted }: { readonly deleted: boolean }) {
  return deleted ? <LeagueDeleted /> : <PlatformNotFound />;
}
