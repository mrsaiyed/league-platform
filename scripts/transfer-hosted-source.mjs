// Where the source transfer and its totals check run with --hosted (step 2.258, T-721):
// a hosted database, decided before anything connects. A thin layer over league:make's
// own rules (make-league-source.mjs: the same two logins, the tracker's database guard by
// its project reference, no address in .env, a terminal), with three more of its own:
//
// - TLS everywhere: the certificate checked (MIGRATION_DATABASE_SSL=verify with
//   MIGRATION_DATABASE_CA) for every address, one on this computer too (T-722).
// - Never in CI: with CI set it opens nothing, unless the test switch below holds.
// - The test switch, SRL_TRANSFER_TEST_SERVER=made-up, is for the repository's own tests
//   on their throw-away server (scripts/real-postgres.mjs): it holds only under the test
//   runner (VITEST set), only when every address is on this computer, and only when
//   MIGRATION_DATABASE_CA is, by its real path, the made-up authority's file that script
//   writes (in the repository's .local/pg, or the REAL_POSTGRES_FOLDER inside .local). It
//   is refused otherwise, and then every rule stays on, CI's and the terminal's included.
//   It lets the run go on in CI and lets the typed answer come from a pipe. It relaxes
//   nothing else: TLS and every guard stay (T-723, amended).
//
// It reads settings and one certificate file; it never connects. No refusal repeats any
// part of an address.
import fs from 'node:fs';
import path from 'node:path';
import { addressOnThisComputer } from '@srleagues/providers';
import { appSetting, migrationSetting, sourceFor } from './make-league-source.mjs';
import { defaultFolder, folderInside } from './real-postgres-rules.mjs';
import { hosted as words } from './transfer-source-export.messages.mjs';

export const testSwitch = 'SRL_TRANSFER_TEST_SERVER';
const testSwitchValue = 'made-up';
const sslSetting = 'MIGRATION_DATABASE_SSL';
const caSetting = 'MIGRATION_DATABASE_CA';

const given = (value) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

const realPathOf = (file) => {
  try {
    return fs.realpathSync(file);
  } catch {
    return null;
  }
};

/**
 * Whether `caFile` is, by its real path, the made-up authority's certificate that
 * scripts/real-postgres.mjs writes: `<folder>/tls/authority.crt` of `.local/pg` or of
 * REAL_POSTGRES_FOLDER, the folder inside the repository's `.local` by its real path too.
 */
export function isTestServerAuthority({ root, env, caFile }) {
  const local = realPathOf(path.join(root, '.local'));
  const asked = realPathOf(path.resolve(caFile));
  if (local === null || asked === null) return false;
  return [defaultFolder, given(env['REAL_POSTGRES_FOLDER'])].some((folder) => {
    const inside = folder === undefined ? null : folderInside(root, folder);
    const authority =
      inside === null ? null : realPathOf(path.join(inside, 'tls', 'authority.crt'));
    if (authority === null || authority !== asked) return false;
    const relative = path.relative(local, authority);
    return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
  });
}

/**
 * `{ source, testServer }`, or `{ problems }` (lines to print, exit 2). The arguments are
 * sourceFor's (env, envFileText, terminal, root, trackerProject, readText).
 */
export function hostedTransferSourceFor({ env, terminal, root, ...rest }) {
  const problems = [];
  let testServer = false;
  const switched = given(env[testSwitch]);
  if (switched !== undefined) {
    const addresses = [migrationSetting, appSetting].map((name) => given(env[name]));
    if (switched !== testSwitchValue) problems.push(words.switchValue(testSwitch));
    else if (given(env['VITEST']) === undefined)
      problems.push(words.switchOutsideTests(testSwitch));
    else if (
      addresses.some((value) => value === undefined || addressOnThisComputer(value) !== true)
    )
      problems.push(words.switchNotLocal(testSwitch));
    else if (
      given(env[caSetting]) === undefined ||
      !isTestServerAuthority({ root, env, caFile: given(env[caSetting]) })
    )
      problems.push(words.switchNotTestCertificate(testSwitch));
    else testServer = true;
  }
  if (given(env['CI']) !== undefined && !testServer) problems.push(words.notInCi);
  if (!terminal && !testServer) problems.push(words.needsTerminal);
  if ((given(env[sslSetting]) ?? 'verify') !== 'verify' || given(env[caSetting]) === undefined) {
    problems.push(words.tlsRequired);
  }
  // league:make's rules, all of them, whatever was found above: each refusal is named.
  const chosen = sourceFor({ hosted: true, db: undefined, env, terminal: true, root, ...rest });
  if ('problems' in chosen) problems.push(...chosen.problems);
  return problems.length > 0 ? { problems } : { source: chosen.source, testServer };
}
