// Writes the engine's state of a game of the scope's league as of event `seq` (T3 §8
// `game_states`, one per game): the first time, or over the last one, in the same
// transaction as the events that made it (T6 §1). `sideAsTeam` marks the side kept as a
// team (0043, T-770): set once, never changed or cleared by a later save.
import type { JsonObject } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function saveGameState(
  scope: LeagueScope,
  gameId: string,
  seq: number,
  state: unknown,
  sideAsTeam?: 'home' | 'away',
): Promise<void> {
  const document = state as JsonObject;
  const side = sideAsTeam === undefined ? {} : { side_as_team: sideAsTeam };
  await transactionOf(scope)
    .insertInto('game_states')
    .values({ league_id: scope.leagueId, game_id: gameId, seq, state: document, ...side })
    .onConflict((conflict) =>
      conflict.columns(['league_id', 'game_id']).doUpdateSet((eb) => ({
        seq,
        state: document,
        // A mark already set stays (the trigger refuses changing it); an empty one takes
        // this save's.
        ...(sideAsTeam === undefined
          ? {}
          : {
              side_as_team: eb.fn.coalesce(
                eb.ref('game_states.side_as_team'),
                eb.ref('excluded.side_as_team'),
              ),
            }),
      })),
    )
    .execute();
}
