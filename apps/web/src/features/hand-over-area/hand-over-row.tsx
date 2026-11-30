// League settings' row for handing the league over (step 2.133 part 3, O-7): for the owner,
// "Hand over this league"; for the admin an open offer names, that the owner offered it to
// them. Anyone else is shown nothing. Read plainly (readHandOver), never under the lock.
import { leagueUrl } from '@srleagues/core';
import { webPorts } from '../../server/container.ts';
import { readHandOver } from '../../server/hand-over-league.ts';
import type { LeagueRequestContext } from '../../server/context.ts';
import { t } from '../../server/messages.ts';

export async function HandOverRow({ context }: { readonly context: LeagueRequestContext }) {
  const shown = await readHandOver(context, (await webPorts()).adminAccess.ownership);
  if (shown === undefined || (!shown.isOwner && shown.offer === null)) return null;
  const offered = !shown.isOwner;
  return (
    <ul className="staff-rows settings-hand-over">
      <li className="staff-row">
        <span className="staff-row-words">
          <a
            className="staff-row-link"
            data-hand-over-league={offered ? 'offered' : 'owner'}
            href={leagueUrl(context.league, 'admin-area', {
              area: 'settings',
              subpath: ['hand-over'],
            })}
          >
            {t(offered ? 'adminAccess.handOver.offeredTitle' : 'adminAccess.handOver.title')}
          </a>
          <span className="staff-row-facts">
            {t(
              offered
                ? 'adminAccess.handOver.offeredFromSettings'
                : 'adminAccess.handOver.fromSettings',
            )}
          </span>
        </span>
      </li>
    </ul>
  );
}
