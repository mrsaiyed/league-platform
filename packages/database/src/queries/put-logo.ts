// Puts a logo in place of the one kept for the same team (or for the league) in the
// scope's league (step 2.274, T-836): the old row goes and a new one, with a new id, is
// added, so a logo's address always names one picture. Two saves at once for the same
// team are taken one after the other by a lock of the transaction (T-837), so the second
// replaces the first rather than meeting the one-per-team index.
import type { NewLogo } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { removeLogo } from './remove-logo.ts';

export async function putLogo(scope: LeagueScope, logo: NewLogo): Promise<string> {
  const trx = transactionOf(scope);
  const key = `league_logos:${scope.leagueId}:${logo.teamId ?? 'league'}`;
  await sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`.execute(trx);
  await removeLogo(scope, logo.teamId);
  const row = await trx
    .insertInto('logos')
    .values({
      league_id: scope.leagueId,
      team_id: logo.teamId,
      png: Buffer.from(logo.png),
      width: logo.width,
      height: logo.height,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}
