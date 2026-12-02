// The content module (T2 §3): a league's awards (step 2.282); news, sponsors and media
// come later.
export type { AwardTypeRecord, ContentStore, ContentTx, NewAward, NewAwardType } from './ports.ts';
export {
  bringTransferredAwards,
  type BringTransferredAwardsError,
  type BroughtAwards,
} from './commands/bring-transferred-awards.ts';
export {
  awardTypeNameMax,
  renameAwardType,
  type RenameAwardTypeError,
} from './commands/rename-award-type.ts';
