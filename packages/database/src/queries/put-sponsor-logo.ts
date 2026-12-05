// Puts a sponsor's logo in place of the one kept for it in the scope's league (step 2.323,
// 0065, T-971), as putLogo does a team's: the old row goes and a new one, with a new id, is
// added, so a logo's address always names one picture (T-836). Two saves at once for the
// same sponsor are taken one after the other by a lock of the transaction (T-837), so the
// second replaces the first rather than meeting the one-per-sponsor index.
import type { NewSponsorLogo } from '@srleagues/core';
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';
import { removeSponsorLogo } from './remove-sponsor-logo.ts';

export async function putSponsorLogo(scope: LeagueScope, logo: NewSponsorLogo): Promise<string> {
  const trx = transactionOf(scope);
  const key = `league_logos:${scope.leagueId}:sponsor:${logo.sponsorId}`;
  await sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`.execute(trx);
  await removeSponsorLogo(scope, logo.sponsorId);
  const row = await trx
    .insertInto('logos')
    .values({
      league_id: scope.leagueId,
      sponsor_id: logo.sponsorId,
      png: Buffer.from(logo.png),
      width: logo.width,
      height: logo.height,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return row.id;
}
