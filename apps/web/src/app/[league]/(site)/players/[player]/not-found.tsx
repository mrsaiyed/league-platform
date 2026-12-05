import type { Metadata } from 'next';
import { StaffPlayerNotFound } from '../../../../../features/player-pages/index.ts';
import { LeagueNotFound, notTherePreview } from '../../../../../features/shell/index.ts';
import { leagueViewOfAddress, requestPath } from '../../../../../server/load-league-page.ts';
import NotFoundInLeague from '../../../not-found.tsx';

export const metadata: Metadata = notTherePreview;

/**
 * A player's address the public finds no page at (step 2.176 part 3, T-997): the league's
 * own "not found", the same for everyone; a staff-only team's player is drawn in its place
 * for that team's staff and the league's admins once the staff-numbers read gives their
 * copy (S-22), as the page itself draws their copy over the visitor's.
 */
export default async function PlayerNotFound() {
  const view = await leagueViewOfAddress();
  // The path header may carry the query (`?stage=`): the sealed part is before it.
  const sealed = ((await requestPath()).split(/[?#]/)[0] ?? '').split('/').filter(Boolean)[2];
  if (view === null || sealed === undefined) return <NotFoundInLeague />;
  return (
    <StaffPlayerNotFound league={view.context.league} player={sealed}>
      <LeagueNotFound league={view.context.league} />
    </StaffPlayerNotFound>
  );
}
