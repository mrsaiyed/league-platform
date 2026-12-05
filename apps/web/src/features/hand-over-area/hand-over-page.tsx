// League settings → Hand over this league (step 2.133 part 3, O-7). The owner chooses
// another admin of the whole league, whether to stay an admin once it is accepted (on at
// first, S-185), and types the password again; while the offer is open they see whom it
// names and may withdraw it. The admin the open offer names sees it, and accepts (the
// password again) or declines. Anyone else is refused the page before anything of the
// offer is drawn; an admin who has just declined, or whose page was left open after the
// offer ended, sees only what came of it (T-714). What came of a form is said at the top from the screen's one-time
// notice; with scripts on the page is drawn again in place and brings it into view.
import { leagueUrl } from '@srleagues/core';
import { PageHead } from '@srleagues/ui';
import { forbidden } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { readHandOver } from '../../server/hand-over-league.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { IntoView, takeNotice } from '../list-forms/index.ts';
import { StaffTrail } from '../staff/index.ts';
import {
  acceptOwnershipAction,
  declineOwnershipAction,
  offerOwnershipAction,
  withdrawOwnershipOfferAction,
} from './actions.ts';
import { handOverSaid, saidDone, saidOf } from './problems.ts';

/** The password field, drawn only for an account that has one. */
function PasswordField({ id }: { readonly id: string }) {
  return (
    <p className="ui-field">
      <label htmlFor={id}>{t('adminAccess.handOver.password')}</label>
      <input
        id={id}
        name="password"
        type="password"
        autoComplete="current-password"
        maxLength={1024}
        required
      />
    </p>
  );
}

export async function HandOverPage({
  league,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
}) {
  const view = await loadLeaguePage(league, 'admin', 'settings');
  const here = view.context.league;
  const ports = await webPorts();
  const shown = await readHandOver(view.context, ports.adminAccess.ownership);
  if (shown === undefined) return forbidden();
  const said = saidOf(
    handOverSaid,
    (await takeNotice(commandContextOf(view.context), 'hand-over'))?.said,
  );
  // An admin told what came of their form (declined, or why nothing changed: a page left
  // open after the offer ended, T-714) sees only that, said in place, with the way back;
  // anyone else who is neither the owner nor named by an open offer is refused the page.
  if (!shown.isOwner && shown.offer === null && said === undefined) return forbidden();
  const names = await ports.adminAccess.namesOf(here.id);
  const nameOf = (id: string) => names.get(id) ?? t('adminAccess.noName');
  const hasPassword = view.context.account?.hasPassword === true;
  const offer = shown.offer;
  return (
    <main className="admin-hand-over">
      <StaffTrail
        steps={[
          {
            href: leagueUrl(here, 'admin-area', { area: 'settings' }),
            label: t('admin.area.settings'),
          },
        ]}
        here={t('adminAccess.handOver.title')}
      />
      <PageHead title={t('adminAccess.handOver.title')} sub={t('adminAccess.handOver.body')} />
      {said === undefined ? null : (
        <IntoView
          words={t(handOverSaid[said])}
          marks={{
            className: 'ui-notice',
            'data-kind': saidDone(said) ? 'saved' : 'error',
            role: saidDone(said) ? 'status' : 'alert',
            'data-hand-over-said': said,
          }}
        >
          {t(handOverSaid[said])}
        </IntoView>
      )}
      {!shown.isOwner && offer === null ? (
        <a className="ui-button" href={leagueUrl(here, 'admin-area', { area: 'settings' })}>
          {t('admin.area.settings')}
        </a>
      ) : !shown.isOwner && offer !== null ? (
        <section className="staff-panel" aria-labelledby="hand-over-offered-title">
          <h2 id="hand-over-offered-title">{t('adminAccess.handOver.offeredTitle')}</h2>
          <p>{t('adminAccess.handOver.offeredBody')}</p>
          {hasPassword ? null : (
            <p className="staff-quiet">{t('adminAccess.handOver.noPassword')}</p>
          )}
          <form action={acceptOwnershipAction} data-form="accept-ownership">
            <input type="hidden" name="league" value={here.slug} />
            {hasPassword ? <PasswordField id="accept-ownership-password" /> : null}
            <button type="submit" className="ui-button" data-kind="main">
              {t('adminAccess.handOver.accept')}
            </button>
          </form>
          <form action={declineOwnershipAction} data-form="decline-ownership">
            <input type="hidden" name="league" value={here.slug} />
            <button type="submit" className="ui-button">
              {t('adminAccess.handOver.decline')}
            </button>
          </form>
        </section>
      ) : offer !== null ? (
        <section className="staff-panel" aria-labelledby="hand-over-open-title">
          <h2 id="hand-over-open-title">{t('adminAccess.handOver.title')}</h2>
          <p data-ownership-offer-to={offer.toAccountId}>
            {t('adminAccess.handOver.open', { name: nameOf(offer.toAccountId) })}
          </p>
          <p>
            {t(
              offer.ownerStaysAdmin
                ? 'adminAccess.handOver.openStays'
                : 'adminAccess.handOver.openLeaves',
            )}
          </p>
          <form action={withdrawOwnershipOfferAction} data-form="withdraw-ownership-offer">
            <input type="hidden" name="league" value={here.slug} />
            <button type="submit" className="ui-button">
              {t('adminAccess.handOver.withdraw')}
            </button>
          </form>
        </section>
      ) : (
        <section className="staff-panel" aria-labelledby="hand-over-offer-title">
          <h2 id="hand-over-offer-title">{t('adminAccess.handOver.title')}</h2>
          {shown.admins.length === 0 ? (
            <p data-hand-over-no-admins="">{t('adminAccess.handOver.noAdmins')}</p>
          ) : (
            <form action={offerOwnershipAction} data-form="offer-ownership">
              <input type="hidden" name="league" value={here.slug} />
              <p className="ui-field">
                <label htmlFor="offer-ownership-to">{t('adminAccess.handOver.choose')}</label>
                <select id="offer-ownership-to" name="to" required>
                  {shown.admins.map((id) => (
                    <option key={id} value={id}>
                      {nameOf(id)}
                    </option>
                  ))}
                </select>
              </p>
              <p className="ui-field" data-field="check">
                <input
                  id="offer-ownership-stay"
                  name="stay"
                  type="checkbox"
                  value="yes"
                  defaultChecked
                />
                <label htmlFor="offer-ownership-stay">{t('adminAccess.handOver.stay')}</label>
              </p>
              {hasPassword ? null : (
                <p className="staff-quiet">{t('adminAccess.handOver.noPassword')}</p>
              )}
              {hasPassword ? <PasswordField id="offer-ownership-password" /> : null}
              <button type="submit" className="ui-button" data-kind="main">
                {t('adminAccess.handOver.submit')}
              </button>
            </form>
          )}
        </section>
      )}
    </main>
  );
}
