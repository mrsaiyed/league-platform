import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { PickersTrue, TableEdge } from '@srleagues/ui';
import {
  accountMenuOf,
  currentMenuPage,
  DesignStyle,
  headerSeason,
  shownSeasonKeepsStats,
  LeagueNotice,
  MenuCloser,
  PastSeasonLine,
  leaguePageMetadata,
  pageWordsAt,
  SignedOutNotice,
  MyTeamEntry,
  signInHrefFrom,
  SiteFooter,
  SiteHeader,
  SiteNotice,
  isOwnTextPage,
  LeagueDeleted,
  LeagueNotFound,
  PlatformNotFound,
  ownTextPages,
  type LeagueRouteProps,
} from '../../features/shell/index.ts';
import { paragraphsOf } from '../../features/league-texts/index.ts';
import { isStaffAddress } from '../../features/staff/index.ts';
import { myTeamsOf } from '../../features/team-pages/index.ts';
import { isTrackerAddress } from '../../features/tracker/index.ts';
import { webPorts } from '../../server/container.ts';
import { crestAddress } from '../../server/logos.ts';
import { commandContextOf } from '../../server/context.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { leagueRobots, siteFactsOfThisRequest } from '../../server/league-search-marks.ts';
import {
  leagueDeletedAtAddress,
  leagueView,
  leagueViewAndRefusal,
  signedInEmail,
} from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { shownHere } from '../../server/releases.ts';
import { pathHeader } from '../../server/request-facts-header.ts';
import './league-site.css';

/** "My team" in the account menu, once the person's teams of the season have been read. */
async function MyTeamOfPerson({
  view,
  email,
  path,
  teams,
}: {
  readonly view: LeagueView;
  readonly email: string | null;
  readonly path: string;
  readonly teams: Promise<number>;
}) {
  const menu = accountMenuOf(view, email, path, await teams);
  return <MyTeamEntry entry={menu === null ? null : menu.myTeam} />;
}

/**
 * Every page of one league. Each page refuses the league to those who may not see
 * it (U-9); this draws nothing of the league's own unless the page may be shown.
 * The league's design becomes CSS variables once here (T-90), and the header, menu
 * and footer with our small mark (U-8) frame every page. A page's body sits in the
 * centered column unless the page opens with a band the width of the screen and says so
 * on its main area (`site-wide`, league-site.css). The menu marks the page the
 * visitor is on, read from the address as it arrived (the proxy's header). On the menu's
 * pages the header also holds the season picker, so the seasons are read here; the page
 * under it reads the same ones without asking again (league-seasons.ts). The account button
 * (U-8) is the signed-in person's own, drawn for this request only (account-menu.ts); it is
 * on the admin's pages and the scoring page too, which sit under this layout. Here it has
 * "My team" for someone with a team of the season (step 2.168), so their teams are read
 * for a signed-in person only. A page the person has just signed out from says "You are
 * signed out." under the header (R-30).
 */
/**
 * Every page of a league that is not to be indexed (it asked, or children may be in it:
 * U-10, U-18) says so in its head, once here for all of them (step 2.60). A league the
 * page may not show gets nothing of its own.
 */
/**
 * Each page's tab title and link preview are its own, with the league's name (step 2.134):
 * worked out here from the address as it arrived, for a league the page may show only. A
 * league that is hidden (a draft, to a visitor) keeps the site's own title and nothing else.
 */
export async function generateMetadata({ params }: LeagueRouteProps): Promise<Metadata> {
  const view = await leagueView((await params).league, 'site');
  if (view === null) return {};
  const league = view.context.league;
  const [site, path] = await Promise.all([
    siteOfThisRequest(league.id, league.slug),
    headers().then((all) => all.get(pathHeader) ?? ''),
  ]);
  const words = pageWordsAt(
    league,
    site.name,
    path,
    { signedIn: view.context.account !== null, runsTheLeague: view.runsTheLeague },
    shownHere().adminArea,
    ownTextPages.filter((page) => paragraphsOf(site.texts?.[page]).length > 0),
  );
  return {
    ...(words === null ? {} : leaguePageMetadata(site.name, words)),
    ...leagueRobots(await siteFactsOfThisRequest(league.id), (await webPorts()).testCopy),
  };
}

export default async function LeagueLayout({
  children,
  params,
}: LeagueRouteProps & { readonly children: ReactNode }) {
  const routeLeague = (await params).league;
  const { view, refusal } = await leagueViewAndRefusal(routeLeague, 'site');
  // Step 2.217 (record 108): a whole page the gate refuses as "not found" (no such league,
  // one hidden from this person, one deleted) answers 404 from the proxy, and its screen is
  // drawn here in place of the page, an ordinary page the server draws, so it shows with
  // scripts off. It is the screen `not-found.tsx` draws, the same for a hidden league as for
  // none (U-9). Not as a Suspense fallback around a page that still calls `notFound()`: with
  // scripts on, Next.js 16.4 then reloads that page without end (fix round 1). The app's own
  // data requests are not given the status, and their page refuses as before.
  if (view === null && refusal === 404) {
    return (await leagueDeletedAtAddress()) ? <LeagueDeleted /> : <PlatformNotFound />;
  }
  if (view === null) return children;
  const site = await siteOfThisRequest(view.context.league.id, view.context.league.slug);
  const path = (await headers()).get(pathHeader) ?? '';
  const league = view.context.league;
  // The tracker has a frame of its own (step 2.35; docs/build/DESIGN.md section 7, line
  // 11): no public header, menu or footer, so one stray tap cannot leave a game, and
  // none of the league's design, which must never reach the scoring screen (record 064).
  // Its page draws the league's look itself where it only refuses (tracker-page.tsx).
  if (isTrackerAddress(league, path)) return children;
  // The admin has a frame of its own too (step 2.103; DESIGN.md section 4, line 20): for
  // someone the admin is open to, its layout draws the admin's own header and menu, and
  // the public site's header, tabs and footer are not shown at all. Anyone else at an
  // admin address is refused by the page, inside the league's frame as before.
  if (isStaffAddress(league, path) && (await leagueView(routeLeague, 'admin')) !== null) {
    return children;
  }
  const current = currentMenuPage(league, path);
  // The league's own About and Rules (step 2.285) are of no season: no picker on them.
  const seasons = await seasonsOfLeague(league.id);
  const season =
    current === null || isOwnTextPage(current) ? null : headerSeason(league, path, seasons);
  // A sport with no tracker (step 2.291): the season shown keeps no statistics.
  const statsKept = shownSeasonKeepsStats(path, seasons);
  // The league's own pages it has written (step 2.285): only those are in the menu.
  const ownPages = ownTextPages.filter((page) => paragraphsOf(site.texts?.[page]).length > 0);
  const account = view.context.account;
  const ports = await webPorts();
  // "Awards" in the menu while its page exists: the league's awards switch (2.313 fix 1).
  const awardsShown = await ports.awards.awardsShown(league.id);
  const facts = await siteFactsOfThisRequest(league.id);
  const email = await signedInEmail();
  // The person's teams are read while the header is drawn, not before it: waiting for them
  // here, for a signed-in person only, would let the page under the header be drawn first
  // for them and not for a visitor, and the page's own picker would then be numbered
  // differently (React's useId), so the page served would differ by who asked.
  const teams =
    account === null
      ? null
      : myTeamsOf(ports, {
          leagueId: league.id,
          accountId: account.accountId,
          holder: () => ports.accessOf(commandContextOf(view.context)),
        }).then((mine) => mine.teams.length);
  return (
    <div className="league-site ui-root">
      <DesignStyle design={site.design} />
      <a className="site-skip" href="#content">
        {t('shell.skipToContent')}
      </a>
      <SiteNotice notice={facts.notice} />
      <SiteHeader
        league={league}
        name={site.name}
        crest={crestAddress(league, await ports.logos.crestOf(league.id))}
        account={accountMenuOf(view, email, path)}
        myTeam={
          teams === null ? undefined : (
            <MyTeamOfPerson view={view} email={email} path={path} teams={teams} />
          )
        }
        signInHref={signInHrefFrom(path)}
        current={current}
        season={season}
        ownPages={ownPages}
        statsKept={statsKept}
        awardsShown={awardsShown}
      />
      <PastSeasonLine season={season} />
      <MenuCloser />
      <SignedOutNotice path={path} signedIn={account !== null} />
      <LeagueNotice status={view.context.league.status} />
      <div className="site-body" id="content">
        {/* A page's own "not found" the proxy answered 404 (a missing game, part 2, T-988):
            the screen `not-found.tsx` draws inside a shown league, drawn in place of the
            page, so it shows with scripts off; the page is not drawn. */}
        {refusal === 404 ? <LeagueNotFound league={league} /> : children}
        <TableEdge />
        <PickersTrue />
      </div>
      <SiteFooter
        name={site.name}
        contact={site.texts}
        from={path}
        madeUp={ports.madeUpWorld}
        testCopy={ports.testCopy}
      />
    </div>
  );
}
