// Takes a player added at the scorer's table off the team in the scope's league (record
// 058, S-45): their roster entry goes, and their person goes to the bin (T-45) when
// nothing else holds them (no other roster entry, no account), so a player added by
// mistake can still be brought back. Refused with `has-lines` while the person has a
// box score line in a game other than `gameId`: their numbers stay with them. This
// game's lines are rewritten at the end of the batch from its plays, which the command
// has already judged, but only once the game has an engine state: with `thisGameToo`
// (none yet), a line of this game, one entered from paper, refuses it (`in-box-score`),
// so no line is left for a person in the bin. Run in a savepoint (in-savepoint.ts): a
// refusal is `failed`, never thrown. Every table is filtered to the league (T-28).
// Before the lines are read it holds the entry, then the person as a save to the bin
// does (lock-row-to-bin.ts, T-780; step 2.278): the order of the table's rename and the
// admin's review (entry, then person), and a save putting the person on another team
// (which holds them FOR SHARE first) either committed before (the person then has
// another entry and stays) or waits until the bin is done. The season's jersey lock comes
// first (lock-entry-jerseys.ts, step 2.278, fix 1), and the entry is read again under its
// lock: one an admin reviewed after the command read it is refused, `reviewed`.
import type { TablePlayerRefusal } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { inSavepoint } from './in-savepoint.ts';
import { lockEntryJerseys } from './lock-entry-jerseys.ts';
import { lockRowToBin } from './lock-row-to-bin.ts';

export async function removeTablePlayer(
  scope: LeagueScope,
  entryId: string,
  personId: string,
  gameId: string,
  thisGameToo: boolean,
): Promise<'removed' | TablePlayerRefusal> {
  const tx = transactionOf(scope);
  await lockEntryJerseys(scope, entryId);
  const entry = await tx
    .selectFrom('roster_entries')
    .select('needs_review')
    .where('league_id', '=', scope.leagueId)
    .where('id', '=', entryId)
    .forUpdate()
    .executeTakeFirst();
  if (entry?.needs_review === false) return 'reviewed';
  await lockRowToBin(scope, 'people', personId);
  const lines = await tx
    .selectFrom('player_game_stats')
    .select('game_id')
    .where('league_id', '=', scope.leagueId)
    .where('person_id', '=', personId)
    .execute();
  if (lines.some((l) => l.game_id !== gameId)) return 'has-lines';
  if (thisGameToo && lines.length > 0) return 'in-box-score';
  try {
    return await inSavepoint(scope, async () => {
      await tx
        .deleteFrom('roster_entries')
        .where('league_id', '=', scope.leagueId)
        .where('id', '=', entryId)
        .where('person_id', '=', personId)
        .execute();
      await tx
        .updateTable('people as p')
        // The database's clock, as for the bin's other stamps (step 2.224, part 2).
        .set({ deleted_at: sql<Date>`now()` })
        .where('p.league_id', '=', scope.leagueId)
        .where('p.id', '=', personId)
        .where('p.profile_id', 'is', null)
        .where('p.deleted_at', 'is', null)
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom('roster_entries as r')
                .select('r.id')
                .where('r.league_id', '=', scope.leagueId)
                .whereRef('r.person_id', '=', 'p.id'),
            ),
          ),
        )
        .execute();
      return 'removed' as const;
    });
  } catch {
    return 'failed';
  }
}
