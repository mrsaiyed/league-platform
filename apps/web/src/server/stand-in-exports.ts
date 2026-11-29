// League settings → Export on the made-up stand-in (step 2.132): exports are made on the
// database only, so the stand-in holds none. The owner's Export page opens with an empty
// list and "Prepare export", which answers plainly that exports need the database
// (exports.ts); it never shows the error page and never makes data up. Who may see the
// page is the exports module's own read, run here on the stand-in's access, so the
// refusals are the database's.
import type {
  AccessTx,
  CommandDeps,
  ExportCommandsTx,
  ExportsClock,
  ExportsStore,
} from '@srleagues/core';
import type { ExportsPorts } from './exports.ts';

const needsTheDatabase = async (): Promise<never> => {
  throw new Error("The web app's stand-in holds no exports: they are made on the database.");
};

/** The stand-in's exports store: empty, and it refuses to write. */
const noExports: ExportsStore = {
  insert: needsTheDatabase,
  find: async () => undefined,
  list: async () => [],
  listExpired: async () => [],
  lockForBuild: needsTheDatabase,
  findFile: async () => undefined,
  save: needsTheDatabase,
  teams: needsTheDatabase,
  people: needsTheDatabase,
  rosters: needsTheDatabase,
  games: needsTheDatabase,
  statistics: needsTheDatabase,
  standings: needsTheDatabase,
  settings: needsTheDatabase,
};

export function standInExports(
  accessTx: (leagueId: string) => AccessTx,
  clock: ExportsClock,
  log: CommandDeps<AccessTx>['log'],
): ExportsPorts {
  return {
    deps: {
      transaction: (context, work) =>
        work({ ...accessTx(context.leagueId), exports: noExports, clock }),
      events: [],
      log,
      now: () => performance.now(),
    } satisfies CommandDeps<ExportCommandsTx>,
    buildQueued: null,
    onTheDatabase: false,
  };
}
