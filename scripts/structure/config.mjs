// What the structure checks enforce. Each entry points at the spec rule it comes
// from (docs/specs/v1/technical/T2-repo-and-code-structure.md, T9 §3). When the
// spec changes, change this file in the same change.

/**
 * T-21: which workspaces each workspace may import. Keys and values are workspace
 * folders. `*` means every package (only the two apps, which wire everything).
 * A workspace that is not listed here fails the check until it is given a row.
 */
export const allowedDependencies = {
  'packages/contracts': [],
  'packages/sports': ['packages/contracts'],
  'packages/core': ['packages/contracts', 'packages/sports'],
  'packages/database': [
    'packages/core',
    'packages/contracts',
    'packages/sports',
    'packages/observability',
  ],
  'packages/providers': ['packages/core', 'packages/contracts', 'packages/observability'],
  'packages/ui': [],
  'packages/site': ['packages/contracts', 'packages/ui'],
  'packages/emails': ['packages/contracts', 'packages/ui'],
  'packages/observability': ['packages/contracts'],
  'apps/web': ['*'],
  'apps/worker': ['*'],
};

/**
 * T-21 and the T2 §2 table: outside libraries the pure layers may use. Workspaces
 * not listed may use any library. Node built-ins count as outside libraries here:
 * core gets clocks, ids, files and network through its ports.
 */
export const allowedLibraries = {
  'packages/contracts': ['zod'],
  'packages/sports': [],
  'packages/core': ['zod'],
};

/**
 * Extra libraries tests may use in a pure layer, beside Node built-ins. Tests are
 * `*.test.ts`, `*.spec.ts`, `*.test-helper.ts` and files in a `testing/` folder.
 * `@scope/*` covers a whole scope.
 */
export const testLibraries = ['vitest', '@vitest/*', 'fast-check'];

/** Workspaces where React and JSX files are not allowed (T2 §2: core has no React). */
export const noJsxWorkspaces = ['packages/contracts', 'packages/sports', 'packages/core'];

/** T-22: folders whose sub-folders are modules, each used only through its own index.ts. */
export const moduleRoots = ['packages/core/src/modules'];

/**
 * Files from before stage 1 that break T-22 or T-27 (they import other packages by
 * path, and store.ts names the Al-Hadi team). Only those two rules are waived; the
 * others still apply and pass. A test fails if a listed file stops breaking a rule,
 * so the list only shrinks: remove a file when it is rewritten, never add one.
 * The one exception was step 1.26, which brought in `main`'s Al-Hadi tracker as it is
 * (T-16): live.ts names the TCSAAL timeout rules, and setup.sql (built from the
 * tracker's SQL by scripts/build-supabase-sql.mjs) holds the Al-Hadi schedule.
 */
export const legacyFiles = [
  'packages/database/src/live-stats/postgres.ts',
  'packages/database/src/live-stats/repository.ts',
  'packages/database/src/varsity/store.ts',
  'packages/sports/src/basketball/live.ts',
  'packages/sports/src/basketball/scorer.ts',
  'supabase/setup.sql',
];

/** T-48: the numbered SQL files that define the database. */
export const migrationFolder = 'supabase/migrations/';

/**
 * T-183 and T-49: the only migrations that may drop or rename something. Such a
 * file is always the second step of a two-step change: an earlier release stopped
 * using the old thing, and this file removes it. A file that needs dynamic SQL
 * (EXECUTE, format) is listed the same way, since the check cannot read it. Each
 * entry is `{ file, sha256, reason }`: the file's path inside migrationFolder, its
 * checksum (the gate prints it), and a reason that is not empty: which release
 * stopped using what it removes. Adding an entry is the review; if the file
 * changes afterwards, the entry no longer counts.
 */
export const migrationDropsAllowed = [];

/** Folders outside the workspaces that are also scanned (T2 §1: migrations and seed). */
export const extraRoots = ['supabase'];

/** Folders never scanned: installed or generated files. */
export const skippedFolders = [
  'node_modules',
  'dist',
  'build',
  'coverage',
  'out',
  '.next',
  '.turbo',
  '.vinext',
  '.wrangler',
];

/**
 * T-27: leagues we know by name. A hyphen means "an optional separator here", so
 * `al-hadi` also catches `alhadi`, `al_hadi`, `Al Hadi` and `AlHadi`. Matching
 * ignores case and looks inside identifiers too (`isFarajLeague`).
 */
export const knownLeagueNames = ['faraj', 'al-hadi', 'tcsaal'];

/** T-27: where made-up or reference data may name a league (T2 §1, T9 §11). */
export const leagueNamesAllowedIn = ['supabase/seed/', '/seed/', '/fixtures/', '/__fixtures__/'];

/**
 * T-907 (step 2.216, T8 §2): folders whose reads must each have a limit, a page or a
 * comment "// Bounded: <why>" (scripts/structure/bounded-lists.mjs).
 */
export const boundedListFolders = ['packages/database/src/queries/'];

/**
 * T-907: query files with a list read that has no limit and no comment, each with
 * the reason it stays small. For files another lane holds open, which take a comment
 * when they are next changed. The list only shrinks: a file whose reads are all
 * bounded or commented fails the check while it is still listed.
 */
export const boundedListReasons = {
  'packages/database/src/queries/copy-season-setup.ts':
    "one season's divisions, teams and rosters, copied once into a new season (lane 2.219 holds it).",
  'packages/database/src/queries/delete-rounds.ts':
    'the rounds named by id in one season (lane 2.278 holds it).',
  'packages/database/src/queries/list-game-teams.ts':
    'the teams named by id, the two of a game (lane 2.219 holds it).',
  'packages/database/src/queries/list-public-roster.ts': "one team's roster (lane 2.219 holds it).",
  'packages/database/src/queries/list-public-rosters.ts':
    "the rosters of the teams named, one season's teams at most (lane 2.219 holds it).",
  'packages/database/src/queries/list-public-teams.ts': "one season's teams (lane 2.219 holds it).",
  'packages/database/src/queries/list-season-teams.ts':
    "the league's running and finished seasons, a few a year (lane 2.219 holds it).",
  'packages/database/src/queries/list-table-players-to-review.ts':
    'the players added at the table in one season still to review, a few (lane 2.278 holds it).',
  'packages/database/src/queries/list-table-teams.ts':
    "the teams of one game's table, two (lane 2.278 holds it).",
  'packages/database/src/queries/lock-courts-shared.ts':
    'locks the courts named, a few, so they are not binned under a save (lane 2.278 holds the lock queries).',
  'packages/database/src/queries/lock-game-parts-shared.ts':
    "locks one game's division, two teams, venue and court (lane 2.278 holds the lock queries).",
  'packages/database/src/queries/lock-rows-shared.ts':
    'locks the rows named by id, which the caller already holds (lane 2.278 holds the lock queries).',
  'packages/database/src/queries/lock-team-games.ts':
    "locks one team's games, a season's worth (lane 2.278 holds it).",
  'packages/database/src/queries/remove-table-player.ts':
    "one person's box score lines, read before taking them off a table (lane 2.278 holds it).",
};

/** SQL may be written only here (T2 §1–2). */
export const sqlAllowedIn = ['packages/database/', 'supabase/'];

/**
 * Database drivers, query builders and the job queue that keeps its tables in our
 * database (pg-boss, record 012): importing one is writing SQL.
 */
export const databaseLibraries = [
  'pg',
  'pg-boss',
  'postgres',
  '@electric-sql/pglite',
  '@electric-sql/pglite-socket',
  '@neondatabase/serverless',
  '@vercel/postgres',
  'drizzle-orm',
  'kysely',
  'knex',
  '@prisma/client',
  'pg-promise',
  'slonik',
  'typeorm',
  'sequelize',
  'better-sqlite3',
  'sqlite3',
  'mysql2',
];

/**
 * T-34: the only files that may put a league into an address by hand: the one
 * address helper (leagueUrl) and the one place that reads the league from a request
 * (step 1.16). Moving either file means updating this list in the same change.
 */
export const addressHelperFiles = [
  'packages/core/src/modules/leagues/rules/league-url.ts',
  'packages/core/src/modules/leagues/rules/league-url.test.ts',
  'apps/web/src/server/context.ts',
  'apps/web/src/server/context.test.ts',
];

/**
 * T-30 and the T2 §2 table: workspaces that never read settings or secrets. Core
 * and sports get everything through their inputs; contracts must never read them.
 */
export const noSettingsWorkspaces = [
  'packages/contracts',
  'packages/sports',
  'packages/core',
  'packages/ui',
  'packages/site',
];

/** T-30: workspaces whose every file may end up in the browser. */
export const browserWorkspaces = ['packages/ui', 'packages/site'];

/** T-30: folders inside the apps whose files are served to the browser as they are. */
export const browserFolders = ['apps/web/public/'];

/** T-30: workspaces that hold server-only code and must never be imported by browser code. */
export const serverOnlyWorkspaces = ['packages/database', 'packages/providers'];

/**
 * T-30: the only files that may read process.env (the one startup read of the
 * environment). Each app has one; loadConfig itself takes the environment as an
 * argument and is not listed. Add a file here only by adding a config module.
 */
export const settingsReaderFiles = ['apps/web/src/server/config.ts', 'apps/worker/src/config.ts'];

/**
 * T-30, step 2.301: Next.js's own build mark `process.env.NEXT_RUNTIME`, which it writes into
 * each build as a fixed value ('nodejs' or 'edge'), so the Edge build drops what only Node.js
 * can run. It is not a setting: these files may read it, and nothing else of the environment.
 */
export const runtimeMarkReaderFiles = ['apps/web/src/instrumentation.ts'];

/**
 * T-226 (record 014): steps of the worker's jobs that are not commands, so nothing
 * but the worker may name them outside tests. `allowedIn` lists the worker first,
 * then the module that defines and exports the step.
 */
export const oneCallerCommands = [
  {
    name: 'startLeague',
    allowedIn: [
      'apps/web/src/server/start-league.ts',
      'packages/core/src/modules/leagues/',
      'packages/core/src/commands.ts',
    ],
    why: 'it checks neither START_A_LEAGUE nor where its day’s limit comes from (step 2.289)',
  },
];

export const workerOnlySteps = [
  {
    name: 'issueInvitationLink',
    // The web app takes the worker's turn on the made-up database only, which lives in its
    // own memory where no worker can reach it (step 2.97, record 086).
    allowedIn: [
      'apps/worker/',
      'packages/core/src/modules/access/',
      'apps/web/src/server/made-up-invitation-mail.ts',
    ],
    why: 'it makes a working invitation link with no permission check',
  },
];

/**
 * NODE-TS: the files Node runs itself, not through a bundler, and so with only its
 * own type stripping (no parameter properties, enums, namespaces with code,
 * `import =` or `export =`). Everything they load is checked with them. A file
 * listed here that is gone fails a test (tests/structure-checks.test.mjs).
 */
export const nodeEntries = [
  // Next.js loads its config with Node.
  'apps/web/next.config.ts',
  // apps/web/src/server/container.ts has Node load the database package at run time
  // (`turbopackIgnore`), with everything its index reaches.
  'packages/database/index.ts',
  // npm run start:worker, npm run seed, npm run db:types.
  'apps/worker/src/main.ts',
  'packages/database/scripts/seed-leagues.ts',
  'packages/database/scripts/generate-schema-types.ts',
  // The tracker's own entries (npm run dev:stats, stats:db-check, stats:copy) and the
  // varsity preview (npm run dev:varsity): read only, outside the scanned folders.
  'apps/live-stats/server.ts',
  'apps/live-stats/db-check.ts',
  'apps/live-stats/copy.ts',
  'apps/varsity-preview/server.ts',
];

/**
 * NODE-TS: folders whose every code file Node runs directly (npm run league:make,
 * transfer:tracker, build:supabase and the rest), with everything those files load:
 * scripts/make-league.mjs, for one, loads the core, database and providers packages.
 */
export const nodeEntryFolders = ['scripts'];
