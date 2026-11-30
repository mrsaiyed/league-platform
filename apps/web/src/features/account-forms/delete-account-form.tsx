'use client';
// "Delete my account" on the account page (O-11, S-150, step 2.133 part 2). Asking first
// changes nothing: while the person owns a league it says so plainly, naming each one,
// "hand it over or delete it first"; otherwise it names the deleted leagues whose 30 days
// the erasure ends, then asks for the password again (none for an account made with
// Google, which keeps the password-again rule). The answers show at once with scripts on,
// and by the server's own answer with them off. Words come from the server (T-187).
import { useActionState } from 'react';
import type { DeleteAccountFormState } from './delete-account-state.ts';

export type DeleteAccountWords = {
  readonly start: string;
  readonly ownsLeagues: string;
  readonly endsRestore: string;
  readonly password: string;
  readonly passwordHelp: string;
  readonly confirm: string;
  readonly keep: string;
  readonly wrongPassword: string;
  /** `{count}` is a hole for the minutes. */
  readonly tooManyAttempts: string;
  readonly tooManyAttemptsOne: string;
  /** The erasure met a deadlock twice (T-720). */
  readonly changedAtOnce: string;
};

export function DeleteAccountForm({
  action,
  initial,
  words,
  hasPassword,
  keepHref,
}: {
  readonly action: (
    state: DeleteAccountFormState,
    form: FormData,
  ) => Promise<DeleteAccountFormState>;
  readonly initial: DeleteAccountFormState;
  readonly words: DeleteAccountWords;
  readonly hasPassword: boolean;
  readonly keepHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  const problem =
    state.problem === 'wrongPassword'
      ? words.wrongPassword
      : state.problem === 'tooManyAttempts'
        ? (state.waitMinutes === 1 ? words.tooManyAttemptsOne : words.tooManyAttempts)
            .split('{count}')
            .join(String(state.waitMinutes))
        : state.problem === 'changedAtOnce'
          ? words.changedAtOnce
          : null;
  return (
    <div data-delete-account="">
      {state.owned.length === 0 ? null : (
        <div className="ui-problem" role="alert" data-delete-account-refused="">
          <p>{words.ownsLeagues}</p>
          <ul>
            {state.owned.map((league) => (
              <li key={league.leagueId} data-owned-league={league.leagueId}>
                {league.name}
              </li>
            ))}
          </ul>
        </div>
      )}
      {state.stage === 'start' ? (
        <form action={formAction} className="ui-form" data-delete-account-ask="">
          <input type="hidden" name="step" value="ask" />
          <button className="ui-button" data-kind="danger" type="submit" disabled={pending}>
            {words.start}
          </button>
        </form>
      ) : (
        <form action={formAction} className="ui-form" data-delete-account-confirm="">
          {state.endsRestore.length === 0 ? null : (
            <div role="status" data-delete-account-ends-restore="">
              <p>{words.endsRestore}</p>
              <ul>
                {state.endsRestore.map((league) => (
                  <li key={league.leagueId} data-ends-restore={league.leagueId}>
                    {league.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {problem === null ? null : (
            <p
              className="ui-problem"
              role="alert"
              id="delete-account-problem"
              data-delete-account-problem={state.problem ?? ''}
            >
              {problem}
            </p>
          )}
          <input type="hidden" name="step" value="confirm" />
          {hasPassword ? (
            <label className="ui-field">
              <span>{words.password}</span>
              <small>{words.passwordHelp}</small>
              <input
                key={`password-${state.round}`}
                name="password"
                type="password"
                autoComplete="current-password"
                defaultValue=""
                required
                aria-invalid={problem === null ? undefined : true}
                aria-describedby={problem === null ? undefined : 'delete-account-problem'}
              />
            </label>
          ) : (
            <input type="hidden" name="password" value="" />
          )}
          <button className="ui-button" data-kind="danger" type="submit" disabled={pending}>
            {words.confirm}
          </button>
          <a className="ui-button" data-kind="quiet" href={keepHref}>
            {words.keep}
          </a>
        </form>
      )}
    </div>
  );
}
