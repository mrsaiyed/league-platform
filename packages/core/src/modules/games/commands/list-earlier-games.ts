// The games list's "Earlier games" (step 2.156, the using-it audit's H8; step 2.264, S-221):
// the games played before the league's today that are decided or called off, for looking
// back and correcting, shown at once, newest first, a page at a time, so a league with
// hundreds of past games still opens quickly; a round chosen keeps the list to its games.
// The rounds come latest first, each with how many of its games the person may score. A game still waiting for its
// result is not here: it is under "Needs a result". The person sees what they may score,
// by the one rule of the lists (my-games-of.ts). It changes nothing, but runs in the same
// shape as a command (record 014).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { accessOfAccount, type Scope } from '../../access/index.ts';
import { earlierRoundKey, parseEarlierRoundKey } from '../earlier-round-key.ts';
import { myGamesOf, type MyGame } from '../my-games-of.ts';
import { mayReadGames } from '../policy.ts';
import type { EarlierRoundCount, EarlierRoundRef, GamesTx } from '../ports.ts';
import { mayScoreUnder, scoringReachOf, scoringRuleOf } from '../scoring-access.ts';

/** The most rounds offered at once, and the games of one page. */
export const earlierRoundsLimit = 200;
export const earlierGamesPageSize = 20;

/** A round of earlier games as the list offers it. */
export type EarlierRound = {
  /** Its name in the address (earlier-round-key.ts). */
  readonly key: string;
  readonly seasonId: string;
  /** Null for the season's games in no round. */
  readonly roundId: string | null;
  readonly number: number | null;
  readonly label: string | null;
  readonly firstDay: string;
  readonly lastDay: string;
  /** How many of its earlier games the person may score. */
  readonly games: number;
};

export type EarlierGames = {
  /** Latest played first, at most `earlierRoundsLimit`. */
  readonly rounds: readonly EarlierRound[];
  /** More rounds than these: the latest are offered. */
  readonly moreRounds: boolean;
  /** The round the list is kept to, when the one asked for is one of these; else null. */
  readonly round: EarlierRound | null;
  /**
   * This page's games, newest first (then by id), at most `earlierGamesPageSize`: the
   * newest, or those older than the game asked for as `before`.
   */
  readonly games: readonly MyGame[];
  /** The id of this page's last game when older games follow: the next page's `before`. */
  readonly older: string | null;
  /**
   * Whether the person may score every game of the league; false when theirs are only
   * some (a program, or their assigned games), so an empty list speaks of theirs only.
   */
  readonly seesEveryGame: boolean;
};

const none: EarlierGames = {
  rounds: [],
  moreRounds: false,
  round: null,
  games: [],
  older: null,
  seesEveryGame: false,
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const listEarlierGames = defineCommand({
  name: 'games.list_earlier_games',
  permission: 'games.score',
  input: z.object({
    round: z.string().max(100).optional(),
    before: z.string().max(100).optional(),
  }),
  // Anyone who scores somewhere in the league; which games is decided game by game below.
  allowed: (context, _input, tx: GamesTx) => mayReadGames(context, tx, 'games.score'),
  run: async ({ context, input, tx }): Promise<Result<EarlierGames, never>> => {
    const accountId = context.accountId;
    if (accountId === null) return ok(none);
    const holder = await accessOfAccount(tx, accountId);
    if (holder === undefined) return ok(none);
    const rule = await scoringRuleOf(tx);
    // The store counts only the games this person may score, then cuts, so no round of
    // theirs is pushed out by rounds they do not score, and "more" speaks only of theirs.
    const reach = scoringReachOf(holder, rule);
    // How many of a round's games this person may score: all, those assigned to them, or none.
    const mine = (round: EarlierRoundCount): number => {
      const scope: Scope = { type: 'program', id: round.programId };
      if (mayScoreUnder(holder, scope, rule, false)) return round.games;
      return mayScoreUnder(holder, scope, rule, true) ? round.assigned : 0;
    };
    const counted = await tx.games.listEarlierRounds(accountId, reach, earlierRoundsLimit + 1);
    const rounds = counted
      .slice(0, earlierRoundsLimit)
      .map(
        (round): EarlierRound => ({
          key: earlierRoundKey(round),
          seasonId: round.seasonId,
          roundId: round.roundId,
          number: round.number,
          label: round.label,
          firstDay: round.firstDay,
          lastDay: round.lastDay,
          games: mine(round),
        }),
      )
      .filter((round) => round.games > 0);
    const moreRounds = counted.length > earlierRoundsLimit;
    const seesEveryGame = reach.every === 'all';
    // Only a round on offer keeps the list to it: a key for any other names nothing here,
    // and every earlier game is listed. A `before` that is no id is read as none; one that
    // names no game of this league gives an empty page (the page offers the newest again).
    const asked = parseEarlierRoundKey(input.round);
    const round = asked === undefined ? undefined : rounds.find((r) => r.key === keyOf(asked));
    const before = (input.before ?? '').toLowerCase();
    const found = await tx.games.listEarlierGames(
      accountId,
      reach,
      {
        ...(asked === undefined || round === undefined ? {} : { round: asked }),
        ...(uuid.test(before) ? { before } : {}),
      },
      earlierGamesPageSize + 1,
    );
    const page = found.games.slice(0, earlierGamesPageSize);
    const games = (await myGamesOf(tx, accountId, page, found.today)) ?? [];
    const more = found.games.length > earlierGamesPageSize;
    return ok({
      rounds,
      moreRounds,
      round: round ?? null,
      games,
      older: more ? (page.at(-1)?.game.id ?? null) : null,
      seesEveryGame,
    });
  },
});

/** The key of what was asked for, as earlierRoundKey writes it. */
const keyOf = (ref: EarlierRoundRef) =>
  'roundId' in ref
    ? earlierRoundKey({ seasonId: '', roundId: ref.roundId })
    : earlierRoundKey({ seasonId: ref.seasonId, roundId: null });
