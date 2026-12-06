import {
  getFixtureImport,
  getPeopleImport,
  leagueUrl,
  listFixtureImports,
  type FixtureImportView,
  type PastFixtureImport,
} from '@srleagues/core';
import { EmptyPanel, PageHead } from '@srleagues/ui';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import type { ImportNames } from '../../server/fixture-import-ports.ts';
import {
  leagueClockText,
  leagueDayText,
  momentText,
  timesAreText,
  type LeagueTimes,
} from '../../server/game-when.ts';
import { leagueLocked } from '../../server/league-locked.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { locale, t } from '../../server/messages.ts';
import { IntoView, takeNotice } from '../list-forms/index.ts';
import { StaffTrail } from '../staff/index.ts';
import {
  applyImportAction,
  discardImportAction,
  undoImportAction,
  recordScoresAction,
  uploadFixturesAction,
  uploadPeopleAction,
} from './actions.ts';
import { PeopleImportReport } from './people-import-report.tsx';
import { first, importNotice, type SearchParams } from './import-notice.ts';
import { scoreLines } from './imported-scores.ts';
import { maxUploadBytes } from './run-import-action.ts';
import { rowLine } from './row-line.ts';
import { fixturesTemplatePath, peopleTemplatePath } from './template.ts';

/** The import's size limit in the page's words, from the limit itself so it cannot drift. */
const sizeLimitText = new Intl.NumberFormat(locale, {
  style: 'unit',
  unit: 'kilobyte',
  maximumFractionDigits: 0,
}).format(maxUploadBytes / 1000);

const columnList = new Intl.ListFormat(locale, { style: 'short', type: 'unit' });
const rowList = new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' });

/** The hidden fields every step on an import carries: the league's route value, which import. */
function ImportFields({
  league,
  view,
}: {
  readonly league: string;
  readonly view: FixtureImportView;
}) {
  return (
    <>
      <input type="hidden" name="league" value={league} />
      <input type="hidden" name="importId" value={view.id} />
      <input type="hidden" name="version" value={view.version} />
    </>
  );
}

function ProblemList({ view }: { readonly view: FixtureImportView }) {
  const count = view.problems.length + view.omittedProblems;
  if (count === 0) return null;
  return (
    <section aria-labelledby="import-problems">
      <h2 id="import-problems">{t.plural('admin.import.problemsTitle', count)}</h2>
      <p>{t('admin.import.problemsHelp')}</p>
      <ul>
        {view.problems.map((p, n) => (
          <li key={`${p.rowNumber}-${n}`}>{rowLine(p.rowNumber, p.message)}</li>
        ))}
      </ul>
      {view.omittedProblems > 0 ? (
        <p>{t.plural('admin.import.moreProblems', view.omittedProblems)}</p>
      ) : null}
      {view.problemsNote === null ? null : <p>{view.problemsNote}</p>}
    </section>
  );
}

function WarningList({ view }: { readonly view: FixtureImportView }) {
  if (view.warnings.length === 0) return null;
  return (
    <section aria-labelledby="import-warnings">
      <h2 id="import-warnings">{t('admin.import.warningsTitle')}</h2>
      <ul>
        {view.warnings.map((w, n) => (
          <li key={`${w.rowNumber}-${n}`}>{rowLine(w.rowNumber, w.message)}</li>
        ))}
      </ul>
    </section>
  );
}

function GameTable({
  view,
  names,
}: {
  readonly view: FixtureImportView;
  readonly names: ImportNames;
}) {
  if (view.games.length === 0) return null;
  const none = t('admin.import.none');
  const already = new Set(view.alreadyScheduled);
  const likely = new Set(view.likelyRepeats);
  return (
    <section aria-labelledby="import-games">
      <h2 id="import-games">{t('admin.import.gamesTitle')}</h2>
      {/* A wide table scrolls by itself at phone width, never the whole page (A-2); the box
          is a named stop for the keyboard, so its arrow keys scroll it too (axe
          scrollable-region-focusable). */}
      <div
        className="staff-table-box"
        role="region"
        aria-label={t('admin.import.gamesTableLabel')}
        tabIndex={0}
      >
        <table className="staff-table">
          <thead>
            <tr>
              <th scope="col">{t('admin.import.col.row')}</th>
              <th scope="col">{t('admin.import.col.date')}</th>
              <th scope="col">{t('admin.import.col.time')}</th>
              <th scope="col">{t('admin.import.col.home')}</th>
              <th scope="col">{t('admin.import.col.away')}</th>
              <th scope="col">{t('admin.import.col.place')}</th>
              <th scope="col">{t('admin.import.col.score')}</th>
            </tr>
          </thead>
          <tbody>
            {view.games.map((g) => {
              const venue = g.venueId === null ? undefined : names.venues[g.venueId];
              const place =
                venue === undefined
                  ? none
                  : g.court === null
                    ? venue
                    : t('admin.import.place', { venue, court: g.court });
              return (
                <tr
                  key={g.rowNumber}
                  data-already-scheduled={already.has(g.rowNumber) ? '' : undefined}
                  data-likely-repeat={likely.has(g.rowNumber) ? '' : undefined}
                >
                  <td>
                    {g.rowNumber}
                    {already.has(g.rowNumber) ? (
                      <span className="staff-quiet"> {t('admin.import.alreadyRow')}</span>
                    ) : null}
                    {likely.has(g.rowNumber) ? (
                      <span className="staff-quiet"> {t('admin.import.likelyRepeatRow')}</span>
                    ) : null}
                  </td>
                  <td>{leagueDayText(g.date, locale)}</td>
                  <td>{g.time === null ? none : leagueClockText(g.time, locale)}</td>
                  <td>{names.teams[g.homeTeamId] ?? none}</td>
                  <td>{names.teams[g.awayTeamId] ?? none}</td>
                  <td>{place}</td>
                  <td>
                    {g.finalScore === null
                      ? none
                      : g.finalScore.overtimePeriods === undefined
                        ? t('admin.import.score', {
                            home: g.finalScore.home,
                            away: g.finalScore.away,
                          })
                        : t.plural('admin.import.scoreOvertime', g.finalScore.overtimePeriods, {
                            home: g.finalScore.home,
                            away: g.finalScore.away,
                          })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {view.gameCount > view.games.length ? (
        <p>{t.plural('admin.import.moreGames', view.gameCount - view.games.length)}</p>
      ) : null}
    </section>
  );
}

function ImportReport({
  league,
  view,
  names,
  reloadHref,
}: {
  readonly league: string;
  readonly view: FixtureImportView;
  readonly names: ImportNames;
  readonly reloadHref: string;
}) {
  return (
    <section aria-labelledby="import-report" className="staff-panel admin-import-report">
      <h2 id="import-report" dir="auto">
        {view.fileName === null
          ? t('admin.import.noFileName')
          : t('admin.import.fileName', { name: view.fileName })}
      </h2>
      <p>{t(`admin.import.status.${view.status}`)}</p>
      {view.status === 'reading' ? (
        <div className="staff-buttons">
          <a className="ui-button" href={reloadHref}>
            {t('admin.import.reload')}
          </a>
          <form action={discardImportAction}>
            <ImportFields league={league} view={view} />
            <button type="submit" className="ui-button" data-kind="danger">
              {t('admin.import.discard')}
            </button>
          </form>
        </div>
      ) : null}
      {view.fileProblem === null ? null : (
        <p className="ui-notice" data-kind="error" role="alert">
          {view.fileProblem}
        </p>
      )}
      {view.status === 'reading' || view.fileProblem !== null ? null : (
        <>
          <p>
            {t.plural('admin.import.rowsRead', view.rowsRead)}{' '}
            {t.plural('admin.import.gamesReady', view.gameCount)}
            {view.scoreCount > 0 ? <> {t.plural('admin.import.scores', view.scoreCount)}</> : null}
            {view.overtimeCount > 0 ? (
              <span data-overtime-scores="">
                {' '}
                {t.plural('admin.import.overtimeScores', view.overtimeCount)}
              </span>
            ) : null}
          </p>
          {view.columnsFound.length > 0 ? (
            <p>{t('admin.import.columns', { columns: columnList.format(view.columnsFound) })}</p>
          ) : null}
        </>
      )}
      {view.status === 'ready' && view.roundsToAdd.length > 0 ? (
        // The rounds the file names that the draft has not got (step 2.237, S-265).
        <p data-rounds-to-add="">
          {t('admin.import.roundsToAdd', { rounds: columnList.format(view.roundsToAdd) })}
        </p>
      ) : null}
      {view.status === 'ready' && view.alreadyScheduled.length > 0 ? (
        // The file's games the schedule has already, said before anything is added (step 2.166).
        <p className="ui-notice" data-kind="warning" data-already-scheduled="">
          {t.plural('admin.import.alreadyScheduled', view.alreadyScheduled.length, {
            rows: rowList.format(view.alreadyScheduled.map(String)),
          })}
        </p>
      ) : null}
      {view.status === 'ready' && view.likelyRepeats.length > 0 ? (
        // A game the schedule has with home and away the other way round (step 2.326).
        <p className="ui-notice" data-kind="warning" data-likely-repeats="">
          {t.plural('admin.import.likelyRepeats', view.likelyRepeats.length, {
            rows: rowList.format(view.likelyRepeats.map(String)),
          })}
        </p>
      ) : null}
      {view.status === 'ready' ? (
        <form action={applyImportAction} className="staff-form">
          <ImportFields league={league} view={view} />
          <LeaveOutRows rows={[...view.alreadyScheduled, ...view.likelyRepeats]} />
          <p className="staff-buttons">
            <button type="submit" className="ui-button" data-kind="main">
              {t.plural('admin.import.apply', view.gameCount)}
            </button>
          </p>
        </form>
      ) : null}
      {view.status === 'applied' ? (
        <>
          {view.scoresWaiting > 0 ? (
            <p>{t.plural('admin.import.scoresWaiting', view.scoresWaiting)}</p>
          ) : null}
          {view.scoresRecorded > 0 ? (
            <p>{t.plural('admin.import.scoresRecorded', view.scoresRecorded)}</p>
          ) : null}
          <p className="staff-quiet">{t('admin.import.undoHelp')}</p>
          <form action={undoImportAction} className="staff-form">
            <ImportFields league={league} view={view} />
            <p className="staff-buttons">
              <button type="submit" className="ui-button">
                {t('admin.import.undo')}
              </button>
            </p>
          </form>
        </>
      ) : null}
      <ProblemList view={view} />
      <WarningList view={view} />
      <GameTable view={view} names={names} />
    </section>
  );
}

/**
 * The rows the preview named as already in the schedule or a likely repeat, each kept unless
 * ticked (step 2.326, S-351), with one box for them all. A plain form: it works with scripts off.
 */
function LeaveOutRows({ rows }: { readonly rows: readonly number[] }) {
  if (rows.length === 0) return null;
  const sorted = [...rows].sort((a, b) => a - b);
  return (
    <fieldset className="staff-fields" data-leave-out="">
      <legend>{t('admin.import.leaveOutTitle')}</legend>
      <input type="hidden" name="flagged" value={sorted.join(',')} />
      <label className="staff-check">
        <input type="checkbox" name="leaveOutAll" value="yes" /> {t('admin.import.leaveOutAll')}
      </label>
      {sorted.map((row) => (
        <label key={row} className="staff-check">
          <input type="checkbox" name={`leaveOut-${row}`} value="yes" />{' '}
          {t('admin.import.leaveOut', { row })}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * The season's past fixtures imports (step 2.166): each with its undo while it can still
 * work, or why it no longer can, so the admin can leave the page and come back to undo.
 */
function PastImports({
  league,
  past,
  here,
  times,
}: {
  readonly league: string;
  readonly past: readonly PastFixtureImport[];
  readonly here: string;
  readonly times: LeagueTimes;
}) {
  if (past.length === 0) return null;
  const when = (at: string | null) =>
    at === null ? t('admin.import.none') : momentText(at, times, { withYear: true });
  return (
    <section aria-labelledby="import-past" className="staff-panel" data-past-imports="">
      <h2 id="import-past">{t('admin.import.past.title')}</h2>
      <p className="staff-quiet">{t('admin.import.past.help')}</p>
      <ul className="admin-import-past">
        {past.map((p) => (
          <li key={p.id} data-past-import={p.id} data-undo={p.undo}>
            <p id={`import-past-${p.id}`} dir="auto">
              <strong>
                {p.fileName === null
                  ? t('admin.import.noFileName')
                  : t('admin.import.fileName', { name: p.fileName })}
              </strong>
            </p>
            <p>
              <span>{t.plural('admin.import.past.games', p.gamesAdded)}</span>{' '}
              <span>{t('admin.import.past.applied', { when: when(p.appliedAt) })}</span>
            </p>
            {/* Its final scores not recorded yet, and the way to record them (step 2.336). */}
            {p.scoresWaiting === 0 ? null : (
              <form action={recordScoresAction} className="staff-form">
                <input type="hidden" name="league" value={league} />
                <input type="hidden" name="importId" value={p.id} />
                <p data-scores-waiting={p.scoresWaiting}>
                  {t.plural('admin.import.past.scoresWaiting', p.scoresWaiting)}
                </p>
                <p className="staff-buttons">
                  <button
                    type="submit"
                    className="ui-button"
                    aria-describedby={`import-past-${p.id}`}
                  >
                    {t('admin.import.recordScores')}
                  </button>
                </p>
              </form>
            )}
            {p.undo === 'possible' ? (
              <form action={undoImportAction} className="staff-form">
                <input type="hidden" name="league" value={league} />
                <input type="hidden" name="importId" value={p.id} />
                <input type="hidden" name="version" value={p.version} />
                <p className="staff-buttons">
                  <button
                    type="submit"
                    className="ui-button"
                    aria-describedby={`import-past-${p.id}`}
                  >
                    {t('admin.import.undo')}
                  </button>
                </p>
              </form>
            ) : (
              <p className="staff-quiet">
                {p.undo === 'undone'
                  ? t('admin.import.past.why.undone', { when: when(p.undoneAt) })
                  : t(`admin.import.past.why.${p.undo}`)}
              </p>
            )}
            <p>
              <a href={`${here}?${new URLSearchParams({ import: p.id })}`}>
                {t('admin.import.past.see')}
              </a>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * `/{league}/admin/schedule/import`: upload a fixtures spreadsheet, see the report with every
 * row's problem in plain words, add the games to the schedule draft, and undo that (P7 §4
 * "Also", O-4). The file is read once and never kept or served (T-80).
 */
export async function ImportPage({
  league,
  search,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
}) {
  const view = await loadLeaguePage(league, 'admin', 'schedule');
  const addressee = view.context.league;
  const { fixtureImport } = await webPorts();
  const context = commandContextOf(view.context);
  const season = await fixtureImport.currentSeasonOf(addressee.id);
  const here = leagueUrl(addressee, 'admin-area', { area: 'schedule', subpath: ['import'] });
  const importId = first(search['import']);
  // The step's answer, taken once (T-434): a reload or a typed address says nothing.
  const notice = importNotice(await takeNotice(context, 'import'), importId);
  const found =
    importId === undefined
      ? undefined
      : await getFixtureImport(context, { importId }, fixtureImport.deps);
  const shown = found?.ok === true && found.value.seasonId === season?.id ? found.value : undefined;
  // Not a fixtures import: perhaps a people-and-teams one (step 2.75), on the same screen.
  const foundPeople =
    importId === undefined || found?.ok === true
      ? undefined
      : await getPeopleImport(context, { importId }, fixtureImport.deps);
  const shownPeople =
    foundPeople?.ok === true && foundPeople.value.seasonId === season?.id
      ? foundPeople.value
      : undefined;
  const names =
    shown === undefined ? undefined : await fixtureImport.namesOf(addressee.id, shown.seasonId);
  const draftCount =
    season === undefined ? 0 : await fixtureImport.draftChangeCount(context, season.id);
  const { publicSchedule } = await webPorts();
  const clock = await publicSchedule.clockOf(addressee.id);
  const pastFound =
    season === undefined
      ? undefined
      : await listFixtureImports(context, { seasonId: season.id }, fixtureImport.deps);
  const past = pastFound?.ok === true ? pastFound.value : [];

  return (
    <main className="admin-import">
      <StaffTrail
        steps={[
          {
            href: leagueUrl(addressee, 'admin-area', { area: 'schedule' }),
            label: t('admin.area.schedule'),
          },
        ]}
        here={t('admin.import.title')}
      />
      <PageHead title={t('admin.import.title')} sub={t('admin.import.intro')} />
      {notice === undefined ? null : (
        <IntoView
          tag="div"
          words={`${notice.key} ${notice.clashes ?? ''} ${notice.scores === undefined ? '' : scoreLines(notice.scores).join(' ')}`}
          marks={{
            className: 'ui-notice',
            'data-kind': notice.problem ? 'error' : 'saved',
            role: notice.problem ? 'alert' : 'status',
          }}
        >
          <p>{t(notice.key, { size: sizeLimitText })}</p>
          {notice.clashes === undefined ? null : (
            <p>{t.plural('admin.import.clashes', notice.clashes)}</p>
          )}
          {notice.scores === undefined
            ? null
            : scoreLines(notice.scores).map((line) => (
                <p key={line} data-recorded-scores="">
                  {line}
                </p>
              ))}
          {notice.rowNumber === undefined ? null : (
            <p data-notice-row={notice.rowNumber}>
              {t('admin.import.error.atRow', { row: notice.rowNumber })}
            </p>
          )}
        </IntoView>
      )}
      {/* An archived or suspended league (step 2.167): no upload, apply, undo or discard,
          which would be refused; the frame says why once. */}
      {leagueLocked(addressee.status) ? null : season === undefined ? (
        <EmptyPanel text={t('admin.import.noSeason')} />
      ) : (
        <>
          {/* Two facts, each on its own line. */}
          <p className="staff-quiet admin-import-facts">
            <span>{t('admin.import.season', { season: season.name })}</span>{' '}
            <span>
              {draftCount === 0
                ? t('admin.import.draftEmpty')
                : t.plural('admin.import.draft', draftCount)}
            </span>
          </p>
          {/* A file's days and times are taken as the league's own: its zone, named once. */}
          <p className="staff-quiet" data-times-zone="">
            {timesAreText({ locale, timeZone: clock.timeZone })}
          </p>
          {importId !== undefined &&
          shown === undefined &&
          shownPeople === undefined &&
          notice?.problem !== true ? (
            <p className="ui-notice" data-kind="error" role="alert">
              {t('admin.import.error.import-not-found')}
            </p>
          ) : null}
          {shown === undefined || names === undefined ? null : (
            <ImportReport
              league={league}
              view={shown}
              names={names}
              reloadHref={`${here}?${new URLSearchParams({ import: shown.id })}`}
            />
          )}
          {shownPeople === undefined ? null : (
            <PeopleImportReport
              league={league}
              view={shownPeople}
              kept={notice?.kept}
              reloadHref={`${here}?${new URLSearchParams({ import: shownPeople.id })}`}
            />
          )}
          <PastImports
            league={league}
            past={past}
            here={here}
            times={{ locale, timeZone: clock.timeZone }}
          />
          <section aria-labelledby="import-upload" className="staff-panel">
            <h2 id="import-upload">
              {shown === undefined ? t('admin.import.upload') : t('admin.import.uploadAnother')}
            </h2>
            <p className="staff-quiet">{t('admin.import.help')}</p>
            <p>
              {/* The same empty file the seed's import fills in (step 2.144, P3). */}
              <a href={fixturesTemplatePath} download data-fixtures-template="">
                {t('admin.import.template')}
              </a>
            </p>
            <form action={uploadFixturesAction} className="staff-form">
              <input type="hidden" name="league" value={league} />
              <label className="staff-field">
                <span>{t('admin.import.fileLabel')}</span>{' '}
                <input type="file" name="file" accept=".csv,text/csv" required />
              </label>
              <p className="staff-buttons">
                <button
                  type="submit"
                  className="ui-button"
                  data-kind={shown === undefined ? 'main' : undefined}
                >
                  {t('admin.import.upload')}
                </button>
              </p>
            </form>
          </section>
          {/* People, teams and their rosters from one file (step 2.75): the same screen. */}
          <section aria-labelledby="people-upload" className="staff-panel" data-people-upload="">
            <h2 id="people-upload">{t('admin.import.people.title')}</h2>
            <p className="staff-quiet">{t('admin.import.people.help')}</p>
            <p>
              <a href={peopleTemplatePath} download data-people-template="">
                {t('admin.import.people.template')}
              </a>
            </p>
            <form action={uploadPeopleAction} className="staff-form">
              <input type="hidden" name="league" value={league} />
              <label className="staff-field">
                <span>{t('admin.import.people.fileLabel')}</span>{' '}
                <input type="file" name="file" accept=".csv,text/csv" required />
              </label>
              <p className="staff-buttons">
                <button type="submit" className="ui-button">
                  {t('admin.import.people.upload')}
                </button>
              </p>
            </form>
          </section>
        </>
      )}
    </main>
  );
}
