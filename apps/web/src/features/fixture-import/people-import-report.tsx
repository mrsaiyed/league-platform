// A people-and-teams import's preview and result on the import screen (step 2.75): what
// applying creates, the rows that may be people already in the league (shown, never merged
// without the admin's choice, S-281), the birth dates to check before adding, and undo.
import type { PeopleImportView } from '@srleagues/core';
import { locale, t } from '../../server/messages.ts';
import { applyPeopleAction, discardImportAction, undoPeopleAction } from './actions.ts';

const nameList = new Intl.ListFormat(locale, { style: 'short', type: 'conjunction' });

function Fields({ league, view }: { readonly league: string; readonly view: PeopleImportView }) {
  return (
    <>
      <input type="hidden" name="league" value={league} />
      <input type="hidden" name="importId" value={view.id} />
      <input type="hidden" name="version" value={view.version} />
    </>
  );
}

export function PeopleImportReport({
  league,
  view,
  reloadHref,
}: {
  readonly league: string;
  readonly view: PeopleImportView;
  readonly reloadHref: string;
}) {
  const none = t('admin.import.none');
  return (
    <section
      aria-labelledby="people-import-report"
      className="staff-panel admin-import-report"
      data-people-import={view.status}
    >
      <h2 id="people-import-report" dir="auto">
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
            <Fields league={league} view={view} />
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
      {view.status === 'ready' ? (
        <>
          <p>
            {t.plural('admin.import.rowsRead', view.rowsRead)}{' '}
            {t.plural('admin.import.people.count', view.peopleCount)}{' '}
            {t.plural('admin.import.people.rosterCount', view.rosterCount)}
          </p>
          {view.teamsToCreate.length > 0 ? (
            <p data-teams-to-create="">
              {t('admin.import.people.teamsToCreate', {
                teams: nameList.format(view.teamsToCreate),
              })}
            </p>
          ) : null}
          <form action={applyPeopleAction} className="staff-form">
            <Fields league={league} view={view} />
            {view.duplicates.length > 0 ? (
              <fieldset data-people-duplicates={view.duplicates.length}>
                <legend>{t('admin.import.people.duplicatesTitle')}</legend>
                <p>{t('admin.import.people.duplicatesHelp')}</p>
                <ul>
                  {view.duplicates.map((d) => (
                    <li key={d.rowNumber} data-duplicate-row={d.rowNumber}>
                      {t('admin.import.people.duplicateRow', {
                        row: d.rowNumber,
                        names: nameList.format(d.matches.map((m) => m.name)),
                      })}
                    </li>
                  ))}
                </ul>
                <label className="staff-field">
                  <input type="radio" name="duplicates" value="use-existing" defaultChecked />{' '}
                  <span>{t('admin.import.people.duplicatesUseExisting')}</span>
                </label>
                <label className="staff-field">
                  <input type="radio" name="duplicates" value="add-new" />{' '}
                  <span>{t('admin.import.people.duplicatesAddNew')}</span>
                </label>
              </fieldset>
            ) : null}
            {view.unlikelyAges.length > 0 ? (
              <fieldset data-unlikely-ages={view.unlikelyAges.length}>
                <legend>{t('admin.import.people.agesTitle')}</legend>
                <ul>
                  {view.unlikelyAges.map((a) => (
                    <li key={a.rowNumber}>
                      {t('admin.import.people.ageRow', { row: a.rowNumber, years: a.years })}
                    </li>
                  ))}
                </ul>
                <label className="staff-field">
                  <input type="checkbox" name="agesConfirmed" value="yes" />{' '}
                  <span>{t('admin.import.people.agesConfirm')}</span>
                </label>
              </fieldset>
            ) : null}
            <p className="staff-buttons">
              <button type="submit" className="ui-button" data-kind="main">
                {t('admin.import.people.apply')}
              </button>
            </p>
          </form>
        </>
      ) : null}
      {view.status === 'applied' ? (
        <>
          <p data-people-created="">
            {t('admin.import.people.created', {
              people: view.created.people,
              teams: view.created.teams,
              entries: view.created.entries,
            })}
          </p>
          <p className="staff-quiet">{t('admin.import.people.undoHelp')}</p>
          <form action={undoPeopleAction} className="staff-form">
            <Fields league={league} view={view} />
            <p className="staff-buttons">
              <button type="submit" className="ui-button">
                {t('admin.import.people.undo')}
              </button>
            </p>
          </form>
        </>
      ) : null}
      {view.problems.length + view.omittedProblems > 0 ? (
        <section aria-labelledby="people-import-problems">
          <h3 id="people-import-problems">
            {t.plural('admin.import.problemsTitle', view.problems.length + view.omittedProblems)}
          </h3>
          <ul>
            {view.problems.map((p, n) => (
              <li key={`${p.rowNumber}-${n}`}>
                {t('admin.import.problemRow', { row: p.rowNumber, message: p.message })}
              </li>
            ))}
          </ul>
          {view.omittedProblems > 0 ? (
            <p>{t.plural('admin.import.moreProblems', view.omittedProblems)}</p>
          ) : null}
        </section>
      ) : null}
      {view.status === 'ready' && view.rows.length > 0 ? (
        <section aria-labelledby="people-import-rows">
          <h3 id="people-import-rows">{t('admin.import.people.rowsTitle')}</h3>
          {/* A wide table scrolls by itself at phone width, never the whole page (A-2). */}
          <div className="staff-table-box">
            <table className="staff-table">
              <thead>
                <tr>
                  <th scope="col">{t('admin.import.people.col.row')}</th>
                  <th scope="col">{t('admin.import.people.col.name')}</th>
                  <th scope="col">{t('admin.import.people.col.birthDate')}</th>
                  <th scope="col">{t('admin.import.people.col.team')}</th>
                  <th scope="col">{t('admin.import.people.col.number')}</th>
                  <th scope="col">{t('admin.import.people.col.role')}</th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.rowNumber}>
                    <td>{r.rowNumber}</td>
                    <td dir="auto">{r.lastName === '' ? none : `${r.firstName} ${r.lastName}`}</td>
                    <td>{r.birthDate ?? none}</td>
                    <td dir="auto">{r.teamName ?? none}</td>
                    <td>{r.jerseyNumber ?? none}</td>
                    <td>{r.lastName === '' ? none : t(`admin.import.people.role.${r.role}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </section>
  );
}
