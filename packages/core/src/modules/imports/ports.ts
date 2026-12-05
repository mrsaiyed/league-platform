// What the imports module needs from storage. packages/database supplies it, bound to one
// transaction for one league, so none of these take a league id (T-28).
import type { CommandTx } from '../../command/index.ts';
import type { AccessReader, ActivityLog } from '../access/index.ts';
import type { GamesStore } from '../games/index.ts';
import type { SchedulingStore } from '../scheduling/index.ts';
import type { SeasonNames } from './read-fixtures.ts';

export type ImportKind = 'fixtures' | 'people' | 'teams' | 'source-transfer';
export type ImportStatus = 'reading' | 'ready' | 'applied' | 'undone' | 'failed';

/** An import as stored (T3 §11). The report and created documents are read with parseFixtureReport and parseCreatedFixtures. */
export type ImportRecord = {
  readonly id: string;
  readonly seasonId: string | null;
  readonly kind: ImportKind;
  readonly status: ImportStatus;
  readonly accountId: string;
  readonly fileName: string | null;
  /** While `reading`, holds the uploaded text (see import-documents.ts); once read, the report. */
  readonly report: unknown;
  readonly created: unknown;
  readonly appliedAt: string | null;
  readonly undoneAt: string | null;
  readonly version: number;
};

export type NewImport = {
  readonly seasonId: string;
  /** 'fixtures' when left out; 'people' for a people-and-teams file (step 2.75). */
  readonly kind?: Exclude<ImportKind, 'teams'>;
  readonly accountId: string;
  readonly fileName: string | null;
  /** The report document to start with: the uploaded text, until the worker has read it. */
  readonly report: { readonly version: 1 } & Record<string, unknown>;
};

/** A source transfer's record (step 2.288): kept applied, in no season. */
export type NewSourceTransferRecord = {
  readonly accountId: string;
  readonly fileName: string | null;
  readonly record: { readonly version: 1 } & Record<string, unknown>;
};

/** What a change to an import sets; the database stamps applied_at and undone_at itself. */
export type ImportChange = {
  readonly status: ImportStatus;
  readonly report?: { readonly version: 1 } & Record<string, unknown>;
  readonly created?: { readonly version: 1 } & Record<string, unknown>;
};

/** An applied or undone fixtures import as the list of past imports reads it (step 2.166). */
export type PastImportRecord = Pick<
  ImportRecord,
  'id' | 'status' | 'fileName' | 'created' | 'appliedAt' | 'undoneAt' | 'version'
>;

/** How many past fixtures imports the import page lists, newest first (step 2.166). */
export const pastImportLimit = 20;

export type ImportsStore = {
  /** The program a season belongs to, or undefined if the season is not in this league. */
  readonly findSeason: (seasonId: string) => Promise<{ readonly programId: string } | undefined>;
  /** Whether the season is archived, so read-only (O-12, step 2.130). */
  readonly seasonArchived: (seasonId: string) => Promise<boolean>;
  /** The season's teams not in the bin, and the league's venues and their courts not in the bin. */
  readonly seasonNames: (seasonId: string) => Promise<SeasonNames>;
  /** Starts an import in `reading`: its id and version (1). */
  readonly insert: (
    value: NewImport,
  ) => Promise<{ readonly id: string; readonly version: number } | 'no-season'>;
  /** Keeps a source transfer's record (step 2.288): its id. */
  readonly insertSourceTransferRecord: (value: NewSourceTransferRecord) => Promise<string>;
  readonly find: (importId: string) => Promise<ImportRecord | undefined>;
  /**
   * The season's fixtures imports that were applied (undone or not), newest applied first,
   * at most `pastImportLimit` (step 2.166).
   */
  readonly listPastFixtureImports: (seasonId: string) => Promise<readonly PastImportRecord[]>;
  /** Saves a change if the import is still at `version` (T-46): the new version, or undefined. */
  readonly save: (
    importId: string,
    change: ImportChange,
    version: number,
  ) => Promise<number | undefined>;
};

/**
 * The parts of the scheduling store an import uses: the season's draft, the published
 * schedule the draft is replayed on, and the names a draft game points at.
 */
export type ImportsSchedulingStore = Pick<
  SchedulingStore,
  | 'findSeason'
  | 'latestRevision'
  | 'findDraft'
  | 'insertDraft'
  | 'updateDraft'
  | 'deleteDraft'
  | 'loadSchedule'
  | 'teamsOfSeason'
  | 'leftTeamsOfSeason'
  | 'findVenue'
  | 'listCourts'
>;

/** An imports command's transaction. */
export type ImportsTx = CommandTx & {
  readonly imports: ImportsStore;
  readonly scheduling: ImportsSchedulingStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};

/** The transaction that records waiting scores: the games store too. */
export type ImportScoresTx = ImportsTx & { readonly games: GamesStore };

/** A game's plays from the old site as a transfer keeps them (step 2.284, T-936). */
export type NewOldSitePlays = {
  readonly gameId: string;
  /** The engine's plays, each player by a person id of this league, or null. */
  readonly plays: readonly Readonly<Record<string, unknown>>[];
};

/** What the transfer of the old site's play-by-play needs from storage (step 2.284). */
export type OldSitePlaysStore = {
  /** Whether the game is this league's and not in the bin. */
  readonly gameThere: (gameId: string) => Promise<boolean>;
  /** Whether every one of these ids is a person of this league. */
  readonly peopleThere: (personIds: readonly string[]) => Promise<boolean>;
  /** Keeps a game's plays: false when the game has them already (left as they are). */
  readonly insert: (value: NewOldSitePlays) => Promise<boolean>;
};

/** The transaction that keeps a game's plays from the old site. */
export type OldSitePlaysTx = CommandTx & {
  readonly oldSitePlays: OldSitePlaysStore;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};
