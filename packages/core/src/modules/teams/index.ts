// The teams module (T2 §3). Other modules and packages use only what is here.
export {
  addHistoryToRoster,
  addToRoster,
  type AddToRosterError,
} from './commands/add-to-roster.ts';
export { changeRosterEntry, type ChangeRosterEntryError } from './commands/change-roster-entry.ts';
export { checkDivisions } from './commands/check-divisions.ts';
export {
  applyDivisionSuggestion,
  type ApplyDivisionSuggestionError,
  type DivisionSuggestionApplied,
} from './commands/apply-division-suggestion.ts';
export { suggestDivisions, type SuggestDivisionsError } from './commands/suggest-divisions.ts';
export type { DivisionMoveTx } from './division-level.ts';
export type {
  DivisionsSuggested,
  PlacedByHand,
  SuggestedDivision,
  SuggestedTeam,
} from './division-suggestion.ts';
export {
  checkDivision,
  type CheckedTeam,
  type CheckedTrip,
  type DivisionCheck,
  type DivisionsCheck,
} from './division-check.ts';
export { countTeamGames, type CountTeamGamesError } from './commands/count-team-games.ts';
export { getTeam, type GetTeamError, type TeamWithPlace } from './commands/get-team.ts';
export {
  listSchoolPlaces,
  type ListSchoolPlacesError,
  type LoneTeamPlace,
  type SchoolPlace,
  type SchoolPlaces,
} from './commands/list-school-places.ts';
export {
  readSeasonTravel,
  type ReadSeasonTravelError,
  type SeasonTravel,
} from './commands/read-season-travel.ts';
export { setTeamPlace, type SetTeamPlaceError } from './commands/set-team-place.ts';
export { setClubPlace, type SetClubPlaceError } from './commands/set-club-place.ts';
export { setTeamClub, type SetTeamClubError } from './commands/set-team-club.ts';
export { clubName, createClub, type CreateClubError } from './commands/create-club.ts';
export {
  resolveTeamPlace,
  teamPlace,
  type ClubRecord,
  type KeptPlace,
  type PlaceSource,
  type PlacesTx,
  type ResolvedPlace,
  type TeamAway,
  type TeamPlace,
  type TeamPlaceChange,
  type TeamPlaceRow,
  type TeamPlacesStore,
} from './team-place.ts';
export { listRoster, type ListRosterError } from './commands/list-roster.ts';
export { markLeft, type MarkLeftError } from './commands/mark-left.ts';
export {
  putBackOnRoster,
  type PutBackOnRosterError,
  type PutBackOnRosterValue,
} from './commands/put-back-on-roster.ts';
export {
  reorderRoster,
  type ReorderRosterError,
  type ReorderRosterResult,
} from './commands/reorder-roster.ts';
export { createTeam, type CreateTeamError } from './commands/create-team.ts';
export { removeTeam, type RemoveTeamError } from './commands/remove-team.ts';
export {
  setTeamStatsVisibility,
  type SetTeamStatsVisibilityError,
} from './commands/set-team-stats-visibility.ts';
export { updateTeam, type UpdateTeamError } from './commands/update-team.ts';
export { setTeamLogo, type SetTeamLogoError } from './commands/set-team-logo.ts';
export { removeTeamLogo, type RemoveTeamLogoError } from './commands/remove-team-logo.ts';
export { markTeamLeft, type MarkTeamLeftError } from './commands/mark-team-left.ts';
export { undoTeamLeft, type UndoTeamLeftError } from './commands/undo-team-left.ts';
export {
  publicRosterLine,
  rosterNotShared,
  rosterShared,
  publicTeam,
  type PublicDisplay,
  type PublicDivision,
  type PublicRoster,
  type PublicRosterLine,
  type PublicTeam,
  type RosterLineSource,
  type TeamRosterSource,
} from './public-team.ts';
export {
  statsVisibilityChoices,
  type TeamRosterVisibility,
  type TeamStatsVisibility,
} from './team-fields.ts';
export {
  setTeamRosterVisibility,
  type SetTeamRosterVisibilityError,
} from './commands/set-team-roster-visibility.ts';
export type { GameWithoutResult, TeamGames } from './team-games.ts';
export { teamGamesOf } from './team-games.ts';
export { rosterRoles } from './roster-fields.ts';
export { belowSmallest, rosterRuleRefusal, rosterSize, type RosterRules } from './roster-rules.ts';
export type {
  NewRosterEntry,
  NewTeam,
  RosterEntryChange,
  RosterEntryRecord,
  RosterLine,
  TableEntry,
  TableReview,
  TableReviewLine,
  RosterTaken,
  TeamChange,
  TeamGamesRecord,
  TeamGameToPlay,
  TeamRecord,
  TeamsStore,
  TeamsTx,
  TeamTaken,
} from './ports.ts';
export { listTablePlayers } from './commands/list-table-players.ts';
export { reviewTablePlayer, type ReviewTablePlayerError } from './commands/review-table-player.ts';
export { binTablePlayer, type BinTablePlayerError } from './commands/bin-table-player.ts';
export { leagueStartingStatsLevel } from './stats-level-settings.ts';
