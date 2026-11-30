// T-780 (step 2.230): holds the courts the published schedule names (a venue and a
// court's name, as a game names its court) `FOR SHARE` until the transaction ends, before
// a publication reads whether they are in the bin; see `lock-rows-shared.ts`. Only courts
// outside the bin of the scope's league are held, in id order.
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type NamedCourt = { readonly venueId: string; readonly court: string };

/** The ids of the courts now held. */
export async function lockCourtsShared(
  scope: LeagueScope,
  places: readonly NamedCourt[],
): Promise<readonly string[]> {
  if (places.length === 0) return [];
  const rows = await transactionOf(scope)
    .selectFrom('courts')
    .select('id')
    .where('league_id', '=', scope.leagueId)
    .where('deleted_at', 'is', null)
    .where((eb) =>
      eb.or(places.map((p) => eb.and([eb('venue_id', '=', p.venueId), eb('name', '=', p.court)]))),
    )
    .orderBy('id')
    .forShare()
    .execute();
  return rows.map((row) => row.id);
}
