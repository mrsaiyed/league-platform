'use client';
// One form of the divisions and venues screens (step 2.49): its hidden values, its fields
// (each label above its box, help quiet beneath), at most one "Yes, …" tick that a removal
// needs before it runs, and its one button. It goes quiet once sent. A refusal is said in
// the response to the post itself (T-271, record 067): every box is drawn again with what
// was typed, the wrong one is marked and the sentence stands beside it (or beside the
// button when no box is wrong). With scripts off React's form state does the same in the
// page that answers the post, at the form's own place (`permalink`). Every word comes from
// the server, from the message files (T-187).
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  chosenOf,
  noColorChosen,
  thisColorValue,
  untouched,
  type FormState,
  type SavedNowWords,
  type TypedFields,
} from './form-state.ts';
import { colorFromPicture, UNREADABLE } from './color-from-picture.ts';
import { logoFromPicture, type LogoDrawn } from './logo-from-picture.ts';
import { useOneSubmit } from './use-one-submit.ts';

export type ListField =
  | {
      /** `paragraphs`: a box of several lines (step 2.285: a league's About and Rules). */
      readonly kind: 'text' | 'url' | 'email' | 'date' | 'paragraphs';
      readonly name: string;
      readonly label: string;
      readonly value: string;
      readonly required?: boolean;
      readonly maxLength?: number;
      readonly minLength?: number;
      /** What the browser checks before sending (a short name's letters); the server decides. */
      readonly pattern?: string;
      readonly help?: string;
    }
  | {
      /** One box to tick (step 2.155: a league's listing, the tick toward adults). */
      readonly kind: 'tick';
      readonly name: string;
      readonly label: string;
      /** Ticked as drawn from what is saved. */
      readonly checked: boolean;
      /** How the page and its tests find the tick's line: `data-says`. */
      readonly says?: string;
    }
  | {
      /** One of a few choices, each a round button under one heading (who plays). */
      readonly kind: 'choice';
      readonly name: string;
      readonly label: string;
      readonly value: string;
      readonly options: readonly {
        readonly value: string;
        readonly label: string;
        /** A quiet line under the choice's words (cards only). */
        readonly help?: string;
        /** Other fields of the form drawn inside this choice's card, shown when it is chosen. */
        readonly inside?: readonly string[];
      }[];
      /** Each choice a card (step 2.363, picture team-place-390.png), with no script. */
      readonly cards?: boolean;
    }
  | {
      /**
       * A small logo to keep (step 2.274, S-241): the picture chosen is redrawn in the
       * browser at most 256 pixels a side and sent as a PNG (logo-from-picture.ts); with
       * scripts off the file is sent as it is, and the server keeps only a PNG that fits.
       */
      readonly kind: 'logo';
      readonly name: string;
      readonly label: string;
      readonly hint: string;
      /** The logo kept now, drawn above the box; null where none is kept. */
      readonly current: { readonly src: string; readonly alt: string } | null;
      /** Said once the chosen picture is redrawn and ready to save. */
      readonly ready: string;
      /** Said of a file the browser cannot draw as a picture at all. */
      readonly unreadable: string;
      /** Said of a picture too large a file even drawn at its smallest (review M1). */
      readonly tooBig: string;
      /**
       * Whether a picture must be chosen to send the form (the default); false where the box
       * sits in a form that saves other things too, a sponsor's (step 2.323).
       */
      readonly required?: boolean;
    }
  | {
      /** Words between the boxes, drawn by the server (what a change puts back). */
      readonly kind: 'note';
      readonly name: string;
      readonly content: ReactNode;
    }
  | {
      /** A whole number (step 2.56: an adjustment's wins or points), typed with the keypad. */
      readonly kind: 'number';
      readonly name: string;
      readonly label: string;
      readonly value: string;
      readonly help?: string;
      /**
       * A number with limits (a league setting, step 2.155 part 4): drawn as the browser's
       * own number box, with them. Left out, a text box (a deduction needs a minus sign).
       */
      readonly limits?: { readonly min: number; readonly max: number; readonly whole: boolean };
    }
  | {
      /** One of a short list (step 2.56: the team an adjustment is for). */
      readonly kind: 'select';
      readonly name: string;
      readonly label: string;
      readonly value: string;
      readonly options: readonly { readonly value: string; readonly label: string }[];
      readonly help?: string;
      /** False where one of the options is "none" (a team with no division); true when left out. */
      readonly required?: boolean;
    }
  | {
      /**
       * A color as a choice of two (step 2.170): "No team color" (the league's own colors)
       * or "This color" with its box; picking a color in the box chooses "This color".
       */
      readonly kind: 'color';
      readonly name: string;
      readonly label: string;
      /** #rrggbb, or null for the league's own colors. */
      readonly value: string | null;
      /** The choice's name: it sends `yes` for no color, `no` for this color. */
      readonly ownName: string;
      /** "No team color". */
      readonly noneLabel: string;
      /** "This color". */
      readonly thisLabel: string;
      /**
       * A team's color offered from its logo (step 2.272): a picture box, drawn once the
       * page's scripts run, whose pixels are read in the browser; the color found fills the
       * box and chooses "This color", and the admin keeps it or picks another before saving.
       */
      readonly fromLogo?: {
        readonly label: string;
        readonly hint: string;
        readonly offered: string;
        readonly none: string;
        /** Said of a file the browser cannot draw as a picture at all. */
        readonly unreadable: string;
      };
    };

export type ListFormProps = {
  readonly action: (state: FormState, form: FormData) => Promise<FormState>;
  /** Where the browser lands with scripts off: the thing's place on the screen. */
  readonly permalink: string;
  readonly hidden: Readonly<Record<string, string>>;
  readonly fields?: readonly ListField[];
  /** The tick a removal needs ("Yes, remove East"). */
  readonly confirm?: string;
  readonly button: string;
  /** A button that takes something away is drawn as one; a small step (move up) is quiet. */
  readonly kind?: 'danger' | 'quiet' | 'main';
  /** What the form is about, for a screen reader: "Change East". */
  readonly label: string;
  /** How the test and the page find the form: `data-form="rename"`. */
  readonly name: string;
  /** The form's own look where it is not a stacked form (a roster line's, step 2.155). */
  readonly className?: string;
  /** Drawn greyed, nothing to change: someone who may look but not change (League settings). */
  readonly disabled?: boolean;
  /**
   * A second button, quieter, that sends `name=value` with the same boxes and asks the
   * browser to check none of them (a setting's "Go back to the default", step 2.155 part 4).
   */
  readonly second?: { readonly label: string; readonly name: string; readonly value: string };
  /** The id of words every box is also described by (a setting's default and limits). */
  readonly about?: string;
};

/**
 * The hidden field that names the form a post came from (step 2.323 review). With scripts
 * off, React hands a post's answer to every form of the page that shares its action (a
 * season's sponsors all post to one), so each form shows a refusal only when it names this
 * form: another sponsor's Save never shows the boxes typed into the refused one.
 */
const listFormField = 'list-form';

/** "yes" is what a tick sends when ticked. */
const tickedValue = 'yes';

/** A colour the color box can show: the league's own colors show a calm grey to start from. */
const colorOrStart = (value: string | null | undefined) =>
  value !== null && value !== undefined && /^#[0-9a-f]{6}$/i.test(value) ? value : '#5a6270';

/**
 * What is saved now in a box, as the page shows it, when it differs from what was typed
 * (T-399); undefined when they are the same.
 */
function savedNowOf(
  field: ListField,
  typed: TypedFields,
  words: SavedNowWords,
): string | undefined {
  const { nothing } = words;
  if (field.kind === 'color') {
    const savedOwn = field.value === null;
    const typedOwn = noColorChosen(typed, field.ownName);
    const sameColor = (typed[field.name] ?? '').toLowerCase() === (field.value ?? '').toLowerCase();
    if (savedOwn === typedOwn && (savedOwn || sameColor)) return undefined;
    return field.value ?? field.noneLabel;
  }
  if (field.kind === 'note' || field.kind === 'logo') return undefined;
  if (field.kind === 'tick') {
    // The words beside a tick name what it means, so only whether it is ticked now differs.
    const typedTick = typed[field.name] === tickedValue;
    if (typedTick === field.checked) return undefined;
    return field.checked ? (words.ticked ?? field.label) : (words.unticked ?? nothing);
  }
  if ((typed[field.name] ?? '') === field.value) return undefined;
  if (field.kind === 'choice') {
    return field.options.find((option) => option.value === field.value)?.label ?? nothing;
  }
  if (field.kind === 'select') {
    return field.options.find((option) => option.value === field.value)?.label ?? nothing;
  }
  return field.value === '' ? nothing : field.value;
}

export function ListForm({
  action,
  permalink,
  hidden,
  fields = [],
  confirm,
  button,
  kind,
  label,
  name,
  className = 'staff-form',
  disabled = false,
  second,
  about,
}: ListFormProps) {
  const [state, dispatch, pending] = useActionState(action, untouched, permalink);
  const onSubmit = useOneSubmit(pending, state);
  const refused =
    state.kind === 'refused' && (state.typed[listFormField] ?? name) === name ? state : undefined;
  const formRef = useRef<HTMLFormElement>(null);
  // After a refusal the first wrong box has the focus, so the keyboard and the screen
  // reader are where the sentence is (step 2.155, as the games area's boxes).
  useEffect(() => {
    if (refused === undefined) return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [refused]);
  // A mark that changes with every answer (step 2.155 part 4): two refusals in a row that
  // read the same are still two answers, drawn as a new line each, so a person's screen
  // reader says the second one and a test can tell it from the first.
  const [answers, setAnswers] = useState({ state, count: 0 });
  if (answers.state !== state) setAnswers({ state, count: answers.count + 1 });
  const base = useId();
  const problemId = `${base}-problem`;
  const wrongField = fields.find((f) => refused?.wrong.includes(f.name) === true)?.name;
  const typed = (field: string) => refused?.typed[field];
  const problem =
    refused === undefined ? null : (
      <p
        key={answers.count}
        id={problemId}
        className="ui-field-error"
        role="alert"
        data-problem={name}
        data-answer={answers.count}
      >
        {refused.said}
      </p>
    );
  // Someone else changed it meanwhile (T-399): what is saved now, beside each box that differs.
  const savedNow = (field: ListField): ReactNode => {
    const words = refused?.savedNow;
    if (refused === undefined || words === undefined) return null;
    const shown = savedNowOf(field, refused.typed, words);
    return shown === undefined ? null : (
      <small className="ui-field-help" data-saved-now={field.name}>
        {words.label} {shown}
      </small>
    );
  };
  const marked = (field: string) =>
    wrongField === field
      ? {
          'aria-invalid': true,
          'aria-describedby': about === undefined ? problemId : `${problemId} ${about}`,
        }
      : about === undefined
        ? {}
        : { 'aria-describedby': about };
  // Fields drawn inside a choice's card are drawn there, not again at the top level.
  const insideNames = new Set(
    fields.flatMap((f) => (f.kind === 'choice' ? f.options.flatMap((o) => o.inside ?? []) : [])),
  );
  const draw = (field: ListField): ReactNode => {
    if (field.kind === 'color') {
      return (
        <ColorChoice
          key={field.name}
          field={field}
          own={
            refused === undefined
              ? field.value === null
              : noColorChosen(refused.typed, field.ownName)
          }
          color={colorOrStart(typed(field.name) ?? field.value)}
          marked={marked(field.name)}
        >
          {savedNow(field)}
          {wrongField === field.name ? problem : null}
        </ColorChoice>
      );
    }
    if (field.kind === 'note') {
      return <div key={field.name}>{field.content}</div>;
    }
    if (field.kind === 'logo') {
      return (
        <LogoChoice key={field.name} field={field} marked={marked(field.name)}>
          {wrongField === field.name ? problem : null}
        </LogoChoice>
      );
    }
    if (field.kind === 'tick') {
      const ticked = refused === undefined ? field.checked : typed(field.name) === tickedValue;
      return (
        <div key={field.name} className="admin-field-group">
          <label
            className="staff-check"
            {...(field.says === undefined ? {} : { 'data-says': field.says })}
          >
            <input
              key={`${field.name}:${String(ticked)}`}
              type="checkbox"
              name={field.name}
              value={tickedValue}
              defaultChecked={ticked}
              disabled={disabled}
              {...marked(field.name)}
            />{' '}
            {field.label}
          </label>
          {savedNow(field)}
          {wrongField === field.name ? problem : null}
        </div>
      );
    }
    if (field.kind === 'choice' && field.cards === true) {
      const chosen = chosenOf(field.options, typed(field.name), field.value);
      return (
        <div key={field.name} className="admin-field-group">
          <fieldset className="choice-cards" {...marked(field.name)}>
            <legend>{field.label}</legend>
            {field.options.map((option) => (
              <div key={option.value} className="choice-card" data-choice-card={option.value}>
                <label className="choice-card-head">
                  <input
                    key={`${option.value}:${String(option.value === chosen)}`}
                    type="radio"
                    name={field.name}
                    value={option.value}
                    defaultChecked={option.value === chosen}
                    disabled={disabled}
                  />
                  <span>
                    <strong>{option.label}</strong>
                    {option.help === undefined ? null : (
                      <small className="ui-field-help">{option.help}</small>
                    )}
                  </span>
                </label>
                {(option.inside ?? []).map((inner) => {
                  const found = fields.find((f) => f.name === inner);
                  return found === undefined ? null : (
                    <div key={inner} className="choice-card-inside">
                      {draw(found)}
                    </div>
                  );
                })}
              </div>
            ))}
          </fieldset>
          {savedNow(field)}
          {wrongField === field.name ? problem : null}
        </div>
      );
    }
    if (field.kind === 'choice') {
      const chosen = chosenOf(field.options, typed(field.name), field.value);
      return (
        <div key={field.name} className="admin-field-group">
          {/* Each choice a line of its own, a whole line to tap (the settings' own look). */}
          <fieldset className="settings-choice" {...marked(field.name)}>
            <legend>{field.label}</legend>
            {field.options.map((option) => (
              <p key={option.value}>
                <label className="staff-check">
                  <input
                    key={`${option.value}:${String(option.value === chosen)}`}
                    type="radio"
                    name={field.name}
                    value={option.value}
                    defaultChecked={option.value === chosen}
                    disabled={disabled}
                  />{' '}
                  {option.label}
                </label>
              </p>
            ))}
          </fieldset>
          {savedNow(field)}
          {wrongField === field.name ? problem : null}
        </div>
      );
    }
    const value = typed(field.name) ?? field.value;
    const help =
      field.help === undefined ? null : <small className="ui-field-help">{field.help}</small>;
    if (field.kind === 'select') {
      return (
        <div key={field.name} className="admin-field-group">
          <label className="staff-field">
            <span>{field.label}</span>
            <select
              key={`${field.name}:${value}`}
              name={field.name}
              defaultValue={value}
              required={field.required ?? true}
              {...marked(field.name)}
            >
              {field.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {help}
          </label>
          {savedNow(field)}
          {wrongField === field.name ? problem : null}
        </div>
      );
    }
    if (field.kind === 'number') {
      return (
        <div key={field.name} className="admin-field-group">
          <label className="staff-field">
            <span>{field.label}</span>
            <input
              key={`${field.name}:${value}`}
              name={field.name}
              // Text, not a number box: a phone's number keypad has no minus sign, and
              // a deduction needs one. The server checks the number either way.
              {...(field.limits === undefined
                ? { type: 'text', size: 6 }
                : {
                    type: 'number',
                    min: field.limits.min,
                    max: field.limits.max,
                    step: field.limits.whole ? 1 : 'any',
                    required: true,
                  })}
              defaultValue={value}
              autoComplete="off"
              disabled={disabled}
              {...marked(field.name)}
            />
            {help}
          </label>
          {savedNow(field)}
          {wrongField === field.name ? problem : null}
        </div>
      );
    }
    if (field.kind === 'paragraphs') {
      return (
        <div key={field.name} className="admin-field-group">
          <label className="staff-field">
            <span>{field.label}</span>
            <textarea
              key={`${field.name}:${value}`}
              name={field.name}
              rows={8}
              defaultValue={value}
              required={field.required}
              maxLength={field.maxLength}
              minLength={field.minLength}
              disabled={disabled}
              autoComplete="off"
              dir="auto"
              {...marked(field.name)}
            />
            {field.help === undefined ? null : (
              <small className="ui-field-help">{field.help}</small>
            )}
          </label>
          {savedNow(field)}
          {wrongField === field.name ? problem : null}
        </div>
      );
    }
    return (
      <div key={field.name} className="admin-field-group">
        <label className="staff-field">
          <span>{field.label}</span>
          <input
            key={`${field.name}:${value}`}
            name={field.name}
            type={field.kind}
            inputMode={field.kind === 'url' || field.kind === 'email' ? field.kind : undefined}
            defaultValue={value}
            required={field.required}
            maxLength={field.maxLength}
            minLength={field.minLength}
            pattern={field.pattern}
            disabled={disabled}
            autoComplete="off"
            {...marked(field.name)}
          />
          {field.help === undefined ? null : <small className="ui-field-help">{field.help}</small>}
        </label>
        {savedNow(field)}
        {wrongField === field.name ? problem : null}
      </div>
    );
  };
  return (
    <form
      ref={formRef}
      action={dispatch}
      onSubmit={onSubmit}
      className={className}
      aria-label={label}
      data-form={name}
    >
      {Object.entries(hidden).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <input type="hidden" name={listFormField} value={name} />
      {fields.filter((field) => !insideNames.has(field.name)).map(draw)}
      {confirm === undefined ? null : (
        <p>
          <label className="staff-check">
            <input
              key={`confirm:${String(typed('confirm') === 'yes')}`}
              type="checkbox"
              name="confirm"
              value="yes"
              defaultChecked={typed('confirm') === 'yes'}
              required
            />{' '}
            {confirm}
          </label>
        </p>
      )}
      <p className="staff-buttons">
        <button
          type="submit"
          className="ui-button"
          data-kind={kind}
          disabled={disabled}
          {...(refused !== undefined && wrongField === undefined
            ? { 'aria-describedby': problemId }
            : {})}
        >
          {button}
        </button>
        {second === undefined ? null : (
          <>
            {' '}
            <button
              type="submit"
              className="ui-button"
              data-kind="quiet"
              name={second.name}
              value={second.value}
              formNoValidate
              disabled={disabled}
            >
              {second.label}
            </button>
          </>
        )}
      </p>
      {wrongField === undefined ? problem : null}
    </form>
  );
}

/**
 * A color field (step 2.170): "No team color" or "This color", the box beside the second.
 * Picking a color in the box chooses "This color", so a color picked is never dropped
 * because the other choice was left as it came.
 */
function ColorChoice({
  field,
  own,
  color,
  marked,
  children,
}: {
  readonly field: Extract<ListField, { readonly kind: 'color' }>;
  readonly own: boolean;
  readonly color: string;
  readonly marked: { readonly 'aria-invalid'?: boolean; readonly 'aria-describedby'?: string };
  readonly children: ReactNode;
}) {
  const thisRef = useRef<HTMLInputElement>(null);
  const colorRef = useRef<HTMLInputElement>(null);
  // The box is named by the field's own label ("Color"), so it is not a second "This color".
  const legendId = useId();
  const logoId = useId();
  const choose = () => {
    if (thisRef.current !== null) thisRef.current.checked = true;
  };
  // The logo box needs the page's scripts: without them it is not drawn at all.
  const [scripted, setScripted] = useState(false);
  useEffect(() => setScripted(true), []);
  const [fromLogo, setFromLogo] = useState<'offered' | 'none' | 'unreadable' | undefined>(
    undefined,
  );
  const readLogo = async (file: File | undefined) => {
    if (file === undefined) return;
    // A picture is drawn through an image element, so an SVG logo gives its color too; a
    // file the browser cannot draw at all is said to be unreadable, not to hold no color.
    const found = await colorFromPicture(file);
    if (found === UNREADABLE) {
      setFromLogo('unreadable');
      return;
    }
    if (found === null || colorRef.current === null) {
      setFromLogo('none');
      return;
    }
    colorRef.current.value = found;
    choose();
    setFromLogo('offered');
  };
  return (
    <fieldset className="admin-color-fields" data-color-field={field.name}>
      <legend id={legendId}>{field.label}</legend>
      <label className="staff-check">
        <input
          key={`${field.ownName}:none:${String(own)}`}
          name={field.ownName}
          type="radio"
          value="yes"
          defaultChecked={own}
        />{' '}
        {field.noneLabel}
      </label>{' '}
      <label className="staff-check">
        <input
          key={`${field.ownName}:this:${String(own)}`}
          ref={thisRef}
          name={field.ownName}
          type="radio"
          value={thisColorValue}
          defaultChecked={!own}
        />{' '}
        {field.thisLabel}
      </label>{' '}
      <input
        key={`${field.name}:${color}`}
        name={field.name}
        type="color"
        defaultValue={color}
        aria-labelledby={legendId}
        ref={colorRef}
        onInput={choose}
        onChange={choose}
        {...marked}
      />
      {field.fromLogo !== undefined && scripted ? (
        <div className="admin-field-group" data-color-from-logo={field.name}>
          <label htmlFor={logoId}>{field.fromLogo.label}</label>
          <input
            id={logoId}
            type="file"
            accept="image/*"
            aria-describedby={`${logoId}-hint`}
            onChange={(event) => void readLogo(event.currentTarget.files?.[0])}
          />
          <small className="ui-field-help" id={`${logoId}-hint`}>
            {field.fromLogo.hint}
          </small>
          <p role="status" data-logo-said={fromLogo ?? ''}>
            {fromLogo === 'offered'
              ? field.fromLogo.offered
              : fromLogo === 'none'
                ? field.fromLogo.none
                : fromLogo === 'unreadable'
                  ? field.fromLogo.unreadable
                  : null}
          </p>
        </div>
      ) : null}
      {children}
    </fieldset>
  );
}

/**
 * A logo to keep (step 2.274): the logo kept now, then a file box. With the page's scripts
 * the picture chosen is redrawn at most 256 pixels a side as a PNG and put in the box in
 * place of the file chosen, and shown as it will be kept; a file the browser cannot draw is
 * taken out of the box and said to be unreadable. Without scripts the file goes as it is.
 */
function LogoChoice({
  field,
  marked,
  children,
}: {
  readonly field: Extract<ListField, { readonly kind: 'logo' }>;
  readonly marked: { readonly 'aria-invalid'?: boolean; readonly 'aria-describedby'?: string };
  readonly children: ReactNode;
}) {
  const boxId = useId();
  const [said, setSaid] = useState<LogoDrawn['kind'] | undefined>(undefined);
  const [preview, setPreview] = useState<string | undefined>(undefined);
  useEffect(
    () => () => {
      if (preview !== undefined) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const redraw = async (box: HTMLInputElement) => {
    const file = box.files?.[0];
    if (file === undefined) return;
    const drawn = await logoFromPicture(file);
    if (drawn.kind !== 'ready') {
      box.value = '';
      setPreview(undefined);
      setSaid(drawn.kind);
      return;
    }
    const files = new DataTransfer();
    files.items.add(drawn.png);
    box.files = files.files;
    setPreview(URL.createObjectURL(drawn.png));
    setSaid('ready');
  };
  const shown = preview ?? field.current?.src;
  return (
    <div className="admin-field-group" data-logo-field={field.name}>
      {shown === undefined ? null : (
        <img
          className="logo-preview"
          src={shown}
          alt={field.current?.alt ?? ''}
          width={64}
          height={64}
          data-logo-preview={preview === undefined ? 'kept' : 'chosen'}
        />
      )}
      <label htmlFor={boxId}>{field.label}</label>
      <input
        id={boxId}
        name={field.name}
        type="file"
        accept="image/*"
        required={field.required ?? true}
        aria-describedby={`${boxId}-hint`}
        onChange={(event) => void redraw(event.currentTarget)}
        {...marked}
      />
      <small className="ui-field-help" id={`${boxId}-hint`}>
        {field.hint}
      </small>
      <p role="status" data-logo-said={said ?? ''}>
        {said === 'ready'
          ? field.ready
          : said === 'unreadable'
            ? field.unreadable
            : said === 'too-big'
              ? field.tooBig
              : null}
      </p>
      {children}
    </div>
  );
}
