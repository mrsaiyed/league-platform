'use client';
// "Erase this person" on a person's page (step 2.114, T-527): owner and admins only. The
// first tap opens the second step, which says it cannot be undone, asks why (the fixed
// list, S-140) and takes a tick the server requires before the destructive button. The
// password is asked again by the server first when it was typed over an hour ago (T-70).
// A refusal is said beside the button (T-271). Words come from the server.
import { useActionState, useId } from 'react';
import { untouched, type FormState } from '../list-forms/form-state.ts';
import { useOneSubmit } from '../list-forms/use-one-submit.ts';

export type EraseWords = {
  readonly open: string;
  readonly cannotUndo: string;
  readonly reasonLabel: string;
  readonly reasonChoose: string;
  readonly reasons: readonly { readonly value: string; readonly label: string }[];
  readonly confirm: string;
  readonly submit: string;
};

export function EraseForm({
  action,
  permalink,
  hidden,
  words,
}: {
  readonly action: (state: FormState, form: FormData) => Promise<FormState>;
  readonly permalink: string;
  readonly hidden: Readonly<Record<string, string>>;
  readonly words: EraseWords;
}) {
  const [state, dispatch, pending] = useActionState(action, untouched, permalink);
  const onSubmit = useOneSubmit(pending, state);
  const problemId = `${useId()}-problem`;
  const reasonId = `${useId()}-reason`;
  const refused = state.kind === 'refused' ? state : undefined;
  return (
    <details data-erase-step="true" open={refused !== undefined}>
      <summary className="ui-button" data-kind="danger" data-erase-open="true">
        {words.open}
      </summary>
      <form action={dispatch} onSubmit={onSubmit} className="staff-form" data-erase-form="true">
        {Object.entries(hidden).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <p data-cannot-undo="true">{words.cannotUndo}</p>
        <p>
          <label htmlFor={reasonId}>{words.reasonLabel}</label>
          <select id={reasonId} name="reason" required defaultValue="">
            <option value="" disabled>
              {words.reasonChoose}
            </option>
            {words.reasons.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </select>
        </p>
        <p>
          <label className="staff-check">
            <input type="checkbox" name="confirm" required /> {words.confirm}
          </label>
        </p>
        {refused === undefined ? null : (
          <p id={problemId} className="ui-field-error" role="alert">
            {refused.said}
          </p>
        )}
        <p className="staff-buttons">
          <button
            type="submit"
            className="ui-button"
            data-kind="danger"
            {...(refused === undefined ? {} : { 'aria-describedby': problemId })}
          >
            {words.submit}
          </button>
        </p>
      </form>
    </details>
  );
}
