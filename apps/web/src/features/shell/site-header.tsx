import { leagueUrl, type LeagueAddressee } from '@srleagues/core';
import { displayLabels } from '@srleagues/site';
import { Emblem, FilterToolbar, SeasonPicker } from '@srleagues/ui';
import type { ReactNode } from 'react';
import { t } from '../../server/messages.ts';
import { signOutAction } from '../../server/sign-in/actions.ts';
import { leagueHomeStayUrl } from '../team-pages/index.ts';
import { waitingQuestionWords, type AccountMenu } from './account-menu.ts';
import type { ShownAccountMenu } from './account-menu-reply.ts';
import { AccountButtonView, MyTeamItem, type AccountWords } from './account-button-view.tsx';
import { AccountSlot } from './account-slot.tsx';
import { isOwnTextPage, menuPages, type MenuPage, type OwnTextPage } from './current-menu-page.ts';
import type { HeaderSeason } from './header-season.ts';

const labels = {
  home: 'nav.home',
  schedule: 'nav.schedule',
  standings: 'nav.standings',
  stats: 'nav.stats',
  teams: 'nav.teams',
  awards: 'nav.awards',
  about: 'nav.about',
  rules: 'nav.rules',
} as const;

/** The menu's links, with the page the visitor is on marked for everyone (aria-current). */
function MenuLinks({
  league,
  current,
  season,
  ownPages,
  statsKept,
  awardsShown,
}: {
  readonly league: LeagueAddressee;
  readonly current: MenuPage | null;
  /** A past season chosen in the address: every link keeps it (step 2.172). */
  readonly season: string | undefined;
  /** The league's own pages it has written (step 2.285): About, Rules. */
  readonly ownPages: readonly OwnTextPage[];
  /** The season shown keeps statistics: false for a sport with no tracker (step 2.291). */
  readonly statsKept: boolean;
  /** The league's awards switch is on: its Awards page exists (fix round 1 of 2.313). */
  readonly awardsShown: boolean;
}) {
  const kept = season === undefined ? {} : { season };
  const shown = menuPages.filter(
    (page) =>
      (!isOwnTextPage(page) || ownPages.includes(page)) &&
      (page !== 'stats' || statsKept) &&
      (page !== 'awards' || awardsShown),
  );
  return (
    <ul>
      {shown.map((page) => (
        <li key={page}>
          <a
            href={
              page === 'home'
                ? leagueHomeStayUrl(league, season)
                : // The league's own texts are of no season: their address keeps none.
                  isOwnTextPage(page)
                  ? leagueUrl(league, page)
                  : leagueUrl(league, page, kept)
            }
            aria-current={page === current ? 'page' : undefined}
          >
            {t(labels[page])}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The account button's words, the same for everyone (account-button-view.tsx draws them). */
export function accountWords(): AccountWords {
  return {
    menu: t('account.menu'),
    myTeam: t('account.menu.myTeam'),
    myTeams: t('account.menu.myTeams'),
    admin: t('account.menu.admin'),
    myGames: t('account.menu.myGames'),
    account: t('account.menu.account'),
    signOut: t('account.signOut'),
    signOutAction,
  };
}

/** What a sign-out form tells the server: where the person is (account-menu.ts). */
export function SignOutFields({ fields }: { readonly fields: Readonly<Record<string, string>> }) {
  return Object.entries(fields).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}

/** The account menu as the account button draws it, its first line worded here. */
export function shownAccountMenuOf(account: AccountMenu): ShownAccountMenu {
  const { email, ...rest } = account;
  return { ...rest, who: t('account.signedInAs', { email }) };
}

/**
 * "My team" in the account menu (step 2.168), for someone with a team of the season; nothing
 * for anyone else.
 */
export function MyTeamEntry({ entry }: { readonly entry: AccountMenu['myTeam'] }) {
  return <MyTeamItem entry={entry} words={accountWords()} />;
}

/**
 * The account button of a signed-in person, drawn by the server into a page that is the
 * person's own and never kept: the scoring screen's own frame (step 2.35; DESIGN.md
 * section 7, line 11) and the admin's. A league's public pages draw `AccountSlot` instead,
 * which reads the same menu after the page (step 2.176).
 */
export function AccountButton({
  account,
  myTeam,
}: {
  readonly account: AccountMenu;
  /** "My team" drawn in place of the account's own. */
  readonly myTeam?: ReactNode;
}) {
  return (
    <AccountButtonView
      menu={shownAccountMenuOf(account)}
      words={accountWords()}
      waitingQuestion={waitingQuestionWords()}
      myTeam={myTeam}
    />
  );
}

/**
 * The header of every page of a league. First row: the league's mark (its first letter in
 * a shield, until it has a logo of its own) and its name (U-8), with nothing written under
 * it, then the season picker on the pages that show one season, and the account button: the
 * way in for a visitor, coming back to this page; for a signed-in person, their menu.
 * Second row: the menu.
 *
 * On a phone the first row is the mark, the name and one menu button. The button opens a
 * panel in the header itself: the menu's links and sign-in, then the season picker. The
 * panel is a plain disclosure and the picker has its own button, so all of it works with
 * scripts switched off. The picker is in the page once, after the menu, and only one of
 * the two menus and one of the two sign-in links is ever drawn, whatever the width: so the
 * keyboard goes through the header in the order the eye does, on a phone and on a laptop.
 */
export function SiteHeader({
  league,
  name,
  accountAddress,
  signInHref,
  current = null,
  season = null,
  crest = null,
  ownPages = [],
  statsKept = true,
  awardsShown = false,
}: {
  readonly league: LeagueAddressee;
  readonly name: string;
  /** The league's kept crest's address (step 2.274), drawn in place of its shield. */
  readonly crest?: string | null;
  /**
   * Where the page's script asks for the account button of whoever is signed in on this
   * device (account-menu-address.ts, step 2.176): the page itself holds a visitor's link.
   */
  readonly accountAddress: string;
  /** Where signing in leads: the sign-in screen, coming back to this page. */
  readonly signInHref: string;
  /** The page of the menu the visitor is on, if any. */
  readonly current?: MenuPage | null;
  /** The league's own pages it has written (step 2.285): About and Rules, in the menu. */
  readonly ownPages?: readonly OwnTextPage[];
  /** The season shown keeps statistics (step 2.291): no "Stats" in the menu otherwise. */
  readonly statsKept?: boolean;
  /** The league's awards switch is on (fix round 1 of 2.313): "Awards" in the menu. */
  readonly awardsShown?: boolean;
  /** The season picker, on a page that has one (header-season.ts). */
  readonly season?: HeaderSeason | null;
}) {
  const words = displayLabels(t);
  const menuWords = accountWords();
  const waiting = waitingQuestionWords();
  const signInText = t('account.signInOrCreate');
  return (
    <header className="site-header">
      <div className="site-column site-header-top">
        <div className="site-brand">
          <Emblem name={name} kind="league" logo={crest} />
          <a className="site-name" href={leagueHomeStayUrl(league)} dir="auto">
            <span>{name}</span>
          </a>
        </div>
        <details className="site-menu">
          <summary>
            <span className="site-menu-icon" aria-hidden="true" />
            <span className="ui-visually-hidden">{t('nav.menu')}</span>
          </summary>
          <nav className="site-menu-panel" aria-label={t('nav.menu')}>
            <MenuLinks
              league={league}
              current={current}
              season={season?.past?.slug}
              ownPages={ownPages}
              statsKept={statsKept}
              awardsShown={awardsShown}
            />
            <AccountSlot
              address={accountAddress}
              place="panel"
              words={menuWords}
              waitingQuestion={waiting}
              signInLink={
                <a className="site-menu-sign-in" href={signInHref}>
                  {signInText}
                </a>
              }
            />
          </nav>
        </details>
        {season === null ? null : (
          <div className="site-season">
            <FilterToolbar label={words.filters}>
              <SeasonPicker
                id="site-season"
                label={words.season}
                submitLabel={words.show}
                action={season.action}
                value={season.value}
                options={season.options}
                keep={season.keep}
              />
            </FilterToolbar>
          </div>
        )}
        <AccountSlot
          address={accountAddress}
          place="row"
          words={menuWords}
          waitingQuestion={waiting}
          signInLink={
            <a className="site-sign-in" href={signInHref}>
              {signInText}
            </a>
          }
        />
      </div>
      <nav className="site-tabs" aria-label={t('nav.menu')}>
        <div className="site-column">
          <MenuLinks
            league={league}
            current={current}
            season={season?.past?.slug}
            ownPages={ownPages}
            statsKept={statsKept}
            awardsShown={awardsShown}
          />
        </div>
      </nav>
    </header>
  );
}
