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
 * "Your leagues" in the admin's menu (step 2.292): a short list of the person's leagues, the
 * one the page is in marked and not a link, each other one opening the same admin page there
 * (your-leagues.ts), then "All your leagues", the account page. Plain links, so it works with
 * scripts switched off; drawn in the menu, which the frame draws once at any width. Nothing
 * for someone with one league.
 */
export function YourLeaguesList({ entries }: { readonly entries: readonly YourLeagueEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <nav className="your-leagues" aria-label={t('admin.yourLeagues')} data-your-leagues="">
      <p className="your-leagues-title">{t('admin.yourLeagues')}</p>
      <ul>
        {entries.map((entry) => (
          <li key={entry.leagueId}>
            {entry.current ? (
              <span aria-current="true" data-your-league={entry.leagueId} dir="auto">
                {entry.name}
                <span className="your-leagues-here">{t('admin.yourLeagues.here')}</span>
              </span>
            ) : (
              <a href={entry.href} data-your-league={entry.leagueId} dir="auto">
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
    </nav>
  );
}
