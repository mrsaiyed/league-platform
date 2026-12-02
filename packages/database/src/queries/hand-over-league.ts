// The accept (O-7, 0042): the owner moves from `fromAccountId` to the account the open
// offer names, the same update clearing the offer. 0042's trigger refuses any other move
// of the owner, and one to an account that is not a league-wide admin (T-707). False if
// the owner or the offer is no longer what the command read. The same update unticks
// "Show our contact email on the site" (S-290): the contact email is the former owner's
// until the new owner changes it, so it is not left public; the new owner ticks it again.
import { sql } from 'kysely';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function handOverLeague(
  scope: LeagueScope,
  fromAccountId: string,
  toAccountId: string,
): Promise<boolean> {
  const { rows } = await sql<{ id: string }>`
    update public.leagues
    set owner_account_id = ${toAccountId},
        ownership_offered_to_account_id = null,
        ownership_offered_at = null,
        ownership_offer_owner_stays_admin = null,
        site_show_contact_email = false
    where id = ${scope.leagueId}
      and owner_account_id = ${fromAccountId}
      and ownership_offered_to_account_id = ${toAccountId}
    returning id`.execute(transactionOf(scope));
  return rows.length === 1;
}
