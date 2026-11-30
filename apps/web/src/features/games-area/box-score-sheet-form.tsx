'use client';
// The box score grid's form (steps 2.64 and 2.155): each team's players and the stats the
// game's rules keep, the two scores, and the save button. A refusal is the answer to the
// post itself, drawn from what was posted (T-271, record 067): every box still holds what
// was typed, the wrong ones are marked, and the sentence sits beside the scores, just
// above the save button, naming the box (or the score, for a tie). With scripts off the
// browser lands there (the form's permalink). It goes quiet once sent. Words come from
// the server, from the message files (T-187).
//
// The browser's own checking is switched off for this form (`noValidate`; step 2.103). On
// a phone one team's grid is shown at a time and the other is put away, and a browser
// that finds a box out of range in the grid put away blocks the save on a box it can
// neither show nor focus: nothing happens and nothing is said. So the server does the
// telling, as it does for a tie: it refuses anything that is not a whole number from 0 to
// the box's limit (box-score-form.ts: 999, or 1440 for minutes), in words, with that team
// shown and that box marked, and with scripts off too.
// And every box is a text box that asks a phone for its number keys, not a number box: a
// number box sends text it cannot read ("1-2", "8o") as an empty box, which the server
// would take as nothing typed (a stat of 0, a score of the players' points) and save as
// final. A text box sends what was typed, and the server refuses it by name.
//
// Beside each score box, the total of its players' points (step 2.186, players-points.tsx),
// so a tie the players' points come to is seen on the screen, not only in the sentence.
import { useActionState, useEffect, useId, useRef } from 'react';
import { fillScores, sheetScoresId, untouched, type BoxScoreState } from './form-state.ts';
import { ScoreCheck, type ScoreCheckProps } from './score-check.tsx';
import { PlayersPoints } from './players-points.tsx';
import { scoresDrawnField } from './box-score-form.ts';
import { SaidLine } from '../list-forms/said-line.tsx';
import type { ScoreField } from './score-fields.ts';
import { useOneSubmit } from '../list-forms/use-one-submit.ts';

/** One box of the grid: its field, the label it is read by, and what is saved in it. */
export type SheetBox = {
  readonly field: string;
  readonly label: string;
  readonly saved: string;
  /** The box as a refusal names it: the column and the player with their number. */
  readonly named?: string;
};

export type SheetRow = {
  readonly personId: string;
  /** "#4 Ada Lionel", as the row's heading. */
  readonly heading: string;
  readonly played: { readonly field: string; readonly label: string; readonly saved: boolean };
  readonly minutes?: SheetBox;
  readonly stats: readonly SheetBox[];
};

export type SheetTeam = {
  readonly teamId: string;
  readonly name: string;
  readonly rows: readonly SheetRow[];
  readonly score: SheetBox & { readonly field: ScoreField };
  /** The sentence for a score that is not a count, naming the team. */
  readonly wrongScore: string;
};

export type SheetTexts = {
  readonly player: string;
  readonly played: string;
  /** The minutes column's heading, when the grid asks for minutes. */
  readonly minutes?: { readonly short: string; readonly full: string };
  readonly columns: readonly {
    readonly key: string;
    readonly short: string;
    readonly full: string;
  }[];
  /** What the choice of team shown on a phone is called. */
  readonly teamShown: string;
  /** What the list of column names above the grids is called. */
  readonly columnsKey: string;
  readonly noPlayers: string;
  /** What an empty box of a grid that cannot be changed shows: a dash. */
  readonly empty: string;
  readonly scoreHelp: string;
  readonly save: string;
  /** A stat box that is not a count, with {cell} for the box's label. */
  readonly wrongCell: string;
  /** A minutes box that is not whole minutes, with {cell}. */
  readonly wrongMinutes: string;
  /** A tie in a season without ties, with {awayScore} and {homeScore}. */
  readonly tie: string;
  /** The same tie when both score boxes were left empty: the players' points came to it. */
  readonly tiePoints: string;
  /**
   * The same tie with one score box typed and the other left empty: {typedTeam} {typed},
   * {pointsTeam} {points}.
   */
  readonly tieOnePoints: string;
  /** A score box that had a number came empty, with {team} and {points} (step 2.186). */
  readonly scoreEmptied: string;
  /** After those: nothing saved yet; save again to keep it. */
  readonly scoreEmptiedThen: string;
};

export type BoxScoreSheetFormProps = {
  readonly action: (state: BoxScoreState, form: FormData) => Promise<BoxScoreState>;
  readonly permalink: string;
  /** The form's hidden values: league, game, version and its one-time token. */
  readonly hidden: Readonly<Record<string, string>>;
  /** Away team first, as on the card. */
  readonly teams: readonly SheetTeam[];
  readonly editable: boolean;
  readonly texts: SheetTexts;
  /** The warning while typing when a score differs from its players' points. */
  readonly check?: ScoreCheckProps;
  /**
   * The players' points beside each score box, when the grid has a points column and can
   * be changed: "{points}" in each line, the second said while the score box is empty.
   */
  readonly points?: { readonly line: string; readonly emptyLine: string };
  /** "Saved", naming the game and its score, said beside the scores after a save. */
  readonly saved?: string;
};

export function BoxScoreSheetForm(props: BoxScoreSheetFormProps) {
  const { teams, texts, editable } = props;
  const [state, dispatch, pending] = useActionState(props.action, untouched, props.permalink);
  const sendOnce = useOneSubmit(pending, state);
  const problemId = `${useId()}-problem`;
  // After a refusal (scripts on), the first wrong box takes the focus, which brings it into
  // view inside the grid: the sentence beside the scores names it.
  const formRef = useRef<HTMLFormElement>(null);
  const tabsId = useId();
  useEffect(() => {
    const first = state.kind === 'refused' ? state.wrong[0] : undefined;
    const box = first === undefined ? null : formRef.current?.elements.namedItem(first);
    if (!(box instanceof HTMLInputElement)) return;
    // On a phone one team's grid is shown at a time: the wrong box's team is shown first.
    const team = box.closest<HTMLElement>('[data-sheet-team]')?.dataset['sheetTeam'];
    const tab =
      team === undefined
        ? null
        : formRef.current?.querySelector<HTMLInputElement>(
            `.admin-sheet-tabs input[value="${team}"]`,
          );
    if (tab !== null && tab !== undefined) tab.checked = true;
    box.focus();
  }, [state]);
  const refused = state.kind === 'refused' ? state : undefined;
  const wrong = new Set(refused?.wrong ?? []);
  const text = (box: SheetBox) =>
    refused === undefined ? box.saved : (refused.typed[box.field] ?? '');
  const marked = (field: string) =>
    wrong.has(field) ? { 'aria-invalid': true, 'aria-describedby': problemId } : {};

  const firstWrong = refused?.wrong[0];
  const problem = (() => {
    if (refused === undefined) return undefined;
    const scores = refused.scores;
    const scoreOf = (team: SheetTeam) =>
      team.score.field === 'homeScore' ? scores?.home : scores?.away;
    if (scores !== undefined && refused.code === 'score-emptied') {
      const emptied = teams.filter((team) => wrong.has(team.score.field));
      const lines = emptied.map((team) =>
        texts.scoreEmptied
          .replaceAll('{team}', team.name)
          .replaceAll('{points}', String(scoreOf(team))),
      );
      return [...lines, texts.scoreEmptiedThen].join(' ');
    }
    if (scores !== undefined && refused.code === 'tie-not-allowed') {
      // A score box left empty: the tie is the players' points, and the sentence says so,
      // naming which total was typed and which came from the players' points.
      const empty = teams.filter((team) => (refused.typed[team.score.field] ?? '').trim() === '');
      const [pointsTeam] = empty;
      const typedTeam = teams.find((team) => team !== pointsTeam);
      if (empty.length === 1 && pointsTeam !== undefined && typedTeam !== undefined) {
        return texts.tieOnePoints
          .replaceAll('{typedTeam}', typedTeam.name)
          .replaceAll('{typed}', String(scoreOf(typedTeam)))
          .replaceAll('{pointsTeam}', pointsTeam.name)
          .replaceAll('{points}', String(scoreOf(pointsTeam)));
      }
      return fillScores(empty.length === 0 ? texts.tie : texts.tiePoints, scores);
    }
    if (refused.code !== 'invalid-input') return refused.said;
    if (firstWrong === undefined) return refused.said;
    for (const team of teams) {
      if (team.score.field === firstWrong) return team.wrongScore;
      for (const row of team.rows) {
        if (row.minutes?.field === firstWrong) {
          return texts.wrongMinutes.replaceAll('{cell}', row.minutes.named ?? row.minutes.label);
        }
        const box = row.stats.find((s) => s.field === firstWrong);
        if (box !== undefined) {
          return texts.wrongCell.replaceAll('{cell}', box.named ?? box.label);
        }
      }
    }
    return refused?.said;
  })();
  // The team whose grid a phone shows first: the one a refusal's first wrong box is in.
  const wrongTeam = teams.findIndex((team) =>
    team.rows.some(
      (row) => row.minutes?.field === firstWrong || row.stats.some((s) => s.field === firstWrong),
    ),
  );
  const shownFirst = Math.max(0, wrongTeam);
  // What the boxes hold as the page is drawn, which the players' points are added from.
  const drawn: Record<string, string> = {};
  for (const team of teams) {
    drawn[team.score.field] = text(team.score);
    for (const row of team.rows) for (const box of row.stats) drawn[box.field] = text(box);
  }
  const scoresDrawn = editable
    ? teams
        .map((team) => team.score.field)
        .filter((field) => (drawn[field] ?? '').trim() !== '')
        .join(' ')
    : '';
  const pointsId = (team: SheetTeam) => `${problemId}-${team.score.field}-points`;
  const scoreMarks = (team: SheetTeam) => {
    const ids = [
      ...(wrong.has(team.score.field) ? [problemId] : []),
      ...(editable && props.points !== undefined ? [pointsId(team)] : []),
    ];
    return {
      ...(wrong.has(team.score.field) ? { 'aria-invalid': true } : {}),
      ...(ids.length === 0 ? {} : { 'aria-describedby': ids.join(' ') }),
    };
  };

  // A grid that cannot be changed (a final game's) is read, not filled: its boxes are drawn
  // as plain values (staff.css), and one with nothing in it shows a quiet mark, not a hole.
  const emptyMark = editable ? undefined : texts.empty;
  const columns = [...(texts.minutes === undefined ? [] : [texts.minutes]), ...texts.columns];
  return (
    <form
      ref={formRef}
      action={dispatch}
      onSubmit={sendOnce}
      className="admin-sheet-form"
      noValidate
    >
      {Object.entries(props.hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {/* The score boxes drawn with a number (step 2.186, S-206). */}
      {scoresDrawn === '' ? null : (
        <input type="hidden" name={scoresDrawnField} value={scoresDrawn} />
      )}
      {/* Each short column name spelled out once, above the grids (step 2.103). */}
      {columns.length === 0 ? null : (
        <dl className="admin-sheet-key" aria-label={texts.columnsKey}>
          {columns.map((column) => (
            <div key={column.short}>
              <dt>{column.short}</dt>
              <dd>{column.full}</dd>
            </div>
          ))}
        </dl>
      )}
      {/* On a phone one team's grid is shown at a time: which, is picked here. The choice
          is the screen's own and is no part of what the form sends (it belongs to no form). */}
      {teams.length < 2 ? null : (
        <div className="admin-sheet-tabs" role="radiogroup" aria-label={texts.teamShown}>
          {teams.map((team, index) => (
            <label key={team.teamId}>
              <input
                type="radio"
                name={`${tabsId}-team`}
                form={`${tabsId}-none`}
                value={index}
                defaultChecked={index === shownFirst}
              />
              <span dir="auto">{team.name}</span>
            </label>
          ))}
        </div>
      )}
      {teams.map((team, index) => (
        <section key={team.teamId} className="staff-panel" data-sheet-team={index}>
          <h2 dir="auto">{team.name}</h2>
          {team.rows.length === 0 ? (
            <p className="staff-quiet">{texts.noPlayers}</p>
          ) : (
            <div className="ui-table-frame box-score-frame">
              {/* The frame stays still while the grid scrolls in it, so its far edge can
                  say the grid goes on, as a public table's does (DESIGN.md line 14). */}
              <div
                className="ui-table-wrap box-score-grid"
                role="region"
                aria-label={team.name}
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{texts.player}</th>
                      <th scope="col">{texts.played}</th>
                      {texts.minutes === undefined ? null : (
                        <th scope="col">
                          <abbr title={texts.minutes.full}>{texts.minutes.short}</abbr>
                        </th>
                      )}
                      {texts.columns.map((column) => (
                        <th scope="col" key={column.key}>
                          <abbr title={column.full}>{column.short}</abbr>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {team.rows.map((row) => (
                      <tr key={row.personId}>
                        <th scope="row">{row.heading}</th>
                        <td>
                          <input
                            type="checkbox"
                            name={row.played.field}
                            defaultChecked={
                              refused === undefined
                                ? row.played.saved
                                : refused.typed[row.played.field] !== undefined
                            }
                            disabled={!editable}
                            aria-label={row.played.label}
                          />
                        </td>
                        {row.minutes === undefined ? null : (
                          <td>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              name={row.minutes.field}
                              defaultValue={text(row.minutes)}
                              disabled={!editable}
                              placeholder={emptyMark}
                              aria-label={row.minutes.label}
                              {...marked(row.minutes.field)}
                            />
                          </td>
                        )}
                        {row.stats.map((box) => (
                          <td key={box.field}>
                            <input
                              type="text"
                              inputMode="numeric"
                              autoComplete="off"
                              name={box.field}
                              defaultValue={text(box)}
                              disabled={!editable}
                              placeholder={emptyMark}
                              aria-label={box.label}
                              {...marked(box.field)}
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ))}
      <fieldset id={sheetScoresId} className="staff-panel admin-sheet-scores">
        {/* Each team's label above its own box, at every width (step 2.103): beside the
            boxes, the second box wrapped under the first team's label on a phone. */}
        <div className="staff-scores">
          {teams.map((team) => (
            <div key={team.score.field} className="admin-sheet-score">
              <label className="staff-field" data-size="figure">
                <span>{team.score.label}</span>
                <input
                  type="text"
                  name={team.score.field}
                  inputMode="numeric"
                  autoComplete="off"
                  defaultValue={text(team.score)}
                  disabled={!editable}
                  {...scoreMarks(team)}
                />
              </label>
              {editable && props.points !== undefined ? (
                <PlayersPoints
                  id={pointsId(team)}
                  team={{
                    scoreField: team.score.field,
                    personIds: team.rows.map((row) => row.personId),
                  }}
                  line={props.points.line}
                  emptyLine={props.points.emptyLine}
                  drawn={drawn}
                />
              ) : null}
            </div>
          ))}
        </div>
        {editable ? <p className="staff-quiet">{texts.scoreHelp}</p> : null}
        {editable && props.check !== undefined ? <ScoreCheck {...props.check} /> : null}
        {problem === undefined ? null : (
          <p id={problemId} className="ui-field-error" role="alert">
            {problem}
          </p>
        )}
        {props.saved === undefined ? null : <SaidLine kind="saved">{props.saved}</SaidLine>}
      </fieldset>
      {editable ? (
        <p className="staff-buttons">
          <button type="submit" className="ui-button" data-kind="main">
            {texts.save}
          </button>
        </p>
      ) : null}
    </form>
  );
}
