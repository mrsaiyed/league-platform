// Admin → Schedule → "Move several games" (step 2.237, P7 §4.3): tick games, choose the
// round they go to (and, if wanted, one day for all of them), and save once; the moves are
// one edit of the draft (scheduling.move_draft_games), all or none. The form posts plainly,
// so it works with no script in the page; a refusal opens it again with every game still
// ticked, the round and the day as chosen, and the reason beside the button.
import type { ReactNode } from 'react';
import { t } from '../../server/messages.ts';
import { IntoView } from '../list-forms/index.ts';
import { moveGamesAction } from './actions.ts';
import { moveGamesAnchor } from './grid-answer.ts';
import { moveGameField } from './run-schedule-action.ts';

/** A round the games can go to, as the grid names it. */
export type MoveTarget = { readonly id: string; readonly title: string };

/** The games of one round (null: no round) that can be moved, as the list names them. */
export type MoveGroup = {
  readonly roundId: string | null;
  readonly title: string;
  readonly games: readonly { readonly id: string; readonly text: string }[];
};

/** What a refused move held, and why, so the form opens again as it was. */
export type MoveRefusal = {
  readonly gameIds: readonly string[];
  readonly roundId: string;
  readonly date: string;
  readonly text: string;
};

export function MoveGamesPanel({
  targets,
  groups,
  basisFields,
  refused,
  saved,
}: {
  readonly targets: readonly MoveTarget[];
  readonly groups: readonly MoveGroup[];
  readonly basisFields: ReactNode;
  readonly refused: MoveRefusal | undefined;
  /** "Saved", said here after a move (null when there is none). */
  readonly saved: ReactNode;
}) {
  const ticked = new Set(refused?.gameIds ?? []);
  return (
    <section
      className="staff-panel"
      aria-labelledby={`${moveGamesAnchor}-heading`}
      id={moveGamesAnchor}
      data-move-games=""
    >
      <h2 id={`${moveGamesAnchor}-heading`}>{t('schedule.admin.moveGames')}</h2>
      {saved}
      <details open={refused !== undefined ? true : undefined} data-move-games-form="">
        <summary>{t('schedule.admin.moveGamesOpen')}</summary>
        <form action={moveGamesAction} className="staff-form">
          {basisFields}
          <p className="ui-field-help">{t('schedule.admin.moveGamesHelp')}</p>
          {groups.map((group) => (
            // Folded round by round, so a season of 300 games stays a short list; a round
            // with a game ticked opens.
            <details
              key={group.roundId ?? ''}
              data-move-games-round={group.roundId ?? ''}
              open={group.games.some((g) => ticked.has(g.id)) ? true : undefined}
            >
              <summary>
                {t('schedule.admin.moveGamesRound', {
                  round: group.title,
                  count: String(group.games.length),
                })}
              </summary>
              {group.games.map((game) => (
                <label key={game.id} className="staff-check">
                  <input
                    type="checkbox"
                    name={moveGameField}
                    value={game.id}
                    data-move-game={game.id}
                    defaultChecked={ticked.has(game.id)}
                  />{' '}
                  {game.text}
                </label>
              ))}
            </details>
          ))}
          <label className="staff-field">
            <span>{t('schedule.admin.moveGamesTo')}</span>
            <select name="moveTo" defaultValue={refused?.roundId ?? targets[0]?.id ?? ''}>
              {targets.map((target) => (
                <option key={target.id} value={target.id}>
                  {target.title}
                </option>
              ))}
              <option value="">{t('schedule.admin.noRound')}</option>
            </select>
          </label>
          <label className="staff-field">
            <span>{t('schedule.admin.moveGamesDate')}</span>
            <input type="date" name="moveDate" defaultValue={refused?.date ?? ''} />
          </label>
          <p className="ui-field-help">{t('schedule.admin.moveGamesDateHelp')}</p>
          {refused === undefined ? null : (
            <IntoView
              words={refused.text}
              marks={{ className: 'ui-field-error', role: 'alert', 'data-notice': 'problem' }}
            >
              {refused.text}
            </IntoView>
          )}
          <p className="staff-buttons">
            <button type="submit" className="ui-button" data-kind="primary">
              {t('schedule.admin.moveGamesSubmit')}
            </button>
          </p>
        </form>
      </details>
    </section>
  );
}
