// The scope's league's settings for its export (step 2.132): every value set at the
// league, a program or a season, the value as its JSON text. After them, the league's own
// site texts (step 2.285, O-9: a league's written About and Rules leave with it), each a
// row of level `league` keyed `site.*`: the four texts when written, and whether the
// contact email is shown.
import type { ExportRowOf } from '@srleagues/core';
import { transactionOf, type LeagueScope } from '../db/transaction-scope.ts';

export async function listExportSettings(scope: LeagueScope): Promise<ExportRowOf<'settings'>[]> {
  // Bounded: an export is the whole league by design (the admin's own copy), built in the worker, never while a person waits.
  const rows = await transactionOf(scope)
    .selectFrom('setting_values as v')
    .leftJoin('programs as p', (j) =>
      j.onRef('p.id', '=', 'v.program_id').on('p.league_id', '=', scope.leagueId),
    )
    .leftJoin('seasons as s', (j) =>
      j.onRef('s.id', '=', 'v.season_id').on('s.league_id', '=', scope.leagueId),
    )
    .select(['v.level', 'p.name as program', 's.name as season', 'v.key', 'v.value'])
    .where('v.league_id', '=', scope.leagueId)
    // S-144: the values of a program or a season in the bin are left out, as they are.
    .where((eb) => eb.or([eb('v.program_id', 'is', null), eb('p.deleted_at', 'is', null)]))
    .where((eb) => eb.or([eb('v.season_id', 'is', null), eb('s.deleted_at', 'is', null)]))
    .orderBy('v.level')
    .orderBy('v.key')
    .orderBy('v.id')
    .execute();
  const site = await transactionOf(scope)
    .selectFrom('leagues')
    .select([
      'site_description',
      'site_about',
      'site_rules',
      'site_contact_link',
      'site_show_contact_email',
    ])
    .where('id', '=', scope.leagueId)
    .executeTakeFirst();
  const siteValues: readonly (readonly [string, string | boolean | null | undefined])[] = [
    ['site.description', site?.site_description],
    ['site.about', site?.site_about],
    ['site.rules', site?.site_rules],
    ['site.contact_link', site?.site_contact_link],
    ['site.show_contact_email', site?.site_show_contact_email],
  ];
  const siteRows = siteValues.flatMap(([key, value]) =>
    value === null || value === undefined
      ? []
      : [{ level: 'league', program: null, season: null, key, value: JSON.stringify(value) }],
  );
  return [
    ...rows.map(({ value, ...rest }) => ({ ...rest, value: JSON.stringify(value) })),
    ...siteRows,
  ];
}
