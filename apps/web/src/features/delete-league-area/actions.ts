'use server';
// "Delete this league" (step 2.133, O-10, T-625): the owner types the league's name and
// their password on the form; deleteLeagueTyped checks both, then runs leagues.delete at
// the version the page showed. Who asks and which league come from the session and the
// address (T-23); the form gives only what was typed. Someone without the settings page
// is refused before anything runs (loadLeaguePage), someone who may not delete by
// deleteLeagueTyped. Deleted, the owner lands on their own home, told so. A plain form,
// so it works with no script in the page.
import { leagueUrl } from '@srleagues/core';
import { forbidden, redirect } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { deleteLeagueTyped } from '../../server/delete-league.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { checkTypedPassword } from '../../server/sign-in/flows.ts';
import { flowDeps, nextVisit } from '../../server/sign-in/next-visit.ts';
import { screenUrl } from '../../server/sign-in/problems.ts';
import { fieldsOf } from '../teams-area/run-teams-action.ts';
import type { DeleteProblem } from './problems.ts';

export async function deleteLeagueAction(form: FormData): Promise<void> {
  const fields = fieldsOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const page = leagueUrl(view.context.league, 'admin-area', {
    area: 'settings',
    subpath: ['delete'],
  });
  const back = (problem: DeleteProblem) => redirect(`${page}?problem=${problem}`);
  const version = Number(fields['version'] ?? '');
  if (!Number.isSafeInteger(version) || version < 1) return back('changed');
  const answer = await deleteLeagueTyped(
    view.context,
    { version, name: fields['name'] ?? '', password: fields['password'] ?? '' },
    (await webPorts()).adminSettings.deps,
    async (password) => checkTypedPassword(password, await nextVisit(), await flowDeps()),
    new Date(),
    page,
  );
  switch (answer.kind) {
    case 'deleted':
      return redirect(screenUrl('home', { notice: 'leagueDeleted' }));
    case 'password-again':
      return redirect(answer.to);
    case 'sign-in-again':
      return redirect(screenUrl('signin', { problem: 'signInAgain', next: page }));
    case 'name-differs':
      return back('nameDiffers');
    case 'wrong-password':
      return back('wrongPassword');
    case 'too-many-attempts':
      return back('tooManyAttempts');
    case 'refused':
      return answer.code === 'changed-since-read' ? back('changed') : forbidden();
  }
}
