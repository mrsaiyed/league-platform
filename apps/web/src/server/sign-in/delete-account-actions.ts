'use server';
// "Delete my account" on the account page (O-11, step 2.133 part 2): one action for both
// halves, told apart by the form's `step` (delete-own-account.ts). Deleted, this device is
// signed out and the person lands on the front page, told so (`?notice=accountDeleted`).
import { platformUrl } from '@srleagues/core';
import { consoleSink, createLogger } from '@srleagues/observability';
import { redirect } from 'next/navigation';
import type { DeleteAccountFormState } from '../../features/account-forms/delete-account-state.ts';
import { getConfig } from '../config.ts';
import { webPorts } from '../container.ts';
import { deleteOwnAccount } from './delete-own-account.ts';
import { type FlowDeps, unlessSignInShut } from './flows.ts';
import { flowDeps, nextVisit } from './next-visit.ts';
import { screenUrl } from './problems.ts';

const minutesOf = (seconds: number) => Math.max(1, Math.ceil(seconds / 60));
const named = (leagues: readonly { readonly leagueId: string; readonly name: string }[]) =>
  leagues.map(({ leagueId, name }) => ({ leagueId, name }));

export async function deleteAccountAction(
  state: DeleteAccountFormState,
  form: FormData,
): Promise<DeleteAccountFormState> {
  const done = await unlessSignInShut(
    'signin',
    async () => deleteAccount(state, form, await flowDeps()),
    platformUrl('account'),
  );
  return 'to' in done ? redirect(done.to) : done;
}

async function deleteAccount(
  state: DeleteAccountFormState,
  form: FormData,
  flow: FlowDeps,
): Promise<DeleteAccountFormState> {
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };
  const ports = await webPorts();
  const back = platformUrl('account');
  const answer = await deleteOwnAccount(
    field('step') === 'confirm' ? 'confirm' : 'ask',
    field('password'),
    await nextVisit(),
    {
      ...flow,
      ownAccount: ports.ownAccount,
      onceMoreOnDeadlock: ports.onceMoreOnDeadlock,
      identify: ports.identify,
      newRequestId: ports.newRequestId,
      warn: (message) =>
        createLogger({
          sink: consoleSink,
          level: getConfig().LOG_LEVEL,
          base: { app: 'web' },
        }).warn(message, {}),
    },
    back,
  );
  const round = state.round + 1;
  switch (answer.kind) {
    case 'sign-in-again':
      return redirect(screenUrl('signin', { problem: 'signInAgain', next: back }));
    case 'password-again':
      return redirect(answer.to);
    case 'deleted':
      return redirect(screenUrl('home', { notice: 'accountDeleted' }));
    case 'owns-a-league':
      return { ...state, stage: 'start', owned: named(answer.leagues), problem: null, round };
    case 'ready':
      return {
        ...state,
        stage: 'confirm',
        owned: [],
        endsRestore: named(answer.endsRestore),
        problem: null,
        round,
      };
    case 'wrong-password':
      return { ...state, problem: 'wrongPassword', waitMinutes: 0, round };
    case 'changed-at-once':
      return { ...state, problem: 'changedAtOnce', waitMinutes: 0, round };
    case 'too-many-attempts':
      return {
        ...state,
        problem: 'tooManyAttempts',
        waitMinutes: minutesOf(answer.retryAfterSeconds),
        round,
      };
  }
}
