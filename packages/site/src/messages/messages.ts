// The message-file loader and lookup (T-187). A missing key is an error, never a blank.
// The lookup itself is translate.ts, which holds no message file: code that runs in the
// browser uses that with the words its page sent, never this file (step 2.38, L9).
import type { LeagueWording } from '@srleagues/contracts';
import { en } from './en.ts';
import { translatorFrom, type Catalog, type Translate, type WordFill } from './translate.ts';
import { wordFillOf } from './word.ts';

export const catalogs: Readonly<Record<string, Catalog>> = { en };

/** Keys the base catalog has and the other lacks (and the reverse, as extras). */
export function compareCatalogs(base: Catalog, other: Catalog) {
  return {
    missing: Object.keys(base).filter((k) => !Object.hasOwn(other, k)),
    extra: Object.keys(other).filter((k) => !Object.hasOwn(base, k)),
  };
}

/** Looks up `locale` (then its language, e.g. "ar" for "ar-EG"). Unknown locales fall back to English. */
export function createTranslator(
  locale: string,
  available: Readonly<Record<string, Catalog>> = catalogs,
  /** The league's own words (step 2.139); the catalog's when left out. */
  words?: WordFill,
): Translate {
  return translatorFrom(locale, available, en, words);
}

/**
 * A translator in a league's own words (T-778): what a job or any code outside a page's
 * request uses, with the wording it read for that league itself.
 */
export function leagueTranslator(
  locale: string,
  wording: LeagueWording | undefined,
  available: Readonly<Record<string, Catalog>> = catalogs,
): Translate {
  return createTranslator(locale, available, wordFillOf(wording, locale));
}
