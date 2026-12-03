// The latest results (step 2.307): as many as fit beside the standings by default, or the
// number the admin chose; each a card (today's) or a row (part c). With no games at all, the season's empty panel stands in its place.
import type { BlockOptions } from '@srleagues/contracts';
import { EmptyPanel, Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { GameList } from '../../schedule-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

/** The panel drawn where the results stand when the season has no games yet. */
export function NoGamesPanel({ data }: { readonly data: HomeBlockData }) {
  return (
    <Section title={t('home.recentResults')} kicker={t('home.results.kicker')}>
      <EmptyPanel
        text={t('home.noGames')}
        action={{ href: data.hrefs.teams, label: t('home.seeTeams') }}
      />
    </Section>
  );
}

/** The results themselves; nothing while the season has no games (the panel says so). */
export function RecentResultsBlock({
  options,
  data,
}: {
  readonly options: BlockOptions<'recent-results'>;
  readonly data: HomeBlockData;
}) {
  if (data.empty) return null;
  const results = options.count === undefined ? data.results : data.recent.slice(0, options.count);
  return (
    <Section title={t('home.recentResults')} kicker={t('home.results.kicker')}>
      {results.length === 0 ? (
        <EmptyPanel
          text={t('home.noResults')}
          action={{ href: data.hrefs.schedule, label: t('home.fullSchedule') }}
        />
      ) : (
        <GameList
          colors={data.colors}
          leagueId={data.leagueId}
          games={results}
          layout={options.style === 'rows' ? 'rows' : 'board'}
          across={data.manyTables ? 'two' : 'one'}
        />
      )}
    </Section>
  );
}
