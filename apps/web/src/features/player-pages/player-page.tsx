import { leagueUrl, signedInViewer } from '@srleagues/core';
import {
  EmptyPanel,
  FilterToolbar,
  OptionPicker,
  PageHead,
  Section,
  SortableStatsTable,
  TableKey,
} from '@srleagues/ui';
import { displayLabels } from '@srleagues/site';
import { notFound } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { commandContextOf } from '../../server/context.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { locale, t } from '../../server/messages.ts';
import { playerAddress } from '../../server/player-address.ts';
import {
  firstValue,
  parseStage,
  stageOptions,
  stageParam,
  type SearchParams,
} from '../stats-pages/index.ts';
import { playerPageView, type PlayerTableView } from './player-page-view.ts';

function PlayerTable({ table }: { readonly table: PlayerTableView }) {
  const labels = displayLabels(t);
  return (
    <Section title={table.title} note={table.note ?? undefined}>
      <SortableStatsTable
        caption={table.title}
        captionHidden
        columns={table.columns}
        rows={table.rows}
        initialSort={null}
        locale={locale}
        labels={labels.stats}
      />
      <TableKey columns={table.columns} />
    </Section>
  );
}

/**
 * `/{league}/players/{player}` (step 2.131, P2, P7 "Player pages"): a player's games,
 * season totals and career in this league, as core's readPlayerPage gives them for the
 * person asking (T-758, T-759). The page is drawn per request and never kept (cache-headers.ts),
 * so it is read with the viewer of this request's own sign-in: a staff-only team's player is
 * shown to that team's coach and the league's admins, and is "not found" to everyone else,
 * as is every player while the league's player pages are off. "Not found" is the site's
 * ordinary page, saying nothing of why. A league that holds a child asks not to be indexed
 * on every page, this one too (the league's layout, league-search-marks.ts).
 */
export async function PlayerPage({
  league,
  player,
  search,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  /** The route's `[player]` value: the sealed person id (player-address.ts). */
  readonly player: string;
  readonly search: SearchParams;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const personId = playerAddress.personOf(addressee.id, player);
  if (personId === undefined) return notFound();
  const ports = await webPorts();
  const stage = parseStage(firstValue(search[stageParam]));
  const holder =
    view.context.account === null
      ? undefined
      : await ports.accessOf(commandContextOf(view.context));
  const [read, clock] = await Promise.all([
    ports.publicStats.playerPageOf(
      addressee.id,
      personId,
      signedInViewer(addressee.id, holder),
      stage,
    ),
    ports.publicSchedule.clockOf(addressee.id),
  ]);
  if (!read.ok) return notFound();
  // A season of a sport with no tracker keeps no statistics (step 2.291, S-293): it is not
  // on the page, and a player with no other season has no page.
  const noStats = new Set(
    (await seasonsOfLeague(addressee.id)).filter((s) => s.finalScoreOnly === true).map((s) => s.id),
  );
  const seasons = read.value.seasons.filter((season) => !noStats.has(season.seasonId));
  if (seasons.length === 0) return notFound();
  const page = playerPageView(
    { ...read.value, seasons },
    (game) => leagueUrl(addressee, 'game', { game }),
    clock.timeZone,
  );
  return (
    <main className="player-page">
      <PageHead title={page.name} kicker={page.kicker} sub={page.sub} />
      <FilterToolbar label={displayLabels(t).filters}>
        <OptionPicker
          id="player-stage"
          name={stageParam}
          label={t('stats.showStage')}
          submitLabel={displayLabels(t).show}
          action={leagueUrl(addressee, 'player', { player })}
          value={stage}
          options={stageOptions()}
        />
      </FilterToolbar>
      {page.seasons.map((season) => (
        <section key={season.key} className="player-season" aria-label={season.title}>
          <h2>{season.title}</h2>
          <p className="ui-section-note">{season.teams}</p>
          {season.games === null ? (
            <EmptyPanel text={season.gamesNone} />
          ) : (
            <PlayerTable table={season.games} />
          )}
          <PlayerTable table={season.totals} />
        </section>
      ))}
      <PlayerTable table={page.career} />
    </main>
  );
}
