import { constants, setPriority } from 'node:os';
import { defineConfig } from 'vitest/config';

// Runs only the new workspaces' tests, and the new code in packages/database (the
// migration runner, the schema tests, the transaction helper, typed queries, the
// stores core's commands use and the two-league isolation harness), and the new
// statistics and standings code in packages/sports/src/stats and src/standings. The older
// node --test suites (tests/, the rest of packages/sports, contracts, the legacy database
// adapters) keep their own runner.
// Several lanes run the whole gate at the same time on one computer (docs/build/RUNBOOK.md).
// Left alone, each run starts a worker for every processor core, and six runs fight over
// the machine until tests time out. Inside a lane folder a run takes a small share instead.
const inLane = process.cwd().split('\\').join('/').includes('/.local/lanes/');

// The isolation harness's door (step 2.208 part 2, T-685): ISOLATION_ON_REAL_POSTGRES=1 opens
// the two-league harness on step 2.202's throw-away PostgreSQL. Settings are read only in
// config files (T-30), so this one is read here and handed to the tests (inject), and the
// files then run one at a time, as the door needs (T-686).
const isolationDoor = process.env.ISOLATION_ON_REAL_POSTGRES === '1';
const realPostgresFolder = process.env.REAL_POSTGRES_FOLDER ?? '';

// Step 2.294 fix 1 (T-931): the two files that time the practice site's start with the
// simulated association (the made-up database, then the whole web start) each run in a group
// of its own, after every other file has finished and one after the other, so their 120 s
// limit measures the start and not other files fighting it for the machine.
const timedStartFiles = [
  'packages/database/src/seed/simulate-association.test.ts',
  'apps/web/src/server/startup-timed.test.ts',
];

/** Every vitest file (the `units` group) apart from the timed start's. */
const include = [
  'vitest.reporter.test.ts',
  'apps/web/**/*.test.ts',
  'apps/worker/**/*.test.ts',
  'packages/{core,site,ui,emails,providers,observability}/**/*.test.ts',
  'packages/contracts/**/*.test.ts',
  'packages/sports/src/{stats,standings}/**/*.test.ts',
  'packages/sports/src/*.test.ts',
  'packages/database/src/{migrations,schema,db,queries,stores,isolation,queue,seed,transfers,sign-in,league-making,kept-emails,live-stats}/**/*.test.ts',
];

try {
  setPriority(0, constants.priority.PRIORITY_ABOVE_NORMAL);
} catch {
  // Not allowed on this computer: run at the usual priority.
}

export default defineConfig({
  test: {
    ...(inLane ? { maxWorkers: 2, minWorkers: 1 } : {}),
    ...(isolationDoor ? { fileParallelism: false } : {}),
    provide: { isolationDoor, realPostgresFolder },
    exclude: ['**/node_modules/**'],
    setupFiles: ['./vitest.setup.ts'],
    reporters: ['default', './vitest.reporter.ts'],
    // Database tests start a real PostgreSQL (PGlite) and apply every migration.
    // Alone that takes a second or two; with every test file running at once it
    // can pass the 5 and 10 second defaults, and grows with each new migration. A test that
    // is working passes however long it takes; the limit only stops one that is stuck.
    testTimeout: 180_000,
    hookTimeout: 180_000,
    projects: [
      {
        extends: true,
        test: { name: 'units', include, exclude: ['**/node_modules/**', ...timedStartFiles] },
      },
      ...timedStartFiles.map((file, k) => ({
        extends: true as const,
        test: { name: `timed-start-${k + 1}`, include: [file], sequence: { groupOrder: k + 1 } },
      })),
    ],
  },
});
