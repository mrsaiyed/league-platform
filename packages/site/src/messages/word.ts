// The league's own words (step 2.139, U-4, T5 §6): a page asks `word(wording, 'division')`
// and gets "Conference" in a league that calls its divisions that, and our "division"
// elsewhere. The one place a page turns a league's wording into text; our words are in
// the message files (en/word.ts), never here.
//
// S-204: a league that set only the singular gets it with an "s" for the plural
// ("Week", "Weeks"), and one that set only the plural gets our singular; the admin types
// the other box to change that. A league's word keeps the case it was typed in; ours is
// lower case. Either is capitalised when it starts a sentence or a heading.
import type { LeagueWording, WordKey } from '@srleagues/contracts';
import { en } from './en.ts';
import type { Catalog } from './translate.ts';

export type WordOptions = {
  /** The plural ("Conferences"); the singular when left out. */
  readonly plural?: boolean;
  /** At the start of a sentence or a heading: the first letter capitalised. */
  readonly start?: boolean;
  /** The language's own words; English when left out. */
  readonly catalog?: Catalog;
  /** The language, for capitalising ("en" when left out). */
  readonly locale?: string;
};

function ours(catalog: Catalog, key: WordKey, plural: boolean): string {
  const name = `word.${key}.${plural ? 'many' : 'one'}`;
  const found = Object.hasOwn(catalog, name) ? catalog[name] : undefined;
  return found ?? (en as Catalog)[name] ?? key;
}

/** The word a page shows for `key` in a league with this wording. */
export function word(
  wording: LeagueWording | undefined,
  key: WordKey,
  options: WordOptions = {},
): string {
  const plural = options.plural === true;
  const catalog = options.catalog ?? en;
  const set = wording?.[key];
  const typed = plural
    ? (set?.many ?? (set?.one === undefined ? undefined : `${set.one}s`))
    : set?.one;
  const text = typed ?? ours(catalog, key, plural);
  if (options.start !== true) return text;
  const first = text.charAt(0).toLocaleUpperCase(options.locale ?? 'en');
  return first + text.slice(1);
}

/** The fill a translator uses for a league with this wording (T-778). */
export function wordFillOf(
  wording: LeagueWording | undefined,
  locale: string,
): (key: string, plural: boolean, start: boolean) => string {
  return (key, plural, start) => word(wording, key as WordKey, { plural, start, locale });
}
