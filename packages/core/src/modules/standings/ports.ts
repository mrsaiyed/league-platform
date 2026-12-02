// What the standings module needs from storage. packages/database supplies it, bound
// to one transaction for one league, so none of these take a league id (T-28).
import type { PlayerSeasonTotals, StandingsRow } from '@srleagues/sports';
import type { CommandTx } from '../../command/index.ts';
import type { AccessReader, ActivityLog } from '../access/index.ts';
import type { GamesStore, ScoringSessionsStore } from '../games/index.ts';

/** A team of the season, not in the bin, and the division whose table it sits in. */
export type TableTeam = { readonly teamId: string; readonly divisionId: string | null };

/** An admin's adjustment not in the bin (S-10), as standings_adjustments holds it. */
export type SeasonAdjustment = {
  readonly id: string;
  readonly teamId: string;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly points: number;
  readonly reason: string;
  /** Games played it adds: 1 for each half of a game awarded that was not played (S-85). */
  readonly gamesPlayed?: number;
  /** The other half's id, for the second half of an overturned or awarded game. */
  readonly pairedWith?: string | null;
  /** The game an overturn rules on, on both its halves; empty otherwise (S-85). */
  readonly gameId?: string | null;
};

/** An adjustment to add (S-10); at least one of the four changes is not zero. */
export type NewAdjustment = {
  readonly teamId: string;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
  readonly points: number;
  readonly reason: string;
  /** Who entered it: an id only (history keeps no copies of personal details). */
  readonly accountId: string;
  /** Games played it adds (0 or 1): a game awarded that was not played (S-85). */
  readonly gamesPlayed?: number;
  /** The first half's id, when this is the second half of a pair (T-307). */
  readonly pairedWith?: string;
  /** The game overturned, on both halves of an overturned result (S-85). */
  readonly gameId?: string;
  /** The game whose ruled forfeit this sets, on both halves (S-300, 0064): a transfer's only. */
  readonly ruledForfeitGameId?: string;
};

/** How a coin flip was made (S-89): flipped at the table and typed in, or drawn by the server. */
export type CoinFlipMethod = 'by-hand' | 'drawn';

/** A coin flip the admin recorded, not in the bin (T-314): the level teams, winner first. */
export type SeasonCoinFlip = {
  readonly id: string;
  readonly teamIds: readonly string[];
  readonly method: CoinFlipMethod;
  readonly note: string | null;
  /** Who recorded it: an id only. */
  readonly accountId: string;
  /** When it was recorded (ISO 8601). */
  readonly recordedAt: string;
};

/** A coin flip to record: the teams in the order it put them, winner first. */
export type NewCoinFlip = {
  readonly teamIds: readonly string[];
  readonly method: CoinFlipMethod;
  readonly note: string | null;
  readonly accountId: string;
};

/** A game of a round, as marking the round "Playoffs" reads it (step 2.302, S-298). */
export type RoundGame = {
  readonly id: string;
  readonly status: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  /** True while the game is in its season's playoff stage. */
  readonly playoff: boolean;
};

/** A season's two stages (T3 §8): the regular season and its playoffs. */
export type StageType = 'regular' | 'playoff';

export type StandingsStore = {
  /**
   * Holds the season's standings for the rest of the transaction, so two results
   * saved at once are worked out one after the other, the second seeing the first.
   */
  readonly lockSeason: (seasonId: string) => Promise<void>;
  /**
   * The season's teams not in the bin, and any in the bin with a final or forfeited result
   * in a game not in the bin (its opponents keep those results, A-17), in id order.
   */
  readonly listTeams: (seasonId: string) => Promise<readonly TableTeam[]>;
  /** The season's adjustments not in the bin, in id order. */
  readonly listAdjustments: (seasonId: string) => Promise<readonly SeasonAdjustment[]>;
  /** Adds an adjustment to the season's: its id. The team must be one of the season's. */
  readonly addAdjustment: (seasonId: string, adjustment: NewAdjustment) => Promise<string>;
  /** Whether the game has ever had a ruled forfeit's adjustments, binned or not (S-300, M1). */
  readonly hadRuledForfeitAdjustments: (gameId: string) => Promise<boolean>;
  /**
   * Moves the season's adjustment to the bin (T-45), and the other half of its pair with
   * it (T-307): false if it is not there or already in it.
   */
  readonly binAdjustment: (seasonId: string, adjustmentId: string) => Promise<boolean>;
  /**
   * An adjustment in the bin, either half of a pair: its season, the game an overturn
   * rules on and the game whose ruled forfeit it sets (S-300; null for none). Undefined
   * if it is not there or not in the bin.
   */
  readonly findBinnedAdjustment: (adjustmentId: string) => Promise<
    | {
        readonly seasonId: string;
        readonly gameId: string | null;
        readonly ruledForfeitGameId: string | null;
      }
    | undefined
  >;
  /**
   * Brings the season's adjustment back from the bin, and the other half of its pair with
   * it (T-307): the ids brought back, none if it is not there or not in the bin.
   */
  readonly restoreAdjustment: (
    seasonId: string,
    adjustmentId: string,
  ) => Promise<readonly string[]>;
  /** The season's coin flips not in the bin, in the order recorded (T-314). */
  readonly listCoinFlips: (seasonId: string) => Promise<readonly SeasonCoinFlip[]>;
  /** Records a coin flip for teams of the season: its id. */
  readonly addCoinFlip: (seasonId: string, flip: NewCoinFlip) => Promise<string>;
  /** Moves the season's coin flip to the bin (T-45): false if not there or already in it. */
  readonly binCoinFlip: (seasonId: string, flipId: string) => Promise<boolean>;
  /** Makes the season's standings rows exactly these: one per team, others removed. */
  /**
   * Every game of the season's round, in the bin or not, in id order (step 2.302);
   * undefined when the round is not of this season.
   */
  readonly listRoundGames: (
    seasonId: string,
    roundId: string,
  ) => Promise<readonly RoundGame[] | undefined>;
  /**
   * Moves the season's games to its stage of `type`, making the stage first if the
   * season has none (step 2.302). A decided game moved needs its correction in the same
   * transaction (S-7): the caller writes it.
   */
  readonly moveGamesToStage: (
    seasonId: string,
    gameIds: readonly string[],
    type: StageType,
  ) => Promise<void>;
  readonly replaceRows: (seasonId: string, rows: readonly StandingsRow[]) => Promise<void>;
  /** Makes the season's player totals exactly these: one per person, others removed. */
  readonly replaceTotals: (
    seasonId: string,
    totals: readonly PlayerSeasonTotals[],
  ) => Promise<void>;
};

/**
 * The transaction standings work in: its own store, the games module's store to ask
 * for results (T-22), the game's lock (T-111) so an overturn and a reopen of the same
 * game are worked out one after the other, and access and the activity log for the
 * rebuild command.
 */
export type StandingsTx = CommandTx & {
  readonly standings: StandingsStore;
  readonly games: Pick<
    GamesStore,
    'find' | 'findSeason' | 'listDecided' | 'listDecidedLines' | 'seasonArchived' | 'addCorrection'
  >;
  readonly scoringSessions: Pick<ScoringSessionsStore, 'lockGame'>;
  readonly access: AccessReader;
  readonly activity: ActivityLog;
};
