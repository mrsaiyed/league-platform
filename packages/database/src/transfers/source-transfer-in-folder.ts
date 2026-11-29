// The source transfer (step 2.79) on a platform database in a folder on this computer, for
// the script (scripts/transfer-source-export.mjs). Made-up data only (T-201): a PGlite
// folder, never an address; anything that reads as a connection string is refused before
// anything is opened, and so is a folder that holds no database (none is made here).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  transferSourceExport,
  type SourceTransferOptions,
  type SourceTransferOutcome,
} from './source-transfer.ts';
import { isDatabaseAddress } from './transfer-in-folder.ts';

export type SourceTransferInFolderOutcome =
  | SourceTransferOutcome
  | { readonly ok: false; readonly problem: 'address-not-allowed' | 'no-database' };

export async function transferSourceExportInFolder(
  databaseFolder: string,
  options: Omit<SourceTransferOptions, 'pglite'>,
): Promise<SourceTransferInFolderOutcome> {
  if (isDatabaseAddress(databaseFolder)) return { ok: false, problem: 'address-not-allowed' };
  const folder = path.resolve(databaseFolder);
  if (!existsSync(path.join(folder, 'PG_VERSION'))) return { ok: false, problem: 'no-database' };
  const pglite = new PGlite(folder);
  try {
    return await transferSourceExport({ ...options, pglite });
  } finally {
    await pglite.close();
  }
}
