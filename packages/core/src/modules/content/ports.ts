// What the content module needs from storage (T2 `content`: awards only, step 2.282).
// packages/database supplies it, bound to one transaction for one league, so none of
// these take a league id (T-28).
import type { CommandTx } from '../../command/index.ts';
import type { AccessReader, ActivityLog } from '../access/index.ts';

/** An award the league gives (T3 §awards): its name in the league's words. */
export type AwardTypeRecord = {
  readonly id: string;
  readonly name: string;
  /** The old site's column a transfer made it from, or null. */
  readonly sourceKey: string | null;
  readonly sortOrder: number;
  readonly version: number;
};

export type NewAwardType = {
  readonly id: string;
  readonly name: string;
  readonly sourceKey: string | null;
  readonly sortOrder: number;
};

/** An award given: to a person, a team, or neither with the old name kept as a note. */
export type NewAward = {
  readonly id: string;
  readonly seasonId: string;
  readonly roundId: string | null;
  readonly awardTypeId: string;
  readonly personId: string | null;
  readonly teamId: string | null;
  readonly note: string | null;
  readonly sortOrder: number;
};

/** An old site's name that matched nobody, kept on its award (admins only, T-921). */
export type KeptAwardNote = {
  readonly awardId: string;
  readonly seasonName: string;
  readonly roundNumber: number | null;
  readonly typeName: string;
  readonly note: string;
};

export type ContentStore = {
  /** Every award the league gives, by its order. */
  listAwardTypes(): Promise<readonly AwardTypeRecord[]>;
  /** Every kept note of the league's seasons not in the bin, newest season first. */
  listKeptNotes(): Promise<readonly KeptAwardNote[]>;
  findAwardType(awardTypeId: string): Promise<AwardTypeRecord | undefined>;
  /** Adds it; false when a row of that id is already there (left as it is). */
  insertAwardType(type: NewAwardType): Promise<boolean>;
  /** Renames it at that version; the new version, or undefined when it changed since. */
  renameAwardType(awardTypeId: string, name: string, version: number): Promise<number | undefined>;
  /** Adds it; false when a row of that id is already there (left as it is). */
  insertAward(award: NewAward): Promise<boolean>;
  /** Whether the season is the league's and not in the bin. */
  seasonThere(seasonId: string): Promise<boolean>;
};

export type ContentTx = CommandTx & {
  readonly content: ContentStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};
