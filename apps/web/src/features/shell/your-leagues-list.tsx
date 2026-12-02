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
 * "Your leagues" in the admin's side menu (step 2.292): a short list of the person's leagues,
 * the one the page is in marked and not a link, each other one opening the same admin page
 * there (your-leagues.ts), then "All your leagues", the account page. Plain links, so it
 * works with scripts switched off. Nothing for someone with one league. The list sits behind
 * one "Your leagues" button (fix 2), a native disclosure that opens without scripts, so the
 * league's own areas keep the side's height. It is drawn once, at the side only (fix 5): the
 * phone's panel has only the "All your leagues" link (AllYourLeaguesLink), so the admin's
 * pages stay small (needs-result-test). Its names carry no league ID.
 *
 * The pair `data-your-league` + `dir="auto"` on a name is reserved to this list: the page
 * checks (`scripts/check-web-shell.mjs`) excuse a league's name only there. Do not reuse it.
 */
export function YourLeaguesList({ entries }: { readonly entries: readonly YourLeagueEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <nav className="your-leagues" aria-label={t('admin.yourLeagues')} data-your-leagues="">
      <details className="your-leagues-fold">
        <summary className="your-leagues-title">{t('admin.yourLeagues')}</summary>
        <div className="your-leagues-open">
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
          <AllLink />
        </div>
      </details>
    </nav>
  );
}

function AllLink() {
  return (
    <a className="your-leagues-all" href={platformUrl('account')} data-all-your-leagues="">
      {t('admin.yourLeagues.all')}
    </a>
  );
}

/**
 * The phone panel's part of "Your leagues" (fix 5 of step 2.292): only the "All your leagues"
 * link to the account page, where every league is listed. Nothing for someone with one league,
 * as the side's list.
 */
export function AllYourLeaguesLink({ entries }: { readonly entries: readonly YourLeagueEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <p className="your-leagues" data-your-leagues-link="">
      <AllLink />
    </p>
  );
}
