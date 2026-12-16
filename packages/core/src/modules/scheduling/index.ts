// The scheduling module (T2 §3). Other modules and packages use only what is here.
export { applyDraftChange, type ApplyChangeResult } from './rules/apply-change.ts';
export { applyDraft, type ApplyDraftResult } from './rules/apply-draft.ts';
export { findClashes } from './rules/find-clashes.ts';
export {
  bracketProblems,
  bracketWinner,
  fillBracket,
  placedToSlots,
  placeId,
  type BracketGame,
  type BracketProblem,
  type BracketSide,
  type BracketSlot,
  type FilledSlot,
  type PlacedSide,
  type PlacedSlot,
} from './bracket.ts';
export type {
  ChangeError,
  Clash,
  DraftChange,
  GameRecording,
  PlannedRound,
  ScheduleGame,
  ScheduleRound,
  ScheduleSlot,
  ScheduleState,
} from './rules/schedule-types.ts';
export {
  compareRounds,
  inRoundOrder,
  placeRounds,
  type PublicGame,
  type PublicGameTeam,
  type PublicRound,
  type PublicSchedule,
  type PublicSeasonChoice,
  type RoundPhase,
  type RoundToOrder,
  type RoundToPlace,
} from './public-schedule.ts';
export {
  publishChangeCount,
  summarizePublish,
  type PublishSummary,
} from './rules/summarize-publish.ts';
export { publishGameChanges, type PublishGameChange } from './rules/publish-game-changes.ts';
export { generatePairings, maxTimesEachPair } from './rules/generate-pairings.ts';
export { fairnessReport } from './rules/fairness-report.ts';
export { maxGamesPerTeam, placeSchedule, strictRules } from './rules/place-schedule.ts';
export { compactChanges, generationChanges } from './rules/generation-changes.ts';
export {
  generationFailureCodes,
  generationInputs,
  generationRequest,
  type GenerationFailure,
  type GenerationInputs,
  type GenerationRequest,
  type ScheduleGeneration,
} from './generation-document.ts';
export {
  DraftMovedOnError,
  runScheduleGeneration,
  scheduleGenerateJob,
  type ScheduleGenerationOutcome,
} from './run-schedule-generation.ts';
export {
  startScheduleGeneration,
  type StartScheduleGenerationError,
  type StartScheduleGenerationValue,
} from './commands/start-schedule-generation.ts';
export type {
  PlacementError,
  PlacementInput,
  PlacementResult,
  PlacementTravel,
  SeasonCourt,
  StrictRule,
  TravelTeam,
  TravelVenue,
} from './rules/placement-types.ts';
export { maxSeasonDays } from './rules/season-weeks.ts';
export type {
  FairnessInput,
  FairnessIssue,
  FairnessReport,
  FairnessRules,
  GymOffer,
  Pairing,
  PairingRound,
  PairingTeam,
  PairingsError,
  PairingsInput,
  PairingsResult,
  TeamFairness,
  TeamTravel,
  TeamUnavailableDate,
  TravelIssue,
  TravelReport,
} from './rules/pairing-types.ts';
export { addDraftGame, type AddDraftGameError } from './commands/add-draft-game.ts';
export { addDraftRound, type AddDraftRoundError } from './commands/add-draft-round.ts';
export { removeDraftRound, type RemoveDraftRoundError } from './commands/remove-draft-round.ts';
export { maxRounds, roundYears } from './rules/apply-change.ts';
export { mayAtSeason, mayListSeason } from './policy.ts';
export {
  changeDraftRoundDate,
  type ChangeDraftRoundDateError,
} from './commands/change-draft-round-date.ts';
export {
  discardScheduleDraft,
  type DiscardScheduleDraftError,
} from './commands/discard-schedule-draft.ts';
export {
  bracketView,
  getBracket,
  type BracketView,
  type GetBracketError,
  type PublicBracket,
} from './commands/get-bracket.ts';
export { setBracket, type BracketSet, type SetBracketError } from './commands/set-bracket.ts';
export {
  getScheduleDraft,
  type GetScheduleDraftError,
  type ScheduleDraftView,
  type ScheduleGenerationView,
} from './commands/get-schedule-draft.ts';
export { moveDraftGame, type MoveDraftGameError } from './commands/move-draft-game.ts';
export {
  maxGamesMovedAtOnce,
  moveDraftGames,
  type MoveDraftGamesError,
} from './commands/move-draft-games.ts';
export { putBackDraftGame, type PutBackDraftGameError } from './commands/put-back-draft-game.ts';
export { putBackDraftRound, type PutBackDraftRoundError } from './commands/put-back-draft-round.ts';
export { removeDraftGame, type RemoveDraftGameError } from './commands/remove-draft-game.ts';
export { renameDraftRound, type RenameDraftRoundError } from './commands/rename-draft-round.ts';
export { setDraftRecording, type SetDraftRecordingError } from './commands/set-draft-recording.ts';
export { swapDraftGames, type SwapDraftGamesError } from './commands/swap-draft-games.ts';
export {
  emptyDraft,
  maxDraftBytes,
  parseDraftDocument,
  type DraftDocument,
} from './draft-document.ts';
export type { DraftEditError, DraftEditValue } from './draft-edit.ts';
export { countPlaceGames } from './commands/count-place-games.ts';
export { createCourt, type CreateCourtError } from './commands/create-court.ts';
export { createVenue, type CreateVenueError } from './commands/create-venue.ts';
export { listVenues } from './commands/list-venues.ts';
export type { PlaceGames, VenueGames } from './place-games.ts';
export { removeCourt, type RemoveCourtError } from './commands/remove-court.ts';
export { removeVenue, type RemoveVenueError } from './commands/remove-venue.ts';
export { restoreCourt, type RestoreCourtError } from './commands/restore-court.ts';
export { restoreVenue, type RestoreVenueError } from './commands/restore-venue.ts';
export { updateCourt, type UpdateCourtError } from './commands/update-court.ts';
export { updateVenue, type UpdateVenueError } from './commands/update-venue.ts';
export type {
  CourtChange,
  CourtRecord,
  DraftRecord,
  NewCourt,
  FoundPlace,
  NewVenue,
  PlaceFound,
  PlaceFinder,
  PlaceGamesRecord,
  PlacePoint,
  PlacePublishedGames,
  SchedulingStore,
  SchedulingTx,
  TravelEstimate,
  TravelEstimator,
  TravelPair,
  VenuePlace,
  VenuePlacesTx,
  VenueChange,
  VenueRecord,
  VenueWithCourts,
} from './ports.ts';
export {
  previewSchedulePublish,
  type PreviewSchedulePublishError,
  type SchedulePublishPreview,
} from './commands/preview-schedule-publish.ts';
export {
  publishSchedule,
  type PublishScheduleError,
  type PublishScheduleValue,
} from './commands/publish-schedule.ts';
export type { PublishBlocker } from './publish-plan.ts';
export type {
  GameFacts,
  GameInRound,
  NewRound,
  NewPublishedGame,
  NewScheduleRevision,
  PublishedGameChange,
} from './ports.ts';
