// `/{league}/sponsors` (step 2.283, P2): the sponsors of the season the page shows (the same
// season choice as the home and the awards page; with several programs, each program's
// current season shows its own when chosen), by name and link. Off by the league's
// `site.sponsors` switch, the page is not found.
import { EmptyPanel, PageHead } from '@srleagues/ui';
import { notFound } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { shownSponsors } from '../../server/sponsors.ts';
import { chooseSeason, firstValue, type SearchParams } from '../stats-pages/index.ts';
import { SponsorList } from './sponsor-list.tsx';

export async function SponsorsPage({
  league,
  search,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const { sponsors } = await webPorts();
  if (!(await sponsors.sponsorsShown(addressee.id))) return notFound();
  const seasons = await seasonsOfLeague(addressee.id);
  const asked = firstValue(search['season']);
  const season = chooseSeason(seasons, asked);
  if (season === undefined && asked !== undefined && asked !== '') return notFound();
  const list = season === undefined ? [] : await sponsors.seasonSponsorsOf(addressee.id, season.id);
  if (list === undefined) return notFound();
  return (
    <main>
      <PageHead title={t('sponsors.heading')} kicker={season?.name} sub={t('sponsors.lead')} />
      {season === undefined ? (
        <EmptyPanel text={t('sponsors.noSeason')} />
      ) : list.length === 0 ? (
        <EmptyPanel text={t('sponsors.empty')} />
      ) : (
        <section className="staff-panel" aria-label={t('sponsors.listTitle')}>
          <SponsorList sponsors={shownSponsors(addressee, list)} place="page" />
        </section>
      )}
    </main>
  );
}
