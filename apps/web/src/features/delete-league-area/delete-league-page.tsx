// League settings → Delete this league (step 2.133, O-10; T-625): the owner's only (O-7).
// It says plainly what deleting does (hidden from everyone at once; our staff can bring it
// back within 30 days; erased after), then asks for the league's name typed exactly and the
// password again, on the one form. Anyone else is refused the page before anything of the
// league is drawn: an admin without the settings page by loadLeaguePage, an admin who is
// not the owner by readDeleteLeague. A wrong name or password comes back here, said at the
// top, from the screen's one-time notice; with scripts on the page is drawn again in place
// and brings it into view (T-437).
import { leagueUrl } from '@srleagues/core';
import { forbidden } from 'next/navigation';
import { PageHead } from '@srleagues/ui';
import { StaffTrail } from '../staff/index.ts';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { readDeleteLeague } from '../../server/delete-league.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { IntoView, takeNotice } from '../list-forms/index.ts';
import { deleteLeagueAction } from './actions.ts';
import { deleteProblemOf, deleteProblems } from './problems.ts';

export async function DeleteLeaguePage({
  league,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
}) {
  const view = await loadLeaguePage(league, 'admin', 'settings');
  const here = view.context.league;
  const shown = await readDeleteLeague(view.context, (await webPorts()).adminSettings.deps);
  if (shown === undefined || !shown.mayDelete) return forbidden();
  const problem = deleteProblemOf(
    (await takeNotice(commandContextOf(view.context), 'delete-league'))?.said,
  );
  const hasPassword = view.context.account?.hasPassword === true;
  return (
    <main className="admin-delete-league">
      <StaffTrail
        steps={[
          {
            href: leagueUrl(here, 'admin-area', { area: 'settings' }),
            label: t('admin.area.settings'),
          },
        ]}
        here={t('adminDelete.title')}
      />
      <PageHead title={t('adminDelete.title')} sub={t('adminDelete.hidden')} />
      {problem === undefined ? null : (
        <IntoView
          words={t(deleteProblems[problem])}
          marks={{
            className: 'ui-notice',
            'data-kind': 'error',
            role: 'alert',
            'data-delete-problem': problem,
          }}
        >
          {t(deleteProblems[problem])}
        </IntoView>
      )}
      <section className="staff-panel" aria-labelledby="delete-league-title">
        <h2 id="delete-league-title">{t('adminDelete.title')}</h2>
        {shown.gameLiveNow ? (
          <p className="ui-notice" data-kind="warning" data-delete-live-game="">
            {t('adminDelete.liveGame')}
          </p>
        ) : null}
        <p>{t('adminDelete.restore')}</p>
        <p>{t('adminDelete.erased')}</p>
        {hasPassword ? null : <p className="staff-quiet">{t('adminDelete.noPassword')}</p>}
        <form action={deleteLeagueAction} data-form="delete-league">
          <input type="hidden" name="league" value={here.slug} />
          <input type="hidden" name="version" value={shown.version} />
          <p className="ui-field">
            <label htmlFor="delete-league-name">
              {t('adminDelete.name', { name: shown.name })}
            </label>
            <input
              id="delete-league-name"
              name="name"
              type="text"
              autoComplete="off"
              maxLength={200}
              required
            />
          </p>
          {hasPassword ? (
            <p className="ui-field">
              <label htmlFor="delete-league-password">{t('adminDelete.password')}</label>
              <input
                id="delete-league-password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={1024}
                required
              />
            </p>
          ) : null}
          <button type="submit" className="ui-button" data-kind="danger">
            {t('adminDelete.submit')}
          </button>
        </form>
      </section>
    </main>
  );
}
