'use server';
// Handing the league over and leaving it (step 2.133 part 3, O-7, R-17): the forms of the
// hand-over page and the leave page. Who asks and which league come from the session and
// the address (T-23); the form gives only what was typed and chosen. The owner offers (to
// an admin, staying an admin or not, the password again) and withdraws; the admin the
// offer names accepts (the password again) or declines; anyone but the owner leaves (the
// password again). Who may do each is the command's, checked in its transaction. Nothing
// done is said at the top of the page, from the screen's one-time notice; with scripts on
// the page is drawn again in place (no reload). Plain forms: they work with no script.
// Step 2.212: while signing in is shut, each says so on the sign-in screen, with the way
// back here (unlessSignInShut), as Delete this league does.
import { leagueUrl } from '@srleagues/core';
import { refresh } from 'next/cache';
import { headers } from 'next/headers';
import { forbidden, redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import {
  acceptOwnershipTyped,
  declineOwnershipAsked,
  leaveLeagueTyped,
  offerOwnershipTyped,
  withdrawOwnershipOfferAsked,
  type OwnershipAnswer,
} from '../../server/hand-over-league.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { noticeHolderOf, savedNoticesHere, type NoticeScreen } from '../../server/saved-notice.ts';
import { checkTypedPassword, unlessSignInShut } from '../../server/sign-in/flows.ts';
import type { TypedPasswordCheck } from '../../server/sign-in/flows.ts';
import { flowDeps, nextVisit } from '../../server/sign-in/next-visit.ts';
import { screenUrl } from '../../server/sign-in/problems.ts';
import { fieldsOf } from '../teams-area/run-teams-action.ts';
import { saidOfRefusal, type HandOverSaid, type LeaveSaid } from './problems.ts';

/** Leaves the notice for this screen, then draws it again (scripts on) or sends it there. */
async function sayOn(
  view: LeagueView,
  screen: NoticeScreen,
  page: string,
  said: string,
): Promise<void> {
  const holder = noticeHolderOf(commandContextOf(view.context));
  if (holder !== undefined) {
    await savedNoticesHere().leave(holder, { screen, thing: view.context.league.id, said });
  }
  return again(page);
}

/** Draws the page again (scripts on) or sends the browser to it. */
async function again(page: string): Promise<void> {
  if ((await headers()).has('next-action')) return refresh();
  return redirect(page);
}

/** The hand-over page of the league the form names, its view and its address. */
async function handOverPage(form: FormData) {
  const fields = fieldsOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const page = leagueUrl(view.context.league, 'admin-area', {
    area: 'settings',
    subpath: ['hand-over'],
  });
  const deps = (await webPorts()).adminAccess.ownership;
  return { fields, view, page, deps };
}

/** What a hand-over answer leads to: `done` when it was done, else said or refused. */
async function answered<T>(
  answer: OwnershipAnswer<T> | { readonly to: string },
  page: string,
  say: (said: HandOverSaid) => Promise<void>,
  done: () => Promise<void>,
  on?: 'offer',
): Promise<void> {
  if (!('kind' in answer)) return redirect(answer.to);
  switch (answer.kind) {
    case 'done':
      return done();
    case 'password-again':
      return redirect(answer.to);
    case 'sign-in-again':
      return redirect(screenUrl('signin', { problem: 'signInAgain', next: page }));
    case 'wrong-password':
      return say('wrongPassword');
    case 'too-many-attempts':
      return say('tooManyAttempts');
    case 'changed-at-once':
      return say('changedAtOnce');
    case 'refused': {
      const said = saidOfRefusal(answer.code, on);
      return said === undefined ? forbidden() : say(said);
    }
  }
}

/** The owner offers the league to another admin, the password typed again (O-7). */
export async function offerOwnershipAction(form: FormData): Promise<void> {
  const { fields, view, page, deps } = await handOverPage(form);
  const say = (said: HandOverSaid) => sayOn(view, 'hand-over', page, said);
  const typed = {
    toAccountId: fields['to'] ?? '',
    ownerStaysAdmin: fields['stay'] === 'yes',
    password: fields['password'] ?? '',
  };
  const answer = await unlessSignInShut(
    'signin',
    async () =>
      offerOwnershipTyped(
        view.context,
        typed,
        deps,
        async (password: string): Promise<TypedPasswordCheck> =>
          checkTypedPassword(password, await nextVisit(), await flowDeps()),
        new Date(),
        page,
      ),
    page,
  );
  // Offered: the page shows the open offer, whom it names and the way to withdraw it.
  return answered(answer, page, say, async () => again(page), 'offer');
}

/** The owner withdraws the open offer (no password: it only undoes). */
export async function withdrawOwnershipOfferAction(form: FormData): Promise<void> {
  const { view, page, deps } = await handOverPage(form);
  const say = (said: HandOverSaid) => sayOn(view, 'hand-over', page, said);
  const answer = await unlessSignInShut(
    'signin',
    async () => withdrawOwnershipOfferAsked(view.context, deps),
    page,
  );
  return answered(answer, page, say, async () => say('withdrawn'));
}

/** The admin the offer names takes the league, the password typed again (O-7). */
export async function acceptOwnershipAction(form: FormData): Promise<void> {
  const { fields, view, page, deps } = await handOverPage(form);
  const say = (said: HandOverSaid) => sayOn(view, 'hand-over', page, said);
  const password = fields['password'] ?? '';
  const answer = await unlessSignInShut(
    'signin',
    async () =>
      acceptOwnershipTyped(
        view.context,
        { password },
        deps,
        async (password: string): Promise<TypedPasswordCheck> =>
          checkTypedPassword(password, await nextVisit(), await flowDeps()),
        new Date(),
        page,
      ),
    page,
  );
  return answered(answer, page, say, async () => say('accepted'));
}

/** The admin the offer names says no: nothing else changes (no password). */
export async function declineOwnershipAction(form: FormData): Promise<void> {
  const { view, page, deps } = await handOverPage(form);
  const say = (said: HandOverSaid) => sayOn(view, 'hand-over', page, said);
  const answer = await unlessSignInShut(
    'signin',
    async () => declineOwnershipAsked(view.context, deps),
    page,
  );
  // Declined: said in place, with the way back to League settings (which no longer shows it).
  return answered(answer, page, say, async () => say('declined'));
}

/** I leave the league (R-17), the password typed again; the owner is refused (O-7). */
export async function leaveLeagueAction(form: FormData): Promise<void> {
  const fields = fieldsOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'site');
  const page = leagueUrl(view.context.league, 'leave');
  if (view.context.account === null) {
    return redirect(screenUrl('signin', { next: page }));
  }
  const deps = (await webPorts()).adminAccess.ownership;
  const say = (said: LeaveSaid) => sayOn(view, 'leave-league', page, said);
  const password = fields['password'] ?? '';
  const answer = await unlessSignInShut(
    'signin',
    async () =>
      leaveLeagueTyped(
        view.context,
        { password },
        deps,
        async (password: string): Promise<TypedPasswordCheck> =>
          checkTypedPassword(password, await nextVisit(), await flowDeps()),
        new Date(),
        page,
      ),
    page,
  );
  if (!('kind' in answer)) return redirect(answer.to);
  switch (answer.kind) {
    case 'done':
      return redirect(screenUrl('home', { notice: 'leftLeague' }));
    case 'password-again':
      return redirect(answer.to);
    case 'sign-in-again':
      return redirect(screenUrl('signin', { problem: 'signInAgain', next: page }));
    case 'wrong-password':
      return say('wrongPassword');
    case 'too-many-attempts':
      return say('tooManyAttempts');
    case 'changed-at-once':
      return say('changedAtOnce');
    case 'refused':
      // The owner is told on the page to hand the league over or delete it first.
      return answer.code === 'owner-cannot-leave' ? redirect(page) : forbidden();
  }
}
