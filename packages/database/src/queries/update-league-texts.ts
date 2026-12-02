// Keeps the league's own site texts (step 2.285, T-922; 0054), only if the league is still
// at `version` (T-46; the database adds one to the version itself, 0002).
import type { LeagueTexts } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

/** The league's new version, or undefined if it moved on, is in the bin, or is out of sight. */
export async function updateLeagueTexts(
  scope: LeagueScope,
  texts: LeagueTexts,
  version: number,
): Promise<number | undefined> {
  const row = await transactionOf(scope)
    .updateTable('leagues')
    .set({
      site_description: texts.description,
      site_about: texts.about,
      site_rules: texts.rules,
      site_contact_link: texts.contactLink,
      site_show_contact_email: texts.showContactEmail,
    })
    .where('id', '=', scope.leagueId)
    .where('version', '=', version)
    .where('deleted_at', 'is', null)
    .returning('version')
    .executeTakeFirst();
  return row?.version;
}
