// Who may ask for and collect a league's export (P3 line 110, O-7, T-86): the owner and
// the league's admins, through `league.export`, read fresh in the command's transaction
// (T-75). It works in an archived or suspended league too: U-9 keeps a read-only
// league's data its staff's to take away, and the suspended banner promises it (T-559).
// Collecting adds one rule, the command's own: only the account that asked.
import type { CommandContext } from '../../command/index.ts';
import { hasPermission } from '../access/index.ts';
import type { ExportCommandsTx } from './ports.ts';

export function mayExport(context: CommandContext, tx: ExportCommandsTx): Promise<boolean> {
  return hasPermission(context, tx, 'league.export');
}
