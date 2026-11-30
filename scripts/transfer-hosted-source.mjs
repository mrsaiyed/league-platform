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
//   runner (VITEST set) and only when every address is on this computer, and it is
//   refused otherwise. It lets the run go on in CI and lets the typed answer come from a
//   pipe. It relaxes nothing else: TLS and every guard stay (T-723).
//
// It reads settings and one certificate file; it never connects. No refusal repeats any
// part of an address.
import { addressOnThisComputer } from '@srleagues/providers';
import { appSetting, migrationSetting, sourceFor } from './make-league-source.mjs';
import { hosted as words } from './transfer-source-export.messages.mjs';

export const testSwitch = 'SRL_TRANSFER_TEST_SERVER';
const testSwitchValue = 'made-up';
const sslSetting = 'MIGRATION_DATABASE_SSL';
const caSetting = 'MIGRATION_DATABASE_CA';

const given = (value) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

/**
 * `{ source, testServer }`, or `{ problems }` (lines to print, exit 2). The arguments are
 * sourceFor's (env, envFileText, terminal, root, trackerProject, readText).
 */
export function hostedTransferSourceFor({ env, terminal, ...rest }) {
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
    else testServer = true;
  }
  if (given(env['CI']) !== undefined && !testServer) problems.push(words.notInCi);
  if (!terminal && !testServer) problems.push(words.needsTerminal);
  if ((given(env[sslSetting]) ?? 'verify') !== 'verify' || given(env[caSetting]) === undefined) {
    problems.push(words.tlsRequired);
  }
  // league:make's rules, all of them, whatever was found above: each refusal is named.
  const chosen = sourceFor({ hosted: true, db: undefined, env, terminal: true, ...rest });
  if ('problems' in chosen) problems.push(...chosen.problems);
  return problems.length > 0 ? { problems } : { source: chosen.source, testServer };
}
