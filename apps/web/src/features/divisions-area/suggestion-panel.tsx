// "Suggest divisions by distance" on Season → Divisions (step 2.358; design divisions-by-place
// §6 and pictures 3 and 4; S-407, S-414, S-417, S-418; T-1140): how many and whether sizes
// stay even, the line comparing the longest trip today with the suggested one, the dot picture
// in the suggested colors (2.357's, not a second one), then each suggested group as a card
// with its trips and its teams, each with where it comes from, Move and Pin. Suggest again
// keeps the pinned and the hand-moved. Nothing changes until Use these divisions, one save.
// Every word of a division is the league's own (S-418); every control works with scripts off.
import { aboutMiles, roughTimeByCar } from '@srleagues/site';
import type { DivisionRecord, DivisionsSuggested } from '@srleagues/core';
import { t, type TextKey } from '../../server/messages.ts';
import { ListForm } from '../list-forms/index.ts';
import { applyDivisionSuggestionAction } from './actions.ts';
import { DivisionsPicture } from './divisions-picture.tsx';
import { divisionColor, layOutDots } from './dot-picture.ts';
import {
  suggestAgain,
  suggestionAddress,
  suggestionSearch,
  type SuggestionState,
} from './suggestion-state.ts';

/** The name each group is shown and saved with: its division's, or the next free number. */
export function groupNames(
  suggested: DivisionsSuggested,
  level: readonly DivisionRecord[],
): Map<string, string> {
  const names = new Map<string, string>();
  const taken = new Set(level.map((d) => d.name.toLowerCase()));
  let number = level.length;
  for (const group of suggested.groups) {
    if (group.name !== null) {
      names.set(group.key, group.name);
      continue;
    }
    let name: string;
    do {
      number += 1;
      name = t('adminDivisions.suggest.newName', { number: String(number) });
    } while (taken.has(name.toLowerCase()));
    taken.add(name.toLowerCase());
    names.set(group.key, name);
  }
  return names;
}

export function SuggestionPanel({
  suggested,
  level,
  state,
  page,
  hidden,
  refused,
  longTripHref,
}: {
  readonly suggested: DivisionsSuggested;
  readonly level: readonly DivisionRecord[];
  readonly state: SuggestionState;
  /** The divisions page's address, its season in it. */
  readonly page: string;
  readonly hidden: (more?: Readonly<Record<string, string>>) => Record<string, string>;
  /** Why the last Use these divisions saved nothing, or undefined. */
  readonly refused: string | undefined;
  /** The league setting "A long trip is over", the settings card's row links to it. */
  readonly longTripHref: string;
}) {
  const names = groupNames(suggested, level);
  const fromName = (id: string | null) => level.find((d) => d.id === id)?.name ?? null;
  const keyOf = (teamId: string) =>
    suggested.groups.find((g) => g.teams.some((team) => team.teamId === teamId))?.key;
  const pageUrl = new URL(page, 'http://here');
  const pageSearch = [...pageUrl.searchParams];
  const stateFields = (s: SuggestionState, leave: readonly string[] = []) =>
    [...pageSearch, ...suggestionSearch(s)].filter(([name]) => !leave.includes(name));
  const legend = suggested.groups.map((group, place) => ({
    id: group.key,
    name: names.get(group.key) ?? '',
    color: divisionColor(group.color, place),
  }));
  const picture = layOutDots(
    suggested.groups.flatMap((group, place) =>
      group.teams.flatMap((team) =>
        team.point === null
          ? []
          : [{ ...team, point: team.point, color: legend[place]?.color ?? '' }],
      ),
    ),
  );
  const placed = suggested.groups.flatMap((g) => g.teams);
  const eachCount = Math.ceil(placed.length / Math.max(1, state.count));
  // Where today's longest trip is: the division both its teams are in now.
  const todayDivision =
    suggested.todayLongest === null
      ? null
      : fromName(
          placed.find((x) => x.name === suggested.todayLongest?.fromName)?.fromDivisionId ?? null,
        );
  const worst = Math.max(0, ...suggested.groups.map((g) => g.longest?.miles ?? 0));
  const refusedKey = (
    refused === 'team-has-games' ||
    refused === 'changed-since-read' ||
    refused === 'division-name-taken'
      ? `adminDivisions.suggest.refused.${refused}`
      : 'adminDivisions.suggest.refused.other'
  ) as TextKey;
  const plan = JSON.stringify({
    groups: suggested.groups.map((g) => ({
      divisionId: g.divisionId,
      ...(g.divisionId === null ? { name: names.get(g.key) } : {}),
      teamIds: g.teams.map((team) => team.teamId),
    })),
    teams: suggested.basis.teams,
    divisions: suggested.basis.divisions,
  });
  return (
    <section
      id="suggest"
      className="staff-panel admin-suggest"
      aria-labelledby="suggest-title"
      data-suggestion=""
    >
      <h2 id="suggest-title">{t('adminDivisions.suggest.title')}</h2>
      <p>{t('adminDivisions.suggest.intro')}</p>
      {refused === undefined ? null : (
        <p className="admin-suggest-refused" role="alert" data-suggestion-refused={refused}>
          {t(refusedKey)}
        </p>
      )}
      <form method="get" action={pageUrl.pathname} className="admin-suggest-ask">
        {stateFields(state, ['count', 'even', 'arr', 'move', 'pin']).map(([name, value], i) => (
          <input key={`${name}-${i}`} type="hidden" name={name} value={value} />
        ))}
        <input type="hidden" name="even" value="0" />
        <ul className="admin-suggest-rows">
          <li>
            <label htmlFor="suggest-count" className="admin-suggest-what">
              {t('adminDivisions.suggest.count')}
            </label>
            <input
              id="suggest-count"
              type="number"
              name="count"
              min={2}
              max={200}
              defaultValue={state.count}
              data-suggest-count=""
            />
          </li>
          <li>
            <label htmlFor="suggest-even" className="admin-suggest-what">
              {t('adminDivisions.suggest.even')}
              <small>{t.plural('adminDivisions.suggest.evenEach', eachCount)}</small>
            </label>
            <input
              id="suggest-even"
              type="checkbox"
              role="switch"
              name="even"
              value="1"
              className="admin-suggest-switch"
              defaultChecked={state.evenSizes}
            />
          </li>
          <li>
            <span className="admin-suggest-what">{t('adminDivisions.suggest.longTripLabel')}</span>
            <a href={longTripHref} data-suggest-long-trip="">
              {t('adminDivisions.suggest.longTripFigure', {
                figure: String(suggested.longTripMiles),
              })}
            </a>
          </li>
        </ul>
        <button type="submit" className="ui-button" data-suggest-make="">
          {t('adminDivisions.suggest.make')}
        </button>
      </form>
      {suggested.problem !== null ? (
        <p role="alert" data-suggestion-problem={suggested.problem}>
          {t(`adminDivisions.suggest.problem.${suggested.problem}` as TextKey)}
        </p>
      ) : (
        <>
          {suggested.todayLongest === null ? null : (
            <div className="admin-suggest-card admin-suggest-compare">
              <p data-suggest-compare="">
                <strong>
                  {t('adminDivisions.suggest.compare', {
                    today: aboutMiles(t, suggested.todayLongest.miles),
                    suggested: aboutMiles(t, worst),
                  })}
                </strong>
              </p>
              {todayDivision === null ? null : (
                <p data-suggest-today="">
                  {t('adminDivisions.suggest.today', {
                    from: suggested.todayLongest.fromName,
                    to: suggested.todayLongest.toName,
                    name: todayDivision,
                  })}
                </p>
              )}
            </div>
          )}
          <DivisionsPicture picture={picture} legend={legend} />
          <h3>{t('adminDivisions.suggest.groups')}</h3>
          <div className="admin-suggest-groups">
            {suggested.groups.map((group, place) => {
              const name = names.get(group.key) ?? '';
              const others = suggested.groups.filter((g) => g.key !== group.key);
              return (
                <article
                  key={group.key}
                  className="admin-suggest-group"
                  data-suggested-group={name}
                  style={{ borderInlineStartColor: legend[place]?.color }}
                >
                  <h4>
                    {name}
                    <span className="admin-suggest-pill">
                      {t.plural('adminDivisions.suggest.teams', group.teams.length)}
                    </span>
                  </h4>
                  {group.longest === null || group.usualMiles === null ? null : (
                    <p data-group-trips="">
                      {t('adminDivisions.suggest.longest', {
                        miles: aboutMiles(t, group.longest.miles),
                        time: roughTimeByCar(t, group.longest.miles),
                        usual: aboutMiles(t, group.usualMiles),
                      })}
                    </p>
                  )}
                  {group.longest !== null && group.longest.miles > suggested.longTripMiles ? (
                    <p className="admin-suggest-past" data-group-past="">
                      <strong>
                        {t('adminDivisions.suggest.pastFigure', {
                          figure: String(suggested.longTripMiles),
                        })}
                      </strong>{' '}
                      {t('adminDivisions.suggest.pastTrip', {
                        from: group.longest.fromName,
                        to: group.longest.toName,
                      })}
                    </p>
                  ) : null}
                  <ul className="admin-suggest-teams">
                    {group.teams.map((team) => {
                      const from =
                        team.fromDivisionId === group.divisionId
                          ? null
                          : fromName(team.fromDivisionId);
                      const pinned = {
                        ...state,
                        pins: [
                          ...state.pins.filter((p) => p.teamId !== team.teamId),
                          { teamId: team.teamId, key: group.key },
                        ],
                      };
                      return (
                        <li key={team.teamId} data-suggested-team={team.name} dir="auto">
                          <span className="admin-suggest-team">
                            {team.name}
                            {from === null ? null : (
                              <small data-team-from="">
                                {t('adminDivisions.suggest.from', { name: from })}
                              </small>
                            )}
                            {team.hasGames ? (
                              <small data-team-stays="">
                                {t('adminDivisions.suggest.hasGames')}
                              </small>
                            ) : null}
                            {team.pinned ? (
                              <small data-team-pinned="">
                                {t('adminDivisions.suggest.pinned')}
                              </small>
                            ) : null}
                          </span>
                          {team.hasGames || others.length === 0 ? null : (
                            <span className="admin-suggest-actions">
                              <details className="admin-suggest-move" data-move="">
                                <summary
                                  className="ui-button"
                                  data-kind="quiet"
                                  aria-label={t('adminDivisions.suggest.moveTo', {
                                    team: team.name,
                                  })}
                                >
                                  {t('adminDivisions.suggest.move')}
                                </summary>
                                <form method="get" action={pageUrl.pathname} data-move-form="">
                                  {stateFields(state).map(([n, v], i) => (
                                    <input key={`${n}-${i}`} type="hidden" name={n} value={v} />
                                  ))}
                                  <input type="hidden" name="moveTeam" value={team.teamId} />
                                  <select
                                    name="moveTo"
                                    aria-label={t('adminDivisions.suggest.moveTo', {
                                      team: team.name,
                                    })}
                                  >
                                    {others.map((g) => (
                                      <option key={g.key} value={g.key}>
                                        {names.get(g.key)}
                                      </option>
                                    ))}
                                  </select>
                                  <button type="submit" className="ui-button" data-kind="quiet">
                                    {t('adminDivisions.suggest.go')}
                                  </button>
                                </form>
                              </details>
                              {team.pinned ? null : (
                                <a
                                  className="ui-button"
                                  data-kind="quiet"
                                  data-pin=""
                                  aria-label={t('adminDivisions.suggest.pin', { team: team.name })}
                                  href={`${suggestionAddress(page, pinned)}#suggest`}
                                >
                                  {t('adminDivisions.suggest.pinButton')}
                                </a>
                              )}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })}
          </div>
          {suggested.emptied.map((id) => (
            <p key={id} data-suggest-empty="">
              {t('adminDivisions.suggest.empty', { name: fromName(id) ?? '' })}
            </p>
          ))}
          {suggested.leftOut.length === 0 ? null : (
            <p data-suggest-left-out="">
              {t('adminDivisions.suggest.leftOut', {
                names: suggested.leftOut.map((l) => l.name).join(', '),
              })}
            </p>
          )}
          <p data-suggest-moved="">
            <strong>{t.plural('adminDivisions.suggest.moved', suggested.moved.length)}</strong>{' '}
            {t('adminDivisions.suggest.nothingYet')}
          </p>
          <div className="admin-suggest-buttons">
            <ListForm
              name="use-suggestion"
              label={t('adminDivisions.suggest.use')}
              action={applyDivisionSuggestionAction}
              permalink={`${suggestionAddress(page, state)}#suggest`}
              hidden={hidden({ plan, back: suggestionAddress(page, state) })}
              button={t('adminDivisions.suggest.use')}
              kind="main"
            />
            <a
              className="ui-button"
              data-suggest-again=""
              href={`${suggestionAddress(page, suggestAgain(state, keyOf))}#suggest`}
            >
              {t('adminDivisions.suggest.again')}
            </a>
            <a className="ui-button" data-kind="quiet" href={page}>
              {t('adminDivisions.suggest.cancel')}
            </a>
          </div>
        </>
      )}
    </section>
  );
}
