// The shell's screens (steps 1.17 and 1.18): placeholders for pages not built yet, the
// admin's navigation, the notice on a league that is not public, and the league's
// design, header (with its season picker) and footer; the frame of a page that belongs to no
// league, and the two "not found" screens (step 2.85); the Terms and Privacy note until
// the lawyer's versions exist (step 2.135).
export {
  accountMenuOf,
  isAdminPage,
  isScoringPage,
  signInHrefFrom,
  waitingQuestionWords,
  type AccountMenu,
} from './account-menu.ts';
export {
  currentMenuPage,
  isOwnTextPage,
  ownTextPages,
  type MenuPage,
  type OwnTextPage,
} from './current-menu-page.ts';
export { DesignStyle, displayStylesheet, displayStylesheetMark } from './design-style.tsx';
export { headerSeason, shownSeasonKeepsStats, type HeaderSeason } from './header-season.ts';
export { LeagueNotice } from './league-notice.tsx';
export { MenuCloser } from './menu-closer.tsx';
export { PastSeasonLine } from './past-season-line.tsx';
export { SiteNotice } from './site-notice.tsx';
export { LegalNote, legalContactAnchor, legalNoteHref, type LegalPage } from './legal-note.tsx';
export {
  AccountLeaguesList,
  groupOf,
  leagueGroups,
  membershipsInWords,
  MyLeaguesList,
  sportsInWords,
} from './my-leagues-list.tsx';
export { AllYourLeaguesLink, YourLeaguesList } from './your-leagues-list.tsx';
export { yourLeagueEntries, type YourLeagueEntry } from './your-leagues.ts';
export { LeagueSitePage } from './league-site-page.tsx';
export { NotBuilt } from './not-built.tsx';
export { LeagueDeleted, LeagueNotFound, PlatformNotFound } from './not-found-screens.tsx';
export { RefusalAfter } from './refusal-after.tsx';
export { DocumentShown, RefusalFresh } from './refusal-fresh.tsx';
export { RefusalPage } from './refusal-page.tsx';
export { refusalScreenOf, type RefusalScreen } from './refusal-screen.ts';
export { SignedOutNotice } from './signed-out-notice.tsx';
export { signedOutWords } from './signed-out-words.ts';
export { SiteFooter } from './site-footer.tsx';
export { AccountButton, MyTeamEntry, SignOutFields, SiteHeader } from './site-header.tsx';
export { accountMenuAddress, accountMenuParts } from './account-menu-address.ts';
export { platformDesign, StandalonePage } from './standalone-page.tsx';
export { TestCopyLine } from './test-copy-line.tsx';

/** What Next.js gives every page and layout under `[league]`. */
export type LeagueRouteProps = { readonly params: Promise<{ readonly league: string }> };
export {
  leaguePageMetadata,
  notTherePreview,
  pageWordsAt,
  type PageViewer,
  type PageWords,
} from './page-title.ts';
