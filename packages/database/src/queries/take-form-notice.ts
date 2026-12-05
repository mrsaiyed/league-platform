// Takes the one-time notice left for one person in the scope's league on one screen (step
// 2.251, T-986): it is removed as it is read, so a second read, by any copy, finds nothing.
// Given `place`, a notice for another place (its `place`, else its `thing`) is neither
// read nor removed. One past its time is never given.
import { sql } from 'kysely';
import type { JsonValue } from '../db/schema-types.ts';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function takeFormNotice(
  scope: LeagueScope,
  holder: string,
  screen: string,
  place: string | undefined,
): Promise<JsonValue | undefined> {
  let removal = transactionOf(scope)
    .deleteFrom('form_answers')
    .where('league_id', '=', scope.leagueId)
    .where('kind', '=', 'notice')
    .where('holder', '=', holder)
    .where('expires_at', '>=', sql<Date>`now()`)
    .where(sql<string>`body -> 'value' ->> 'screen'`, '=', screen);
  if (place !== undefined) {
    removal = removal.where(
      sql<string>`coalesce(body -> 'value' ->> 'place', body -> 'value' ->> 'thing')`,
      '=',
      place,
    );
  }
  const row = await removal.returning('body').executeTakeFirst();
  return row?.body ?? undefined;
}
