// The Publish part at the top of League settings (step 2.240, U-9, P3 §3): whether the
// league is a draft and what that means, the "Must fix" list with each item met or not and
// where it is put right, and a Publish button that asks once. The asking is a page of its
// own state (`?publish=ask`), so it works the same with scripts on or off; the form then
// posts to publishLeagueAction, which runs the command with its own checks again.
import type { LeagueStatus, PublishCheck, PublishCheckKey } from '@srleagues/core';
import { t, type TextKey } from '../../server/messages.ts';
import { changeLeagueStatusAction, publishLeagueAction } from './actions.ts';

/** Where each item is put right on this page, when it can be put right here. */
const cures: Readonly<Record<PublishCheckKey, { href: string; label: TextKey }>> = {
  // League settings → Profile (step 2.125).
  contactEmail: { href: '#settings-profile', label: 'adminSettings.publish.cureLinkProfile' },
  privacyChosen: { href: '#settings-privacy', label: 'adminSettings.publish.cureLink' },
};

/** One item of the "Must fix" list, met or not, with where it is put right. */
function CheckItem({
  check,
  at,
}: {
  readonly check: PublishCheck;
  /** Where it is put right now each setting has its own page (T-822), if given. */
  readonly at?: CureHrefs | undefined;
}) {
  const cure = {
    ...cures[check.key],
    ...(at?.[check.key] === undefined ? {} : { href: at[check.key] }),
  };
  return (
    <li data-check={check.key} data-met={check.met ? 'yes' : 'no'}>
      <span className="staff-pill" data-kind={check.met ? 'good' : 'wait'}>
        {t(check.met ? 'adminSettings.publish.met' : 'adminSettings.publish.notMet')}
      </span>{' '}
      <span>{t(`adminSettings.publish.check.${check.key}` as TextKey)}</span>
      {check.met ? null : (
        <span className="publish-cure">
          {t(`adminSettings.publish.check.${check.key}.cure` as TextKey)}{' '}
          <a href={cure.href}>{t(cure.label)}</a>
        </span>
      )}
    </li>
  );
}

/** The query that opens the question, and the place on the page it comes back to. */
export const publishAsk = { name: 'publish', value: 'ask' } as const;
/** The query that asks once before archiving (step 2.125). */
export const archiveAsk = { name: 'archive', value: 'ask' } as const;

/** The panel's address with one question asked: the section's address may already have a query. */
const withAsk = (address: string, ask: typeof publishAsk | typeof archiveAsk): string =>
  `${address}${address.includes('?') ? '&' : '?'}${ask.name}=${ask.value}`;
export const publishPlace = 'publish';

/** Each check's own setting page (step 2.267 part 3, T-822). */
export type CureHrefs = Readonly<Partial<Record<PublishCheckKey, string>>>;

export function PublishPanel({
  league,
  address,
  status,
  version,
  checks,
  mayPublish,
  asking,
  askingArchive,
  cureAt,
}: {
  /** The route's `[league]` value, for the form. */
  readonly league: string;
  /** This page's address, from the address helper. */
  readonly address: string;
  readonly status: LeagueStatus;
  readonly version: number;
  readonly checks: readonly PublishCheck[];
  /** Where each check is put right, when not on this page. */
  readonly cureAt?: CureHrefs | undefined;
  /** Whether this person may publish (the command decides; this only draws the button). */
  readonly mayPublish: boolean;
  /** Whether the person pressed Publish and is being asked. */
  readonly asking: boolean;
  /** Whether the person pressed Archive and is being asked (step 2.125). */
  readonly askingArchive: boolean;
}) {
  if (status !== 'draft' && status !== 'live' && status !== 'archived') return null;
  const ready = checks.every((check) => check.met);
  // S-96: a published league that children came into keeps its pages up, and is asked
  // for the same privacy choices a draft youth league must confirm before publishing.
  const privacyOpen = checks.filter((check) => check.key === 'privacyChosen' && !check.met);
  return (
    <section
      className="staff-panel settings-publish"
      id={publishPlace}
      aria-labelledby="publish-title"
      data-status={status}
    >
      <h2 id="publish-title">{t('adminSettings.publish.title')}</h2>
      {status === 'archived' ? (
        <>
          <p>{t('adminSettings.publish.archived')}</p>
          {mayPublish ? (
            <form action={changeLeagueStatusAction} className="staff-form" data-form="unarchive">
              <input type="hidden" name="league" value={league} />
              <input type="hidden" name="version" value={version} />
              <input type="hidden" name="to" value="live" />
              <button type="submit" className="ui-button" data-kind="main">
                {t('adminSettings.publish.unarchive')}
              </button>
            </form>
          ) : null}
        </>
      ) : status === 'live' ? (
        <>
          <p>{t('adminSettings.publish.live')}</p>
          {privacyOpen.length === 0 ? null : (
            <div data-says="confirm-privacy">
              <p>{t('adminSettings.publish.confirmPrivacyLive')}</p>
              <ul className="publish-checks">
                {privacyOpen.map((check) => (
                  <CheckItem key={check.key} check={check} at={cureAt} />
                ))}
              </ul>
            </div>
          )}
          {!mayPublish ? null : askingArchive ? (
            <form action={changeLeagueStatusAction} className="staff-form" data-form="archive">
              <input type="hidden" name="league" value={league} />
              <input type="hidden" name="version" value={version} />
              <input type="hidden" name="to" value="archived" />
              <p role="alert">{t('adminSettings.publish.archiveAsk')}</p>
              <p className="staff-buttons">
                <button type="submit" className="ui-button" data-kind="main">
                  {t('adminSettings.publish.archive')}
                </button>{' '}
                <a className="ui-button" data-kind="quiet" href={`${address}#${publishPlace}`}>
                  {t('adminSettings.publish.cancel')}
                </a>
              </p>
            </form>
          ) : (
            <p className="staff-buttons">
              <a
                className="ui-button"
                data-kind="quiet"
                href={`${withAsk(address, archiveAsk)}#${publishPlace}`}
              >
                {t('adminSettings.publish.archive')}
              </a>
            </p>
          )}
        </>
      ) : (
        <>
          <p>{t('adminSettings.publish.draft')}</p>
          <h3>{t('adminSettings.publish.mustFix')}</h3>
          <ul className="publish-checks">
            {checks.map((check) => (
              <CheckItem key={check.key} check={check} at={cureAt} />
            ))}
          </ul>
          {!mayPublish ? null : !ready ? (
            <p>{t('adminSettings.publish.notReady')}</p>
          ) : asking ? (
            <form action={publishLeagueAction} className="staff-form" role="group">
              <input type="hidden" name="league" value={league} />
              <input type="hidden" name="version" value={version} />
              <p role="alert">{t('adminSettings.publish.ask')}</p>
              <p className="staff-buttons">
                <button type="submit" className="ui-button" data-kind="main">
                  {t('adminSettings.publish.button')}
                </button>{' '}
                <a className="ui-button" data-kind="quiet" href={`${address}#${publishPlace}`}>
                  {t('adminSettings.publish.cancel')}
                </a>
              </p>
            </form>
          ) : (
            <p className="staff-buttons">
              <a
                className="ui-button"
                data-kind="main"
                href={`${withAsk(address, publishAsk)}#${publishPlace}`}
              >
                {t('adminSettings.publish.button')}
              </a>
            </p>
          )}
        </>
      )}
    </section>
  );
}
