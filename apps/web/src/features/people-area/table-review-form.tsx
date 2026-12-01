'use client';
// One player added at a scorer's table, on Admin → People's review list (step 2.71; S-6,
// S-45, S-261): their name boxes, "Confirm" (saves the name and ends the review) and "Send
// to the bin". A refusal is the answer to the post itself (T-271, record 067): said beside
// the buttons, every box still holding what was typed. Works with scripts off: the button
// pressed rides in the post as `do`. Words come from the server.
import { useActionState, useId } from 'react';
import { untouched, type FormState } from '../list-forms/form-state.ts';
import { useOneSubmit } from '../list-forms/use-one-submit.ts';
import { pressed } from './table-review-buttons.ts';

export type TableReviewWords = {
  readonly firstName: string;
  readonly lastName: string;
  readonly confirm: string;
  readonly bin: string;
};

export function TableReviewForm({
  action,
  permalink,
  hidden,
  values,
  words,
}: {
  readonly action: (state: FormState, form: FormData) => Promise<FormState>;
  readonly permalink: string;
  readonly hidden: Readonly<Record<string, string>>;
  /** The name as it is stored now. */
  readonly values: { readonly firstName: string; readonly lastName: string };
  readonly words: TableReviewWords;
}) {
  const [state, dispatch, pending] = useActionState(action, untouched, permalink);
  const onSubmit = useOneSubmit(pending, state);
  const id = useId();
  const refused = state.kind === 'refused' ? state : undefined;
  const problemId = `${id}-problem`;
  const typed = (name: 'firstName' | 'lastName') => refused?.typed[name] ?? values[name];
  const wrong = refused?.wrong.includes('firstName') === true;
  const described = refused === undefined ? {} : { 'aria-describedby': problemId };
  return (
    <form
      action={dispatch}
      onSubmit={onSubmit}
      className="staff-form"
      noValidate
      key={refused === undefined ? 'drawn' : JSON.stringify(refused.typed)}
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="staff-fields">
        <label className="staff-field">
          <span>{words.firstName}</span>
          <input
            id={`${id}-firstName`}
            name="firstName"
            type="text"
            maxLength={100}
            autoComplete="off"
            defaultValue={typed('firstName')}
            {...(wrong ? { 'aria-invalid': true, ...described } : {})}
          />
        </label>
        <label className="staff-field">
          <span>{words.lastName}</span>
          <input
            id={`${id}-lastName`}
            name="lastName"
            type="text"
            maxLength={100}
            autoComplete="off"
            defaultValue={typed('lastName')}
          />
        </label>
      </div>
      {refused === undefined ? null : (
        <p id={problemId} className="ui-field-error" role="alert" data-refused={refused.code}>
          {refused.said}
        </p>
      )}
      <p className="staff-buttons">
        <button
          type="submit"
          name="do"
          value={pressed.confirm}
          className="ui-button"
          data-kind="main"
          {...described}
        >
          {words.confirm}
        </button>
        <button
          type="submit"
          name="do"
          value={pressed.bin}
          className="ui-button"
          data-kind="danger"
          {...described}
        >
          {words.bin}
        </button>
      </p>
    </form>
  );
}
