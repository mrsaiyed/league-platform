// The content module (T2 §3): a league's awards (step 2.282) and sponsors (step 2.283);
// news and media come later.
export type {
  AwardCadence,
  AwardChoices,
  AwardTypeRecord,
  AwardWinner,
  GivenAwardRecord,
  ContentStore,
  ContentTx,
  KeptAwardNote,
  NewAward,
  NewAwardType,
  NewSponsor,
  NewTransferredSponsor,
  SponsorChange,
  SponsorRecord,
} from './ports.ts';
export { readAwards, type AwardsView, type ShownKeptNote } from './queries/read-awards.ts';
export {
  keptNoteShown,
  publicSeasonAwards,
  publicSeasonHonours,
  type PublicSeasonAward,
  type PublicSeasonWinner,
  type PublicAward,
  type PublicAwardWeek,
  type PublicAwardWinner,
  type SeasonAwardRow,
} from './public-awards.ts';
export {
  bringTransferredAwards,
  type BringTransferredAwardsError,
  type BroughtAwards,
} from './commands/bring-transferred-awards.ts';
export { clearAwardNote } from './commands/clear-award-note.ts';
export { awardCadences, startingSeasonAwards, type StartingAward } from './season-awards.ts';
export { addAwardType, awardTypesMax, type AddAwardTypeError } from './commands/add-award-type.ts';
export { removeAwardType, type RemoveAwardTypeError } from './commands/remove-award-type.ts';
export { giveAward, type GiveAwardError } from './commands/give-award.ts';
export { changeAward, type ChangeAwardError } from './commands/change-award.ts';
export { removeAward, type RemoveAwardError } from './commands/remove-award.ts';
export {
  readSeasonAwards,
  type ReadSeasonAwardsError,
  type SeasonAwardsView,
  type ShownGivenAward,
} from './queries/read-season-awards.ts';
export {
  awardTypeNameMax,
  renameAwardType,
  type RenameAwardTypeError,
} from './commands/rename-award-type.ts';
export {
  readSponsors,
  type ReadSponsorsError,
  type SponsorsView,
} from './queries/read-sponsors.ts';
export {
  bringTransferredSponsors,
  type BringTransferredSponsorsError,
  type BroughtSponsors,
} from './commands/bring-transferred-sponsors.ts';
export { addSponsor, type AddSponsorError } from './commands/add-sponsor.ts';
export { updateSponsor, type UpdateSponsorError } from './commands/update-sponsor.ts';
export { removeSponsor, type RemoveSponsorError } from './commands/remove-sponsor.ts';
export { moveSponsor, type MoveSponsorError } from './commands/move-sponsor.ts';
export { setSponsorLogo, type SetSponsorLogoError } from './commands/set-sponsor-logo.ts';
export { removeSponsorLogo, type RemoveSponsorLogoError } from './commands/remove-sponsor-logo.ts';
export {
  sponsorLinkMax,
  sponsorLinkPattern,
  sponsorNameMax,
  sponsorTierMax,
  sponsorsPerSeasonMax,
} from './commands/sponsor-fields.ts';
