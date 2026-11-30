// The interface text of the server's pages (T-187). English until a league's own
// language is chosen (step 1.18).
//
// The league's own words (step 2.139, U-4, T-775): a message holds `{word:division}` and
// the like, and `t` fills it with the words of the league this request is drawn for, kept
// once per request (React cache) by `keepLeagueWording`, which the league's page loader
// calls before any of the page's text is worded. Outside a league's page (the platform's
// own pages, a test), or before the words are known, our own words are used.
import type { LeagueWording, WordKey } from '@srleagues/contracts';
import { catalogs, createTranslator, word, type Translate } from '@srleagues/site';
import { cache } from 'react';

export const locale = 'en';

/** This request's league words: one holder per request, empty until a page loader fills it. */
const requestWords = cache((): { wording: LeagueWording | undefined } => ({ wording: undefined }));

/** Called by the league's page loader with the league's words, before its text is worded. */
export function keepLeagueWording(wording: LeagueWording | undefined): void {
  requestWords().wording = wording;
}

export const t: Translate = createTranslator(locale, catalogs, (key, plural, start) =>
  word(requestWords().wording, key as WordKey, { plural, start, locale }),
);

/** A key of a message that is not a plural. */
export type TextKey = Parameters<Translate>[0];
