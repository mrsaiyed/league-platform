// Every league page's tab title and link preview (step 2.134; P5 C-12): "Schedule · Faraj
// League" in the tab, and a shared link previews with the league's name and a sentence
// about the page. Worked out once, from the address as it arrived, by the league's layout;
// a page that knows more (a game's page names both teams) gives its whole title itself. Nothing here names a person: a youth
// league's previews show no names at all, whatever its name setting (S-213).
import { adminAreas, leagueUrl, type AdminArea, type LeagueAddressee } from '@srleagues/core';
import type { Metadata } from 'next';
import { t } from '../../server/messages.ts';
import { isOwnTextPage, menuPageAt, type OwnTextPage } from './current-menu-page.ts';

/** What a page is called before the league's name, and the sentence its preview gives. */
export type PageWords = { readonly name: string | null; readonly sentence: string };

/** Who is looking, as far as a page's words go: a page this person may not open says nothing. */
export type PageViewer = { readonly signedIn: boolean; readonly runsTheLeague: boolean };

const plain = (address: string): string =>
  (address.split(/[?#]/)[0] ?? '').replace(/\/+$/, '').toLowerCase();

/** The part of `path` under `base`, split; null when `path` is not `base` or under it. */
function under(path: string, base: string): readonly string[] | null {
  if (path === base) return [];
  if (!path.startsWith(`${base}/`)) return null;
  return path.slice(base.length + 1).split('/');
}

/**
 * The page `path` (the address as it arrived) is, in words: its name for the tab (null on
 * the league's home, whose tab is the league's name alone) and its preview's sentence.
 * Null for the admin to someone who does not run the league, and for "my" pages to someone
 * signed out: they are sent elsewhere, and their preview is our site's name only (review L5).
 * An admin area this server does not draw (`shownArea`, from server/releases.ts: an area
 * not built yet, in staging and production) is named as an address that is no area, since
 * that is how its page answers there: nothing unfinished shows, not even in the tab.
 */
export function pageWordsAt(
  league: LeagueAddressee,
  leagueName: string,
  path: string,
  /**
   * Who is looking, asked only at the admin's and "my" addresses, which are never kept: every
   * other page's words are the same for everyone (step 2.176 part 2, T-995).
   */
  viewer: () => PageViewer,
  shownArea: (area: AdminArea) => boolean,
  /** The league's own pages it has written (step 2.285); an unwritten one is "not found". */
  written: readonly OwnTextPage[] = [],
): PageWords | null {
  const at = plain(path);
  const named = { league: leagueName };
  const menu = menuPageAt(league, path);
  // An About or Rules page not written answers "not found": no tab title or preview of its own.
  if (menu !== null && isOwnTextPage(menu.page) && !written.includes(menu.page)) return null;
  if (menu !== null && menu.page === 'home') {
    return { name: null, sentence: t('page.preview.home', named) };
  }
  if (menu !== null && menu.exact) {
    return { name: t(`nav.${menu.page}`), sentence: t(`page.preview.${menu.page}`, named) };
  }
  if (menu?.page === 'teams')
    return { name: t('page.team'), sentence: t('page.preview.team', named) };
  const admin = under(at, plain(leagueUrl(league, 'admin')));
  if (admin !== null) {
    if (!viewer().runsTheLeague) return null;
    const area = adminAreas.find((one) => one === admin[0] && shownArea(one));
    const adminName = t('admin.title');
    return {
      name:
        area === undefined
          ? adminName
          : t('page.inArea', { page: t(`admin.area.${area}`), area: adminName }),
      sentence: t('page.preview.admin', named),
    };
  }
  const home = plain(leagueUrl(league, 'home'));
  if (under(at, `${home}/my`) !== null && !viewer().signedIn) return null;
  // The copy of a game the tracker could not send (T-29) and an invitation: the page's own
  // name, given here so that the layout builds every title (review L4).
  const upload = under(at, `${home}/score`);
  if (upload !== null && upload.length === 2 && upload[1] === 'upload') {
    return { name: t('tracker.upload.title'), sentence: t('page.preview.page', named) };
  }
  const pages = [
    ['invitation', 'invitation.title'],
    ['players', 'page.player'],
    ['games', 'page.game'],
    ['score', 'page.score'],
    ['my', 'nav.my'],
  ] as const;
  for (const [segment, key] of pages) {
    if (under(at, `${home}/${segment}`) !== null) {
      return { name: t(key), sentence: t('page.preview.page', named) };
    }
  }
  return { name: null, sentence: t('page.preview.page', named) };
}

/**
 * The layout's metadata for a league page: its whole tab title, and the preview a shared
 * link shows (Open Graph and the summary card), all from `words`. No title template: Next
 * writes a page's title into a template with `String.replace`, which a "%s" or "$&" in a
 * league's or a team's name would garble (review L4). A page that knows more (a game's)
 * gives its whole title itself, as `absolute`.
 */
export function leaguePageMetadata(leagueName: string, words: PageWords): Metadata {
  const title =
    words.name === null ? leagueName : t('page.title', { page: words.name, league: leagueName });
  return {
    title,
    description: words.sentence,
    openGraph: { title, description: words.sentence, siteName: leagueName, type: 'website' },
    twitter: { card: 'summary', title, description: words.sentence },
  };
}

/**
 * A page that is not there (a missing game, team or player) previews as our site's name
 * only, as a draft league does, not as the page it would have been (review L6).
 */
export const notTherePreview: Metadata = {
  title: { absolute: t('shell.siteName') },
  description: null,
  openGraph: null,
  twitter: null,
};
