import { t } from '../../server/messages.ts';
import type { HeaderSeason } from './header-season.ts';

/**
 * Under the header of a page of a past season (step 2.172): "You are looking at Spring 2026.
 * Go to the current season.", the link going to the same page in the current season. A
 * plain line and link, so it works with scripts switched off. Nothing for the current season.
 */
export function PastSeasonLine({ season }: { readonly season: HeaderSeason | null }) {
  const past = season?.past ?? null;
  if (past === null) return null;
  return (
    <p className="site-notice" data-past-season="">
      {t('shell.pastSeason', { season: past.name })}{' '}
      <a href={past.currentHref}>{t('shell.pastSeasonCurrent')}</a>
    </p>
  );
}
