// Replaces a season's whole bracket in the scope's league (step 2.304): its slots are
// removed and the new ones written round by round, so each "winner of" side points at a
// slot of an earlier round already written. The command checked the layout (T-943).
import type { PlacedSide, PlacedSlot } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function replaceBracketSlots(
  scope: LeagueScope,
  seasonId: string,
  slots: readonly PlacedSlot[],
): Promise<void> {
  const trx = transactionOf(scope);
  await trx
    .deleteFrom('bracket_slots')
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .execute();
  const idOf = new Map<string, string>();
  const place = (round: number, position: number) => `${round}-${position}`;
  const columns = (side: PlacedSide) => ({
    kind: side.kind,
    team: side.kind === 'team' ? side.teamId : null,
    seed: side.kind === 'seed' ? side.seed : null,
    slot: side.kind === 'winner' ? (idOf.get(place(side.round, side.position)) ?? null) : null,
  });
  const rounds = [...new Set(slots.map((s) => s.round))].sort((x, y) => x - y);
  for (const round of rounds) {
    const values = slots
      .filter((s) => s.round === round)
      .map((s) => {
        const home = columns(s.home);
        const away = columns(s.away);
        return {
          league_id: scope.leagueId,
          season_id: seasonId,
          round: s.round,
          position: s.position,
          home_kind: home.kind,
          home_team_id: home.team,
          home_seed: home.seed,
          home_slot_id: home.slot,
          away_kind: away.kind,
          away_team_id: away.team,
          away_seed: away.seed,
          away_slot_id: away.slot,
          game_id: s.gameId,
        };
      });
    const made = await trx
      .insertInto('bracket_slots')
      .values(values)
      .returning(['id', 'round', 'position'])
      .execute();
    for (const row of made) idOf.set(place(row.round, row.position), row.id);
  }
}
