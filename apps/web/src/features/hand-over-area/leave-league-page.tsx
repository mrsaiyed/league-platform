// Leave this league (step 2.133 part 3, R-17): reached from the person's list of leagues.
// It says what leaving does (my access and following end; what I did stays), then asks
// for the password again. The owner cannot leave (O-7: one owner always): they are told
// to hand the league over or delete it first, with the way to each. A visitor is sent to
// sign in first. A wrong password comes back here, said at the top, from the screen's
// one-time notice; with scripts on the page is drawn again in place.
import { leagueUrl } from '@srleagues/core';
import { PageHead } from '@srleagues/ui';
import { redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { readHandOver } from '../../server/hand-over-league.ts';
import { loadLeaguePage, requestPath } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { signInFirstUrl } from '../../server/sign-in-first.ts';
import { IntoView, takeNotice } from '../list-forms/index.ts';
import { leaveLeagueAction } from './actions.ts';
import { leaveSaid, saidOf } from './problems.ts';

export async function LeaveLeaguePage({
  league,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
}) {
  const view = await loadLeaguePage(league, 'site');
  if (view.context.account === null) return redirect(signInFirstUrl(await requestPath()));
  const here = view.context.league;
  const shown = await readHandOver(view.context, (await webPorts()).adminAccess.ownership);
  const said = saidOf(
    leaveSaid,
    (await takeNotice(commandContextOf(view.context), 'leave-league'))?.said,
  );
  const hasPassword = view.context.account.hasPassword;
  const settings = (subpath: string) =>
    leagueUrl(here, 'admin-area', { area: 'settings', subpath: [subpath] });
  return (
    <main className="leave-league">
      <PageHead title={t('account.leave.title')} sub={t('account.leave.body')} />
      {said === undefined ? null : (
        <IntoView
          words={t(leaveSaid[said])}
          marks={{
            className: 'ui-notice',
            'data-kind': 'error',
            role: 'alert',
            'data-leave-said': said,
          }}
        >
          {t(leaveSaid[said])}
        </IntoView>
      )}
      {shown?.isOwner === true ? (
        <section className="ui-panel" data-leave-owner="">
          <p>{t('account.leave.owner')}</p>
          <a className="ui-button" href={settings('hand-over')}>
            {t('account.leave.handOver')}
          </a>
          <a className="ui-button" data-kind="quiet" href={settings('delete')}>
            {t('adminDelete.title')}
          </a>
        </section>
      ) : (
        <form action={leaveLeagueAction} data-form="leave-league">
          <input type="hidden" name="league" value={here.slug} />
          {hasPassword ? (
            <p className="ui-field">
              <label htmlFor="leave-league-password">{t('account.leave.password')}</label>
              <input
                id="leave-league-password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={1024}
                required
              />
            </p>
          ) : (
            <p data-quiet="">{t('account.leave.noPassword')}</p>
          )}
          <button type="submit" className="ui-button" data-kind="danger">
            {t('account.leave.submit')}
          </button>
        </form>
      )}
    </main>
  );
}
