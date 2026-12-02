// Keeps one game's play-by-play from the old site (step 2.284, T-936): for the source
// transfer only, as bringTransferredSponsors is, so it is a caller-only command no form or
// job reaches (T-746). The plays are the platform's play words, read from the old site's
// log in its own shape (readOldSitePlays); each names a player by a person id of
// this league or by no one, never by a name. A game that has them already keeps them as
// they are, so a second run changes nothing. It never touches the game's events, lines or
// score (T-806). It writes into a completed or archived season on purpose: bringing a
// finished season's games is what a transfer is for.
import { z } from 'zod';
import {
  hasPermission,
  leagueScope,
  readOnlyLeagueStatuses,
  recordActivity,
} from '../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../command/index.ts';
import { oldSitePlaysMax } from './old-site-plays.ts';
import type { OldSitePlaysTx } from './ports.ts';

export type BringOldSitePlaysError = {
  readonly code: 'game-not-found' | 'person-not-found';
};

const PLAYER_KEYS = ['playerId', 'fromId', 'inId', 'outId'] as const;

/** Every person id the plays name. */
export function oldSitePlayPeople(plays: readonly Readonly<Record<string, unknown>>[]): string[] {
  const ids = new Set<string>();
  for (const play of plays) {
    for (const key of PLAYER_KEYS) {
      const id = play[key];
      if (typeof id === 'string') ids.add(id);
    }
    const lineup = play['playerIds'];
    if (Array.isArray(lineup)) {
      for (const id of lineup) if (typeof id === 'string') ids.add(id);
    }
  }
  return [...ids];
}

const PersonOrNone = z.uuid().nullable();
// The play exactly as readOldSitePlays makes it, and nothing more: a strict list of its
// keys, none of them free text, so no caller can keep a string (a name) beside a play.
export const oldSitePlayInput = z.strictObject({
  id: z.string().regex(/^old-[0-9]{1,7}$/),
  type: z.enum(['lineup', 'score', 'foul', 'unfoul', 'sub', 'timeout', 'period']),
  side: z.enum(['home', 'away']).optional(),
  period: z.number().int().min(1).max(20),
  clockMs: z.number().int().min(0).max(1e9).nullable(),
  at: z.number().min(0).max(1e15).optional(),
  points: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  playerId: PersonOrNone.optional(),
  inId: PersonOrNone.optional(),
  outId: PersonOrNone.optional(),
  playerIds: z.array(PersonOrNone).max(5).optional(),
});

export const bringOldSitePlays = defineCommand({
  name: 'imports.bring_old_site_plays',
  permission: 'schedule.import',
  input: z.object({
    gameId: z.uuid(),
    plays: z.array(oldSitePlayInput).min(1).max(oldSitePlaysMax),
  }),
  // `schedule.import` over the whole league, and not while the league is archived or
  // suspended (U-9): a read-only league takes no transfer.
  allowed: async (context, _input, tx: OldSitePlaysTx) => {
    if (!(await hasPermission(context, tx, 'schedule.import', leagueScope))) return false;
    const status = await tx.access.leagueStatus();
    return status !== undefined && !readOnlyLeagueStatuses.includes(status);
  },
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly brought: boolean }, BringOldSitePlaysError>> => {
    if (!(await tx.oldSitePlays.gameThere(input.gameId))) return fail({ code: 'game-not-found' });
    if (!(await tx.oldSitePlays.peopleThere(oldSitePlayPeople(input.plays)))) {
      return fail({ code: 'person-not-found' });
    }
    const brought = await tx.oldSitePlays.insert({ gameId: input.gameId, plays: input.plays });
    if (brought) {
      await recordActivity(tx, context, {
        action: 'imports.bring_old_site_plays',
        target: { type: 'game', id: input.gameId },
        details: { plays: input.plays.length },
      });
    }
    return ok({ brought });
  },
});
