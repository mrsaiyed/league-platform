// Who may change a league's awards (T-74), read from the database on every call (T-75).
import type { CommandContext } from '../../command/index.ts';
import { hasPermission, leagueScope, readOnlyLeagueStatuses } from '../access/index.ts';
import type { ContentTx } from './ports.ts';

/**
 * P4 §3 `content.edit` (the owner, admins and editors) over the whole league, and not
 * while the league is archived or suspended (U-9).
 */
export async function mayEditContent(context: CommandContext, tx: ContentTx): Promise<boolean> {
  if (!(await hasPermission(context, tx, 'content.edit', leagueScope))) return false;
  const status = await tx.access.leagueStatus();
  return status !== undefined && !readOnlyLeagueStatuses.includes(status);
}
