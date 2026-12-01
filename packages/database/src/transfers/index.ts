// Transfers: reading what another system kept, for the runner that brings it into a
// league (F-7). The reader never writes to the source; the transfer writes to a local
// platform database only, through the product's commands.
export { readTrackerBackup } from './read-tracker-backup.ts';
export type { ReadTrackerBackupOptions } from './read-tracker-backup.ts';
export { TrackerBackupError } from './tracker-backup.ts';
export { isDatabaseAddress, transferTrackerGamesInFolder } from './transfer-in-folder.ts';
export { transferTrackerGames } from './transfer-tracker-games.ts';
export type {
  TransferOutcome,
  TransferSetupProblem,
  TransferTrackerGamesOptions,
  TransferTrackerGamesWork,
} from './transfer-tracker-games.ts';
export type {
  BackupEvent,
  BackupGame,
  BackupGameStatus,
  BackupLine,
  BackupPlayer,
  BackupTeam,
  TrackerBackup,
  TrackerBackupProblem,
} from './tracker-backup.ts';
export { transferSourceExport } from './source-transfer.ts';
export type {
  SourceTransferOptions,
  SourceTransferOutcome,
  SourceTransferProblem,
  SourceTransferTarget,
  SourceTransferWhere,
  SourceTransferWork,
} from './source-transfer.ts';
export { transferSourceExportInFolder } from './source-transfer-in-folder.ts';
export type { SourceTransferInFolderOutcome } from './source-transfer-in-folder.ts';
export { checkSourceTotals } from './source-totals.ts';
export type {
  SourceTotalsOptions,
  SourceTotalsOutcome,
  SourceTotalsWork,
} from './source-totals.ts';
export { checkSourceTotalsInFolder } from './source-totals-in-folder.ts';
export type { SourceTotalsInFolderOutcome } from './source-totals-in-folder.ts';
export {
  loadLeagueStructure,
  loadLeagueStructureInFolder,
  readLeagueStructure,
} from './league-structure.ts';
export type {
  LeagueStructure,
  LeagueStructureOptions,
  LeagueStructureWork,
  LeagueStructureOutcome,
  LeagueStructureProblem,
  StructureItem,
  StructureRefusal,
} from './league-structure.ts';
