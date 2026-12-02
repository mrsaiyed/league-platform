// The league's own site texts (step 2.285, T-922): its description, About, Rules and
// contact link, whether the contact email is shown (0053, S-283), and that email. Undefined if
// the league is in the bin or out of sight.
import type { LeagueTexts } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export type LeagueTextsRow = LeagueTexts & { readonly contactEmail: string | null };

export async function findLeagueTexts(scope: LeagueScope): Promise<LeagueTextsRow | undefined> {
  const row = await transactionOf(scope)
    .selectFrom('leagues')
    .select([
      'site_description',
      'site_about',
      'site_rules',
      'site_contact_link',
      'site_show_contact_email',
      'contact_email',
    ])
    .where('id', '=', scope.leagueId)
    .where('deleted_at', 'is', null)
    .executeTakeFirst();
  return row === undefined
    ? undefined
    : {
        description: row.site_description,
        about: row.site_about,
        rules: row.site_rules,
        contactLink: row.site_contact_link,
        showContactEmail: row.site_show_contact_email,
        contactEmail: row.contact_email,
      };
}
