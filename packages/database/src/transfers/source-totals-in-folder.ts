// The source totals check (step 2.80) on a platform database in a folder on this computer,
// for scripts/check-source-totals.mjs. Made-up data only (T-201): a PGlite folder, never an
// address; anything that reads as a connection string is refused before anything is opened,
// and so is a folder that holds no database (none is made here).
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  checkSourceTotals,
  type SourceTotalsOptions,
  type SourceTotalsOutcome,
} from './source-totals.ts';
import { isDatabaseAddress } from './transfer-in-folder.ts';

export type SourceTotalsInFolderOutcome =
  | SourceTotalsOutcome
  | { readonly ok: false; readonly problem: 'address-not-allowed' | 'no-database' };

export async function checkSourceTotalsInFolder(
  databaseFolder: string,
  options: Omit<SourceTotalsOptions, 'pglite'>,
): Promise<SourceTotalsInFolderOutcome> {
  if (isDatabaseAddress(databaseFolder)) return { ok: false, problem: 'address-not-allowed' };
  const folder = path.resolve(databaseFolder);
  if (!existsSync(path.join(folder, 'PG_VERSION'))) return { ok: false, problem: 'no-database' };
  const pglite = new PGlite(folder);
  try {
    return await checkSourceTotals({ ...options, pglite });
  } finally {
    await pglite.close();
  }
}
