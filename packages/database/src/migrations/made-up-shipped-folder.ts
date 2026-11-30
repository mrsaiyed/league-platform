// Tests only (step 2.211), never used by a program: a copy of the repository's migrations folder one file ahead of the
// database (a made-up next file added) or one behind it (the newest file left out), as a
// version shipped with that folder would carry. Made in the computer's temporary folder;
// `remove` takes it away.
import { copyFile, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { defaultMigrationsFolder } from './load-migrations.ts';

export type ShippedFolder = { readonly folder: string; readonly remove: () => Promise<void> };

/** `ahead`: the shipped folder has one file more than the database; `behind`: one fewer. */
export async function madeUpShippedFolder(shape: 'ahead' | 'behind'): Promise<ShippedFolder> {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'made-up-migrations-'));
  const files = (await readdir(defaultMigrationsFolder)).filter((name) => name.endsWith('.sql'));
  files.sort();
  const kept = shape === 'behind' ? files.slice(0, -1) : files;
  for (const name of kept) {
    await copyFile(path.join(defaultMigrationsFolder, name), path.join(folder, name));
  }
  if (shape === 'ahead') {
    const next = Number(files.at(-1)?.slice(0, 4) ?? '0') + 1;
    await writeFile(
      path.join(folder, `${String(next).padStart(4, '0')}_a_made_up_next_change.sql`),
      '-- A made-up next change, never applied (step 2.211 tests).\nselect 1;\n',
    );
  }
  return { folder, remove: () => rm(folder, { recursive: true, force: true }) };
}
