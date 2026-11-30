// Reaching the database (T1 §1, T-28, T-61). Other workspaces use it only through
// this file, and get a handle and scopes, never the Kysely instance or a scope's
// transaction. The query files in ../queries are inside this package and reach those
// through kyselyOf and transactionOf on purpose; nothing outside the package can.
export { checkLoginRole, checkWorkerLoginRole } from './check-login-role.ts';
export {
  checkMigrationLevel,
  migrationLevelRefusal,
  newestShippedMigration,
  releaseProcedure,
  type MigrationLevel,
} from './check-migration-level.ts';
export { checkQueueSchema, queueOwner, queueSchema } from './check-queue-schema.ts';
export { checkSignInStoreLogin } from './check-sign-in-store-login.ts';
export { commandTransaction } from './command-transaction.ts';
export { createDatabase, type DatabaseSource } from './create-database.ts';
export { databaseAnswers } from './database-answers.ts';
export {
  recordWorkerBeat,
  workerHealthFigures,
  type BeatQueueFigures,
  type WorkerHealthFigures,
} from './worker-health.ts';
export type { DatabaseHandle } from './database-handle.ts';
export type { AppScope, LeagueScope } from './transaction-scope.ts';
export {
  deadlockDetected,
  isDeadlock,
  onceMoreOnDeadlock,
  type ChangedAtOnce,
} from './once-more-on-deadlock.ts';
export {
  withTransaction,
  type AccountContext,
  type LeagueContext,
  type TransactionOptions,
} from './with-transaction.ts';
