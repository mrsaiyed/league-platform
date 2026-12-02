import { pageOf, type PageDocument } from '@srleagues/contracts';
import { leagueUrl, type LeagueAddressee } from '@srleagues/core';
import { EmptyPanel, PageHead, StandingsTable } from '@srleagues/ui';
import { displayLabels } from '@srleagues/site';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { webPorts } from '../../server/container.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { leagueSites, siteOf } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { buildStandingsViews, type StandingsTableView } from './build-standings.ts';
import { chooseSeason, firstValue } from './choose-season.ts';

export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

/** The tables of one season, as the page draws them. Nothing here reads anything. */
export function StandingsTables({
  tables,
  scheduleHref,
}: {
  readonly tables: readonly StandingsTableView[];
  /** Where "See the full schedule" goes while there is nothing to rank yet. */
  readonly scheduleHref?: string;
}) {
  const labels = displayLabels(t).standings;
  return tables.length === 0 ? (
    <EmptyPanel
      text={t('standings.empty')}
      action={
        scheduleHref === undefined
          ? undefined
          : { href: scheduleHref, label: t('home.fullSchedule') }
      }
    />
  ) : (
    <div className="ui-stack">
      {tables.map((table) => (
        <section key={table.key}>
          <StandingsTable
            caption={table.caption}
            idPrefix={table.key}
            columns={table.columns}
            rows={table.rows}
            footnotes={table.footnotes}
            labels={labels}
            emblems
          />
        </section>
      ))}
    </div>
  );
}

/** What the foot of the standings page is told: whose league, and which season's tables. */
export type StandingsFoot = {
  readonly addressee: LeagueAddressee & { readonly id: string };
  readonly season: { readonly id: string; readonly slug: string; readonly isCurrent: boolean };
};

/**
 * The standings page's parts, read and drawn once (step 2.307): the page's blocks place
 * them. `tables` is the tables with the line under them; `after` what follows them (the
 * latest results); both are drawn as today, `after` only once there are tables.
 */
export type StandingsBlockData = {
  readonly tables: ReactNode;
  readonly after: ReactNode;
};

/**
 * `/{league}/standings`: one table per division, shown to everyone as the league's page
 * (S-22: standings are never restricted). `after` draws what follows the tables once there
 * are tables to follow: the route puts the season's latest results there, which are the
 * schedule pages' to draw.
 */
export async function StandingsPage({
  league,
  search,
  beside,
  after,
  draw,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
  /** What stands right under the tables: the route puts the line on games being corrected there. */
  readonly beside?: (foot: StandingsFoot) => ReactNode;
  readonly after?: (foot: StandingsFoot) => ReactNode;
  /**
   * Draws the parts from the league's standings document, or its default equal to the
   * page as it was (T-937): the route hands in the blocks, so this page never imports them.
   */
  readonly draw: (page: PageDocument, data: StandingsBlockData) => ReactNode;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const { publicStats, publicSchedule } = await webPorts();
  const seasons = await seasonsOfLeague(addressee.id);
  const asked = firstValue(search['season']);
  const season = chooseSeason(seasons, asked);
  if (season === undefined && asked !== undefined && asked !== '') return notFound();
  const result =
    season === undefined ? undefined : await publicStats.standingsOf(addressee.id, season.id);
  if (result !== undefined && !result.ok) return notFound();
  // The league's own time zone: a coin flip's day is said in it (step 2.222).
  const tables =
    result === undefined || !result.ok
      ? []
      : buildStandingsViews(
          result.value,
          (await publicSchedule.clockOf(addressee.id)).timeZone,
          (team) =>
            leagueUrl(addressee, 'team', {
              team,
              ...(season === undefined || season.isCurrent ? {} : { season: season.slug }),
            }),
        );
  const foot = (shown: { id: string; slug: string; isCurrent: boolean }): StandingsFoot => ({
    addressee,
    season: { id: shown.id, slug: shown.slug, isCurrent: shown.isCurrent },
  });
  const { pages } = await siteOf(addressee, await leagueSites());
  return (
    <main>
      <PageHead title={t('standings.heading')} kicker={season?.name} sub={t('standings.lead')} />
      {season === undefined || result === undefined || !result.ok ? (
        <EmptyPanel text={t('standings.noSeason')} />
      ) : (
        draw(pageOf(pages, 'standings'), {
          tables: (
            <>
              {/* The tables count the regular season only (step 2.303, S-298): said once. */}
              <p className="ui-kicker" data-stage="regular">
                {t('standings.regularSeason')}
              </p>
              <StandingsTables
                tables={tables}
                scheduleHref={leagueUrl(addressee, 'schedule', {
                  season: asked === undefined || asked === '' ? undefined : asked,
                })}
              />
              {beside === undefined || tables.length === 0 ? null : beside(foot(season))}
            </>
          ),
          after: after === undefined || tables.length === 0 ? null : after(foot(season)),
        })
      )}
    </main>
  );
}
