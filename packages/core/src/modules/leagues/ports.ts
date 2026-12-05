// What the leagues module needs from storage. packages/database supplies it, bound
// to one transaction for one league, so none of these take a league id: they can
// only ever reach the league the transaction is for (T-28).
import type { CommandTx } from '../../command/index.ts';
import type { AccessReader, ActivityLog } from '../access/index.ts';
import type {
  DesignDocument,
  PagesDocument,
  LeagueWording,
  LeagueType,
  SeasonRules,
  StartingDesignKey,
} from '@srleagues/contracts';
import type { Audience, LeagueStatus, SeasonStatus } from './league-values.ts';
import type { SettingLevel } from './settings/define-setting.ts';
import type { UnfinishedWork } from './restore-work.ts';

/** Where a setting value is kept: the league, one program or one season (record 019). */
export type SettingPlace =
  | { readonly level: 'league' }
  | { readonly level: 'program'; readonly programId: string }
  | { readonly level: 'season'; readonly seasonId: string };

/**
 * What League settings → Profile changes besides the name and short name (step 2.125
 * part 2): how people reach the league, where it plays, its clock, and whether it is
 * listed in `/find` (U-10). The same limits as the leagues table (0003, 0014).
 */
export type LeagueProfileChange = {
  readonly contactEmail: string | null;
  readonly city: string | null;
  readonly timeZone: string;
  readonly listed: boolean;
};

/**
 * The league's own words on its site (step 2.285, T-922, S-283): a one-line description
 * under its name, an About page, a Rules page and one contact link, each null until
 * given, and whether the contact email is shown; plain text, shown escaped (the limits are setLeagueTexts' and the table's, 0053).
 */
export type LeagueTexts = {
  readonly description: string | null;
  readonly about: string | null;
  readonly rules: string | null;
  readonly contactLink: string | null;
  /** Whether the league's contact email is shown at the foot of its pages (S-283): off until ticked. */
  readonly showContactEmail: boolean;
};

/** The profile as it is kept, with who plays in the league (record 065). */
export type LeagueProfile = LeagueProfileChange & { readonly audience: Audience };

/** A stored value at a place, as it is kept: `{version, value}`, and the row's own version. */
export type StoredSettingRow = {
  readonly level: SettingLevel;
  readonly document: unknown;
  readonly version: number;
  /**
   * When the value was last saved (an ISO time), where the store keeps it, so a screen
   * can say since when a confirmation is in force (record 065).
   */
  readonly savedAt?: string;
};

export type LeagueRecord = {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status: LeagueStatus;
  readonly ownerAccountId: string;
  readonly version: number;
};

/** The league's set-up (step 2.269, S-227, S-228; 0047). */
export type LeagueSetup = {
  /** When the owner finished or skipped the set-up; null while it is still offered. */
  readonly setUpAt: string | null;
  /** The kind of league whose preset was last applied; null when none was. */
  readonly type: LeagueType | null;
  /** About how many teams, kept for "Generate schedule" (2.74); null when not given. */
  readonly plannedTeamCount: number | null;
};

/** What a set-up save changes; a part left out stays as it is. */
export type LeagueSetupChange = {
  /** Marks the league set up; a league already set up keeps its first moment. */
  readonly setUp?: true;
  readonly type?: LeagueType;
  readonly plannedTeamCount?: number | null;
};

/** A league to create. Its id is the transaction's league id (chosen first, record 008). */
export type NewLeague = {
  readonly slug: string;
  readonly name: string;
  readonly timeZone: string;
  readonly audience: Audience;
  readonly listed: boolean;
  readonly ownerAccountId: string;
  /** How people reach the league, or null until it is given. */
  readonly contactEmail: string | null;
  /** Where the league plays (P3 §1 step 2), or null until it is given. */
  readonly city: string | null;
  /**
   * Made with its first season and rules answered (fix 2, M4): counted as set up, so the
   * owner is not offered the set-up. False for an empty league (`league:make --empty`).
   */
  readonly setUp: boolean;
  /** The hidden default program that is created with it (U-3, U-12). */
  readonly defaultProgram: {
    readonly slug: string;
    readonly name: string;
    readonly sportKey: string;
    /** "Another sport" (step 2.290): the typed name; null for a sport of the list. */
    readonly sportName: string | null;
  };
};

export type NewSeason = {
  /** The id to give it (T-608, the source transfer); a new one when left out. */
  readonly fixedId?: string;
  readonly programId: string;
  readonly slug: string;
  readonly name: string;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  /**
   * Its rules, saved in the statement that makes it (T-430): left out, the season holds
   * the database's starting document. Given, the season's version is what a just-made
   * season's always is, so a league made with its game rules stays removable.
   */
  readonly rules?: SeasonRules;
};

/** A season as it is kept. `rules` is the stored document, which may be of an older version. */
export type SeasonRecord = {
  readonly id: string;
  readonly programId: string;
  readonly slug: string;
  readonly name: string;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly status: SeasonStatus;
  readonly isCurrent: boolean;
  readonly rules: unknown;
  readonly version: number;
  /**
   * The season's own named list of statistics (`seasons.stat_keys`); `[]` or absent names
   * none (step 2.269: the set-up's type screen compares a kind's list against it).
   */
  readonly statKeys?: readonly string[];
};

/** What a season change sets; a field left out stays as it is. */
export type SeasonChange = {
  readonly name?: string;
  readonly startsOn?: string | null;
  readonly endsOn?: string | null;
  readonly status?: SeasonStatus;
  readonly isCurrent?: boolean;
  readonly rules?: SeasonRules;
  /**
   * The season's own named list of statistics (`seasons.stat_keys`, record 070); `[]`
   * names none, so the rules' "Statistics kept" is what the season keeps (T-393).
   */
  readonly statKeys?: readonly string[];
};

/** What "Start a new season" copies from one season into another (step 2.130, T-378). */
export type SeasonSetupCopy = {
  readonly fromSeasonId: string;
  readonly toSeasonId: string;
  /** Carry the teams, each keeping its lineage. */
  readonly teams: boolean;
  /** Carry their rosters too (only with the teams). */
  readonly rosters: boolean;
};

/** How many of each "Start a new season" copied. */
export type SeasonSetupCopied = {
  readonly divisions: number;
  readonly teams: number;
  readonly rosterEntries: number;
};

export type LeaguesStore = {
  /** The transaction's league, or undefined if it is in the bin or out of sight. */
  readonly currentLeague: () => Promise<LeagueRecord | undefined>;
  /** Whether a game of the league is being scored right now (the Delete page warns). */
  readonly hasGameLiveNow: () => Promise<boolean>;
  /** Sets its name if it is still at `version` (T-46): the new version, or undefined. */
  readonly setName: (name: string, version: number) => Promise<number | undefined>;
  /**
   * Who plays in the league (adult, youth or mixed), so the Privacy settings can say what
   * they do in it (record 065). A league whose audience cannot be read is youth: the
   * careful reading, as the people module's own (PeopleStore.leagueAudience).
   */
  readonly leagueAudience: () => Promise<Audience>;
  /**
   * Whether anyone in the league, not in the bin, is recorded as a child, so an adult
   * league's Privacy settings offer the confirmation for children only where it has
   * some (record 065). It says yes or no and nothing about who.
   */
  readonly hasRecordedChild: () => Promise<boolean>;
  /**
   * Whether anyone in the league, not in the bin, counts as a child only because they were
   * added at a scorer's table with no age (S-136 as amended in step 2.146's fix round): an
   * adult league's Privacy settings then offer the confirmation too, and say how to mark
   * them. Never the S-109 put-back's question, which stays with what an admin recorded.
   */
  readonly hasWalkUpOfUnknownAge: () => Promise<boolean>;
  /**
   * T-403: holds the league's own row until the transaction ends, so the saves S-109 and
   * T-402 guard run one after another for one league. The first thing such a save does.
   */
  readonly lockLeague: () => Promise<void>;
  /**
   * How people reach the league (given when it is made), or null when it never was:
   * publishing waits for one (P3 §3, step 2.240).
   */
  readonly leagueContactEmail: () => Promise<string | null>;
  /** Whether the acting account is one of our own staff (named in the app settings; not a league role). */
  readonly isPlatformStaff: () => Promise<boolean>;
  /**
   * "Start a league" (step 2.289, T-923): holds the acting account's starting lock until the
   * transaction ends, then counts the leagues that account started itself (its
   * `leagues.create` entries with `startedBy: 'owner'`) in the last 24 hours, in every
   * league. Two starts at once by one person count one after the other.
   */
  readonly leaguesStartedToday: () => Promise<number>;
  /** Creates the transaction's league and its default program together. */
  readonly createLeague: (
    league: NewLeague,
  ) => Promise<LeagueRecord | 'short-name-taken' | 'league-exists' | 'owner-not-found'>;
  /**
   * Gives the league a new short name at `version` and keeps the old one forwarding
   * for `forwardMonths`: the new version, 'taken', 'withheld' (our staff took it back
   * from this league, S-269), or undefined if the version moved.
   */
  readonly renameShortName: (
    slug: string,
    version: number,
    forwardMonths: number,
  ) => Promise<number | 'taken' | 'withheld' | undefined>;
  /** Sets the state at `version`: the new version, or undefined. */
  readonly setStatus: (status: LeagueStatus, version: number) => Promise<number | undefined>;
  /**
   * Deletes the league at `version` (O-10, step 2.133): marks it deleted now, by the
   * database's clock, and by `accountId`, so every read treats it as in the bin from this
   * moment; nothing else changes, so our staff can put it back within 30 days. The new
   * version, or undefined if it moved on, is already deleted or is out of sight.
   */
  readonly deleteLeague: (version: number, accountId: string) => Promise<number | undefined>;
  /** The league's profile (step 2.125), or undefined if it is in the bin or out of sight. */
  readonly leagueProfile: () => Promise<LeagueProfile | undefined>;
  /**
   * How many of the league's games have a time entered, not in the bin (step 2.328): each
   * is shown in the league's zone, so a new zone moves its shown hour.
   */
  readonly timedGames: () => Promise<number>;
  /** Sets the profile at `version`: the new version, or undefined if it moved. */
  readonly setProfile: (
    profile: LeagueProfileChange,
    version: number,
  ) => Promise<number | undefined>;
  /** The league's set-up (step 2.269, S-227), or undefined if it is in the bin or out of sight. */
  readonly leagueSetup: () => Promise<LeagueSetup | undefined>;
  /** Changes the set-up: the new version, or undefined if the league is gone (no version check). */
  readonly changeSetup: (change: LeagueSetupChange) => Promise<number | undefined>;
  /** The league's own words (step 2.139, U-4), or undefined if it is in the bin or out of sight. */
  readonly leagueWording: () => Promise<LeagueWording | undefined>;
  /** Keeps the league's own words at `version` (T-46): the new version, or undefined if it moved. */
  readonly setWording: (wording: LeagueWording, version: number) => Promise<number | undefined>;
  /** The league's own site texts (step 2.285), or undefined if it is in the bin or out of sight. */
  readonly leagueTexts: () => Promise<LeagueTexts | undefined>;
  /** Keeps the league's site texts at `version` (T-46): the new version, or undefined if it moved. */
  readonly setTexts: (texts: LeagueTexts, version: number) => Promise<number | undefined>;
  /**
   * Sets who plays at `version`, and with `unlist` takes the league out of the finder in
   * the same write (S-96): the new version, or undefined if it moved.
   */
  readonly setAudience: (
    audience: Audience,
    version: number,
    unlist: boolean,
  ) => Promise<number | undefined>;
  /** The program with this id, or the default program when none is given. */
  readonly findProgram: (
    programId: string | undefined,
  ) => Promise<{ readonly id: string } | undefined>;
  /** A program's sport (step 2.290): its key and, for "Another sport", the typed name. */
  readonly programSport: (programId: string) => Promise<ProgramSport | undefined>;
  readonly setProgramSport: (programId: string, sport: ProgramSport) => Promise<void>;
  readonly createSeason: (season: NewSeason) => Promise<string | 'slug-taken'>;
  /** The program the season belongs to, or undefined if it is not found. */
  readonly seasonProgramId: (seasonId: string) => Promise<string | undefined>;
  /** The season with this id, or undefined if it is not in this league or is in the bin. */
  readonly findSeason: (seasonId: string) => Promise<SeasonRecord | undefined>;
  /** The program's season with this short name, not in the bin, or undefined (step 2.269, fix 1). */
  readonly seasonWithSlug: (programId: string, slug: string) => Promise<string | undefined>;
  /**
   * Whether a season of another program of this league, not in the bin, has this short name
   * (step 2.293 fix 1, T-929): a season's address names it by its short name alone
   * (`?season=`), so two programs' seasons may not share one.
   */
  readonly seasonSlugInOtherProgram: (programId: string, slug: string) => Promise<boolean>;
  /** How many programs the league has, not counting the bin (U-3: one means none is shown). */
  readonly programCount: () => Promise<number>;
  /**
   * Changes a season if it is still at `version` (T-46, A-8): the new version,
   * 'unique-jerseys-clash' (the switch cannot go on while a team has a number worn
   * twice), or undefined if it is not there or the version moved. Making it current
   * clears the mark from the program's other season.
   */
  readonly updateSeason: (
    seasonId: string,
    change: SeasonChange,
    version: number,
  ) => Promise<number | 'unique-jerseys-clash' | undefined>;
  /** Makes the season the current one of its program, and no other: false if it is not found. */
  readonly setCurrentSeason: (seasonId: string) => Promise<boolean>;
  /** The id of the program's current season, not in the bin, or undefined (step 2.130). */
  readonly currentSeasonOf: (programId: string) => Promise<string | undefined>;
  /** Copies a season's setup, and its teams and rosters if asked, into a new one (T-378). */
  readonly copySeasonSetup: (copy: SeasonSetupCopy) => Promise<SeasonSetupCopied>;
  /**
   * The stored values of one key at the league, and at the program and season given:
   * at most one row per place.
   */
  readonly settingRows: (
    key: string,
    places: { readonly programId?: string; readonly seasonId?: string },
  ) => Promise<readonly StoredSettingRow[]>;
  /**
   * Writes a value at a place. `version` is the row's version when the admin read it,
   * or null when they saw none (T-46, A-8): the new version, or undefined if it moved.
   */
  readonly writeSetting: (
    place: SettingPlace,
    key: string,
    document: { readonly version: number; readonly value: unknown },
    version: number | null,
  ) => Promise<number | undefined>;
  /** Removes the value at a place if it is still at `version`; false if it moved or is not there. */
  readonly clearSetting: (place: SettingPlace, key: string, version: number) => Promise<boolean>;
  /** The number of the league's latest published site release, or 0 when it has none (T3 §10). */
  readonly latestSiteReleaseNumber: () => Promise<number>;
  /**
   * Writes the league's site release `number` and points its site at it, the site's
   * draft set to the same design (T3 §10, T5 §5): the release's id, or 'number-taken'
   * when another publish took that number first (the transaction is then unusable).
   */
  readonly publishSiteRelease: (release: NewSiteRelease) => Promise<string | 'number-taken'>;
  /**
   * The league's latest site release as the database holds it (unchecked: the caller checks
   * it against the written schemas), or undefined for a league with none (step 2.308).
   */
  readonly latestSiteRelease: () => Promise<
    | { readonly number: number; readonly startingDesign: string; readonly design: unknown }
    | undefined
  >;
  /**
   * The pages document of the league's latest site release as the database holds it
   * (unchecked), or undefined for a league with none. A design publish carries it forward.
   */
  readonly latestSitePages: () => Promise<unknown>;
  /**
   * The league's draft pages document as the database holds it (unchecked) and the site's
   * version (T-46, T-949), or undefined when the league has no site yet (step 2.308).
   * Never drawn for a visitor (A-9).
   */
  readonly sitePagesDraft: () => Promise<
    { readonly pages: unknown; readonly version: number } | undefined
  >;
  /**
   * Replaces the draft pages document (already checked) if the site is still at `version`
   * (T-949); false when the league has no site or its site moved on since.
   */
  readonly saveSitePagesDraft: (pages: PagesDocument, version: number) => Promise<boolean>;
  /**
   * The league's draft design and the starting design it began from, as the database holds
   * them (unchecked), and the site's version (T-46, T-949), or undefined when the league has
   * no site yet (step 2.311, T-959). Every release sets it to the design it published.
   */
  readonly siteDesignDraft: () => Promise<
    | { readonly design: unknown; readonly startingDesign: string; readonly version: number }
    | undefined
  >;
  /**
   * Replaces the draft design (already checked) and its starting design if the site is still
   * at `version` (T-949); false when the league has no site or its site moved on since.
   */
  readonly saveSiteDesignDraft: (
    draft: { readonly startingDesign: StartingDesignKey; readonly design: DesignDocument },
    version: number,
  ) => Promise<boolean>;
  /**
   * The league's published releases for Edit site's History (step 2.324, T-972), newest
   * first: number, when, and the publisher's name where the league still names them.
   */
  readonly siteReleases: () => Promise<readonly SiteReleaseEntry[]>;
  /**
   * One release by its number as the database holds it (unchecked: the caller checks it
   * against the written schemas), or undefined when the league has none of that number.
   */
  readonly siteRelease: (number: number) => Promise<
    | {
        readonly number: number;
        readonly startingDesign: string;
        readonly design: unknown;
        readonly pages: unknown;
      }
    | undefined
  >;
  /**
   * Replaces the whole draft (design, its starting design and pages, already checked) in
   * one write if the site is still at `version` (T-949, T-972); false when the league has
   * no site or its site moved on since.
   */
  readonly saveSiteDraft: (
    draft: {
      readonly startingDesign: StartingDesignKey;
      readonly design: DesignDocument;
      readonly pages: PagesDocument;
    },
    version: number,
  ) => Promise<boolean>;
};

/** One line of Edit site's History (step 2.324). */
export type SiteReleaseEntry = {
  readonly number: number;
  readonly publishedAt: Date;
  readonly publishedByAccountId: string;
  /** Null when the publisher holds no role in the league now, or gave no name. */
  readonly publishedByName: string | null;
  /** True when the publisher, unnamed here, is our staff (step 2.328, S-360). */
  readonly publishedByStaff: boolean;
};

/** A published version of a league's site: today its design only (T3 §10, record 073). */
export type NewSiteRelease = {
  readonly number: number;
  readonly startingDesign: StartingDesignKey;
  /** Checked against the written schema (packages/contracts) before it is handed here. */
  readonly design: DesignDocument;
  readonly publishedByAccountId: string;
  /** The pages document published with it (step 2.308); absent keeps every page in its default. */
  readonly pages?: PagesDocument | undefined;
};

/** A division of a season, in or out of the bin (T3 §4, U-12). */
export type DivisionRecord = {
  readonly id: string;
  readonly seasonId: string;
  /** The division it sits under (a region, later), or null at the top. */
  readonly parentDivisionId: string | null;
  readonly name: string;
  /** Lower-case #rrggbb, or null for the league's own colors. */
  readonly color: string | null;
  readonly sort: number;
  /** In the bin (A-5, T-45). */
  readonly binned: boolean;
  readonly version: number;
};

export type NewDivision = {
  /** The id to give it (T-608, the source transfer); a new one when left out. */
  readonly fixedId?: string;
  readonly seasonId: string;
  readonly parentDivisionId: string | null;
  readonly name: string;
  readonly color: string | null;
  readonly sort: number;
};

/** What a division change sets; a field left out stays as it is. */
export type DivisionChange = {
  readonly name?: string;
  readonly color?: string | null;
  readonly sort?: number;
};

/** Divisions, bound like the rest to the transaction's one league (T-28). */
export type DivisionsStore = {
  /** The division with this id, in the bin or not, or undefined if it is not in this league. */
  readonly find: (divisionId: string) => Promise<DivisionRecord | undefined>;
  /** The season's divisions not in the bin, in order: by sort, then name. */
  readonly list: (seasonId: string) => Promise<readonly DivisionRecord[]>;
  /** Adds one: its id, or 'name-taken' (a sibling not in the bin has the name, in any capitals). */
  readonly create: (division: NewDivision) => Promise<string | 'name-taken'>;
  /**
   * Changes a division not in the bin, only if it is still at `version` when one is
   * given (T-46): the new version, 'name-taken', or undefined if it is not there or moved on.
   */
  readonly update: (
    divisionId: string,
    change: DivisionChange,
    version?: number,
  ) => Promise<number | 'name-taken' | undefined>;
  /** T-780: holds the division's row until the save ends, before reading what names it. */
  readonly lockToBin: (divisionId: string) => Promise<void>;
  /**
   * T-780: holds a division a save puts another under, shared, until the save ends, before
   * reading whether it is in the bin. False if it is not there or in the bin.
   */
  readonly lockShared: (divisionId: string) => Promise<boolean>;
  /**
   * Moves a division to the bin or brings it back. Bringing it back can hit a name
   * a sibling took meanwhile: 'name-taken'. False if it is not there.
   */
  readonly setBinned: (divisionId: string, binned: boolean) => Promise<boolean | 'name-taken'>;
  /** Whether any division not in the bin sits under this one. */
  readonly hasLiveSubdivisions: (divisionId: string) => Promise<boolean>;
  /** Whether any team not in the bin is in this division. */
  readonly hasLiveTeams: (divisionId: string) => Promise<boolean>;
};

/**
 * Why a league is not exactly what the internal tool makes (step 2.150, record 063),
 * so it is not that tool's to remove: a published or used league is step 2.133's.
 */
export type LeagueRemovalFinding =
  /** Published, archived or suspended (U-9). */
  | { readonly kind: 'state'; readonly state: string }
  | { readonly kind: 'in-bin' }
  /** Renamed, given a new short name, an agreement or its own wording since it was made. */
  | { readonly kind: 'league-changed' }
  /** A second program, or the default program changed or in the bin. */
  | { readonly kind: 'program-changed' }
  /** A second season, or the first one published, in the bin or changed. */
  | { readonly kind: 'season-changed' }
  /** Its site: a second release, one by someone else, or the draft changed (0020). */
  | { readonly kind: 'site-changed' }
  /** The awards it gives: one renamed, removed or added since it was made (step 2.305). */
  | { readonly kind: 'award-types-changed' }
  /** An activity-log entry by anyone but the maker, or of anything else. */
  | { readonly kind: 'activity' }
  /** Rows of the league in another table (a game, a person, a role, ...), by table. */
  | { readonly kind: 'rows'; readonly table: string; readonly count: number };

/** What removing the transaction's league came to. */
export type DraftLeagueRemoval =
  | {
      readonly removed: true;
      readonly slug: string;
      readonly name: string;
      readonly ownerAccountId: string;
      /** The platform log's entry about it (it outlives the league). */
      readonly logEntryId: string;
    }
  | {
      readonly removed: false;
      readonly why:
        | 'not-found'
        | 'short-name-differs'
        /** Not the league the plan showed: made again since, or changed. */
        | 'changed-since-plan'
        /** Its owner has signed in, and their email was not typed, exactly. */
        | 'owner-email-differs';
    }
  | {
      readonly removed: false;
      readonly why: 'in-use';
      readonly found: readonly LeagueRemovalFinding[];
    };

/**
 * Removing a league made by mistake (step 2.150). Bound to one transaction for one
 * league and one staff account, as every store is: it takes no league id.
 */
export type LeagueRemovalStore = {
  /**
   * Locks the transaction's league, checks it is the league the plan showed and
   * exactly what the internal tool makes, writes the platform log's entry, and
   * removes it, all in this transaction; or refuses with nothing changed.
   */
  readonly removeDraftLeague: (asked: DraftLeagueRemovalAsked) => Promise<DraftLeagueRemoval>;
  /**
   * Puts back the transaction's league its owner deleted (O-10, step 2.133), within its
   * 30 days, writing the platform log's entry; `typedSlug` must be its short name, exactly.
   */
  readonly restoreDeletedLeague: (typedSlug: string) => Promise<DeletedLeagueRestore>;
  /**
   * The transaction's league's unfinished work, to queue again on a restore (T-626): the
   * league's row is locked first, so what is read is what the restore then puts back.
   */
  readonly unfinishedWork: () => Promise<UnfinishedWork>;
};

/** What putting back a deleted league came to. */
export type DeletedLeagueRestore =
  | { readonly restored: true; readonly logEntryId: string }
  | {
      readonly restored: false;
      readonly why: 'not-found' | 'short-name-differs' | 'not-deleted' | 'too-late';
    };

/** What the person was shown and typed. */
export type DraftLeagueRemovalAsked = {
  /** Must be the league's short name, exactly. */
  readonly typedSlug: string;
  /** The league's version and creation time the plan showed: it must still be that row. */
  readonly shownVersion: number;
  readonly shownCreatedAt: string;
  /** The owner's email as typed, needed exactly when the owner has signed in; else null. */
  readonly typedOwnerEmail: string | null;
};

/** The removal's transaction: who is our staff, and the removal itself. */
export type LeagueRemovalTx = CommandTx & {
  readonly leagues: Pick<LeaguesStore, 'isPlatformStaff'>;
  readonly leagueRemoval: LeagueRemovalStore;
};

/** A staff action's entry in the security log (T4, T-86; step 2.136): kinds, ids and a reason. */
export type StaffSecurityEntry = {
  readonly kind: 'league.suspended' | 'league.suspension_lifted' | 'league.short_name_taken_back';
  /** Our staff's own words (S-270, T-77): required. */
  readonly reason: string;
  /** Ids and fixed words only, never personal details (T-220). */
  readonly details: Readonly<Record<string, string>>;
};

/**
 * What our staff's league actions need (step 2.136): the league's row held under a lock,
 * its state and short name changed only at the version read, and the security log. The
 * league and the staff account are the transaction's own, never an argument.
 */
export type StaffLeagueStore = {
  /**
   * The league, locked for the rest of the transaction, with the former short names that
   * still forward to it; undefined if it is gone or in the bin.
   */
  readonly lockedLeague: () => Promise<
    | {
        readonly slug: string;
        readonly status: LeagueStatus;
        readonly version: number;
        readonly formerSlugs: readonly string[];
      }
    | undefined
  >;
  /** The new version, or undefined if the league moved on. */
  readonly setStatus: (status: LeagueStatus, version: number) => Promise<number | undefined>;
  /** A new short name with no forwarding from the old one (S-269); 'taken' if another league holds it. */
  readonly takeBackShortName: (
    slug: string,
    version: number,
  ) => Promise<number | 'taken' | undefined>;
  /** Drops a former short name's forward to the league (S-269), so the name is free. */
  readonly dropForward: (slug: string) => Promise<void>;
  /** Keeps a taken-back short name from this league only (S-269); every other league may take it. */
  readonly withholdShortName: (slug: string) => Promise<void>;
  /** Writes the entry for the transaction's league and account; returns its id. */
  readonly recordSecurity: (entry: StaffSecurityEntry) => Promise<string>;
  /**
   * A line in the league's own activity log (S-272), by SR Leagues, not by the staff
   * account, and without the reason: the action's name and its values.
   */
  readonly recordLeagueActivity: (entry: StaffLeagueActivity) => Promise<void>;
};

/** A staff action's line in the league's own activity log (S-272): ids and fixed words. */
export type StaffLeagueActivity = {
  readonly action: 'leagues.suspend' | 'leagues.lift_suspension' | 'leagues.take_back_short_name';
  readonly details: Readonly<Record<string, string>>;
};

/** A staff action's transaction: who is our staff, and the actions themselves. */
export type StaffLeagueTx = CommandTx & {
  readonly leagues: Pick<LeaguesStore, 'isPlatformStaff'>;
  readonly staffLeague: StaffLeagueStore;
};

/**
 * A leagues command's transaction: its own store, the access reader its policy
 * checks permissions with (T-74, T-75), and the activity log it writes (A-6).
 */
export type LeaguesTx = CommandTx & {
  readonly leagues: LeaguesStore;
  readonly divisions: DivisionsStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};

/**
 * What the admin's search box finds by name (step 2.129, T-869), before core cuts it to
 * what the person may read: people by their name, teams by theirs, and games by the
 * name of either team. Not in the bin; each team and game with its season and program.
 */
export type NameSearchFound = {
  readonly people: readonly {
    readonly id: string;
    readonly firstName: string;
    readonly lastName: string;
  }[];
  readonly teams: readonly {
    readonly id: string;
    readonly name: string;
    readonly seasonId: string;
    readonly seasonName: string;
    readonly programId: string;
  }[];
  readonly games: readonly {
    readonly id: string;
    readonly seasonId: string;
    readonly seasonName: string;
    readonly programId: string;
    readonly startsAt: string | null;
    readonly homeTeamName: string;
    readonly awayTeamName: string;
  }[];
};

/**
 * Where a search reads teams or games: `null` not at all, `'every'` in every program,
 * or only in the programs listed (the ones the person may read there).
 */
export type NameSearchPrograms = null | 'every' | readonly string[];

/** Which kinds a search reads at all: a kind the person may read nowhere is never read. */
export type NameSearchKinds = {
  readonly people: boolean;
  readonly teams: NameSearchPrograms;
  readonly games: NameSearchPrograms;
};

export type NameSearchStore = {
  /**
   * At most `limit` of each kind asked for, matching `words` anywhere in the name; teams
   * and games only in the programs `kinds` names, cut in the read itself (T-870).
   */
  readonly byName: (
    words: string,
    kinds: NameSearchKinds,
    limit: number,
  ) => Promise<NameSearchFound>;
};

/**
 * The search box's transaction: its store, the access reader its rule checks with, and
 * the activity log every area's transaction carries (a read writes nothing to it).
 */
export type NameSearchTx = CommandTx & {
  readonly search: NameSearchStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};

/** A program's sport (step 2.290): a key of the sports list, and the name typed for "Another sport". */
export type ProgramSport = { readonly key: string; readonly name: string | null };
