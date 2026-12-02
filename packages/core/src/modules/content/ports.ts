// What the content module needs from storage (T2 `content`: awards, step 2.282; sponsors,
// step 2.283).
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
  /** Worked out from the league and `sourceKey` (T-608, T-921); storage refuses any other. */
  readonly id: string;
  readonly name: string;
  readonly sourceKey: string | null;
  readonly sortOrder: number;
};

/** An award given: to a person, a team, or neither with the old name kept as a note. */
export type NewAward = {
  /** Worked out from the league and `sourceKey` (T-608, T-921); storage refuses any other. */
  readonly id: string;
  /** The source's week and column it came from (`season/3/motm2`). */
  readonly sourceKey: string;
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
  /** The award's season is in the bin: its kept name may still be cleared (T-921, 2.299). */
  readonly seasonInBin: boolean;
};

/** A sponsor of a season (T3 §sponsors, step 2.283), as League settings and the site read it. */
export type SponsorRecord = {
  readonly id: string;
  readonly seasonId: string;
  /** The tier in the league's words ("Title sponsor"). */
  readonly tier: string;
  readonly name: string;
  readonly link: string | null;
  readonly divisionId: string | null;
  /** The division's name, or null for a sponsor of the whole season. */
  readonly divisionName: string | null;
  readonly sortOrder: number;
  readonly version: number;
};

/** A sponsor the transfer brings (step 2.283): its id worked out from the league and source. */
export type NewTransferredSponsor = {
  /** Worked out from the league and `sourceKey` (T-608, T-935); storage refuses any other. */
  readonly id: string;
  /** The old site's sponsor row id. */
  readonly sourceKey: string;
  readonly seasonId: string;
  readonly divisionId: string | null;
  readonly tier: string;
  readonly name: string;
  readonly sortOrder: number;
};

/** A sponsor an admin adds in League settings: last in its season's order. */
export type NewSponsor = {
  readonly seasonId: string;
  /** One of the season's divisions, or null for the whole season. */
  readonly divisionId: string | null;
  readonly tier: string;
  readonly name: string;
  readonly link: string | null;
};

/** What an admin changes of a sponsor. */
export type SponsorChange = {
  /** One of the sponsor's season's divisions, or null for the whole season. */
  readonly divisionId: string | null;
  readonly tier: string;
  readonly name: string;
  readonly link: string | null;
};

export type ContentStore = {
  /** Every award the league gives, by its order. */
  listAwardTypes(): Promise<readonly AwardTypeRecord[]>;
  /** Every kept note of the league's seasons not in the bin, newest season first. */
  listKeptNotes(): Promise<readonly KeptAwardNote[]>;
  findAwardType(awardTypeId: string): Promise<AwardTypeRecord | undefined>;
  /** Adds it; false when a row of that id is already there (left as it is). Throws for an
   * id not worked out from this league and the source key. */
  insertAwardType(type: NewAwardType): Promise<boolean>;
  /** Renames it at that version; the new version, or undefined when it changed since. */
  renameAwardType(awardTypeId: string, name: string, version: number): Promise<number | undefined>;
  /** Adds it; false when a row of that id is already there (left as it is). Throws for an
   * id not worked out from this league and the source key. */
  insertAward(award: NewAward): Promise<boolean>;
  /** Clears its kept note; false when it is not there or has none (T-921). */
  clearAwardNote(awardId: string): Promise<boolean>;
  /** Whether the season is the league's and not in the bin. */
  seasonThere(seasonId: string): Promise<boolean>;
  /** Whether every round and team given is that season's (a binned team still is). */
  /** A season's sponsors not removed, in their order. */
  listSponsors(seasonId: string): Promise<readonly SponsorRecord[]>;
  /** A sponsor not removed. */
  findSponsor(sponsorId: string): Promise<SponsorRecord | undefined>;
  /** Adds it; false when a row of that id is already there, removed or not (left as it is).
   * Throws for an id not worked out from this league and the source key. */
  insertTransferredSponsor(sponsor: NewTransferredSponsor): Promise<boolean>;
  /** Adds it last in its season's order; its id. */
  addSponsor(sponsor: NewSponsor): Promise<string>;
  /** Changes it at that version; the new version, or undefined when it changed since. */
  updateSponsor(
    sponsorId: string,
    change: SponsorChange,
    version: number,
  ): Promise<number | undefined>;
  /** Marks it removed at that version; false when it changed since or is gone. */
  removeSponsor(sponsorId: string, version: number): Promise<boolean>;
  /** Puts it at that place in its season's order, a new version (a stale move is refused). */
  setSponsorOrder(sponsorId: string, sortOrder: number): Promise<void>;
  /** Whether every division given is that season's own and not in the bin. */
  seasonHoldsDivisions(seasonId: string, divisionIds: readonly string[]): Promise<boolean>;
  seasonHoldsAll(
    seasonId: string,
    parts: {
      readonly roundIds: readonly string[];
      readonly teamIds: readonly string[];
      /** Each must hold a roster place on a team of the season, the bin included (2.299). */
      readonly personIds: readonly string[];
    },
  ): Promise<boolean>;
};

export type ContentTx = CommandTx & {
  readonly content: ContentStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};
