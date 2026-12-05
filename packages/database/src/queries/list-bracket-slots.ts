// A season's bracket as laid out (step 2.304, T-943), in the scope's league, in round and
// place order: each "winner of" side names its slot by round and place, as core reads it.
import type { PlacedSide, PlacedSlot } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

type SideRow = {
  readonly kind: string;
  readonly teamId: string | null;
  readonly seed: number | null;
  readonly slotId: string | null;
};

export async function listBracketSlots(
  scope: LeagueScope,
  seasonId: string,
): Promise<readonly PlacedSlot[]> {
  // Bounded: one season's slots (at most 63, the command's limit).
  const rows = await transactionOf(scope)
    .selectFrom('bracket_slots')
    .select([
      'id',
      'round',
      'position',
      'home_kind',
      'home_team_id',
      'home_seed',
      'home_slot_id',
      'away_kind',
      'away_team_id',
      'away_seed',
      'away_slot_id',
      'game_id',
    ])
    .where('league_id', '=', scope.leagueId)
    .where('season_id', '=', seasonId)
    .orderBy('round')
    .orderBy('position')
    .execute();
  const placeOf = new Map(rows.map((r) => [r.id, { round: r.round, position: r.position }]));
  const side = (row: SideRow): PlacedSide => {
    if (row.kind === 'team' && row.teamId !== null) return { kind: 'team', teamId: row.teamId };
    if (row.kind === 'seed' && row.seed !== null) return { kind: 'seed', seed: row.seed };
    const from = row.slotId === null ? undefined : placeOf.get(row.slotId);
    if (row.kind === 'winner' && from !== undefined) return { kind: 'winner', ...from };
    // A team side whose team was removed, as an open one.
    return { kind: 'open' };
  };
  return rows.map((r) => ({
    round: r.round,
    position: r.position,
    home: side({
      kind: r.home_kind,
      teamId: r.home_team_id,
      seed: r.home_seed,
      slotId: r.home_slot_id,
    }),
    away: side({
      kind: r.away_kind,
      teamId: r.away_team_id,
      seed: r.away_seed,
      slotId: r.away_slot_id,
    }),
    gameId: r.game_id,
  }));
}
