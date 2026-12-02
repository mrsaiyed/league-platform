// The standings store and the part of the games store that gives it results, on plain
// data, for core's tests. The standings module's own tests and any other module's
// command that reads or writes standings through the same ports (the leagues module's
// rules change) use it, so none reaches into another module's files.
import type { PlayerSeasonTotals, StandingsRow } from '@srleagues/sports';
import type { GameLine, GameRecord, NewGameCorrection } from '../../modules/games/index.ts';
import type {
  SeasonAdjustment,
  SeasonCoinFlip,
  StandingsStore,
  StandingsTx,
  TableTeam,
} from '../../modules/standings/index.ts';

/** The data the standings and results stores read and write. */
export type StandingsData = {
  seasons: { id: string; programId: string; rules: unknown }[];
  /** Seasons archived, so read-only (O-12, step 2.130). */
  archived?: readonly string[];
  teams: (TableTeam & { seasonId: string })[];
  games: GameRecord[];
  lines: GameLine[];
  adjustments: (SeasonAdjustment & {
    seasonId: string;
    binned?: boolean;
    ruledForfeitGameId?: string;
  })[];
  /** Coin flips recorded (S-89); none when left out. */
  coinFlips?: (SeasonCoinFlip & { seasonId: string; binned?: boolean })[];
  /** Saved standings rows and player totals, by season. */
  rows: Record<string, StandingsRow[]>;
  totals: Record<string, PlayerSeasonTotals[]>;
  /** Seasons locked, in order. */
  locked: string[];
  /** The schedule's rounds and their games (step 2.302); none when left out. */
  rounds?: { id: string; seasonId: string; gameIds: string[] }[];
  /** Corrections written (S-7); none when left out. */
  corrections?: NewGameCorrection[];
};

export type MemoryOptions = {
  /** Thrown from saving the standings rows, to see a failed recalculation roll back. */
  readonly failSaving?: Error;
};

type ReadGames = Pick<
  StandingsTx['games'],
  'find' | 'findSeason' | 'listDecided' | 'listDecidedLines' | 'seasonArchived' | 'addCorrection'
>;

const byId = <T extends { id: string }>(a: T, b: T) => a.id.localeCompare(b.id);

export function standingsStores(
  s: StandingsData,
  options: MemoryOptions = {},
): {
  standings: StandingsStore;
  games: ReadGames;
  scoringSessions: StandingsTx['scoringSessions'];
} {
  const decidedOf = (season: string) =>
    s.games
      .filter((g) => g.seasonId === season && !g.binned && ['final', 'forfeit'].includes(g.status))
      .sort(byId);
  return {
    scoringSessions: { lockGame: async (id) => s.games.some((g) => g.id === id && !g.binned) },
    games: {
      find: async (id) => s.games.find((g) => g.id === id),
      listDecided: async (season) => decidedOf(season),
      listDecidedLines: async (season) => {
        const ids = new Set(decidedOf(season).map((g) => g.id));
        return s.lines.filter((l) => ids.has(l.gameId));
      },
      findSeason: async (id) => s.seasons.find((x) => x.id === id),
      // Seasons archived, so read-only (O-12, step 2.130, T-387).
      seasonArchived: async (id) => (s.archived ?? []).includes(id),
      addCorrection: async (correction) => void (s.corrections ??= []).push(correction),
    },
    standings: {
      lockSeason: async (season) => void s.locked.push(season),
      listTeams: async (season) =>
        s.teams
          .filter((t) => t.seasonId === season)
          .map(({ teamId: id, divisionId: division }) => ({ teamId: id, divisionId: division }))
          .sort((a, b) => a.teamId.localeCompare(b.teamId)),
      listAdjustments: async (season) =>
        s.adjustments
          .filter((a) => a.seasonId === season && a.binned !== true)
          .map(({ seasonId: _season, binned: _binned, ...adjustment }) => adjustment)
          .sort(byId),
      addAdjustment: async (season, adjustment) => {
        if (!s.teams.some((t) => t.seasonId === season && t.teamId === adjustment.teamId)) {
          throw new Error('The database refuses an adjustment for a team of another season.');
        }
        const id = `01900000-0000-7000-8000-0000000e${String(s.adjustments.length + 1).padStart(4, '0')}`;
        const { accountId: _account, ...fields } = adjustment;
        s.adjustments.push({ id, seasonId: season, ...fields });
        return id;
      },
      hadRuledForfeitAdjustments: async (gameId) =>
        s.adjustments.some((a) => a.ruledForfeitGameId === gameId),
      binAdjustment: async (season, id) => {
        const found = s.adjustments.find(
          (a) => a.id === id && a.seasonId === season && a.binned !== true,
        );
        if (found === undefined) return false;
        // The other half of an overturned or awarded game goes with it (T-307).
        for (const a of s.adjustments) {
          if (a.id === id || a.pairedWith === id || (found.pairedWith ?? null) === a.id) {
            a.binned = true;
          }
        }
        return true;
      },
      findBinnedAdjustment: async (id) => {
        const found = s.adjustments.find((a) => a.id === id && a.binned === true);
        return found === undefined
          ? undefined
          : {
              seasonId: found.seasonId,
              gameId: found.gameId ?? null,
              ruledForfeitGameId: found.ruledForfeitGameId ?? null,
            };
      },
      restoreAdjustment: async (season, id) => {
        const found = s.adjustments.find(
          (a) => a.id === id && a.seasonId === season && a.binned === true,
        );
        if (found === undefined) return [];
        // The other half of an overturned or awarded game comes back with it (T-307).
        const back: string[] = [];
        for (const a of s.adjustments) {
          const pair = a.id === id || a.pairedWith === id || (found.pairedWith ?? null) === a.id;
          if (pair && a.binned === true && a.seasonId === season) {
            a.binned = false;
            back.push(a.id);
          }
        }
        return back.sort();
      },
      listCoinFlips: async (season) =>
        (s.coinFlips ?? [])
          .filter((f) => f.seasonId === season && f.binned !== true)
          .map(({ seasonId: _season, binned: _binned, ...flip }) => flip)
          .sort(byId),
      addCoinFlip: async (season, flip) => {
        const named = flip.teamIds.every((teamId) =>
          s.teams.some((t) => t.seasonId === season && t.teamId === teamId),
        );
        if (!named) throw new Error('The database refuses a coin flip for another season.');
        const flips = (s.coinFlips ??= []);
        const id = `01900000-0000-7000-8000-0000000f${String(flips.length + 1).padStart(4, '0')}`;
        flips.push({ id, seasonId: season, ...flip, recordedAt: '2026-11-23T12:00:00.000Z' });
        return id;
      },
      binCoinFlip: async (season, id) => {
        const found = (s.coinFlips ?? []).find(
          (f) => f.id === id && f.seasonId === season && f.binned !== true,
        );
        if (found === undefined) return false;
        found.binned = true;
        return true;
      },
      replaceRows: async (season, rows) => {
        if (options.failSaving !== undefined) throw options.failSaving;
        s.rows[season] = [...rows];
      },
      replaceTotals: async (season, totals) => {
        s.totals[season] = [...totals];
      },
      listRoundGames: async (season, roundId) => {
        const round = (s.rounds ?? []).find((r) => r.id === roundId && r.seasonId === season);
        if (round === undefined) return undefined;
        return s.games
          .filter((g) => g.seasonId === season && round.gameIds.includes(g.id))
          .sort(byId)
          .map((g) => ({
            id: g.id,
            status: g.status,
            homeScore: g.homeScore,
            awayScore: g.awayScore,
            playoff: g.playoff === true,
          }));
      },
      moveGamesToStage: async (season, ids, type) => {
        s.games = s.games.map((g) => {
          if (g.seasonId !== season || !ids.includes(g.id)) return g;
          const { playoff: _playoff, ...regular } = g;
          return type === 'playoff' ? { ...regular, playoff: true } : regular;
        });
      },
    },
  };
}
