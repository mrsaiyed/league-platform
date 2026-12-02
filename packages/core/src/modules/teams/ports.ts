// What the teams module needs from storage. packages/database supplies it, bound to
// one transaction for one league, so none of these take a league id (T-28).
import type { CommandTx } from '../../command/index.ts';
import type { AccessReader, ActivityLog } from '../access/index.ts';
import type { StoredSetting } from '../leagues/index.ts';

/** A team of a season, in or out of the bin (T3 §7). */
export type TeamRecord = {
  readonly id: string;
  readonly seasonId: string;
  /** A division of the same season, or null. */
  readonly divisionId: string | null;
  /** The short name its address is built from, unique in the season. */
  readonly slug: string;
  readonly name: string;
  /** Lower-case #rrggbb, or null for the league's own colors. */
  readonly color: string | null;
  /** S-22: 'everyone', 'members', 'team' or 'staff' (the database knows all four). */
  readonly statsVisibility: string;
  /** S-259: 'shown' or 'staff' (only its staff and the league's admins are sent its people). */
  readonly rosterVisibility: string;
  /** The same team across seasons (a new team gets its own). */
  readonly lineageId: string;
  readonly binned: boolean;
  /** Has left the league mid-season (S-87): kept, with its results, marked, offered for no new game. */
  readonly left: boolean;
  readonly version: number;
};

export type NewTeam = {
  /** The id to give it (T-608, the source transfer); a new one when left out. */
  readonly fixedId?: string;
  readonly seasonId: string;
  readonly divisionId: string | null;
  readonly slug: string;
  readonly name: string;
  readonly color: string | null;
  readonly statsVisibility: string;
  /** The lineage of the team it continues; a lineage of its own when left out. */
  readonly lineageId?: string;
  /** S-259: the roster setting of the team it continues (T-892); 'shown' when left out. */
  readonly rosterVisibility?: string;
};

/** What a team change sets; a field left out stays as it is, null clears a division or color. */
export type TeamChange = {
  divisionId?: string | null;
  slug?: string;
  name?: string;
  color?: string | null;
  statsVisibility?: string;
  /** S-259: 'shown' or 'staff'. */
  rosterVisibility?: string;
  /** S-87: true marks the team as having left the league now, false takes the mark off. */
  left?: boolean;
};

/**
 * A game of the team not in the bin and without a result yet (scheduled, postponed, or
 * being played now): its day in the league's own time zone and its round's number, where
 * it has them.
 */
export type TeamGameToPlay = {
  readonly id: string;
  /** yyyy-mm-dd, or null for a game with no day yet. */
  readonly date: string | null;
  readonly round: number | null;
};

/**
 * What a team has of games, for whether it may go to the bin (A-17): how many of its games
 * not in the bin have a final or forfeited result, those without a result yet, and its
 * season's schedule draft as stored, whose games count too (team-games.ts reads it).
 */
export type TeamGamesRecord = {
  readonly played: number;
  /** By day, those with no day last. */
  readonly toPlay: readonly TeamGameToPlay[];
  /** The season's schedule draft's changes as stored, or null when the season has none. */
  readonly draftChanges: unknown;
};

/** Which of a team's unique fields a save hit. */
export type TeamTaken = 'slug-taken' | 'name-taken';

/** A person on a team (T3 §7). A person who left keeps the entry, with a leaving date (R-17, T-52). */
export type RosterEntryRecord = {
  readonly id: string;
  readonly teamId: string;
  readonly personId: string;
  /** '0' to '99' or '00', or null for no number yet. */
  readonly jerseyNumber: string | null;
  /** 'player', 'captain' or 'coach': a label only (a sign-in role is an invitation). */
  readonly role: string;
  /** A date as yyyy-mm-dd, or null. */
  readonly joinedOn: string | null;
  readonly leftOn: string | null;
  readonly sort: number;
  readonly version: number;
};

/**
 * A player added at a scorer's table who waits for an admin's review (S-6, step 2.71):
 * who, the number and team, and the game they were added at. A person's private fields
 * are never part of it (R-16).
 */
export type TableReviewLine = {
  readonly rosterEntryId: string;
  readonly version: number;
  readonly personId: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly jerseyNumber: string | null;
  readonly teamId: string;
  readonly teamName: string;
  readonly gameId: string;
  /** When the game was set to start, or null with no time. */
  readonly gameStartsAt: Date | null;
};

/** An entry's facts as the scorer's table left them, for the admin's review. */
export type TableEntry = {
  readonly teamId: string;
  readonly personId: string;
  readonly addedAtGameId: string | null;
  readonly needsReview: boolean;
  readonly version: number;
};

/** A review's change: a name, the end of the review, or both. */
export type TableReview = {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly confirm: boolean;
};

/** A roster entry with the name of its person, for the roster list. */
export type RosterLine = RosterEntryRecord & {
  readonly firstName: string;
  readonly lastName: string;
  readonly publicName: string | null;
  /** Added at a scorer's table and waiting for an admin's review (S-6); absent where not read. */
  readonly needsReview?: boolean;
  /**
   * What the person asked for about their name on public pages (R-23): none, initials or
   * removed. Admin → Teams says it beside the recorded name (R-33, step 2.146); absent
   * where not read.
   */
  readonly nameRequest?: string;
};

export type NewRosterEntry = {
  /** The id to give it (T-608, the source transfer); a new one when left out. */
  readonly fixedId?: string;
  readonly teamId: string;
  readonly personId: string;
  readonly jerseyNumber: string | null;
  readonly role: string;
  readonly joinedOn: string | null;
  /**
   * The game they first played in as a walk-up (S-6), for a transfer of history only
   * (S-217): someone the old site registered on no team who played for this one.
   */
  readonly addedAtGameId?: string;
};

/**
 * What a roster change sets; a field left out stays as it is, null clears a number, and
 * a leaving date of null puts the entry back on the roster (marked as left by mistake).
 */
export type RosterEntryChange = {
  jerseyNumber?: string | null;
  role?: string;
  leftOn?: string | null;
  sort?: number;
};

/** Why a roster write was refused by the database. */
export type RosterTaken = 'already-on-team' | 'jersey-taken';

export type TeamsStore = {
  /** The league's own stored rows for one setting key (no program or season), as setting_values keeps them. */
  readonly leagueSettingRows: (key: string) => Promise<readonly StoredSetting[]>;
  /** The team with this id, in the bin or not, or undefined if it is not in this league. */
  readonly find: (teamId: string) => Promise<TeamRecord | undefined>;
  /**
   * Adds a team with a lineage of its own: its id, or which of its short name and
   * name a team of the season not in the bin already has (a name in any capitals).
   */
  readonly create: (team: NewTeam) => Promise<string | TeamTaken | 'lineage-taken'>;
  /**
   * Changes a team not in the bin if it is still at `version` (T-46): the new
   * version, which field is taken, or undefined if it is not there or moved on.
   */
  readonly update: (
    teamId: string,
    change: TeamChange,
    version: number,
  ) => Promise<number | TeamTaken | undefined>;
  /** T-780: holds the team's row until the save ends, before reading what names it. */
  readonly lockToBin: (teamId: string) => Promise<void>;
  /**
   * T-780: holds the person's row shared until the save ends (a remove waits, or is
   * waited for): whether they are still outside the bin.
   */
  readonly lockPersonShared: (personId: string) => Promise<boolean>;
  /** T-780: as lockPersonShared, for the division a team is put in. */
  readonly lockDivisionShared: (divisionId: string) => Promise<boolean>;
  /** Moves a team to the bin or brings it back: false if it is not in this league. */
  readonly setBinned: (teamId: string, binned: boolean) => Promise<boolean | TeamTaken>;
  /** The team's games and its season's schedule draft (A-17); none for a team not in this league. */
  readonly games: (teamId: string, seasonId: string) => Promise<TeamGamesRecord>;
  /** The person (not merged into another) and whether they are in the bin, or undefined. */
  readonly findPerson: (
    personId: string,
  ) => Promise<{ readonly id: string; readonly binned: boolean } | undefined>;
  readonly findRosterEntry: (entryId: string) => Promise<RosterEntryRecord | undefined>;
  /** Every entry of the team, those who left too, in roster order. */
  readonly listRoster: (teamId: string) => Promise<readonly RosterLine[]>;
  /**
   * Adds a person to the end of a team's roster: the entry's id, or why the database
   * refused (the person is already on the team; the number is worn, where the season
   * asks for unique numbers, 0008).
   */
  readonly addRosterEntry: (entry: NewRosterEntry) => Promise<string | RosterTaken>;
  /**
   * Changes an entry: the new version, why it was refused, or undefined if it is not
   * there or, when `version` is given, has moved on (T-46). Clearing the leaving date is
   * refused as the database refuses an open entry: the person is on the team again
   * (`already-on-team`), or their number is worn, where the season asks for unique
   * numbers (`jersey-taken`).
   */
  readonly updateRosterEntry: (
    entryId: string,
    change: RosterEntryChange,
    version?: number,
  ) => Promise<number | RosterTaken | undefined>;
  /**
   * Today in the league's own time zone (yyyy-mm-dd), by the database's clock: a leaving
   * date cannot be after it.
   */
  readonly leagueToday: () => Promise<string>;
  /** The season's rules as stored (read them with upgradeSeasonRules), or undefined if not here. */
  readonly seasonRules: (seasonId: string) => Promise<unknown>;
  /**
   * Takes the league's row FOR NO KEY UPDATE until the transaction ends (T-741), so two
   * additions to one roster are counted one after the other.
   */
  readonly lockLeague: () => Promise<void>;
  /**
   * The roster setting (S-259) of this team's lineage: 'staff' when any team of it, in any
   * season, the bin included, says so, else 'shown', as the public site follows it;
   * undefined for a team not in this league (T-892, fix 5 of step 2.219).
   */
  readonly lineageRosterVisibility: (teamId: string) => Promise<string | undefined>;
  /**
   * The other teams of this team's lineage, in every season, the bin included; none for a
   * team not in this league (S-259: the setting is the lineage's, fix 5 of step 2.219).
   */
  readonly lineageTeamIds: (teamId: string) => Promise<readonly string[]>;
  /**
   * Saves the roster setting on every team of this team's lineage, itself included, in
   * every season, the bin included; answers the ids of the rows it changed.
   */
  readonly setLineageRosterVisibility: (
    teamId: string,
    rosterVisibility: string,
  ) => Promise<readonly string[]>;
  /** The program a season belongs to (where a team's permission is checked), or undefined. */
  readonly seasonProgramId: (seasonId: string) => Promise<string | undefined>;
  /** Whether the season is archived, so read-only (O-12, step 2.130); false if not here. */
  readonly seasonArchived: (seasonId: string) => Promise<boolean>;
  /** The season's players added at a scorer's table and waiting for review, by team, number, name. */
  readonly listTablePlayers: (seasonId: string) => Promise<readonly TableReviewLine[]>;
  /** An entry's table facts, or undefined if it is not here or its team or person is in the bin. */
  readonly findTableEntry: (entryId: string) => Promise<TableEntry | undefined>;
  /**
   * Names the person, ends the review, or both, in one savepoint, only while the entry
   * still waits for review at `version`: the new version, `jersey-taken` where the season
   * wants unique numbers and someone wears it (0015), or undefined if it moved on.
   */
  readonly reviewTablePlayer: (
    entryId: string,
    version: number,
    review: TableReview,
  ) => Promise<number | 'jersey-taken' | undefined>;
  /**
   * Takes the entry away and sends the person to the bin (T-45) when nothing else holds
   * them; refused while the person has a box score line in any game (S-45), while a game
   * of the team is live or still has its scoring session (`game-going`, S-261), or when
   * the entry no longer waits for review at `version` (`changed-since-read`): judged
   * again after the team's games are locked, as another admin may have confirmed them.
   */
  readonly binTablePlayer: (
    entryId: string,
    personId: string,
    gameId: string,
    teamId: string,
    version: number,
  ) => Promise<'removed' | 'has-lines' | 'game-going' | 'changed-since-read' | 'failed'>;
  /** The season a division belongs to and whether it is in the bin, or undefined if not found. */
  readonly findDivision: (
    divisionId: string,
  ) => Promise<{ readonly seasonId: string; readonly binned: boolean } | undefined>;
};

/** A teams command's transaction: its store, the access reader and the activity log (A-6). */
export type TeamsTx = CommandTx & {
  readonly teams: TeamsStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};
