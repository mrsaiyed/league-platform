// The standings (step 2.307): compact (four columns, each level-teams note cut to its first
// sentence) as on today's home page, or full. Beside the latest results, a short column is
// filled out with the season's leaders, so the two columns end about level.
import type { BlockOptions } from '@srleagues/contracts';
import { displayLabels } from '@srleagues/site';
import { EmptyPanel, Section, StandingsTable, TableKey } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { BeingCorrectedNote, HomeLeaders } from '../../schedule-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

type Table = HomeBlockData['tables'][number];

/**
 * The tables a block draws (part c): one division's when the admin named one the season
 * has (every table otherwise, so a renamed or removed division never empties the block),
 * the seed column left out when the admin turned it off.
 */
export function tablesShown(
  tables: readonly Table[],
  options: BlockOptions<'standings'>,
): readonly Table[] {
  const division = options.division;
  const kept =
    division !== undefined && tables.some((table) => table.key === division)
      ? tables.filter((table) => table.key === division)
      : tables;
  if (options.seeds !== false) return kept;
  return kept.map((table) => ({
    ...table,
    rows: table.rows.map((row) => ({ ...row, seed: null })),
  }));
}

export function StandingsBlock({
  id,
  options,
  data,
  beside,
}: {
  readonly id: string;
  readonly options: BlockOptions<'standings'>;
  readonly data: HomeBlockData;
  /** Drawn beside the latest results: the leaders that fit fill out its column. */
  readonly beside: boolean;
}) {
  const full = options.layout === 'full';
  const tables = tablesShown(full ? data.tables : data.compacted, options);
  // The default block keeps today's ids; another keeps its own, so two never clash.
  const prefix = id === 'standings' ? 'home' : `home-${id}`;
  return (
    <Section
      title={t('home.standings')}
      kicker={t('home.standings.kicker')}
      more={{ href: data.hrefs.standings, label: t('home.fullStandings') }}
    >
      {data.hasStandings ? (
        <>
          <div className="home-tables">
            {tables.map((table) => (
              <StandingsTable
                key={table.key}
                caption={table.caption}
                idPrefix={`${prefix}-${table.key}`}
                columns={table.columns}
                rows={table.rows}
                footnotes={table.footnotes}
                labels={displayLabels(t).standings}
                emblems
                keyLine={full}
              />
            ))}
          </div>
          {/* One line under all the tables spells out their short words: a line under
              each would make this column taller than the games beside it. */}
          {full ? null : <TableKey columns={data.keyColumns} />}
          <BeingCorrectedNote count={data.beingCorrected} />
          {data.shortened && !full ? (
            <p className="home-notes-more">
              <a href={data.hrefs.standings}>{t('home.whyThisOrder')}</a>
            </p>
          ) : null}
        </>
      ) : (
        <EmptyPanel
          text={t('home.standingsEmpty')}
          action={{ href: data.hrefs.schedule, label: t('home.fullSchedule') }}
        />
      )}
      {beside ? (
        <HomeLeaders
          leaders={data.leadersBeside.leaders}
          levelCut={data.leadersBeside.levelCut}
          placing="beside"
          statsHref={data.hrefs.stats}
        />
      ) : null}
    </Section>
  );
}
