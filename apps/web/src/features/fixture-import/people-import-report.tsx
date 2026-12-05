// A people-and-teams import's preview and result on the import screen (step 2.75): what
// applying creates, the rows that may be people already in the league (shown, never merged
// without the admin's choice, S-281), the birth dates to check before adding, and undo.
import { peopleCountOf, type PeopleImportView } from '@srleagues/core';
import { locale, t } from '../../server/messages.ts';
import { applyPeopleAction, discardPeopleAction, undoPeopleAction } from './actions.ts';
import type { PeopleChoices } from './run-import-action.ts';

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

/** How a possible duplicate's match is offered: its name, and birth year and team if known. */
function matchLabel(m: PeopleImportView['duplicates'][number]['matches'][number]): string {
  if (m.birthYear !== null && m.teamName !== null) {
    return t('admin.import.people.duplicateUseBornTeam', {
      name: m.name,
      year: m.birthYear,
      team: m.teamName,
    });
  }
  if (m.birthYear !== null) {
    return t('admin.import.people.duplicateUseBorn', { name: m.name, year: m.birthYear });
  }
  if (m.teamName !== null) {
    return t('admin.import.people.duplicateUseTeam', { name: m.name, team: m.teamName });
  }
  return t('admin.import.people.duplicateUse', { name: m.name });
}

/**
 * Step 2.321: the divisions a file names that the season has not got, where each team goes
 * (those already in theirs are counted, not listed), and the teams not moved (S-326).
 */
function DivisionsPreview({ view }: { readonly view: PeopleImportView }) {
  const plan = view.divisions;
  const changes = plan.placements.filter((p) => p.change !== 'stays');
  const stays = plan.placements.length - changes.length;
  if (plan.placements.length === 0 && plan.refused.length === 0) return null;
  return (
    <section aria-labelledby="people-import-divisions" data-people-divisions="">
      <h3 id="people-import-divisions">{t('admin.import.people.divisionsTitle')}</h3>
      {plan.divisionsToCreate.length > 0 ? (
        <p data-divisions-to-create="" dir="auto">
          {t('admin.import.people.divisionsToCreate', {
            divisions: nameList.format(plan.divisionsToCreate),
          })}
        </p>
      ) : null}
      {changes.length > 0 ? (
        <ul>
          {changes.map((p) => (
            <li key={p.rowNumber} data-division-change={p.change} dir="auto">
              {t(`admin.import.people.division.${p.change}`, {
                team: p.teamName,
                division: p.divisionName,
                from: p.from ?? '',
              })}
            </li>
          ))}
        </ul>
      ) : null}
      {stays > 0 ? <p>{t.plural('admin.import.people.divisionStays', stays)}</p> : null}
      {plan.refused.length > 0 ? (
        <ul data-division-refused={plan.refused.length}>
          {plan.refused.map((r) => (
            <li key={r.rowNumber} dir="auto">
              {t('admin.import.people.divisionRefused', {
                row: r.rowNumber,
                team: r.teamName,
                division: r.divisionName,
                from: r.from,
              })}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function PeopleImportReport({
  league,
  view,
  kept,
  reloadHref,
}: {
  readonly league: string;
  readonly view: PeopleImportView;
  /** After a refused apply: what the admin had chosen, put back (step 2.75 fix 1). */
  readonly kept?: PeopleChoices | undefined;
  readonly reloadHref: string;
}) {
  const none = t('admin.import.none');
  const chosen = new Map(kept?.duplicates.map((d) => [d.rowNumber, d.personId]));
  const answered = new Map(kept?.sameInFile.map((g) => [g.rowNumber, g.onePerson]));
  // Step 2.298: each group of one name counted by its answer; while one has none, a range.
  const people = peopleCountOf(view, answered);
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
          <form action={discardPeopleAction}>
            <Fields league={league} view={view} />
            <button type="submit" className="ui-button" data-kind="danger">
              {t('admin.import.discard')}
            </button>
          </form>
        </div>
      ) : null}
      {view.expired ? (
        <p className="ui-notice" data-kind="error" role="alert" data-people-expired="">
          {t('admin.import.people.expired')}
        </p>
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
            <span data-people-count={`${people.fewest}-${people.most}`}>
              {people.fewest === people.most
                ? t.plural('admin.import.people.count', people.fewest)
                : t.plural('admin.import.people.countUpTo', people.fewest, { most: people.most })}
            </span>{' '}
            {t.plural('admin.import.people.rosterCount', view.rosterCount)}
          </p>
          {view.teamsToCreate.length > 0 ? (
            <p data-teams-to-create="">
              {t('admin.import.people.teamsToCreate', {
                teams: nameList.format(view.teamsToCreate),
              })}
            </p>
          ) : null}
          <DivisionsPreview view={view} />
          <form action={applyPeopleAction} className="staff-form">
            <Fields league={league} view={view} />
            {view.duplicates.length > 0 ? (
              <fieldset data-people-duplicates={view.duplicates.length}>
                <legend>{t('admin.import.people.duplicatesTitle')}</legend>
                <p>{t('admin.import.people.duplicatesHelp')}</p>
                <input
                  type="hidden"
                  name="shown"
                  value={view.duplicates.map((d) => d.rowNumber).join(',')}
                />
                {/* S-281, fix 1: one choice per row, none made for the admin. */}
                {/* Fix 3: each item carries its own row's name, past the rows listed too. */}
                {view.duplicates.map((d) => (
                  <fieldset key={d.rowNumber} data-duplicate-row={d.rowNumber}>
                    <legend dir="auto">
                      {d.birthYear === null
                        ? t('admin.import.people.duplicateFor', {
                            row: d.rowNumber,
                            first: d.firstName,
                            last: d.lastName,
                          })
                        : t('admin.import.people.duplicateForBorn', {
                            row: d.rowNumber,
                            first: d.firstName,
                            last: d.lastName,
                            year: d.birthYear,
                          })}
                    </legend>
                    {d.matches.map((m) => (
                      <label key={m.id} className="staff-field">
                        <input
                          type="radio"
                          name={`dup-${d.rowNumber}`}
                          value={m.id}
                          defaultChecked={chosen.get(d.rowNumber) === m.id}
                        />{' '}
                        <span dir="auto">{matchLabel(m)}</span>
                      </label>
                    ))}
                    <label className="staff-field">
                      <input
                        type="radio"
                        name={`dup-${d.rowNumber}`}
                        value="new"
                        defaultChecked={chosen.get(d.rowNumber) === 'new'}
                      />{' '}
                      <span>{t('admin.import.people.duplicateNew')}</span>
                    </label>
                  </fieldset>
                ))}
              </fieldset>
            ) : null}
            {view.sameInFile.length > 0 ? (
              // S-295: each group of one name is answered, never merged unasked; the
              // answer goes with the group's first row, and a refused page puts it back.
              <fieldset data-people-same={view.sameInFile.length}>
                <legend>{t('admin.import.people.sameInFileTitle')}</legend>
                <p>{t('admin.import.people.sameInFileHelp')}</p>
                {view.sameInFile.map((g) => {
                  const firstRow = g.rowNumbers[0] ?? 0;
                  return (
                    <fieldset key={firstRow} data-same-group={firstRow}>
                      <legend dir="auto">
                        {t('admin.import.people.sameInFileRow', {
                          rows: nameList.format(g.rowNumbers.map(String)),
                          first: g.firstName,
                          last: g.lastName,
                        })}
                      </legend>
                      <label className="staff-field">
                        <input
                          type="radio"
                          name={`same-${firstRow}`}
                          value="one"
                          defaultChecked={answered.get(firstRow) === true}
                        />{' '}
                        <span>{t('admin.import.people.sameInFileOne')}</span>
                      </label>
                      <label className="staff-field">
                        <input
                          type="radio"
                          name={`same-${firstRow}`}
                          value="apart"
                          defaultChecked={answered.get(firstRow) === false}
                        />{' '}
                        <span>{t('admin.import.people.sameInFileApart')}</span>
                      </label>
                    </fieldset>
                  );
                })}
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
                  <input
                    type="checkbox"
                    name="agesConfirmed"
                    value="yes"
                    defaultChecked={kept?.agesConfirmed === true}
                  />{' '}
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
          {view.created.divisions > 0 || view.created.moved > 0 ? (
            <p data-divisions-created="">
              {t('admin.import.people.createdDivisions', {
                divisions: view.created.divisions,
                moved: view.created.moved,
              })}
            </p>
          ) : null}
          {view.refused.length > 0 ? (
            <section
              aria-labelledby="people-import-refused"
              data-people-refused={view.refused.length}
            >
              <h3 id="people-import-refused">{t('admin.import.people.refusedTitle')}</h3>
              <ul>
                {view.refused.map((r) => (
                  <li key={`${r.code}-${r.rowNumber}`}>
                    {r.code === 'team-has-games'
                      ? t('admin.import.people.refusedDivisionRow', { row: r.rowNumber })
                      : t('admin.import.people.refusedRow', {
                          row: r.rowNumber,
                          reason: t(
                            r.code === 'roster-full' || r.code === 'roster-locked'
                              ? `admin.import.people.refused.${r.code}`
                              : 'admin.import.people.refused.team-left',
                          ),
                        })}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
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
          {/* A wide table scrolls by itself at phone width, never the whole page (A-2); the box
          is a named stop for the keyboard, so its arrow keys scroll it too (axe
          scrollable-region-focusable). */}
          <div
            className="staff-table-box"
            role="region"
            aria-label={t('admin.import.people.rowsTableLabel')}
            tabIndex={0}
          >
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
