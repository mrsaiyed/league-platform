// The imports module (T2 §3). Other modules and packages use only what is here.
export {
  applyFixtureImport,
  type ApplyFixtureImportError,
  type FixtureImportApplied,
} from './apply-fixture-import.ts';
export { discardFixtureImport, type DiscardFixtureImportError } from './discard-fixture-import.ts';
export { discardPeopleImport, type DiscardPeopleImportError } from './discard-people-import.ts';
export {
  getFixtureImport,
  previewGameLimit,
  type FixtureImportView,
  type GetFixtureImportError,
} from './get-fixture-import.ts';
export { maxReportBytes } from './import-documents.ts';
export type {
  DivisionChangeKind,
  DivisionPlacement,
  DivisionPlan,
  DivisionRefusal,
} from './division-plan.ts';
export {
  applyPeopleImport,
  type ApplyPeopleImportError,
  type PeopleImportApplied,
  type RefusedPlace,
} from './apply-people-import.ts';
export {
  getPeopleImport,
  previewPeopleLimit,
  type GetPeopleImportError,
  type PeopleImportView,
} from './get-people-import.ts';
export { peopleCountOf, type PeopleCount } from './people-count.ts';
export {
  peoplePreviewHours,
  unlikelyAge,
  unlikelyYearsOn,
  type CreatedPeople,
  type PeopleImportStore,
  type PeopleImportTx,
} from './people-import-documents.ts';
export { nameKey, peopleTemplateHeadings, readPeopleSheet, type PersonRow } from './read-people.ts';
export { startPeopleImport, type StartPeopleImportError } from './start-people-import.ts';
export {
  keepSourceTransferRecord,
  type KeepSourceTransferRecordError,
} from './keep-source-transfer-record.ts';
export {
  undoPeopleImport,
  type PeopleImportUndone,
  type UndoPeopleImportError,
} from './undo-people-import.ts';
export type {
  ImportChange,
  ImportKind,
  ImportRecord,
  ImportScoresTx,
  ImportsSchedulingStore,
  ImportsStore,
  ImportsTx,
  ImportStatus,
  NewImport,
  NewSourceTransferRecord,
  NewOldSitePlays,
  OldSitePlaysStore,
  OldSitePlaysTx,
  PastImportRecord,
} from './ports.ts';
export { pastImportLimit } from './ports.ts';
export { listFixtureImports, type PastFixtureImport } from './list-fixture-imports.ts';
export { fixtureUndoState, type FixtureUndoState } from './fixture-undo-state.ts';
export {
  bringOldSitePlays,
  oldSitePlayPeople,
  type BringOldSitePlaysError,
} from './bring-old-site-plays.ts';
export {
  oldSitePlaysMax,
  readOldSitePlays,
  type OldSitePlay,
  type OldSitePlaysReading,
} from './old-site-plays.ts';
export {
  discardUnreadImport,
  importsRunJob,
  readFixtureImport,
  type ReadFixtureImportResult,
} from './read-fixture-import.ts';
export {
  fixtureFileLimits,
  readFixtureSheet,
  type DraftFixture,
  type FixtureReport,
  type RowProblem,
  type SeasonNames,
  type SeasonTeam,
  type SeasonVenue,
} from './read-fixtures.ts';
export {
  recordImportedScores,
  type ImportedScoresRecorded,
  type RecordImportedScoresError,
} from './record-imported-scores.ts';
export { startFixtureImport, type StartFixtureImportError } from './start-fixture-import.ts';
export {
  mayTransferTrackerGames,
  trackerTransferPermissions,
} from './may-transfer-tracker-games.ts';
export {
  planTrackerTransfer,
  type GameOutcome,
  type GameProblem,
  type PlannedGame,
  type PlannedPerson,
  type PlanOptions,
  type TransferPlan,
} from './plan-tracker-transfer.ts';
export {
  runTrackerTransfer,
  transferDeviceId,
  type TotalDifference,
  type TrackerTransferTx,
  type TransferReport,
  type TransferStop,
} from './run-tracker-transfer.ts';
export type { LineDifference } from './tracker-lines.ts';
export type {
  PlatformGameFact,
  RosterPersonFact,
  SeasonGameFact,
  SeasonTeamFact,
  SideTotalsFact,
  TrackerData,
  TrackerTransferReads,
} from './tracker-transfer-data.ts';
export { describeTransferPlan, describeTransferReport } from './tracker-transfer-words.ts';
export { undoFixtureImport, type UndoFixtureImportError } from './undo-fixture-import.ts';
export { describeSourceRead } from './source-export-words.ts';
export {
  isSignInTable,
  readSourceExport,
  sourceNameKey,
  tableAddsUp,
} from './read-source-export.ts';
export {
  sourceExportLimits,
  type SourceAward,
  type SourceSiteText,
  type SourceSponsor,
  type SourceClub,
  type SourceConference,
  type SourceData,
  type SourceDidNotPlay,
  type SourceExportInput,
  type SourceFile,
  type SourceGame,
  type SourceGameStat,
  type SourcePerson,
  type SourcePlayer,
  type SourceProblem,
  type SourceProblemLevel,
  type SourceReadResult,
  type SourceRosterPlace,
  type SourceSeason,
  type SourceSeasonStat,
  type SourceStatDefinition,
  type SourceTeam,
  type SourceWaiting,
  type SourceMediaRow,
  type SourceTableCount,
} from './source-export-types.ts';
export {
  sourceStatisticsHeld,
  sourceStatisticsSet,
  sourceStatisticsNamed,
  sourceStatisticsOfSeason,
  sourceSeasonStatistics,
} from './source-statistics.ts';
export {
  localDayAndTime,
  planSourceTransfer,
  shortNameOf,
  sourceGameId,
  sourceBracket,
  sourcePlayoffReason,
  sourceRoundLabel,
  sourceTransferId,
  type SourceTransferRowKind,
  sourceMinutesSlug,
  sourceStatisticKeys,
  sourceGameLabel,
  splitName,
  type AcrossSeasons,
  type NotPlaced,
  type PlannedGame as PlannedSourceGame,
  type PlannedLine,
  type PlannedResult,
  type PlannedAward,
  type PlannedAwardType,
  type PlannedSponsor,
  type PlannedPlayLog,
  type SameName,
  type SourceTransferOptions,
  type SourceTransferPlan,
  type ForfeitNumbers,
  forfeitNumbersChoices,
} from './plan-source-transfer.ts';
export {
  awardWeekWords,
  describeSourceTransfer,
  notPlacedInWords,
  type SourceTransferCounts,
  type SourceTransferDone,
  type SourceTransferRefusal,
  type SiteTextOutcome,
  siteTextGroupWords,
  startingPageOutcomeWords,
  ruledForfeitReason,
} from './source-transfer-words.ts';
export {
  compareSourceTotals,
  type PlatformPlayerTotals,
  type PlatformTeamTotals,
  type PlatformTotals,
  type SourceTotalsCheck,
  type TotalsDifference,
  type TotalsExplanation,
  type ForfeitLinesNotCounted,
} from './compare-source-totals.ts';
export { describeSourceTotalsCheck } from './source-totals-words.ts';
export {
  bannerTextPlaces,
  isJsonText,
  planSiteTexts,
  siteTextGroupOf,
  siteTextGroups,
  siteTextPlaces,
  type BannerTextField,
  type PlannedBannerText,
  type PlannedSiteText,
  type SiteTextField,
  type SiteTextGroup,
  type SiteTextLeft,
  type SiteTextPlan,
  type SiteTextUnusable,
} from './plan-site-texts.ts';
export { placeLeagueTypePages, type LeagueTypePagesOutcome } from './place-league-type-pages.ts';
export { placePresetDesign, type StoredDesignDraft } from './starting-design.ts';
export {
  parsePagesDocumentOf,
  placePresetPages,
  placeStartingPages,
  publishStartingPagesOf,
  startingPageKeys,
  startingPages,
  startingPagesOf,
  type StartingPageKey,
  type StartingPageOutcome,
  type StartingPagesPublish,
} from './starting-pages.ts';
export {
  describeLeftBehind,
  leftBehindRecord,
  type LeftBehind,
  type LeftBehindRecord,
} from './left-behind-words.ts';
