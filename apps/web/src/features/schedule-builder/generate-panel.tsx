// Admin → Schedule → "Generate a schedule" (P7 §4.1 to §4.3, step 2.74 part 2): the
// generator's inputs, its waiting state, its fairness report and the games that found no
// place, and the games to keep where they are before generating again. The manual way of
// adding rounds and games stays beside it on the same page. The form posts plainly, so it
// works with no script in the page; while a request waits, a script draws the page again.
import type { FairnessIssue, ScheduleGeneration, VenueWithCourts } from '@srleagues/core';
import { randomUUID } from 'node:crypto';
import type { ReactNode } from 'react';
import { locale, t } from '../../server/messages.ts';
import { generateScheduleAction } from './actions.ts';
import { generateAnchor } from './generate-anchor.ts';
import { generationRules, unavailableField } from './generate-request.ts';
import { RefreshWhileGenerating } from './refresh-while-generating.tsx';

/** A game of the draft that can be kept where it is, as the list names it. */
export type LockableGame = { readonly id: string; readonly text: string };

type Team = { readonly id: string; readonly name: string };

const days = [0, 1, 2, 3, 4, 5, 6] as const;
/** A day of the week in the viewer's words: 0 is Sunday, as the generator counts. */
const dayName = (day: number): string =>
  new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2023, 0, 1 + day)),
  );

function issueText(issue: FairnessIssue, name: (id: string) => string): string {
  switch (issue.rule) {
    case 'no-team-twice-in-one-day':
      return t('schedule.admin.generate.issue.twiceInOneDay', {
        team: name(issue.teamId),
        date: issue.date,
      });
    case 'spread-early-and-late-slots':
      return t(
        issue.slot === 'early'
          ? 'schedule.admin.generate.issue.early'
          : 'schedule.admin.generate.issue.late',
        { team: name(issue.teamId), count: String(issue.count), games: String(issue.games) },
      );
    case 'balance-home-and-away':
      return t('schedule.admin.generate.issue.homeAway', {
        team: name(issue.teamId),
        home: String(issue.home),
        away: String(issue.away),
      });
    case 'avoid-same-matchup-two-weeks-running':
      return t('schedule.admin.generate.issue.twoWeeksRunning', {
        team: name(issue.teamIds[0]),
        other: name(issue.teamIds[1]),
      });
    case 'keep-games-within-division':
      return t('schedule.admin.generate.issue.acrossDivisions', {
        team: name(issue.teamIds[0]),
        other: name(issue.teamIds[1]),
      });
    case 'times-each-pair':
      return t('schedule.admin.generate.issue.timesEachPair', {
        team: name(issue.teamIds[0]),
        other: name(issue.teamIds[1]),
        actual: String(issue.actual),
        expected: String(issue.expected),
      });
    case 'games-per-team':
      return t('schedule.admin.generate.issue.gamesPerTeam', {
        team: name(issue.teamId),
        actual: String(issue.actual),
        expected: String(issue.expected),
      });
    case 'team-unavailable-date':
      return t('schedule.admin.generate.issue.unavailable', {
        team: name(issue.teamId),
        date: issue.date,
      });
  }
}

function Outcome({
  generation,
  name,
  checkAgain,
}: {
  readonly generation: ScheduleGeneration;
  readonly name: (id: string) => string;
  readonly checkAgain: string;
}) {
  if (generation.status === 'waiting') {
    return (
      <div role="status" data-generation="waiting">
        <p>{t('schedule.admin.generate.waiting')}</p>
        <p>
          <a href={checkAgain}>{t('schedule.admin.generate.checkAgain')}</a>{' '}
          {t('schedule.admin.generate.waitingStuck')}
        </p>
        <RefreshWhileGenerating />
      </div>
    );
  }
  if (generation.status === 'failed') {
    const code = generation.failure?.code ?? 'change-refused';
    return (
      <p role="status" data-generation="failed">
        {t('schedule.admin.generate.failed', {
          reason: t(`error.scheduling.generate_schedule.${code}`),
        })}
      </p>
    );
  }
  const report = generation.report;
  const unplaced = generation.unplaced ?? [];
  return (
    <div role="status" data-generation="done">
      <p>{t('schedule.admin.generate.done')}</p>
      {unplaced.length === 0 ? null : (
        <>
          <p data-unplaced-count={unplaced.length}>
            {t.plural('schedule.admin.generate.unplaced', unplaced.length)}
          </p>
          <ul data-unplaced="">
            {unplaced.map((p, i) => (
              <li key={`${p.homeTeamId}-${p.awayTeamId}-${i}`}>
                {t('schedule.admin.gameVs', { away: name(p.awayTeamId), home: name(p.homeTeamId) })}
              </li>
            ))}
          </ul>
        </>
      )}
      {report === undefined ? null : (
        <details data-fairness-report="">
          <summary>{t('schedule.admin.generate.report')}</summary>
          <div className="staff-table-wrap">
            <table className="staff-table">
              <thead>
                <tr>
                  <th scope="col">{t('schedule.admin.generate.report.team')}</th>
                  <th scope="col">{t('schedule.admin.generate.report.games')}</th>
                  <th scope="col">{t('schedule.admin.generate.report.home')}</th>
                  <th scope="col">{t('schedule.admin.generate.report.away')}</th>
                  <th scope="col">{t('schedule.admin.generate.report.early')}</th>
                  <th scope="col">{t('schedule.admin.generate.report.late')}</th>
                </tr>
              </thead>
              <tbody>
                {report.teams.map((row) => (
                  <tr key={row.teamId} data-report-team={row.teamId}>
                    <th scope="row">{name(row.teamId)}</th>
                    <td>{row.games}</td>
                    <td>{row.home}</td>
                    <td>{row.away}</td>
                    <td>{row.early}</td>
                    <td>{row.late}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.issues.length === 0 ? (
            <p data-fairness-issues="0">{t('schedule.admin.generate.reportNone')}</p>
          ) : (
            <ul data-fairness-issues={report.issues.length}>
              {report.issues.map((issue, i) => (
                <li key={i}>{issueText(issue, name)}</li>
              ))}
            </ul>
          )}
        </details>
      )}
    </div>
  );
}

export function GeneratePanel({
  generation,
  teams,
  venues,
  games,
  basisFields,
  venuesHref,
  checkAgain,
  open,
}: {
  readonly generation: ScheduleGeneration | null;
  /** The season's teams a game can be generated for (not in the bin, not left). */
  readonly teams: readonly Team[];
  readonly venues: readonly VenueWithCourts[];
  /** The draft's games that can be kept where they are (not live, final or forfeited). */
  readonly games: readonly LockableGame[];
  /** The grid's basis fields: the season, the draft and its version, the one-time token. */
  readonly basisFields: ReactNode;
  readonly venuesHref: string;
  /** This page's own address, to look again while a request waits. */
  readonly checkAgain: string;
  /** The form starts open (a season with no rounds yet). */
  readonly open: boolean;
}) {
  const allNames = new Map(teams.map((team) => [team.id, team.name]));
  const name = (id: string) => allNames.get(id) ?? t('schedule.admin.generate.unknownTeam');
  const places = venues
    .filter((venue) => !venue.binned)
    .flatMap((venue) =>
      venue.courts
        .filter((court) => !court.binned)
        .map((court) => ({
          value: `${venue.id}|${court.name}`,
          text: t('schedule.admin.gameWhere', { venue: venue.name, court: court.name }),
        })),
    );
  const asked = generation?.inputs;
  const chosenPlaces = new Set(
    asked === undefined
      ? places.map((p) => p.value)
      : asked.courts.map((c) => `${c.venueId}|${c.court}`),
  );
  const locked = new Set(asked?.lockedGameIds ?? []);
  const unavailable = (teamId: string) =>
    (asked?.unavailableDates ?? []).filter((u) => u.teamId === teamId).map((u) => u.date);
  const ruleOn = (rule: (typeof generationRules)[number]) =>
    asked === undefined ? rule !== 'keepGamesWithinDivision' : asked.rules[rule];
  const howMuch = asked?.howMuch ?? { kind: 'times-each-pair' as const, times: 1 };
  const again = generation !== null;

  return (
    <section className="staff-panel" aria-labelledby={generateAnchor} data-generate="">
      <h2 id={generateAnchor}>{t('schedule.admin.generate.heading')}</h2>
      <p className="staff-quiet">{t('schedule.admin.generate.intro')}</p>
      {places.length === 0 ? (
        // A league with no venue (or no court): what to add first, and where.
        <p data-generate-no-place="">
          {t('schedule.admin.generate.noPlace')}{' '}
          <a href={venuesHref}>{t('schedule.admin.generate.noPlaceLink')}</a>
        </p>
      ) : (
        <>
          {generation === null ? null : (
            <Outcome generation={generation} name={name} checkAgain={checkAgain} />
          )}
          <details open={open} data-generate-form="">
            <summary>
              {again ? t('schedule.admin.generate.again') : t('schedule.admin.generate.open')}
            </summary>
            <form action={generateScheduleAction} className="staff-form">
              {basisFields}
              <input type="hidden" name="generationId" value={randomUUID()} />
              <input
                type="hidden"
                name="arrangement"
                value={asked === undefined ? 0 : (asked.arrangement + 1) % 1_000_000}
              />
              <p className="ui-field">
                <label htmlFor="generate-first-date">
                  {t('schedule.admin.generate.firstDate')}
                </label>
                <input
                  id="generate-first-date"
                  name="firstDate"
                  type="date"
                  required
                  defaultValue={asked?.firstDate ?? ''}
                />
              </p>
              <p className="ui-field">
                <label htmlFor="generate-last-date">{t('schedule.admin.generate.lastDate')}</label>
                <input
                  id="generate-last-date"
                  name="lastDate"
                  type="date"
                  required
                  defaultValue={asked?.lastDate ?? ''}
                />
              </p>
              <fieldset>
                <legend>{t('schedule.admin.generate.playingDays')}</legend>
                {days.map((day) => (
                  <label key={day} className="staff-check">
                    <input
                      type="checkbox"
                      name="playingDay"
                      value={day}
                      defaultChecked={asked?.playingDays.includes(day) ?? false}
                    />{' '}
                    {dayName(day)}
                  </label>
                ))}
              </fieldset>
              <p className="ui-field">
                <label htmlFor="generate-times">{t('schedule.admin.generate.times')}</label>
                <input
                  id="generate-times"
                  name="times"
                  type="text"
                  maxLength={400}
                  aria-describedby="generate-times-help"
                  defaultValue={asked?.times.join(', ') ?? ''}
                />
                <span id="generate-times-help" className="ui-field-help">
                  {t('schedule.admin.generate.timesHelp')}
                </span>
              </p>
              <fieldset>
                <legend>{t('schedule.admin.generate.courts')}</legend>
                {places.map((place) => (
                  <label key={place.value} className="staff-check">
                    <input
                      type="checkbox"
                      name="court"
                      value={place.value}
                      defaultChecked={chosenPlaces.has(place.value)}
                    />{' '}
                    {place.text}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>{t('schedule.admin.generate.howMuch')}</legend>
                <label className="staff-check">
                  <input
                    type="radio"
                    name="howMuch"
                    value="times-each-pair"
                    defaultChecked={howMuch.kind === 'times-each-pair'}
                  />{' '}
                  {t('schedule.admin.generate.timesEachPair')}
                </label>
                <input
                  name="timesEachPair"
                  type="number"
                  min={1}
                  aria-label={t('schedule.admin.generate.timesEachPair')}
                  defaultValue={howMuch.kind === 'times-each-pair' ? howMuch.times : 1}
                />
                <label className="staff-check">
                  <input
                    type="radio"
                    name="howMuch"
                    value="games-per-team"
                    defaultChecked={howMuch.kind === 'games-per-team'}
                  />{' '}
                  {t('schedule.admin.generate.gamesPerTeam')}
                </label>
                <input
                  name="gamesPerTeam"
                  type="number"
                  min={1}
                  aria-label={t('schedule.admin.generate.gamesPerTeam')}
                  defaultValue={howMuch.kind === 'games-per-team' ? howMuch.games : ''}
                />
              </fieldset>
              <p className="ui-field">
                <label htmlFor="generate-skip-dates">
                  {t('schedule.admin.generate.skipDates')}
                </label>
                <textarea
                  id="generate-skip-dates"
                  name="skipDates"
                  rows={2}
                  maxLength={4400}
                  aria-describedby="generate-skip-help"
                  defaultValue={asked?.skipDates.join(', ') ?? ''}
                />
                <span id="generate-skip-help" className="ui-field-help">
                  {t('schedule.admin.generate.datesHelp')}
                </span>
              </p>
              <fieldset>
                <legend>{t('schedule.admin.generate.rules')}</legend>
                {generationRules.map((rule) => (
                  <label key={rule} className="staff-check">
                    <input type="checkbox" name="rule" value={rule} defaultChecked={ruleOn(rule)} />{' '}
                    {t(`schedule.admin.generate.rule.${rule}`)}
                  </label>
                ))}
              </fieldset>
              <details data-team-requests="">
                <summary>{t('schedule.admin.generate.requests')}</summary>
                <p className="ui-field-help">{t('schedule.admin.generate.datesHelp')}</p>
                {teams.map((team) => (
                  <p key={team.id} className="ui-field">
                    <label htmlFor={unavailableField(team.id)}>
                      {t('schedule.admin.generate.requestFor', { team: team.name })}
                    </label>
                    <input
                      id={unavailableField(team.id)}
                      name={unavailableField(team.id)}
                      type="text"
                      maxLength={2200}
                      defaultValue={unavailable(team.id).join(', ')}
                    />
                  </p>
                ))}
              </details>
              {games.length === 0 ? null : (
                <details data-locks="" open={locked.size > 0}>
                  <summary>{t('schedule.admin.generate.locks')}</summary>
                  <p className="ui-field-help">{t('schedule.admin.generate.locksHelp')}</p>
                  {games.map((game) => (
                    <label key={game.id} className="staff-check">
                      <input
                        type="checkbox"
                        name="lock"
                        value={game.id}
                        data-lock={game.id}
                        defaultChecked={locked.has(game.id)}
                      />{' '}
                      {game.text}
                    </label>
                  ))}
                </details>
              )}
              {again ? (
                <p className="ui-field-help">{t('schedule.admin.generate.againNote')}</p>
              ) : null}
              <p className="staff-buttons">
                <button
                  type="submit"
                  className="ui-button"
                  data-kind="primary"
                  data-generate-submit=""
                >
                  {again ? t('schedule.admin.generate.again') : t('schedule.admin.generate.submit')}
                </button>
              </p>
            </form>
          </details>
        </>
      )}
    </section>
  );
}
