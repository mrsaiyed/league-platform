// League settings → Export (step 2.132, O-9): "Prepare export" and the list of the exports
// this person asked for, each in its state. The page is the notice (T-557): no email is
// sent; while one is preparing the page shows when it is ready. Refused to anyone without
// the settings page before anything is read (loadLeaguePage), and to anyone who may not
// export by the exports module's own read (exports.list_mine: the owner and admins).
import { leagueApiUrl, leagueUrl, listMyExports, type MyExport } from '@srleagues/core';
import { forbidden } from 'next/navigation';
import { PageHead } from '@srleagues/ui';
import { StaffTrail } from '../staff/index.ts';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { momentText, timesAreText } from '../../server/game-when.ts';
import { locale, t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { prepareExportAction } from './actions.ts';
import { RefreshWhilePreparing } from './refresh-while-preparing.tsx';

export async function ExportPage({ league }: { readonly league: string }) {
  const view = await loadLeaguePage(league, 'admin', 'settings');
  const here = view.context.league;
  const context = commandContextOf(view.context);
  const ports = await webPorts();
  const listed = await listMyExports(context, {}, ports.exports.deps);
  if (!listed.ok) return forbidden();
  const clock = await ports.publicSchedule.clockOf(here.id);
  const times = { locale, timeZone: clock.timeZone };
  const stateOf = (item: MyExport) =>
    item.state === 'ready'
      ? t('adminExport.state.ready', { date: momentText(item.expiresAt.getTime(), times) })
      : item.state === 'failed'
        ? t(`adminExport.failure.${item.failure}`)
        : t(`adminExport.state.${item.state}`);
  return (
    <main className="admin-export">
      <StaffTrail
        steps={[
          {
            href: leagueUrl(here, 'admin-area', { area: 'settings' }),
            label: t('admin.area.settings'),
          },
        ]}
        here={t('adminExport.title')}
      />
      <PageHead title={t('adminExport.title')} sub={t('adminExport.intro')} />
      {/* Its times are the league's own: its zone, named once (step 2.165). */}
      <p className="staff-quiet" data-times-zone="">
        {timesAreText(times)}
      </p>
      <section className="staff-panel" aria-labelledby="export-prepare-title">
        <h2 id="export-prepare-title">{t('adminExport.prepare')}</h2>
        <p className="staff-quiet">{t('adminExport.passwordAgain')}</p>
        {ports.exports.onTheDatabase ? null : (
          <p className="staff-quiet" data-export-needs-database>
            {t('adminExport.needsDatabase')}
          </p>
        )}
        <form action={prepareExportAction} data-form="prepare-export">
          <input type="hidden" name="league" value={here.slug} />
          <input type="hidden" name={requestTokenField} value={crypto.randomUUID()} />
          <button type="submit" className="ui-button">
            {t('adminExport.prepare')}
          </button>
        </form>
      </section>
      <section className="admin-export-mine" aria-labelledby="export-mine-title">
        <h2 id="export-mine-title">{t('adminExport.mine.title')}</h2>
        {listed.value.length === 0 ? (
          <p className="ui-empty">{t('adminExport.mine.none')}</p>
        ) : (
          <ul className="staff-rows">
            {listed.value.map((item) => (
              <li key={item.id} className="staff-row" data-export={item.id} data-state={item.state}>
                <span className="staff-row-words">
                  <span className="staff-row-facts">
                    {t('adminExport.askedAt', { date: momentText(item.askedAt.getTime(), times) })}
                  </span>
                  <span role="status">{stateOf(item)}</span>
                </span>
                {item.state === 'ready' ? (
                  <a className="ui-button" href={leagueApiUrl(here, ['exports', item.id])} download>
                    {t('adminExport.download')}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {listed.value.some((item) => item.state === 'preparing') ? <RefreshWhilePreparing /> : null}
    </main>
  );
}
