// The frame of every page of the admin (step 2.103; docs/build/DESIGN.md section 4, lines 20
// to 23, and the first demo's staff workspace): a calm, light workspace under any league's
// colors, with the admin's own menu in a dark shade of the league's main color.
//
// - On a phone, one row stays on top: the league's mark, the word "Admin" and the name of
//   the area the page is in, and one menu button, which opens the admin's own menu as a
//   panel. A plain disclosure, so it works with scripts switched off.
// - On a laptop, the menu is at the side: the league's mark and name, the areas with their
//   icons and the current one filled, and, apart at the foot, "View the site", who is
//   signed in, their account and "Sign out".
// - The public site's header and tabs are not drawn at all here (the league's layout
//   leaves them off an address of the admin). The foot is the product's small one: Terms,
//   Privacy and "Powered by SR Leagues" (U-8), never the league's public footer.
// - A league that is not public says so as a small pill in the header, which opens the
//   whole sentence; never a band across every page.
//
// The menu is in the page twice, as the public header's is: once in the phone's panel and
// once at the side. Only one of the two is ever drawn, whatever the width, so the keyboard
// and a screen reader meet it once.
//
// The menu lists only the areas that may be shown here (step 2.140, server/releases.ts): in
// staging and production an area with no screen yet is not in it at all; in local work and
// tests it is, marked "Not ready". Who may open which area is the league gate's alone.
import { leagueUrl, type LeagueStatus } from '@srleagues/core';
import { staffCssText, type DesignDocument } from '@srleagues/site';
import { Emblem } from '@srleagues/ui';
import { cache, type ReactNode } from 'react';
import { webPorts } from '../../server/container.ts';
import { crestAddress } from '../../server/logos.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { requestPath, signedInEmail } from '../../server/load-league-page.ts';
import { t, type TextKey } from '../../server/messages.ts';
import { shownHere } from '../../server/releases.ts';
import { settingAddress } from '../settings-area/index.ts';
import {
  accountMenuOf,
  displayStylesheet,
  legalContactAnchor,
  legalNoteHref,
  SiteFooter,
  AllYourLeaguesLink,
  yourLeagueEntries,
  YourLeaguesList,
} from '../shell/index.ts';
import { menuLeaguesOfThisRequest } from '../../server/signed-in-leagues.ts';
import { mayOpenExport } from '../../server/exports.ts';
import { adminSeasonChoice, SeasonPickerForm } from './admin-season-picker.tsx';
import { CloseWhenLeft } from './close-when-left.tsx';
import { lockedLineKey } from '../../server/league-locked.ts';
import { staffPlaceAt } from './staff-area.ts';
import { StaffFoot, StaffNav } from './staff-nav.tsx';

/**
 * The staff area's design as CSS variables, once per page (T-90): the league's design
 * turned into the workspace's (packages/site, staff-design.ts), and the shared display
 * pieces' stylesheet beside it, as on a public page.
 */
function StaffStyle({ design }: { readonly design: DesignDocument }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: staffCssText(design) }} />
      <link rel="stylesheet" href={displayStylesheet} precedence="pieces" />
    </>
  );
}

const statuses: Readonly<
  Record<LeagueStatus, { readonly pill: TextKey; readonly says: TextKey } | null>
> = {
  draft: { pill: 'admin.status.draft', says: 'shell.draftNotice' },
  live: null,
  archived: { pill: 'admin.status.archived', says: 'shell.archivedNotice' },
  suspended: { pill: 'admin.status.suspended', says: 'shell.suspendedNotice' },
};

/**
 * The link from a draft's notice to Publish, and from an archived league's to Un-archive,
 * in League settings (steps 2.240, 2.125). Drawn in the pill's sentence and in the phone's
 * strip, the copy a phone shows: there it is out of the tab order, as the strip is hidden
 * from screen readers, which meet the pill's own link.
 */
function StatusLink({
  status,
  publishAt,
  exportAt,
  inStrip = false,
}: {
  readonly status: LeagueStatus;
  readonly publishAt: string | null;
  readonly exportAt: string | null;
  readonly inStrip?: boolean;
}) {
  const writeToAt = `${legalNoteHref('privacy', null)}#${legalContactAnchor}`;
  const words =
    status === 'draft'
      ? t('shell.draftNoticePublish')
      : status === 'archived'
        ? t('shell.archivedNoticeUnarchive')
        : status === 'suspended'
          ? t(exportAt === null ? 'shell.suspendedNoticeWriteTo' : 'shell.suspendedNoticeExport')
          : null;
  // A suspended league's banner promises an export (S-277): it leads to it (step 2.132), or,
  // for staff whose role cannot open Export, to who to write to (step 2.135's page).
  const href = status === 'suspended' ? (exportAt ?? writeToAt) : publishAt;
  return words === null || href === null ? null : (
    <>
      {' '}
      <a href={href} tabIndex={inStrip ? -1 : undefined}>
        {words}
      </a>
    </>
  );
}

/** A league that is not public, as a pill that opens the whole sentence (U-9). */
function StaffStatus({
  status,
  publishAt,
  exportAt,
}: {
  readonly status: LeagueStatus;
  /** Where a draft is published, for those who may open League settings (step 2.240). */
  readonly publishAt: string | null;
  /** League settings → Export, for those who may open League settings (step 2.167). */
  readonly exportAt: string | null;
}) {
  const found = statuses[status];
  return found === null ? null : (
    <details className="staff-status" data-status={status}>
      <summary>
        <span className="staff-pill" data-kind={status === 'suspended' ? 'stop' : 'wait'}>
          {t(found.pill)}
        </span>
      </summary>
      <p className="staff-status-says">
        {t(found.says)}
        <StatusLink status={status} publishAt={publishAt} exportAt={exportAt} />
      </p>
    </details>
  );
}

export async function StaffFrame({
  view,
  children,
}: {
  /** The admin as it is open to this person. */
  readonly view: LeagueView;
  readonly children: ReactNode;
}) {
  // The frame is drawn once per request and its parts shared: Next.js also draws the
  // refusal screen (app/forbidden.tsx) into every admin page's data, inside this same
  // frame, so the page's data carries the frame once, not twice (step 2.297).
  const parts = await framePartsOf(view);
  return (
    <div className="staff ui-root">
      {parts.around}
      <div className="staff-main">
        <div className="staff-body" id="content">
          {parts.top}
          {children}
        </div>
        {parts.footer}
      </div>
    </div>
  );
}

/** The frame's parts around the page, as one drawing: what StaffFrame puts around it. */
type FrameParts = {
  /** The style, the skip link, the bar with the phone's menu, the status strip, the side. */
  readonly around: ReactNode;
  /** The locked notice and the season picker, at the top of the page's column. */
  readonly top: ReactNode;
  /** The product's small foot under the page. */
  readonly footer: ReactNode;
};

/**
 * The frame's parts drawn for this request, one drawing per admin as it is open to the
 * person (the whole view is the key). Drawn twice for the same view, the page's data
 * would carry every part twice; drawn once, it carries them once and points to them.
 */
const framesOfThisRequest = cache(() => new Map<string, Promise<FrameParts>>());

function framePartsOf(view: LeagueView): Promise<FrameParts> {
  const frames = framesOfThisRequest();
  const key = JSON.stringify(view);
  const kept = frames.get(key);
  if (kept !== undefined) return kept;
  const drawn = drawFrameParts(view);
  frames.set(key, drawn);
  return drawn;
}

async function drawFrameParts(view: LeagueView): Promise<FrameParts> {
  const league = view.context.league;
  const site = await siteOfThisRequest(league.id, league.slug);
  const path = await requestPath();
  const shown = shownHere();
  const areas = view.areas.filter(shown.adminArea);
  const place = staffPlaceAt(league, path, areas);
  const account = accountMenuOf(view, await signedInEmail(), path);
  const home = leagueUrl(league, 'admin');
  const notPublic = statuses[league.status];
  // A draft's notice points to where it is published, for those who may open League
  // settings (step 2.240), Publishing's own page (step 2.267, T-822); the command decides
  // who may publish.
  const publishAt = view.areas.includes('settings')
    ? `${settingAddress(league, 'privacy', 'publish')}#publish`
    : null;
  // Only for whoever Export itself lets in (`league.export` at the league), not everyone
  // who may open League settings (review of step 2.167, M2).
  const ports = await webPorts();
  const exportAt =
    league.status === 'suspended' && (await mayOpenExport(view.context, ports.exports))
      ? leagueUrl(league, 'admin-area', { area: 'settings', subpath: ['export'] })
      : null;
  // Under the banner of every admin page of an archived or suspended league (step 2.167).
  const locked = lockedLineKey(league.status);
  // The season shown: a team's or a game's own (T-871), else the address's (step 2.129).
  const choice = await adminSeasonChoice(view, path);
  // The league's crest (step 2.274), as the site header draws it; its initials otherwise.
  const crest = crestAddress(league, await ports.logos.crestOf(league.id));
  // The person's other leagues (step 2.292): the same area there, else that admin's home.
  // Drawn without the list when it cannot be read (menuLeaguesOfThisRequest).
  const yourLeagues = yourLeagueEntries(
    await menuLeaguesOfThisRequest(),
    league.id,
    place === null || place === 'home' ? null : place,
  );
  // The areas and the foot are drawn once and shared by the phone's panel and the side, so
  // the page's data carries them once. "Your leagues" is drawn once too, at the side, folded
  // behind its own button (fixes 2 and 5 of step 2.292); the phone's panel, which shows no
  // side, has only the "All your leagues" link, so the admin's pages stay small.
  const nav = <StaffNav league={league} areas={areas} current={place} season={choice.season} />;
  const foot = <StaffFoot league={league} account={account} />;
  return {
    around: (
      <>
        <StaffStyle design={site.design} />
        <a className="staff-skip" href="#content">
          {t('shell.skipToContent')}
        </a>
        <header className="staff-bar">
          <a className="staff-bar-brand" href={home}>
            <Emblem name={site.name} kind="league" logo={crest} />
            <span className="staff-bar-words">
              <span className="staff-bar-label">{t('admin.title')}</span>
              {place === null ? null : (
                <span className="staff-bar-place">
                  {t(place === 'home' ? 'admin.area.home' : `admin.area.${place}`)}
                </span>
              )}
            </span>
          </a>
          <StaffStatus status={league.status} publishAt={publishAt} exportAt={exportAt} />
          <details className="staff-menu">
            <summary>
              <span className="staff-menu-icon" aria-hidden="true" />
              <span className="ui-visually-hidden">{t('nav.menu')}</span>
            </summary>
            <div className="staff-menu-panel">
              {nav}
              <AllYourLeaguesLink entries={yourLeagues} />
              {foot}
            </div>
            <CloseWhenLeft />
          </details>
        </header>
        {/* On a phone the pill's sentence, opened, is a strip in the page's flow under the
          row, so it covers none of the page; a second copy for the eye (staff.css). */}
        {notPublic === null ? null : (
          <p className="staff-status-band" data-status={league.status} aria-hidden="true">
            {t(notPublic.says)}
            <StatusLink status={league.status} publishAt={publishAt} exportAt={exportAt} inStrip />
          </p>
        )}
        {/* The side's dark ground runs the height of the page; what it holds stays on the
          screen while the page scrolls. */}
        <aside className="staff-side">
          <div className="staff-side-held">
            <a className="staff-side-brand" href={home}>
              <Emblem name={site.name} kind="league" logo={crest} />
              <span className="staff-side-words">
                <span className="staff-side-name" dir="auto">
                  {site.name}
                </span>
                <span className="staff-side-label">{t('admin.title')}</span>
              </span>
            </a>
            <StaffStatus status={league.status} publishAt={publishAt} exportAt={exportAt} />
            {nav}
            <YourLeaguesList entries={yourLeagues} />
            {foot}
          </div>
        </aside>
      </>
    ),
    top: (
      <>
        {/* The season picker, at the top of every screen of the admin (step 2.129). */}
        {locked === null ? null : (
          <div className="ui-notice" data-league-locked={league.status}>
            <p>{t(locked)}</p>
          </div>
        )}
        <SeasonPickerForm
          seasons={choice.seasons}
          path={choice.path}
          season={choice.season}
          seasonId={choice.seasonId}
        />
      </>
    ),
    footer: <SiteFooter from={path} madeUp={ports.madeUpWorld} testCopy={ports.testCopy} />,
  };
}
