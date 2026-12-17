'use client';
// The forms of "Where schools are" (step 2.354, S-416). Each posts to its server action as
// a plain form, so it works with no script; the answer is drawn in place: what was saved,
// or why not with what was typed kept, and a town of several asked as a short list.
import { useActionState } from 'react';
import type { PasteState, PlaceRowState } from './place-state.ts';

/** The page's two server actions, passed in by the server page (never imported here). */
type SaveAction = (previous: PlaceRowState, form: FormData) => Promise<PlaceRowState>;
type PasteAction = (previous: PasteState, form: FormData) => Promise<PasteState>;

export type PlaceFormWords = {
  readonly save: string;
  readonly pick: string;
  readonly usePick: string;
  /** The server action that saves one place. */
  readonly saveAction: SaveAction;
};

type Hidden = {
  readonly league: string;
  /** The season the page lists, so a second tap of a save can be read back (fix of 2.354). */
  readonly seasonId: string;
  readonly kind: 'club' | 'team';
  readonly id: string;
  readonly version: string;
  readonly homeVenueId: string;
};

function HiddenFields({ hidden }: { readonly hidden: Hidden }) {
  return (
    <>
      <input type="hidden" name="league" value={hidden.league} />
      <input type="hidden" name="seasonId" value={hidden.seasonId} />
      <input type="hidden" name="kind" value={hidden.kind} />
      <input type="hidden" name="id" value={hidden.id} />
      <input type="hidden" name="version" value={hidden.version} />
      <input type="hidden" name="homeVenueId" value={hidden.homeVenueId} />
    </>
  );
}

/** A town of several, asked: one choice each, and a button that saves the one picked. */
function PickTown({
  hidden,
  choices,
  words,
}: {
  readonly hidden: Hidden;
  readonly choices: readonly string[];
  readonly words: PlaceFormWords;
}) {
  const [state, action] = useActionState(words.saveAction, { kind: 'untouched' });
  if (state.kind === 'saved') return <p data-place-said="saved">{state.said}</p>;
  return (
    <form action={action} data-place-pick={hidden.id}>
      <HiddenFields hidden={hidden} />
      <fieldset>
        <legend>{words.pick}</legend>
        {choices.map((choice, i) => (
          <label key={choice}>
            <input type="radio" name="picked" value={choice} required defaultChecked={i === 0} />{' '}
            {choice}
          </label>
        ))}
      </fieldset>
      {state.kind === 'refused' ? (
        <p role="alert" data-place-said="refused">
          {state.said}
        </p>
      ) : null}
      <button type="submit" className="ui-button">
        {words.usePick}
      </button>
    </form>
  );
}

/** One school's place, or one team's in no school. */
export function PlaceRowForm({
  hidden,
  label,
  shortLabel,
  current,
  words,
}: {
  readonly hidden: Hidden;
  /** The box's label, naming the school or team. */
  readonly label: string;
  /** The words seen beside the box; `label` stays its accessible name. */
  readonly shortLabel: string;
  /** What is kept now, typed as it was. */
  readonly current: string;
  readonly words: PlaceFormWords;
}) {
  const [state, action] = useActionState<PlaceRowState, FormData>(words.saveAction, {
    kind: 'untouched',
  });
  const fieldId = `place-${hidden.id}`;
  return (
    <div data-place-row={hidden.id}>
      <form action={action} className="places-form">
        <HiddenFields hidden={hidden} />
        <label htmlFor={fieldId}>{shortLabel}</label>
        <input
          id={fieldId}
          aria-label={label}
          placeholder={shortLabel}
          name="place"
          maxLength={80}
          autoComplete="off"
          defaultValue={state.kind === 'refused' ? state.typed : current}
          key={state.kind === 'refused' ? `typed:${state.typed}` : `kept:${current}`}
          aria-invalid={state.kind === 'refused' ? true : undefined}
        />
        <button type="submit" className="ui-button">
          {words.save}
        </button>
      </form>
      {state.kind === 'saved' ? <p data-place-said="saved">{state.said}</p> : null}
      {state.kind === 'refused' ? (
        <p role="alert" data-place-said="refused">
          {state.said}
        </p>
      ) : null}
      {state.kind === 'refused' && state.choices.length > 0 ? (
        <PickTown hidden={hidden} choices={state.choices} words={words} />
      ) : null}
    </div>
  );
}

export type PasteWords = PlaceFormWords & {
  readonly label: string;
  readonly hint: string;
  readonly submit: string;
  readonly unsaved: string;
  readonly pasteAction: PasteAction;
};

/** A pasted list: a line each, a name then its ZIP code or town. */
export function PasteForm({
  league,
  seasonId,
  words,
}: {
  readonly league: string;
  readonly seasonId: string;
  readonly words: PasteWords;
}) {
  const [state, action] = useActionState<PasteState, FormData>(words.pasteAction, {
    kind: 'untouched',
  });
  return (
    <div data-place-paste="">
      <form action={action}>
        <input type="hidden" name="league" value={league} />
        <input type="hidden" name="seasonId" value={seasonId} />
        <label htmlFor="place-list">{words.label}</label>
        <p id="place-list-hint">{words.hint}</p>
        <textarea
          id="place-list"
          name="list"
          rows={8}
          maxLength={40000}
          aria-describedby="place-list-hint"
          defaultValue={state.kind === 'read' ? state.typed : ''}
          key={state.kind === 'read' ? `read:${state.typed}:${state.said}` : 'new'}
        />
        <button type="submit" className="ui-button" data-kind="main">
          {words.submit}
        </button>
      </form>
      {state.kind === 'read' ? (
        <div role="status">
          <p data-place-said="pasted">{state.said}</p>
          {state.unsaved.length === 0 ? null : (
            <>
              <h3>{words.unsaved}</h3>
              <ul data-place-unsaved="">
                {state.unsaved.map((line, i) => (
                  <li key={`${i}:${line.line}`} data-unsaved-line={line.line}>
                    <q>{line.line}</q> {line.said}
                    {line.ask === undefined ? null : (
                      <PickTown
                        hidden={{ league, seasonId, ...line.ask }}
                        choices={line.ask.choices}
                        words={words}
                      />
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
