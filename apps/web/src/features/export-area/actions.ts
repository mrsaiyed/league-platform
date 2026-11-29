'use server';
// "Prepare export" (step 2.132, O-9): asks for an export as the session's account in the
// league of the form's page, once the password was typed again within the hour (T-70,
// server/exports.ts), else sends the person to the password-again screen, which comes back
// to the Export page. Someone with no settings page is refused before anything runs
// (loadLeaguePage); the command checks `league.export` again. The page's own token is the
// request's key (T-555), so one press sent twice makes one export. A plain form, so it
// works with no script in the page.
import { leagueUrl } from '@srleagues/core';
import { forbidden, redirect } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { prepareExport } from '../../server/exports.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { fieldsOf } from '../teams-area/run-teams-action.ts';

export async function prepareExportAction(form: FormData): Promise<void> {
  const fields = fieldsOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const page = leagueUrl(view.context.league, 'admin-area', {
    area: 'settings',
    subpath: ['export'],
  });
  const token = (fields[requestTokenField] ?? '').trim();
  if (!/^[0-9a-f-]{16,64}$/i.test(token)) return redirect(page);
  const asked = await prepareExport(
    view.context,
    `${view.context.account?.accountId ?? ''}:${token}`,
    (await webPorts()).exports,
    new Date(),
    page,
  );
  if (asked.kind === 'password-again') return redirect(asked.to);
  // The made-up stand-in holds no exports: back to the page, which says so.
  if (asked.kind === 'refused' && asked.code === 'needs-database') return redirect(page);
  if (asked.kind === 'refused') return forbidden();
  return redirect(page);
}
