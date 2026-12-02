// The content module (T2 §3): a league's awards (step 2.282); news, sponsors and media
// come later.
export type {
  AwardTypeRecord,
  ContentStore,
  ContentTx,
  KeptAwardNote,
  NewAward,
  NewAwardType,
} from './ports.ts';
export { readAwards, type AwardsView } from './queries/read-awards.ts';
export {
  keptNoteShown,
  publicSeasonAwards,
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
export {
  awardTypeNameMax,
  renameAwardType,
  type RenameAwardTypeError,
} from './commands/rename-award-type.ts';
