// The games to come and the games waiting for a score (step 2.307), as today: with nothing
// coming there is no section to say so, and a game whose start has passed with no score is
// a short list of its own (step 2.159). A count chosen by the admin keeps that many games
// still to start, the postponed ones after them as today, its title from those games.
import type { BlockOptions } from '@srleagues/contracts';
import { Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { GameList, homeNextTitle } from '../../schedule-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

export function UpcomingBlock({
  options,
  data,
  withAwaiting,
}: {
  readonly options: BlockOptions<'upcoming'>;
  readonly data: HomeBlockData;
  /** Whether this block draws the games waiting for a score: only a home's first does (2.347). */
  readonly withAwaiting: boolean;
}) {
  const { live } = data;
  const awaiting = withAwaiting ? data.awaiting : [];
  const next =
    options.count === undefined
      ? data.next
      : [
          ...data.coming.slice(0, options.count),
          ...data.next.filter((game) => game.status === 'postponed'),
        ];
  // The title follows the games drawn: with a count, only postponed games left says so.
  const title = options.count === undefined ? data.nextTitle : homeNextTitle(next);
  return (
    <>
      {next.length === 0 ? null : (
        <Section
          title={t(title)}
          kicker={t('home.upcoming.kicker')}
          more={{ href: data.hrefs.schedule, label: t('home.fullSchedule') }}
        >
          {/* On a phone only the first two are drawn, with the way to the full schedule
              over them, so the standings are reached sooner (the stylesheet). */}
          <div className="home-next" data-live={live.length > 0 ? 'true' : undefined}>
            <GameList
              colors={data.colors}
              leagueId={data.leagueId}
              games={next}
              layout="board"
              across="two"
            />
          </div>
          {/* Whose times these are, for a visitor in another city (step 2.165). */}
          <p className="ui-page-sub" data-times-zone="">
            {data.timesText}
          </p>
        </Section>
      )}
      {awaiting.length === 0 ? null : (
        <Section
          title={t('schedule.waitingForScore')}
          kicker={t('schedule.waitingForScore.kicker')}
        >
          <div className="home-awaiting" data-awaiting-list="">
            <GameList
              colors={data.colors}
              leagueId={data.leagueId}
              games={awaiting}
              layout="board"
              across="two"
            />
          </div>
        </Section>
      )}
    </>
  );
}
