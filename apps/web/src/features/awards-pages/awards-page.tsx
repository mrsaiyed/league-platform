// `/{league}/awards` (step 2.282, P2): the season's awards by week, newest first, then the
// season's own (step 2.305). Names come
// from the one name function under the league's rules (T-81); an old site's name that
// matched nobody is shown only in an adults' league showing full names, and otherwise says
// "Name not matched" (T-921). Off by the league's `site.awards` switch, the page is not found.
import { pageOf } from '@srleagues/contracts';
import { EmptyPanel, PageHead } from '@srleagues/ui';
import type { PublicAwardWeek, PublicAwardWinner } from '@srleagues/core';
import { notFound } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { leagueSites, siteOf } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import type { DrawPage } from '../schedule-pages/index.ts';
import { pageShowsAwards } from './award-weeks-shown.ts';
import { chooseSeason, firstValue, type SearchParams } from '../stats-pages/index.ts';
import { SeasonAwards } from './season-awards.tsx';

function winnerText(winner: PublicAwardWinner): string {
  switch (winner.kind) {
    case 'person':
    case 'team':
    case 'note':
      return winner.text;
    case 'not-matched':
      return t('awards.notMatched');
    case 'not-shown':
      return t('awards.notShown');
  }
}

function weekName(week: PublicAwardWeek): string {
  if (week.roundLabel !== null && week.roundLabel.trim() !== '') return week.roundLabel;
  if (week.roundNumber !== null) return t('awards.round', { number: String(week.roundNumber) });
  return t('awards.season');
}

/** The weeks as the page lists them: each a heading, then its awards and their winners. */
export function AwardWeeks({
  weeks,
  idPrefix = 'awards-week',
}: {
  readonly weeks: readonly PublicAwardWeek[];
  /** The start of each week's heading id: another list on the same page keeps its own. */
  readonly idPrefix?: string | undefined;
}) {
  return (
    <div className="awards-weeks" data-awards="weeks">
      {weeks.map((week, index) => (
        <section
          key={`${week.roundNumber ?? 'season'}-${index}`}
          className="staff-panel awards-week"
          aria-labelledby={`${idPrefix}-${index + 1}`}
          data-award-week={week.roundNumber ?? 'season'}
        >
          <h2 id={`${idPrefix}-${index + 1}`} dir="auto">
            {weekName(week)}
          </h2>
          <dl className="awards-list">
            {week.awards.map((award) => (
              <div key={award.typeName} className="awards-item">
                <dt dir="auto">{award.typeName}</dt>
                {award.winners.map((winner, place) => (
                  <dd key={place} dir="auto" data-winner={winner.kind}>
                    {winnerText(winner)}
                  </dd>
                ))}
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** The awards page's data, read once for every block on it (step 2.307). */
export type AwardsBlockData = {
  readonly awardWeeks: readonly PublicAwardWeek[];
};

export async function AwardsPage({
  league,
  search,
  draw,
  mirrored = false,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
  /** Draws the page's blocks: the route hands them in, so this page never imports them. */
  readonly draw: DrawPage<AwardsBlockData>;
  /**
   * Drawn inside Edit site's page (step 2.308), which has its own main area and title: the
   * page then opens no second main area and its title is a level-two heading.
   */
  readonly mirrored?: boolean;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const { awards } = await webPorts();
  // The league's switch is off: there is no awards page, whatever the season (fix 1, low 6).
  if (!(await awards.awardsShown(addressee.id))) return notFound();
  const seasons = await seasonsOfLeague(addressee.id);
  const asked = firstValue(search['season']);
  const season = chooseSeason(seasons, asked);
  if (season === undefined && asked !== undefined && asked !== '') return notFound();
  const weeks = season === undefined ? [] : await awards.seasonAwardsOf(addressee.id, season.id);
  // The league's switch is off: there is no awards page.
  if (weeks === undefined) return notFound();
  // The season's own awards (step 2.305), under the weekly ones.
  const honours =
    season === undefined ? [] : ((await awards.seasonHonoursOf(addressee.id, season.id)) ?? []);
  // Drawn from the league's published awards document, or the default equal to the page as
  // it was before documents existed (step 2.307, T-937).
  const { pages } = await siteOf(addressee, await leagueSites());
  const page = pageOf(pages, 'awards');
  const Area = mirrored ? 'div' : 'main';
  return (
    <Area>
      <PageHead
        title={t('awards.heading')}
        kicker={season?.name}
        sub={t('awards.lead')}
        level={mirrored ? 2 : 1}
      />
      {season === undefined ? (
        <EmptyPanel text={t('awards.noSeason')} />
      ) : weeks.length === 0 && honours.length === 0 ? (
        <EmptyPanel text={t('awards.empty')} />
      ) : (
        <>
          {weeks.length === 0 ? null : pageShowsAwards(page, weeks) ? (
            draw(page, { awardWeeks: weeks })
          ) : (
            // No awards block of the league's document keeps a week (fix round 1 of 2.307):
            // its other blocks (a text) are still drawn, then the empty panel unless the
            // season's own awards follow.
            <>
              {draw(page, { awardWeeks: weeks })}
              {honours.length === 0 ? <EmptyPanel text={t('awards.empty')} /> : null}
            </>
          )}
          {honours.length === 0 ? null : <SeasonAwards awards={honours} />}
        </>
      )}
    </Area>
  );
}
