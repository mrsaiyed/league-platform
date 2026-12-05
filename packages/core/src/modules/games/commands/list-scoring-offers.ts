// Which of the games a public page shows the signed-in person may score, and how each is
// recorded (step 2.153; S-38, S-50; P7 §5.1). The league's home, its schedule, a team's page
// and a game's page draw "Score this game" (a game recorded live) or "Enter the score" (a
// final score or a box score) on these games, for this person only. Who may is the one rule
// the scoring commands enforce (mayScoreUnder, scoring-access.ts): their roles, a role held
// for one program only, the league's "who may score" and their assignments, all read in this
// transaction (T-75). Only a game under way, or one still to be played whose day has come in
// the league's time zone, is offered (S-70, offeredOnItsDay): one days ahead, one with no
// date, and one decided, postponed or called off are not, and nothing is while the league is
// archived or suspended (U-9), nor, in an archived season, unless a correction is open
// and the person may correct games there (T-389). The menu's "My games to score" and Admin → Games still lead
// to a game days ahead. The answer is game ids and how each is recorded, nothing about a
// game the person may not score. It changes nothing, but runs in the same shape as a
// command (record 014).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { accessOfAccount, type Scope } from '../../access/index.ts';
import { archivedSeasonRefusesScoring } from '../archived-season.ts';
import { recordingOf } from '../game-fields.ts';
import { seasonFinalScoreOnly } from '../final-score-only.ts';
import { liveStatsOff } from '../live-stats.ts';
import { scoringWays } from '../scoring-ways.ts';
import { leagueScores } from '../my-games-of.ts';
import { mayReadGames } from '../policy.ts';
import type { GameInWindow, GamesTx } from '../ports.ts';
import { lowerId } from '../scoring-session.ts';
import { mayScoreUnder, scoringRuleOf } from '../scoring-access.ts';

/** The most games asked about at once: a page with more asks again for the rest. */
export const scoringOffersLimit = 100;

/** A game the person may score now, and how it is recorded. */
export type ScoringOffer = {
  readonly gameId: string;
  readonly recording: 'live' | 'final-score' | 'box-score';
  /** Its sport has no tracker (step 2.291): never "Live", and its final score only. */
  readonly finalScoreOnly: boolean;
  /**
   * "Live" is offered (S-222): false for a game still to play, not under way, whose day has
   * passed (06:00 the next morning, T-851), which is never scored live afterwards (scoringWays).
   */
  readonly live: boolean;
  /**
   * "Fill in stats" is offered (S-222): a game still to play with no plays, today's or one
   * whose day has passed. A game being played, or one whose line-ups the tracker holds, is
   * ended only in the tracker (S-46), so it offers "Live" only (scoringWays, T-851).
   */
  readonly fill: boolean;
};

export type ScoringOffers = {
  /** In the order asked. */
  readonly games: readonly ScoringOffer[];
  /**
   * The league has switched live stats off (step 2.174, S-331): only a game already under way
   * is offered "Live", so the tracker's address can say why another is not.
   */
  readonly liveStatsOff: boolean;
};

/**
 * Whether a game is offered now (S-70): one under way; one still to be played from the start
 * of its own day in the league's time zone until it has a result, so today's games and those
 * of earlier days that still have none, but never one of a day still ahead, nor one with no
 * date yet. Decided, put off and called off games are never offered. `today` and the game's
 * day are the store's, by its clock and the league's time zone: the very days the games
 * list reads (GamesWindow), so a game offered here is one the list shows.
 */
export function offeredOnItsDay(entry: GameInWindow, today: string, anyDay = false): boolean {
  if (entry.game.status === 'live') return true;
  if (entry.game.status !== 'scheduled') return false;
  return anyDay || (entry.game.startsAt !== null && entry.day <= today);
}

export const listScoringOffers = defineCommand({
  name: 'games.list_scoring_offers',
  permission: 'games.score',
  input: z.object({
    gameIds: z.array(lowerId).max(scoringOffersLimit),
    /**
     * The tracker's address asks of any day (T-851): a game still to play of a day ahead,
     * or with no date, is offered too, so a game left out is one not scored at all.
     */
    anyDay: z.boolean().optional(),
  }),
  // Anyone who scores somewhere in the league; which games is decided game by game below.
  allowed: (context, _input, tx: GamesTx) => mayReadGames(context, tx, 'games.score'),
  run: async ({ context, input, tx }): Promise<Result<ScoringOffers, never>> => {
    const none: ScoringOffers = { games: [], liveStatsOff: false };
    const accountId = context.accountId;
    const asked = [...new Set(input.gameIds)];
    if (accountId === null || asked.length === 0) return ok(none);
    const holder = await accessOfAccount(tx, accountId);
    if (holder === undefined || !(await leagueScores(tx))) return ok(none);
    const rule = await scoringRuleOf(tx);
    const switchedOff = await liveStatsOff(tx);
    const found = await tx.games.listByIds(accountId, asked);
    const offered = new Map<string, ScoringOffer>();
    const finalScoreOnlyBySeason = new Map<string, boolean>();
    for (const entry of found.games) {
      const recording = recordingOf(entry.game.captureMode);
      if (recording === undefined || !offeredOnItsDay(entry, found.today, input.anyDay)) continue;
      const scope: Scope = { type: 'program', id: entry.programId };
      if (!mayScoreUnder(holder, scope, rule, entry.assigned)) continue;
      // An archived season's game (O-12, T-381, T-389): only while a correction is open on
      // it and to someone who may correct games there, by the commands' own rule.
      if (await archivedSeasonRefusesScoring(entry.game, tx, holder, scope)) continue;
      // One read each (T-851): the line-ups or a session make it under way, and plays
      // send it to the tracker only (S-46), as the list and Games read it (my-games-of.ts).
      const id = entry.game.id;
      const scheduled = entry.game.status === 'scheduled';
      const hasPlays = scheduled && (await tx.games.hasPlays(id));
      const scoringOpened = hasPlays || (scheduled && (await tx.games.scoringOpened(id)));
      // One answer per season (review of 2.291): up to a hundred games share a few seasons.
      const seasonId = entry.game.seasonId;
      let finalScoreOnly = finalScoreOnlyBySeason.get(seasonId);
      if (finalScoreOnly === undefined) {
        finalScoreOnly = await seasonFinalScoreOnly(tx, seasonId);
        finalScoreOnlyBySeason.set(seasonId, finalScoreOnly);
      }
      const ways = {
        ...entry.game,
        day: entry.day,
        hasPlays,
        scoringOpened,
        finalScoreOnly,
        liveStatsOff: switchedOff,
      };
      const { live, fill } = scoringWays(ways, found.liveFrom);
      offered.set(id, { gameId: id, recording, finalScoreOnly, live, fill });
    }
    return ok({ games: asked.flatMap((id) => offered.get(id) ?? []), liveStatsOff: switchedOff });
  },
});
