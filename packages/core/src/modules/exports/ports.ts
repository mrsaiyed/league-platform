// What the exports module needs from storage (step 2.132, O-9). packages/database supplies
// it, bound to one transaction for one league, so none of these take a league id (T-28).
import type { CommandTx } from '../../command/index.ts';
import type { ActivityTx, PermissionsTx } from '../access/index.ts';

export type ExportStatus = 'preparing' | 'ready' | 'failed' | 'expired';

/** Why an export could not be built (S-144): its zip was past the 64 MB kept. */
export type ExportFailure = 'too-large';

/** One cell of a spreadsheet file: text, a number, yes or no, or empty. */
export type ExportCell = string | number | boolean | null;

/**
 * The columns of each spreadsheet file, in order (T-556). A column's name is a stable data
 * name, not interface text, so a file read back by a program finds the same names in every
 * language. The statistics file adds one column for each statistic after these.
 */
export const exportColumns = {
  teams: ['team_id', 'season', 'division', 'name', 'short_name', 'colour', 'left_at'],
  people: [
    'person_id',
    'first_name',
    'last_name',
    'public_name',
    'shown_as',
    'contact_email',
    'birth_date',
    'child',
  ],
  rosters: [
    'team_id',
    'team',
    'season',
    'person_id',
    'first_name',
    'last_name',
    'jersey_number',
    'role',
    'joined_on',
    'left_on',
  ],
  games: [
    'game_id',
    'season',
    'game_number',
    'starts_at',
    'home_team_id',
    'home_team',
    'away_team_id',
    'away_team',
    'venue',
    'status',
    'home_score',
    'away_score',
    'overtime_periods',
  ],
  statistics: [
    'game_id',
    'team_id',
    'person_id',
    'first_name',
    'last_name',
    'jersey_number',
    'played',
    'seconds_played',
  ],
  standings: [
    'season',
    'division',
    'team_id',
    'team',
    'rank',
    'games_played',
    'wins',
    'losses',
    'ties',
    'points_for',
    'points_against',
    'standings_points',
    'streak',
  ],
  settings: ['level', 'program', 'season', 'key', 'value'],
} as const;

export type ExportKind = keyof typeof exportColumns;

/** The kinds in the order their files are put in the zip. */
export const exportKinds: readonly ExportKind[] = [
  'teams',
  'people',
  'rosters',
  'games',
  'statistics',
  'standings',
  'settings',
];

/** One row of a kind's file: a cell for each of its columns. */
export type ExportRowOf<K extends ExportKind> = {
  readonly [C in (typeof exportColumns)[K][number]]: ExportCell;
};

/** A row of the statistics file: its fixed columns and the game's statistics by key. */
export type ExportStatisticRow = {
  readonly row: ExportRowOf<'statistics'>;
  readonly stats: Readonly<Record<string, ExportCell>>;
};

/** An export as stored, without its file. */
export type ExportRecord = {
  readonly id: string;
  readonly accountId: string;
  readonly status: ExportStatus;
  readonly fileName: string | null;
  /** Why it could not be built, while `failed` (S-144): past the 64 MB the table keeps. */
  readonly failure: ExportFailure | null;
  readonly readyAt: Date | null;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
  readonly version: number;
};

/** What a change to an export sets: ready with its file, failed, or expired (file gone). */
export type ExportChange =
  | {
      readonly status: 'ready';
      readonly fileName: string;
      readonly file: Uint8Array;
      readonly readyAt: Date;
      readonly expiresAt: Date;
    }
  | { readonly status: 'failed'; readonly failure: ExportFailure }
  | { readonly status: 'expired' };

export type ExportsStore = {
  /**
   * Starts an export in `preparing` for the account, once per request key (T-555): the same
   * key again returns the export it made, with `made` false.
   */
  readonly insert: (value: {
    readonly accountId: string;
    readonly requestKey: string;
  }) => Promise<{ readonly id: string; readonly version: number; readonly made: boolean }>;
  readonly find: (exportId: string) => Promise<ExportRecord | undefined>;
  /** The league's exports, everyone's, without their files, newest first (at most 50). */
  readonly list: () => Promise<readonly ExportRecord[]>;
  /** The export's file while it is ready, or undefined. Who may have it is the caller's check. */
  /**
   * This league's ready exports whose 24 hours ended at or before `now` (T-558): the job
   * marks each expired, which empties its file.
   */
  readonly listExpired: (
    now: Date,
  ) => Promise<readonly { readonly id: string; readonly version: number }[]>;
  readonly findFile: (exportId: string) => Promise<
    | {
        readonly accountId: string;
        readonly fileName: string;
        readonly file: Uint8Array;
        readonly expiresAt: Date;
      }
    | undefined
  >;
  /**
   * Holds the league's export lock for the rest of the transaction (T-563): a build takes it
   * before it reads anything, and erasing a person of the league takes the same lock, so an
   * erasure waits for a build to commit (and then empties its file) or a build waits for an
   * erasure to commit (and then reads the person emptied). Never one in between.
   */
  readonly lockForBuild: () => Promise<void>;
  /** Saves a change if the export is still at `version` (T-46): the new version, or undefined. */
  readonly save: (
    exportId: string,
    change: ExportChange,
    version: number,
  ) => Promise<number | undefined>;
  // The league's rows as its admin sees them on the admin screens (S-142): nothing in the
  // bin, no person merged into another.
  readonly teams: () => Promise<readonly ExportRowOf<'teams'>[]>;
  readonly people: () => Promise<readonly ExportRowOf<'people'>[]>;
  readonly rosters: () => Promise<readonly ExportRowOf<'rosters'>[]>;
  readonly games: () => Promise<readonly ExportRowOf<'games'>[]>;
  readonly statistics: () => Promise<readonly ExportStatisticRow[]>;
  readonly standings: () => Promise<readonly ExportRowOf<'standings'>[]>;
  readonly settings: () => Promise<readonly ExportRowOf<'settings'>[]>;
};

/** The transaction the export's job works in. */
export type ExportsTx = CommandTx & { readonly exports: ExportsStore };

/** The server's clock, in milliseconds, as the commands read it (a test sets it). */
export type ExportsClock = { readonly now: () => number };

/**
 * The transaction the export's two commands work in: the exports store, who holds what
 * (the permission check), the activity log and the clock.
 */
export type ExportCommandsTx = ExportsTx &
  PermissionsTx &
  ActivityTx & { readonly clock: ExportsClock };
