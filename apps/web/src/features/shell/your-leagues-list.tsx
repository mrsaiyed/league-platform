import type { ReactElement } from 'react';
import { platformUrl } from '@srleagues/core';
import { t } from '../../server/messages.ts';
import { sportsInWords, stateInWords } from './my-leagues-list.tsx';
import type { YourLeagueEntry } from './your-leagues.ts';

/**
 * The muted line under a league's name (review of step 2.292, L6): its sport, so "Youth
 * League" for basketball and for soccer can be told apart, and its state when it is not
 * published (a draft, archived, suspended). Nothing when there is neither.
 */
function EntryFacts({ entry }: { readonly entry: YourLeagueEntry }) {
  const sport = entry.sports === null || entry.sports.length > 0;
  const state = entry.status !== 'live';
  if (!sport && !state) return null;
  return (
    <span className="your-leagues-facts" data-your-league-facts={entry.status}>
      {sport ? <span dir="auto">{sportsInWords(entry.sports)}</span> : null}
      {state ? <span>{stateInWords(entry.status)}</span> : null}
    </span>
  );
}

/**
 * The list itself (fix 4 of step 2.292), made once per list of entries: the frame draws it in
 * the phone's panel and at the side, and the page's data then carries the same drawing once
 * by reference instead of twice (the admin's pages must stay small, needs-result-test). Its
 * names carry no league ID: the list draws only a league's name, address, sport and state.
 */
const drawn = new WeakMap<readonly YourLeagueEntry[], ReactElement>();
function drawnList(entries: readonly YourLeagueEntry[]): ReactElement {
  const known = drawn.get(entries);
  if (known !== undefined) return known;
  const list = (
    <>
      <ul>
        {entries.map((entry) => (
          <li key={entry.href}>
            {entry.current ? (
              <span aria-current="true" data-your-league="" dir="auto">
                {entry.name}
                <span className="your-leagues-here">{t('admin.yourLeagues.here')}</span>
              </span>
            ) : (
              <a href={entry.href} data-your-league="" dir="auto">
                {entry.name}
              </a>
            )}
            <EntryFacts entry={entry} />
          </li>
        ))}
      </ul>
      <a className="your-leagues-all" href={platformUrl('account')} data-all-your-leagues="">
        {t('admin.yourLeagues.all')}
      </a>
    </>
  );
  drawn.set(entries, list);
  return list;
}

/**
 * "Your leagues" in the admin's menu (step 2.292): a short list of the person's leagues, the
 * one the page is in marked and not a link, each other one opening the same admin page there
 * (your-leagues.ts), then "All your leagues", the account page. Plain links, so it works with
 * scripts switched off. Nothing for someone with one league. `folded` (the side menu on a
 * laptop, fix 2): the list sits behind one "Your leagues" button, a native disclosure that
 * opens without scripts, so the league's own areas keep the side's height.
 *
 * The pair `data-your-league` + `dir="auto"` on a name is reserved to this list: the page
 * checks (`scripts/check-web-shell.mjs`) excuse a league's name only there. Do not reuse it.
 */
export function YourLeaguesList({
  entries,
  folded = false,
}: {
  readonly entries: readonly YourLeagueEntry[];
  readonly folded?: boolean;
}) {
  if (entries.length === 0) return null;
  const list = drawnList(entries);
  return (
    <nav className="your-leagues" aria-label={t('admin.yourLeagues')} data-your-leagues="">
      {folded ? (
        <details className="your-leagues-fold">
          <summary className="your-leagues-title">{t('admin.yourLeagues')}</summary>
          <div className="your-leagues-open">{list}</div>
        </details>
      ) : (
        <>
          <p className="your-leagues-title">{t('admin.yourLeagues')}</p>
          {list}
        </>
      )}
    </nav>
  );
}
