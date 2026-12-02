import { leagueUrl } from '@srleagues/core';
import {
  EmptyPanel,
  FilterToolbar,
  OptionPicker,
  PageHead,
  RoundPicker,
  Section,
} from '@srleagues/ui';
import { displayLabels } from '@srleagues/site';
import { notFound } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { logoAddresses } from '../../server/logos.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { timesAreText } from '../../server/game-when.ts';
import { locale, t } from '../../server/messages.ts';
import { chooseSeason, firstValue, isPastSeason, type SearchParams } from '../stats-pages/index.ts';
import { buildScheduleView, parseRound, seasonClock } from './build-schedule.ts';
import { bracketShown, PublicBracketSection } from './public-bracket.tsx';
import { RoundsKept } from './rounds-kept.tsx';
import { GameList, RoundSections } from './schedule-views.tsx';

/**
 * `/{league}/schedule`: past rounds closed, the current one open, then the coming ones. The
 * season is picked in the header; the round and the team in the page's own toolbar.
 */
export async function SchedulePage({
  league,
  search,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const { publicSchedule, logos } = await webPorts();
  const seasons = await seasonsOfLeague(addressee.id);
  const asked = firstValue(search['season']);
  const season = chooseSeason(seasons, asked);
  if (season === undefined && asked !== undefined && asked !== '') return notFound();
  const clock = seasonClock(
    await publicSchedule.clockOf(addressee.id),
    isPastSeason(seasons, season),
  );
  const schedule =
    season === undefined
      ? undefined
      : await publicSchedule.scheduleOf(addressee.id, season.id, clock.today);
  if (season !== undefined && schedule === undefined) return notFound();
  if (season === undefined || schedule === undefined) {
    return (
      <main>
        <PageHead title={t('schedule.title')} />
        <EmptyPanel text={t('schedule.noSeason')} />
      </main>
    );
  }
  const teamAsked = firstValue(search['team']);
  const roundAsked = parseRound(firstValue(search['round']));
  const built = buildScheduleView(
    schedule,
    clock,
    addressee,
    {
      team: teamAsked === undefined || teamAsked === '' ? undefined : teamAsked,
      round: roundAsked,
    },
    logoAddresses(addressee, await logos.logosOf(addressee.id)).ofTeam,
  );
  const team = built.teamOptions.some((o) => o.value === teamAsked) ? (teamAsked ?? '') : '';
  const round = built.roundOptions.some((o) => o.value === String(roundAsked))
    ? String(roundAsked)
    : '';
  // The playoff bracket, unless the page is narrowed to a round with none of its games.
  const bracket = await publicSchedule.bracketOf(addressee.id, season.id);
  const chosenRound =
    round === '' ? undefined : schedule.rounds.find((r) => String(r.number) === round);
  const showBracket = bracketShown(
    bracket,
    chosenRound === undefined ? undefined : chosenRound.games.map((g) => g.id),
  );
  const labels = displayLabels(t);
  const action = leagueUrl(addressee, 'schedule');
  const keepSeason = asked === undefined || asked === '' ? {} : { season: asked };
  return (
    <main>
      <PageHead title={t('schedule.heading')} kicker={season.name} sub={t('schedule.lead')} />
      {/* Whose times these are, for a visitor in another city (step 2.165). */}
      <p className="ui-page-sub" data-times-zone="">
        {timesAreText({ locale, timeZone: clock.timeZone })}
      </p>
      {built.seasonIsEmpty ? null : (
        <FilterToolbar label={labels.filters}>
          {/* Fixed ids, not React's useId: the page is drawn after the league's words are read,
              and a signed-in person's header can then be numbered first, so generated ids
              would differ by who asked (step 2.139). */}
          <RoundPicker
            id="schedule-round"
            label={labels.round}
            submitLabel={labels.show}
            action={action}
            value={round}
            options={built.roundOptions}
            keep={{ ...keepSeason, ...(team === '' ? {} : { team }) }}
          />
          <OptionPicker
            id="schedule-team"
            name="team"
            label={t('schedule.team')}
            submitLabel={labels.show}
            action={action}
            value={team}
            options={built.teamOptions}
            keep={{ ...keepSeason, ...(round === '' ? {} : { round }) }}
          />
        </FilterToolbar>
      )}
      {built.seasonIsEmpty ? (
        <EmptyPanel
          text={t('schedule.empty')}
          action={{
            href: leagueUrl(addressee, 'teams', { ...keepSeason }),
            label: t('home.seeTeams'),
          }}
        />
      ) : built.rounds.length === 0 ? (
        <EmptyPanel
          text={t('schedule.noMatch')}
          action={{
            href: leagueUrl(addressee, 'schedule', { ...keepSeason }),
            label: t('schedule.showAll'),
          }}
        />
      ) : (
        <>
          {/* Games whose start has passed with no score, apart from the rest (step 2.159);
              each is in its own round too. */}
          {built.awaiting.length === 0 ? null : (
            <Section
              title={t('schedule.waitingForScore')}
              kicker={t('schedule.waitingForScore.kicker')}
            >
              <div data-awaiting-list="">
                <GameList
                  leagueId={addressee.id}
                  games={built.awaiting}
                  layout="board"
                  across="two"
                />
              </div>
            </Section>
          )}
          {showBracket ? <PublicBracketSection bracket={bracket} /> : null}
          <RoundSections leagueId={addressee.id} rounds={built.rounds} />
          <RoundsKept />
        </>
      )}
    </main>
  );
}
