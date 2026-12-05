'use server';
// "Delete this league" (step 2.133, O-10, T-625): the owner types the league's name and
// their password on the form; deleteLeagueTyped checks both, then runs leagues.delete at
// the version the page showed. Who asks and which league come from the session and the
// address (T-23); the form gives only what was typed. Someone without the settings page
// is refused before anything runs (loadLeaguePage), someone who may not delete by
// deleteLeagueTyped. Deleted, the owner lands on their own home, told so. A plain form,
// so it works with no script in the page.
import { leagueUrl } from '@srleagues/core';
import { refresh } from 'next/cache';
import { headers } from 'next/headers';
import { forbidden, redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { deleteLeagueTyped } from '../../server/delete-league.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { checkTypedPassword, unlessSignInShut } from '../../server/sign-in/flows.ts';
import { noticeHolderOf, savedNoticesHere } from '../../server/saved-notice.ts';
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
  const here = view.context.league.id;
  // Why nothing was deleted: the screen's one-time notice (step 2.155), drawn again in
  // place with scripts on (no reload), else the screen again, nothing in the address.
  const back = async (problem: DeleteProblem): Promise<void> => {
    const holder = noticeHolderOf(commandContextOf(view.context));
    if (holder !== undefined) {
      await savedNoticesHere().leave(holder, {
        screen: 'delete-league',
        thing: here,
        said: problem,
      });
    }
    if ((await headers()).has('next-action')) return refresh();
    return redirect(page);
  };
  const version = Number(fields['version'] ?? '');
  if (!Number.isSafeInteger(version) || version < 1) return back('changed');
  const deps = (await webPorts()).adminSettings.deps;
  // Step 2.212: while signing in is shut, the password cannot be checked; said plainly
  // on the sign-in screen, with the way back here.
  const answer = await unlessSignInShut(
    'signin',
    async () =>
      deleteLeagueTyped(
        view.context,
        { version, name: fields['name'] ?? '', password: fields['password'] ?? '' },
        deps,
        async (password) => checkTypedPassword(password, await nextVisit(), await flowDeps()),
        new Date(),
        page,
      ),
    page,
  );
  if (!('kind' in answer)) return redirect(answer.to);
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
