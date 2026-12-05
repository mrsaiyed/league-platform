// The plain data read from the source league's export (step 2.78; P9 §1.3, F-1, F-3; T-201,
// T-212). Step 2.79 takes it as it stands. Ids are the source's own, kept as text so the
// transfer can match what it reads to what it writes. Nothing here has a name of a league.

/** One file of the export: its text, or only the size of a file too big to read (T-592). */
export type SourceFile = string | { readonly tooLargeBytes: number };

/**
 * What the reader is given (T-591). `folder`: the files of one folder by file name
 * (`teams.json`), each an array of rows. `single`: the hand-over file,
 * `{ "tables": { "<table>": [rows] } }`. Core never touches a file system.
 */
export type SourceExportInput =
  | { readonly form: 'folder'; readonly files: Readonly<Record<string, SourceFile>> }
  | { readonly form: 'single'; readonly name: string; readonly file: SourceFile };

/** T-592: the biggest file the reader takes. the source's own is a few hundred kilobytes. */
export const sourceExportLimits = {
  maxFileBytes: 50_000_000,
  maxSingleFileBytes: 200_000_000,
  /** All the files of a folder together (same as the single file). */
  maxFolderBytes: 200_000_000,
  maxProblemsListed: 200,
} as const;

export type SourceSeason = {
  readonly id: string;
  readonly slug: string;
  readonly label: string;
  readonly isCurrent: boolean;
  readonly currentWeek: number | null;
  readonly totalWeeks: number | null;
  /**
   * The weeks the old site marks playoffs (step 2.302 part b): its `playoffs_by_week` setting
   * (`{ "<week>": true }`, a row of `content_blocks`), smallest first. The last is the
   * bracket's week (step 2.304); an earlier one a play-in. Empty when none is marked.
   */
  readonly playoffWeeks: readonly number[];
};

/** A conference as the teams name it (`teams.conference`); the platform's division. */
export type SourceConference = { readonly seasonId: string; readonly name: string };

/** A club across seasons (the source's franchise); it has no name of its own, its teams do. */
export type SourceClub = { readonly id: string };

export type SourceTeam = {
  readonly id: string;
  readonly seasonId: string;
  readonly clubId: string;
  readonly name: string;
  /** The name of its conference, or null. */
  readonly conference: string | null;
  /** Free text in the source; the transfer links it to a person when the name matches. */
  readonly captain: string | null;
  readonly sortOrder: number;
  /** Kept for the logos of stage 3; step 2.79 ignores them. */
  readonly logoUrl: string | null;
  readonly logoScale: number | null;
};

/** A person across seasons; the name is on each season's registration. */
export type SourcePerson = { readonly id: string };

/** A person's registration in one season. */
export type SourcePlayer = {
  readonly id: string;
  readonly seasonId: string;
  readonly personId: string;
  readonly name: string;
  readonly jerseyNumber: number | null;
};

export type SourceRosterPlace = {
  readonly playerId: string;
  readonly teamId: string;
  readonly sortOrder: number;
};

export type SourceGame = {
  readonly id: string;
  readonly seasonId: string;
  readonly week: number;
  readonly gameIndex: number;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  /** Both scores, or null for a game not played. */
  readonly score: { readonly home: number; readonly away: number } | null;
  /**
   * Decided: a scored game (unless its status says it is live or at halftime) or a forfeit
   * (the forfeiting team loses, whatever the scores, null among them). A game with neither
   * is not played.
   */
  readonly final: boolean;
  /** The status as the source wrote it (null, `scheduled`, `live`, `halftime` or `final`). */
  readonly status: string | null;
  readonly scheduledAt: string | null;
  /** The team that forfeited (home or away) and so lost, or null. */
  readonly forfeitTeamId: string | null;
};

export type SourceDidNotPlay = { readonly gameId: string; readonly playerId: string };

export type SourceStatDefinition = {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly unit: string | null;
  readonly sortOrder: number;
  readonly scope: string | null;
};

/** One player's value of one statistic in one game, for the team they played for. */
export type SourceGameStat = {
  readonly gameId: string;
  readonly playerId: string;
  readonly statDefinitionId: string;
  readonly teamId: string;
  readonly value: number;
};

/** A season total typed in by hand (the source's fallback; empty in the snapshot). */
export type SourceSeasonStat = {
  readonly playerId: string;
  readonly statDefinitionId: string;
  readonly value: number;
};

/**
 * One filled name of the source's weekly awards row (step 2.282): its column (`akhlaq`,
 * `motm1`..`motm3`, `champ`, `mvp`, `scoring`) and the name as typed; or one of the site
 * text's season awards (`playoffs_mvp`, `dpoy`: `content_blocks` keyed by season, step 2.305).
 */
export type SourceAward = {
  readonly seasonId: string;
  /** The week's row it was typed in, or null for the site text's season award (2.305). */
  readonly week: number | null;
  readonly field: string;
  readonly name: string;
};

/**
 * A sponsor of a season (step 2.283): its type (`title`, or `conference_<name>` for the
 * sponsor of that conference), name, old logo address and its label in the old site's words.
 */
export type SourceSponsor = {
  readonly id: string;
  readonly seasonId: string;
  readonly type: string;
  readonly name: string;
  readonly logoUrl: string | null;
  readonly label: string | null;
};

/**
 * A game's play-by-play log (step 2.284): its game and the log as the export holds it,
 * read later in the old site's own shape (readOldSitePlays). Its `names` snapshot
 * is never read.
 */
export type SourcePlayLog = {
  readonly gameId: string;
  readonly log: unknown;
};

/**
 * One row of the old site's text and settings (step 2.286): its key, its value as typed
 * (text, sometimes JSON inside text) and its season, or null for the whole league.
 */
export type SourceSiteText = {
  readonly id: string;
  readonly key: string;
  readonly value: string | null;
  readonly seasonId: string | null;
};

export type SourceData = {
  readonly seasons: readonly SourceSeason[];
  readonly conferences: readonly SourceConference[];
  readonly clubs: readonly SourceClub[];
  readonly teams: readonly SourceTeam[];
  readonly people: readonly SourcePerson[];
  readonly players: readonly SourcePlayer[];
  readonly rosters: readonly SourceRosterPlace[];
  readonly games: readonly SourceGame[];
  readonly didNotPlay: readonly SourceDidNotPlay[];
  readonly statDefinitions: readonly SourceStatDefinition[];
  readonly gameStats: readonly SourceGameStat[];
  readonly seasonStats: readonly SourceSeasonStat[];
  readonly awards: readonly SourceAward[];
  readonly sponsors: readonly SourceSponsor[];
  readonly playLogs: readonly SourcePlayLog[];
  readonly siteTexts: readonly SourceSiteText[];
};

/**
 * `file`: stops the transfer (a required table cannot be read, or what was read cannot be
 * trusted). `row`: one row left out. `waiting`: an optional table cannot be read and waits.
 * `note`: worth a look.
 */
export type SourceProblemLevel = 'file' | 'row' | 'waiting' | 'note';

export type SourceProblem = {
  readonly level: SourceProblemLevel;
  readonly table: string | null;
  /** The row's place in its table, counting from 1; null for a whole table. */
  readonly entry: number | null;
  readonly message: string;
};

/** A table the platform has no place for yet: read and counted only. */
export type SourceWaiting = {
  readonly table: string;
  readonly label: string;
  readonly rows: number;
};

/**
 * A row of the old site's media the transfer keeps and does not bring (step 2.288): from
 * `media_items` (a link of a type, `video` say) or `media_slots` (a weekly slot, by its
 * key). Names and links only (T-86): its title, its address, its week and its season.
 */
export type SourceMediaRow = {
  readonly table: 'media_items' | 'media_slots';
  readonly seasonId: string | null;
  readonly week: number | null;
  /** The item's type (`video`), or the slot's key (`highlights_g1`). */
  readonly kind: string | null;
  readonly title: string | null;
  readonly url: string | null;
};

/**
 * How the reader's own count of one table of the export comes out (step 2.288, T-941):
 * `brought` a table the transfer reads (its rows taken into the data, which the plan
 * places or lists, or left out and named), `kept` a table kept as rows and not brought
 * (media), `sign-in` a table never read by design (S-304), `unknown` a table the transfer
 * does not know, `unread` a known table that could not be read.
 */
export type SourceTableCount = {
  readonly table: string;
  readonly how: 'brought' | 'kept' | 'sign-in' | 'unknown' | 'unread';
  /** Rows in the export; null when the table is not a list the reader could count. */
  readonly read: number | null;
  /** Rows taken into the data (brought), kept as rows (kept) or counted and listed (sign-in). */
  readonly accounted: number;
  /** Rows left out, each named in the reader's problems. */
  readonly leftOut: number;
};

export type SourceReadResult = {
  /** Null when a table could not be read at all (a `file` problem). */
  readonly data: SourceData | null;
  readonly problems: readonly SourceProblem[];
  readonly waiting: readonly SourceWaiting[];
  /** The media rows kept, not brought (step 2.288). */
  readonly media: readonly SourceMediaRow[];
  /** Every table the export holds, with the reader's own count of it (step 2.288). */
  readonly tables: readonly SourceTableCount[];
  /** Rows read into the plain data, by table. */
  readonly counts: Readonly<Record<string, number>>;
  /** True when nothing was left out and no table failed (only notes do not count). */
  readonly clean: boolean;
};
