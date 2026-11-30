// Every league page's tab title and link preview (step 2.134; P5 C-12): "Schedule · Faraj
// League" in the tab, and a shared link previews with the league's name and a sentence
// about the page. Worked out once, from the address as it arrived, by the league's layout;
// a page that knows more (a game's page names both teams) gives its own words, which the
// layout's template ends with the league's name. Nothing here names a person: a youth
// league's previews show no names at all, whatever its name setting (S-213).
import { adminAreas, leagueUrl, type LeagueAddressee } from '@srleagues/core';
import type { Metadata } from 'next';
import { t } from '../../server/messages.ts';
import { menuPageAt } from './current-menu-page.ts';

/** What a page is called before the league's name, and the sentence its preview gives. */
export type PageWords = { readonly name: string | null; readonly sentence: string };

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
 */
export function pageWordsAt(league: LeagueAddressee, leagueName: string, path: string): PageWords {
  const at = plain(path);
  const named = { league: leagueName };
  const menu = menuPageAt(league, path);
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
    const area = adminAreas.find((one) => one === admin[0]);
    const adminName = t('admin.title');
    return {
      name:
        area === undefined
          ? adminName
          : t('page.inArea', { page: t(`admin.area.${area}`), area: adminName }),
      sentence: t('page.preview.admin', named),
    };
  }
  const pages = [
    ['players', 'page.player'],
    ['games', 'page.game'],
    ['score', 'page.score'],
    ['my', 'nav.my'],
  ] as const;
  for (const [segment, key] of pages) {
    if (under(at, `${plain(leagueUrl(league, 'home'))}/${segment}`) !== null) {
      return { name: t(key), sentence: t('page.preview.page', named) };
    }
  }
  return { name: null, sentence: t('page.preview.page', named) };
}

/**
 * The layout's metadata for a league page: its tab title, and the preview a shared link
 * shows (Open Graph and the summary card), all from `words`. A page that gives its own title
 * gets the league's name after it (`template`).
 */
export function leaguePageMetadata(leagueName: string, words: PageWords): Metadata {
  const title =
    words.name === null ? leagueName : t('page.title', { page: words.name, league: leagueName });
  return {
    title: { default: title, template: t('page.title', { page: '%s', league: leagueName }) },
    description: words.sentence,
    openGraph: { title, description: words.sentence, siteName: leagueName, type: 'website' },
    twitter: { card: 'summary', title, description: words.sentence },
  };
}
