import {
  LeagueDeleted,
  LeagueNotFound,
  PlatformNotFound,
} from '../../../../features/shell/index.ts';
import { TrackerGameNotFound } from '../../../../features/tracker/index.ts';
import {
  leagueDeletedAtAddress,
  leagueViewOfAddress,
  scorerViewOfAddress,
} from '../../../../server/load-league-page.ts';

/**
 * A game's scoring address that is no game of this league's (step 2.157). For someone who
 * scores here it is the tracker's own refusal, "Page not found", in the league's look, with
 * the way back to their games. For anyone else it is exactly what the league's own "not
 * found" is (`[league]/not-found.tsx`): the plain screen an address of no league gets when
 * the league may not be shown to them (U-9), so a hidden league is never given away.
 */
export default async function NotFoundAtScore() {
  const scorer = await scorerViewOfAddress();
  if (scorer !== null) return <TrackerGameNotFound view={scorer} />;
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
