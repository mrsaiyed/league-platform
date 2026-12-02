import { platformUrl } from '@srleagues/core';
import { t } from '../../server/messages.ts';
import type { YourLeagueEntry } from './your-leagues.ts';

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
          </li>
        ))}
      </ul>
      <a className="your-leagues-all" href={platformUrl('account')} data-all-your-leagues="">
        {t('admin.yourLeagues.all')}
      </a>
    </nav>
  );
}
