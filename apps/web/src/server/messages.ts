// The interface text of the server's pages (T-187). English until a league's own
// language is chosen (step 1.18).
//
// The league's own words (step 2.139, U-4, T-775, T-778): a message holds
// `{word:division}` and the like, and `t` fills it with the words of the league this
// request is drawn for. They are kept once per request by `keepLeagueWording`, which the
// one way to a league's request calls (`siteOfThisRequest`, through `loadLeaguePage`, the
// league's layout and every server action that resolves its league) before any of its
// text is worded. They are kept on the framework's own store for this request, which a
// page render, a server action and a route handler all run inside (T-778): React's cache
// holds nothing outside a render, so an action's answers would have been in our words.
// Outside any request (a test, a job) our own words are used; a job words with the
// league it read itself (`leagueTranslator`).
import './request-storage-global.ts';
import type { LeagueWording } from '@srleagues/contracts';
import { catalogs, createTranslator, wordFillOf, type Translate } from '@srleagues/site';
import { workUnitAsyncStorage } from 'next/dist/server/app-render/work-unit-async-storage.external.js';

export const locale = 'en';

type Holder = { wording: LeagueWording | undefined };

/** Each request's league words, by the framework's store for that request. */
const held = new WeakMap<object, Holder>();

function requestWords(): Holder | undefined {
  const store: object | undefined = workUnitAsyncStorage.getStore();
  if (store === undefined) return undefined;
  const found = held.get(store);
  if (found !== undefined) return found;
  const holder: Holder = { wording: undefined };
  held.set(store, holder);
  return holder;
}

/** Called with the league's words when a request's league is known, before its text is worded. */
export function keepLeagueWording(wording: LeagueWording | undefined): void {
  const holder = requestWords();
  if (holder !== undefined) holder.wording = wording;
}

/** The words this request's league uses; undefined outside a league's request. */
export function wordingOfThisRequest(): LeagueWording | undefined {
  return requestWords()?.wording;
}

export const t: Translate = createTranslator(locale, catalogs, (key, plural, start) =>
  wordFillOf(wordingOfThisRequest(), locale)(key, plural, start),
);

/** A key of a message that is not a plural. */
export type TextKey = Parameters<Translate>[0];
