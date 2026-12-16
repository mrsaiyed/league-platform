// The leagues module (T2 §3). Other modules and packages use only what is here.
export {
  createLeague,
  type CreatedLeague,
  type CreateLeagueError,
} from './commands/create-league.ts';
export {
  removeDraftLeague,
  type RemovedDraftLeague,
  type RemoveDraftLeagueError,
} from './commands/remove-draft-league.ts';
export { namedTimeZone } from './time-zone.ts';
export { allTimeZones, commonTimeZones, isOfferedTimeZone } from './time-zone-choices.ts';
export {
  checkLogoPng,
  logoMaxBytes,
  logoMaxSide,
  pngCrc,
  type LogoPngCheck,
  type LogoPngRefusal,
} from './logo-png.ts';
export type { LogoRecord, LogosStore, LogosTx, NewLogo, NewSponsorLogo } from './logos.ts';
export { setLeagueLogo, type SetLeagueLogoError } from './commands/set-league-logo.ts';
export { removeLeagueLogo } from './commands/remove-league-logo.ts';
export { createDivision, type CreateDivisionError } from './commands/create-division.ts';
export { listDivisions } from './commands/list-divisions.ts';
export { removeDivision, type RemoveDivisionError } from './commands/remove-division.ts';
export { reorderDivisions, type ReorderDivisionsError } from './commands/reorder-divisions.ts';
export { restoreDivision, type RestoreDivisionError } from './commands/restore-division.ts';
export { updateDivision, type UpdateDivisionError } from './commands/update-division.ts';
export { createSeason, type CreateSeasonError } from './commands/create-season.ts';
export { getSeason, type GetSeasonError } from './commands/get-season.ts';
export { updateSeason, type UpdateSeasonError } from './commands/update-season.ts';
export {
  previewSeasonRules,
  type PreviewSeasonRulesError,
} from './commands/preview-season-rules.ts';
export { setSeasonRules, type SetSeasonRulesError } from './commands/set-season-rules.ts';
export {
  setSeasonRosterSettings,
  type SetSeasonRosterSettingsError,
} from './commands/set-season-roster-settings.ts';
export { readSeasonRules, type SeasonView } from './commands/season-view.ts';
export { renameShortName, type RenameShortNameError } from './commands/rename-short-name.ts';
export { setCurrentSeason, type SetCurrentSeasonError } from './commands/set-current-season.ts';
export {
  startSeason,
  type StartSeasonError,
  type StartSeasonValue,
} from './commands/start-season.ts';
export { archiveSeason, type ArchiveSeasonError } from './commands/archive-season.ts';
export { seasonIsArchived } from './archived-season.ts';
export {
  archivedSeasonStatus,
  hiddenSeasonStatus,
  seasonCarryChoices,
  type SeasonCarry,
} from './league-values.ts';
export type { SeasonSetupCopied, SeasonSetupCopy } from './ports.ts';
export {
  setLeagueName,
  type ChangedSinceRead,
  type LeagueName,
} from './commands/set-league-name.ts';
export {
  holdsChildrenInFull,
  readYouthResets,
  setLeagueAudience,
  type LeagueAudienceSaved,
  type YouthResets,
  type SetLeagueAudienceError,
} from './commands/set-league-audience.ts';
export { setLeagueProfile, type SetLeagueProfileError } from './commands/set-league-profile.ts';
export {
  leagueTextLimits,
  setLeagueTexts,
  type SetLeagueTextsError,
} from './commands/set-league-texts.ts';
export { setLeagueWording, type SetLeagueWordingError } from './commands/set-league-wording.ts';
export {
  applyLeagueType,
  type ApplyLeagueTypeError,
  type LeagueTypeApplied,
} from './commands/apply-league-type.ts';
export { chooseLeagueType, type ChooseLeagueTypeError } from './commands/choose-league-type.ts';
export {
  hasOwnDivisionWord,
  leagueTypeChanges,
  typeAskNeeded,
  wordingAfterType,
  type SettingChange,
  type SettingSection,
  type ChangeValue,
} from './league-type-changes.ts';
export { finishLeagueSetup } from './commands/finish-league-setup.ts';
export {
  makeSetupDivisions,
  setupDivisionsMax,
  type MakeSetupDivisionsError,
} from './commands/make-setup-divisions.ts';
export { readLeagueSetup, type LeagueSetupView } from './commands/read-league-setup.ts';
export { setLeagueStatus, type SetLeagueStatusError } from './commands/set-league-status.ts';
export { liftSuspension } from './commands/lift-suspension.ts';
export { suspendLeague, type StaffLeagueError } from './commands/suspend-league.ts';
export { takeBackShortName, type TakeBackShortNameError } from './commands/take-back-short-name.ts';
export { deleteLeague, type DeleteLeagueError } from './commands/delete-league.ts';
export {
  restoreDeletedLeague,
  type RestoreDeletedLeagueError,
} from './commands/restore-deleted-league.ts';
export { purgeDeletedLeague } from './purge-deleted-league.ts';
export {
  restoreJobs,
  workRedoneOnRestore,
  type RequeuedWork,
  type RestoreWork,
  type UnfinishedWork,
} from './restore-work.ts';
export { audienceChange, type AudienceChange } from './rules/audience-change.ts';
export {
  publishSiteDesign,
  type PublishedSiteDesign,
  type PublishSiteDesignError,
} from './commands/publish-site-design.ts';
export { publishSitePages, type PublishSitePagesError } from './commands/publish-site-pages.ts';
export { readSiteDraft, type SiteDraftView } from './commands/read-site-draft.ts';
export { listSiteReleases, type SiteHistoryView } from './commands/list-site-releases.ts';
export {
  restoreSiteReleaseToDraft,
  type RestoreSiteReleaseError,
} from './commands/restore-site-release-to-draft.ts';
export { saveSitePages, type SaveSitePagesError } from './commands/save-site-pages.ts';
export {
  saveSiteDesignDraft,
  type SaveSiteDesignDraftError,
} from './commands/save-site-design-draft.ts';
export {
  setSetting,
  setSettingFor,
  type SetSettingError,
  type SettingSaved,
} from './commands/set-setting.ts';
export {
  clearSetting,
  clearSettingFor,
  leaguesFirstChildGuard,
  type ClearSettingError,
} from './commands/clear-setting.ts';
export {
  confirmedChildrenInFullRow,
  putBackOnFirstChild,
  putBackOnFirstChildCleared,
  restoreClearedSettings,
  watchForFirstChild,
  type ClearedSetting,
  type FirstChildGuard,
  type RestoreGuard,
} from './commands/put-back-on-first-child.ts';
export {
  declaredSettings,
  membersStartPage,
  startPageChoices,
  whoMayScore,
  whoMayScoreChoices,
  scorekeeperReopenMinutes,
  scorekeepersMayChangeFormat,
  tablePlayers,
  tablePlayersChoices,
  startingStatsLevel,
  statsLevelChoices,
  teamsMayChooseStatsLevel,
  minimumGamesToRank,
  travelLongTripMiles,
  travelSchoolNights,
  leadersForFoulsAndTurnovers,
  publicNames,
  publicNamesChoices,
  childrenInFullConfirmed,
  playersMayAskForInitials,
  scorekeepersSeeFullNames,
  siteNotice,
  siteDoNotIndex,
  playerPages,
  siteAwards,
  siteSponsors,
  siteLiveStats,
  featureSwitches,
  playerPagesChoices,
} from './settings/declarations.ts';
export {
  readPlayerPages,
  type PlayerPagesState,
  type PlayerPagesStore,
} from './settings/read-player-pages.ts';
export {
  childrenKeepOutOfSearch,
  readSiteFacts,
  type SiteFacts,
  type SiteFactsStore,
} from './settings/read-site-facts.ts';
export {
  defineSetting,
  hasLimits,
  isFeatureOff,
  needsConfirming,
  settingLevels,
  settingRegistry,
  SettingDeclarationError,
  type Setting,
  type SettingDeclaration,
  type SettingLevel,
  type SettingRegistry,
} from './settings/define-setting.ts';
export { getSetting } from './settings/get-setting.ts';
export {
  describeSetting,
  kindOf,
  type SettingField,
  type SettingKind,
} from './settings/describe-setting.ts';
export { listLeagueSettings, type LeagueSettingRow } from './settings/list-league-settings.ts';
export { readPrivacyFacts, type PrivacyFacts } from './settings/read-privacy-facts.ts';
export { readLeagueSettings, type LeagueSettingsView } from './settings/read-league-settings.ts';
export { readPublishChecks } from './queries/read-publish-checks.ts';
// Whether the person may change the league's settings: the League settings screen draws
// its Publish button by it (step 2.240); the commands check it themselves.
export { mayChangeLeagueSettings, mayDeleteLeague, mayEditLeague } from './policy.ts';
export {
  firstUnmetCheck,
  publishCheckKeys,
  publishChecks,
  type PublishCheck,
  type PublishCheckKey,
  type PublishFacts,
} from './rules/publish-checks.ts';
export { lookupSetting, type SettingValue, type StoredSetting } from './settings/lookup-setting.ts';
export {
  leagueCreated,
  leagueNameChanged,
  leagueSettingChanged,
  leagueShortNameChanged,
  leagueStatusChanged,
  type LeagueCreated,
  type LeagueNameChanged,
  type LeagueSettingChanged,
  type LeagueShortNameChanged,
  type LeagueStatusChanged,
} from './events.ts';
export { leagueTransitions, readOnlyStatuses, type Transition } from './league-states.ts';
export {
  audiences,
  leagueStatuses,
  listedByDefault,
  seasonStatuses,
  type Audience,
  type LeagueStatus,
  type SeasonStatus,
} from './league-values.ts';
export {
  dayIn,
  newLeagueFields,
  planNewLeague,
  seasonPartOf,
  seasonParts,
  seasonSlugOf,
  suggestedSeason,
  whoPlaysChoices,
  type NewLeagueAnswers,
  type NewLeagueField,
  type NewLeaguePlan,
  type NewLeaguePlanResult,
  type NewLeagueProblem,
  type SeasonPart,
  type SeasonSuggestion,
  type WhoPlays,
} from './rules/new-league-plan.ts';
export {
  clockModes,
  gameRuleAnswers,
  gameRuleAnswersOf,
  gameRuleQuestions,
  teamFoulsResets,
  withGameRuleAnswers,
  type ClockMode,
  type GameRuleAnswers,
  type GameRuleQuestion,
  type GameRuleRefusal,
  type TeamFoulsResetAnswer,
} from './rules/game-rule-answers.ts';
export type {
  DivisionChange,
  DivisionRecord,
  DivisionsStore,
  DraftLeagueRemoval,
  DeletedLeagueRestore,
  DraftLeagueRemovalAsked,
  LeagueProfile,
  LeagueProfileChange,
  LeagueSetup,
  LeagueSetupChange,
  LeagueTexts,
  LeagueRecord,
  LeagueRemovalFinding,
  LeagueRemovalStore,
  LeagueRemovalTx,
  StaffLeagueStore,
  StaffLeagueTx,
  StaffSecurityEntry,
  StaffLeagueActivity,
  LeaguesStore,
  LeaguesTx,
  NameSearchFound,
  NameSearchKinds,
  NameSearchPrograms,
  NameSearchStore,
  NameSearchTx,
  NewDivision,
  NewLeague,
  NewSeason,
  NewSiteRelease,
  ProgramSport,
  SeasonChange,
  SeasonRecord,
  SettingPlace,
  StoredSettingRow,
} from './ports.ts';
export {
  adminAreas,
  checkedSiteOrigin,
  forwardedLeagueUrl,
  gameAnchor,
  isLeagueIdFormat,
  isLeagueSiteName,
  leagueApiBase,
  leagueApiUrl,
  leaguePages,
  leagueUrl,
  type AdminArea,
  type LeagueAddressee,
  type LeaguePage,
  type LeagueUrlOptions,
} from './rules/league-url.ts';
export {
  adminAreaPermissions,
  holdsAnywhere,
  mayOpenTracker,
  openAdminAreas,
} from './rules/admin-area-access.ts';
export { platformPages, platformUrl, type PlatformPage } from './rules/platform-url.ts';
export {
  divisionTrips,
  type DivisionTrips,
  type LongestTrip,
  type MilesBetween,
  type PlacedTeam,
  type PlacePoint,
} from './rules/division-trips.ts';
export {
  newGroupKey,
  proposeDivisions,
  type DivisionSuggestion,
  type DivisionSuggestionInput,
  type DivisionSuggestionProblem,
  type DivisionSuggestionResult,
  type LeftOutTeam,
  type SuggestedGroup,
  type SuggestionTeam,
} from './rules/propose-divisions.ts';
export {
  hiddenLeagueStatuses,
  isLeagueHidden,
  mayOpenLeague,
  maySeeDraftLeague,
  maySeeSuspendedLeague,
} from './rules/league-visibility.ts';
export {
  myLeagues,
  type AccountLeagueRow,
  type LeagueMembership,
  type MyLeague,
  type MyLeaguesReader,
} from './queries/my-leagues.ts';
export { isBlockedShortName, isShortNameFormat, isSystemShortName } from './short-names.ts';
// "Start a league" on the account page (step 2.289, T-923).
export { startLeague, type StartLeagueError } from './commands/start-league.ts';
export {
  planStartedLeague,
  suggestedShortName,
  type StartLeagueField,
  type StartLeaguePlanResult,
  type StartLeagueProblem,
} from './rules/start-league-plan.ts';
export {
  binCutoff,
  binKeepDays,
  binKinds,
  removedForGoodAt,
  type BinCounts,
  type BinDetails,
  type BinKind,
  type BinListing,
  type BinnedItem,
  type BinStore,
  type BinTx,
  type RestoreGameTx,
  type GameInBin,
  type PersonInBin,
  type TeamInBin,
} from './bin.ts';
export { binEmptyJob, emptyBin, nightlyBinEmptyJob } from './empty-bin.ts';
export { listBin, type BinList } from './commands/list-bin.ts';
export { listBinPart, type BinPart } from './commands/list-bin-part.ts';
export { nameSearchShown, searchByName, type NameSearchResult } from './commands/search-by-name.ts';
export { restoreGame, type RestoreGameError, type RestoredGame } from './commands/restore-game.ts';
export { restorePerson, type RestorePersonError } from './commands/restore-person.ts';
export { restoreTeam, type RestoreTeamError } from './commands/restore-team.ts';
