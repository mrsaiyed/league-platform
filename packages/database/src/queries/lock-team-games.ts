// Holds every game of a team of the scope's league until the transaction ends, in id
// order, with the lock a tracker batch takes on its game (lock-live-game.ts, T-111), and
// answers whether one of them may still be scored (step 2.71, fix 1; step 2.278). The
// admin's "Send to the bin" takes it before it reads a walk-up's box score lines: a batch
// that writes the player's first line either committed before (the line is read) or
// waits until the bin is done (and finds the player gone). `going` while any game of the
// team is live or still has its scoring session (one that was not taken from it, even
// one whose hold ran out: S-261, the lead's decision), so a phone may still send their
// taps; a game put back to "not started", or one not played yet, is not; a session on a
// final, forfeit or cancelled game is not counted (fix 1). Game rows only,
// after any account or league row a command holds
// (T-719's order: account rows first, then the league row). `not-found` when the game is
// not one of the team's in the scope's league.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

const CLOSED: readonly string[] = ['final', 'forfeit', 'cancelled'];

export async function lockTeamGames(
  scope: LeagueScope,
  teamId: string,
  gameId: string,
): Promise<'not-found' | 'going' | 'quiet'> {
  const tx = transactionOf(scope);
  const rows = await tx
    .selectFrom('games')
    .select(['id', 'status'])
    .where('league_id', '=', scope.leagueId)
    .where((eb) => eb.or([eb('home_team_id', '=', teamId), eb('away_team_id', '=', teamId)]))
    .orderBy('id')
    .forNoKeyUpdate()
    .execute();
  if (!rows.some((row) => row.id === gameId)) return 'not-found';
  if (rows.some((row) => row.status === 'live')) return 'going';
  // A session counts only on a game that can still be scored: ending a game does not
  // end its session, and a final, forfeit or cancelled game refuses every batch
  // (`game-not-live`) and every opening or takeover (`game-closed`), so a session left
  // there for ever would block the bin with nothing the admin could do (step 2.278, fix 1).
  const open = rows.filter((row) => !CLOSED.includes(row.status)).map((row) => row.id);
  if (open.length === 0) return 'quiet';
  const held = await tx
    .selectFrom('scoring_sessions')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('game_id', 'in', open)
    .where('lost_at', 'is', null)
    .limit(1)
    .executeTakeFirst();
  return held === undefined ? 'quiet' : 'going';
}
