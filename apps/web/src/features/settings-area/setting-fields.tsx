// The League settings form, drawn from the settings' own declarations (step 2.48, T-98).
// Each row is a LeagueSettingRow (core's listLeagueSettings): nothing about any setting
// is written here. The words come from the message files by the setting's label key and,
// for a list of choices, `setting.<key>.option.<choice>` (T-187); the page may add
// sentences around them (privacy-notes.ts, record 065). The words are given as
// a function so a test can draw a setting that has no words of its own.
import { randomUUID } from 'node:crypto';
import { declaredSettings, type LeagueSettingRow } from '@srleagues/core';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm, SaidLine, type ListField } from '../list-forms/index.ts';
import { saveSettingAction } from './actions.ts';
import { clearIntent, dayBox, dayOrder, tickValue } from './form-input.ts';
import { settingPlace } from './profile-place.ts';
import type { Line, SettingNotes } from './privacy-notes.ts';

export type Say = (key: string, params?: Readonly<Record<string, string | number>>) => string;

const wordsOf = (row: LeagueSettingRow) => row.label.replace(/\.label$/, '');
const optionKey = (row: LeagueSettingRow, choice: string) => `${wordsOf(row)}.option.${choice}`;

/** The first part of a setting's key: the group it is shown under. */
export const areaOf = (key: string): string => key.slice(0, Math.max(0, key.indexOf('.')));

/** The rows in order, in runs of the same area. */
function byArea(rows: readonly LeagueSettingRow[]) {
  const groups: { area: string; rows: LeagueSettingRow[] }[] = [];
  for (const row of rows) {
    const area = areaOf(row.key);
    const last = groups.at(-1);
    if (last?.area === area) last.rows.push(row);
    else groups.push({ area, rows: [row] });
  }
  return groups;
}

/** A value in words, as the screen shows a default. */
export function valueText(row: LeagueSettingRow, value: unknown, say: Say): string {
  const { field } = row;
  if (field.kind === 'choice' && typeof value === 'string') return say(optionKey(row, value));
  if (field.kind === 'toggle')
    return say(value === true ? 'adminSettings.yes' : 'adminSettings.no');
  if (field.kind === 'days' && Array.isArray(value)) {
    const week = dayOrder.filter((day) => value.includes(day));
    return week.length === 0
      ? say('adminSettings.days.none')
      : week.map((day) => say(`adminSettings.day.${day}`)).join(', ');
  }
  return typeof value === 'string' || typeof value === 'number'
    ? String(value)
    : JSON.stringify(value);
}

/**
 * What the setting accepts, in words, from its limits: a number or a text says its limits,
 * a setting this screen cannot set says so; a choice or a yes-or-no shows its own choices
 * already, so it says nothing more (step 2.171).
 */
export function limitsText(row: LeagueSettingRow, say: Say): string | undefined {
  const { field } = row;
  switch (field.kind) {
    case 'number':
      return say(field.whole ? 'adminSettings.limits.whole' : 'adminSettings.limits.number', {
        min: field.min,
        max: field.max,
      });
    case 'text':
      return say('adminSettings.limits.text', { max: field.maxLength });
    case 'choice':
    case 'toggle':
    case 'days':
      return undefined;
    case 'other':
      return say('adminSettings.limits.other');
  }
}

/**
 * Whether the league's saved value differs from where every league starts, by kind: a
 * league row may hold the start value itself (an admin can save it to keep it), and then
 * the league has changed nothing (step 2.171 fix 1).
 */
export function changedFromStart(row: LeagueSettingRow): boolean {
  if (row.source !== 'league') return false;
  switch (row.field.kind) {
    case 'number':
    case 'text':
    case 'choice':
    case 'toggle':
      return row.value !== row.default;
    case 'days':
    case 'other':
      return JSON.stringify(row.value) !== JSON.stringify(row.default);
  }
}

/**
 * A yes-or-no setting whose "yes" asks to be confirmed (R-14, the parents' confirmation)
 * is drawn as one box to tick, worded by its confirm message: ticking it is saying yes
 * and confirming at once, and an unticked save says no (record 065).
 */
export function drawnAsTick(row: LeagueSettingRow): boolean {
  return row.field.kind === 'toggle' && row.confirm.includes(true);
}

/**
 * A setting's boxes, as ListForm draws them (step 2.155 part 4): its value, then, for a
 * value that asks to be confirmed (R-14), the words and the box to tick.
 */
/**
 * The choices a setting may be moved to. Locked (archived or suspended), a protective-order
 * setting may only show less (R-26): its current choice and those after it in the order, so
 * no choice is offered that would then be refused.
 */
function offeredWhenLocked(row: LeagueSettingRow, locked: boolean) {
  const order = (declaredSettings.get(row.key)?.protectiveOrder ?? []).map((choice) =>
    JSON.stringify(choice),
  );
  const at = order.indexOf(JSON.stringify(row.value));
  return (choice: unknown): boolean => {
    if (!locked || order.length === 0) return true;
    const place = order.indexOf(JSON.stringify(choice));
    return place >= 0 && at >= 0 && place >= at;
  };
}

function fieldsOf(
  row: LeagueSettingRow,
  say: Say,
  short: ShortWords | undefined,
  locked: boolean,
): ListField[] {
  const value = String(row.value);
  const offered = offeredWhenLocked(row, locked);
  if (drawnAsTick(row)) {
    return [
      // The box keeps its confirmation's own words (safety text); its few words name it.
      ...(short === undefined
        ? []
        : [
            {
              kind: 'note' as const,
              name: 'name',
              content: <p className="settings-name">{short.name}</p>,
            },
          ]),
      {
        kind: 'tick',
        name: 'confirmed',
        label: say(`${wordsOf(row)}.confirm`),
        checked: row.value === true,
      },
      ...shortNotes(row, say, short),
    ];
  }
  const { field } = row;
  // In sections (step 2.267) a setting is named in a few words; its full sentence is kept
  // under "More about this", and safety text (the confirmations) keeps its wording.
  const label = short?.name ?? say(row.label);
  const control = ((): ListField | readonly ListField[] | undefined => {
    switch (field.kind) {
      case 'days': {
        // One box a day, Monday first (S-410): Monday to Thursday, the school nights most
        // leagues mean, come first. A box sends its word only when ticked.
        const ticked = Array.isArray(row.value) ? row.value : [];
        return [
          // The boxes have no heading of their own: the setting's name stands over them.
          {
            kind: 'note' as const,
            name: 'name',
            content: <p className="settings-name">{label}</p>,
          },
          ...dayOrder.map((day) => ({
            kind: 'tick' as const,
            name: dayBox(day),
            label: say(`adminSettings.day.${day}`),
            checked: ticked.includes(day),
          })),
        ];
      }
      case 'choice':
        return {
          kind: 'choice',
          name: 'value',
          label,
          value,
          options: field.choices.filter(offered).map((choice) => ({
            value: choice,
            label:
              choice === row.default
                ? say('adminSettings.defaultMark', { choice: say(optionKey(row, choice)) })
                : say(optionKey(row, choice)),
          })),
        };
      case 'toggle':
        return {
          kind: 'choice',
          name: 'value',
          label,
          value,
          options: [
            ...(offered(true) ? [{ value: 'true', label: say('adminSettings.yes') }] : []),
            ...(offered(false) ? [{ value: 'false', label: say('adminSettings.no') }] : []),
          ],
        };
      case 'number':
        return {
          kind: 'number',
          name: 'value',
          label,
          value,
          limits: { min: field.min, max: field.max, whole: field.whole },
        };
      case 'text':
        return {
          kind: 'text',
          name: 'value',
          label,
          value,
          maxLength: field.maxLength,
        };
      case 'other':
        return undefined;
    }
  })();
  const confirm: ListField[] =
    row.confirm.length === 0
      ? []
      : [
          {
            kind: 'note',
            name: 'confirmNote',
            content: (
              <p className="ui-field-help">
                {say('adminSettings.confirmNote', {
                  choice: row.confirm.map((choice) => valueText(row, choice, say)).join(', '),
                })}
              </p>
            ),
          },
          {
            kind: 'tick',
            name: 'confirmed',
            label: say(`${wordsOf(row)}.confirm`),
            checked: false,
          },
        ];
  const controls = control === undefined ? [] : Array.isArray(control) ? control : [control];
  return [...controls, ...shortNotes(row, say, short), ...confirm];
}

/** A setting's few words (step 2.267): its short name and, where it needs one, a second line. */
export type ShortWords = { readonly name: string; readonly line?: string | undefined };

/** Under a setting named in a few words: its second line, and its full sentence folded away. */
function shortNotes(row: LeagueSettingRow, say: Say, short: ShortWords | undefined): ListField[] {
  if (short === undefined) return [];
  return [
    ...(short.line === undefined
      ? []
      : [
          {
            kind: 'note' as const,
            name: 'line',
            content: <p className="ui-field-help settings-line">{short.line}</p>,
          },
        ]),
    {
      kind: 'note' as const,
      name: 'more',
      content: (
        <details className="settings-more">
          <summary>{say('adminSettings.more')}</summary>
          <p>{say(row.label)}</p>
          {/* How it stands, its default and limits (step 2.267 part 2, T-821): folded too. */}
          <About row={row} say={say} />
        </details>
      ),
    },
  ];
}

/**
 * What it is set to, each on its own line (step 2.171): the choice in force now, with a
 * small pill when the league's value differs from the start value; what every league
 * starts on; and what it accepts, when a choice or a yes-or-no does not show it already.
 */
function About({ row, say }: { readonly row: LeagueSettingRow; readonly say: Say }) {
  const limits = limitsText(row, say);
  return (
    <span id={`${row.key}-about`} className="settings-about">
      <span>
        {say('adminSettings.now', { value: valueText(row, row.value, say) })}
        {changedFromStart(row) ? (
          <>
            {' '}
            <span className="staff-pill" data-kind="good">
              {say('adminSettings.usingOwn')}
            </span>
          </>
        ) : null}
      </span>
      <span>{say('adminSettings.default', { value: valueText(row, row.default, say) })}</span>
      {limits === undefined ? null : <span>{limits}</span>}
    </span>
  );
}

/** One form for each setting that can be set for the league. */
/** A page's added sentences, each a paragraph, a link after its words when it has one. */
export function noteLines(said: readonly Line[] | undefined, say: Say) {
  return (said ?? []).map((line) => (
    <p key={line.key}>
      {say(line.key, line.params)}
      {line.link === undefined ? null : (
        <>
          {' '}
          <a href={line.link.href}>{say(line.link.key)}</a>
        </>
      )}
    </p>
  ));
}

/** Whether a setting can be changed toward less shown in a locked league (R-26). */
function showsLessAllowed(key: string): boolean {
  return (declaredSettings.get(key)?.protectiveOrder.length ?? 0) > 0;
}

export function SettingForms({
  rows,
  league,
  address,
  say,
  notes = {},
  saved,
  short,
  season,
  areaNotes = true,
  locked = false,
}: {
  /**
   * An archived or suspended league (step 2.167): only a setting that can show less of
   * people (R-26, its protective order) keeps its form; any other is drawn as it stands.
   */
  readonly locked?: boolean;
  readonly rows: readonly LeagueSettingRow[];
  /** Whether each group's own sentences are said (a setting's own page says them once, T-822). */
  readonly areaNotes?: boolean;
  /** The route's `[league]` value, so the server can find the page again. */
  readonly league: string;
  /** League settings' own address, where the browser lands with scripts off. */
  readonly address: string;
  readonly say: Say;
  /** The setting just saved and its "Saved" words, from the one-time notice (step 2.155). */
  readonly saved?: { readonly key: string; readonly text: string } | undefined;
  /** Sentences the page adds around the settings, and settings it does not offer here. */
  readonly notes?: SettingNotes;
  /** Each setting's few words (step 2.267); without them, each is named by its full sentence. */
  readonly short?: (row: LeagueSettingRow) => ShortWords | undefined;
  /** The season picked on Season settings, sent back so a save keeps it (step 2.363). */
  readonly season?: string | undefined;
}) {
  const lines = (said: readonly Line[] | undefined) => noteLines(said, say);
  return (
    <>
      {byArea(rows).map((group) => (
        // One panel a group (step 2.103): its title, then each setting as a form of its
        // own under a fine line. The class comes before the group's name in the markup.
        <section
          key={group.area}
          className="staff-panel settings-group"
          id={`settings-${group.area}`}
          data-area={group.area}
        >
          {/* With a section's few words, the section's heading names it (T-821): no group
              heading inside it. */}
          {short === undefined ? <h2>{say(`adminSettings.area.${group.area}`)}</h2> : null}
          {areaNotes ? lines(notes.area?.[group.area]) : null}
          {group.rows.map((row) => (
            <section
              key={row.key}
              className="settings-item"
              data-setting={row.key}
              id={settingPlace(row.key)}
            >
              {lines(notes.rows?.[row.key]?.before)}
              {saved?.key === row.key ? (
                // A fresh line on every answer (its own key), so a second save of the same
                // setting is said again and brought into view again.
                <SaidLine key={randomUUID()} kind="saved">
                  {saved.text}
                </SaidLine>
              ) : null}
              {notes.rows?.[row.key]?.offered === false ? null : row.field.kind === 'other' ||
                (locked && !showsLessAllowed(row.key)) ? (
                // Nothing this screen can set: its name and how it stands, no button.
                <div className="staff-form">
                  <p className="settings-name">{short?.(row)?.name ?? say(row.label)}</p>
                  <About row={row} say={say} />
                </div>
              ) : (
                // A page of settings has no one main action: each setting's Save is
                // outlined, and giving a setting back its default is quieter still, so
                // no screen is a column of filled buttons (step 2.103).
                <ListForm
                  action={saveSettingAction}
                  permalink={`${address}#${settingPlace(row.key)}`}
                  hidden={{
                    league,
                    ...(season === undefined ? {} : { season }),
                    key: row.key,
                    version: row.version === null ? '' : String(row.version),
                    ...(drawnAsTick(row) ? { value: tickValue } : {}),
                    [requestTokenField]: randomUUID(),
                  }}
                  fields={[
                    ...fieldsOf(row, say, short?.(row), locked),
                    ...(short?.(row) === undefined
                      ? [
                          {
                            kind: 'note' as const,
                            name: 'about',
                            content: <About row={row} say={say} />,
                          },
                        ]
                      : []),
                  ]}
                  about={`${row.key}-about`}
                  button={say('adminSettings.save')}
                  label={say(row.label)}
                  name="setting"
                  {...(row.version === null
                    ? {}
                    : {
                        second: {
                          label: say('adminSettings.clear'),
                          name: 'intent',
                          value: clearIntent,
                        },
                      })}
                />
              )}
            </section>
          ))}
        </section>
      ))}
    </>
  );
}
