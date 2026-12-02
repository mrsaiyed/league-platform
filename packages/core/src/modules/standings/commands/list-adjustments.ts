// A season's standings adjustments (S-10) as Admin → Standings and stats lists them,
// each with its reason and its id, so one can be taken off (remove-adjustment.ts), and
// the season's teams an adjustment may be given to (step 2.56). Only for someone who may
// adjust the season's standings: the owner and admins at the season's program. Reads
// only; the reasons are private to the admin, as the public table shows them as
// footnotes only when they change it (read-standings.ts).
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayAdjustStandings } from '../policy.ts';
import { flipFor, levelGroups } from '../level-groups.ts';
import type { SeasonAdjustment, SeasonCoinFlip, StandingsTx, TableTeam } from '../ports.ts';
import { calculateSeason } from '../rebuild-season.ts';

export type ListAdjustmentsError = { readonly code: 'season-not-found' };

export type SeasonAdjustments = {
  readonly adjustments: readonly SeasonAdjustment[];
  readonly teams: readonly TableTeam[];
  /**
   * The season's decided regular-season games with a winner and no overturn on them,
   * latest first: the ones a ruling may overturn (one overturn per game at a time, S-85;
   * a playoff game is refused, S-298, so it is not offered).
   */
  readonly games: readonly OverturnableGame[];
  /**
   * The sets of teams level after every tiebreaker (S-89), in the table's order, each
   * with the coin flip that orders them, if one is recorded.
   */
  readonly levelSets: readonly LevelSet[];
  /** Coin flips recorded for teams that are no longer level: still in use by nothing. */
  readonly unusedFlips: readonly SeasonCoinFlip[];
};

/** Teams level after every tiebreaker, and the flip recorded for them. */
export type LevelSet = {
  readonly teamIds: readonly string[];
  readonly flip: SeasonCoinFlip | null;
};

/** A decided game a ruling may overturn: who played, the score and when. */
export type OverturnableGame = {
  readonly gameId: string;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeScore: number;
  readonly awayScore: number;
  readonly startsAt: string | null;
};

export const listAdjustments = defineCommand({
  name: 'standings.list_adjustments',
  permission: 'standings.adjust',
  input: z.object({ seasonId: z.uuid() }),
  allowed: (context, input, tx: StandingsTx) => mayAdjustStandings(context, tx, input.seasonId),
  run: async ({ input, tx }): Promise<Result<SeasonAdjustments, ListAdjustmentsError>> => {
    if ((await tx.games.findSeason(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const [adjustments, teams, decided, flips, level] = await Promise.all([
      tx.standings.listAdjustments(input.seasonId),
      tx.standings.listTeams(input.seasonId),
      tx.games.listDecided(input.seasonId),
      tx.standings.listCoinFlips(input.seasonId),
      calculateSeason(tx, input.seasonId, undefined, { withoutFlips: true }),
    ]);
    const levelSets = (level === undefined ? [] : levelGroups(level.standings)).map((teamIds) => ({
      teamIds,
      flip: flipFor(flips, teamIds) ?? null,
    }));
    const used = new Set(levelSets.flatMap((set) => (set.flip === null ? [] : [set.flip.id])));
    const unusedFlips = flips.filter((flip) => !used.has(flip.id));
    const overturned = new Set(
      adjustments.flatMap((a) => (a.gameId === undefined || a.gameId === null ? [] : [a.gameId])),
    );
    const games = decided
      .flatMap((g) =>
        overturned.has(g.id) ||
        g.playoff === true ||
        g.homeScore === null ||
        g.awayScore === null ||
        g.homeScore === g.awayScore
          ? []
          : [
              {
                gameId: g.id,
                homeTeamId: g.homeTeamId,
                awayTeamId: g.awayTeamId,
                homeScore: g.homeScore,
                awayScore: g.awayScore,
                startsAt: g.startsAt,
              },
            ],
      )
      .sort((a, b) => (b.startsAt ?? '').localeCompare(a.startsAt ?? ''));
    return ok({ adjustments, teams, games, levelSets, unusedFlips });
  },
});
