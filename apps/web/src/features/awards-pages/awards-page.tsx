// `/{league}/awards` (step 2.282, P2): the season's awards by week, newest first, then the
// season's own (step 2.305). Names come
// from the one name function under the league's rules (T-81); an old site's name that
// matched nobody is shown only in an adults' league showing full names, and otherwise says
// "Name not matched" (T-921). Off by the league's `site.awards` switch, the page is not found.
import { EmptyPanel, PageHead } from '@srleagues/ui';
import type { PublicAwardWeek, PublicAwardWinner } from '@srleagues/core';
import { notFound } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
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
export function AwardWeeks({ weeks }: { readonly weeks: readonly PublicAwardWeek[] }) {
  return (
    <div className="awards-weeks" data-awards="weeks">
      {weeks.map((week, index) => (
        <section
          key={`${week.roundNumber ?? 'season'}-${index}`}
          className="staff-panel awards-week"
          aria-labelledby={`awards-week-${index + 1}`}
          data-award-week={week.roundNumber ?? 'season'}
        >
          <h2 id={`awards-week-${index + 1}`} dir="auto">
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

export async function AwardsPage({
  league,
  search,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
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
  return (
    <main>
      <PageHead title={t('awards.heading')} kicker={season?.name} sub={t('awards.lead')} />
      {season === undefined ? (
        <EmptyPanel text={t('awards.noSeason')} />
      ) : weeks.length === 0 && honours.length === 0 ? (
        <EmptyPanel text={t('awards.empty')} />
      ) : (
        <>
          {weeks.length === 0 ? null : <AwardWeeks weeks={weeks} />}
          {honours.length === 0 ? null : <SeasonAwards awards={honours} />}
        </>
      )}
    </main>
  );
}
