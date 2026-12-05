// A scorekeeper's admin (P4 §4): "a scorekeeper who opens the admin sees a list of their
// games and nothing else", each with a button to the tracker, or, for a game recorded as
// a final score or a box score, how it is recorded and a link to enter its score. In
// game-night order (gameNightOrder), so tonight's game is on a phone's first screen. Which games are listed is
// games.list_my_games's own rule: in a league that scores assigned games only, only the
// games the scorekeeper is assigned to (P7 §5.1). Shown on the admin's home to anyone
// whose only area of the admin is Games; everyone else gets the admin's home as before.
// Above the list, the games this device still holds plays for (held-games-panel.tsx).
import { gameAnchor, leagueUrl, listMyGames, platformUrl, type MyGame } from '@srleagues/core';
import { catalogs, displayLabels, en, finalPillOf } from '@srleagues/site';
import { EmptyPanel, GameCard, PageHead, type GameStatus } from '@srleagues/ui';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { gameWhenText, timesAreText, type LeagueTimes } from '../../server/game-when.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { locale, t } from '../../server/messages.ts';
import { readReopenViews, ReopenLine } from '../games-area/index.ts';
import { heldGameMark, heldGamesPrefix } from './held-games.ts';
import { HeldGamesPanel } from './held-games-panel.tsx';
import { gameNightOrder, notScoredBecause, scoringWaysOf } from './my-games.ts';

const statuses: readonly GameStatus[] = [
  'scheduled',
  'live',
  'final',
  'forfeit',
  'postponed',
  'cancelled',
];
const statusOf = (status: string): GameStatus => statuses.find((s) => s === status) ?? 'scheduled';

/** The scorekeeper's games, for a page that has already checked the admin is open to them. */
export async function MyGamesPage({ view }: { readonly view: LeagueView }) {
  const here = view.context.league;
  const ports = await webPorts();
  const listed = await listMyGames(commandContextOf(view.context), {}, ports.games.deps);
  const games = gameNightOrder(listed.ok ? listed.value.games : []);
  const stopped = notScoredBecause(here.status);
  const names = (
    await ports.games.namesOf(
      here.id,
      games.map((g) => g.id),
    )
  ).teams;
  // A finished game says how it is put right, or who can (step 2.154).
  const context = commandContextOf(view.context);
  const reopens =
    stopped === null
      ? await readReopenViews(games, context, await ports.accessOf(context), ports.games.deps)
      : new Map<string, never>();
  const { timeZone } = await ports.publicSchedule.clockOf(here.id);
  const times: LeagueTimes = { locale, timeZone };
  const labels = displayLabels(t).game;
  const liveFrom = listed.ok ? listed.value.liveFrom : '';
  // The two ways to score a game (S-222): "Live" and "Fill in stats", the main one first
  // (S-245); a game whose day has passed offers "Fill in stats" only.
  const waysOf = (game: MyGame) => {
    const ways = scoringWaysOf(game, liveFrom, listed.ok && listed.value.liveStatsOff);
    if (ways === null) return null;
    const live = ways.live ? (
      <a
        key="live"
        className="ui-button"
        data-way="live"
        {...(ways.main === 'live' ? { 'data-kind': 'main' } : {})}
        href={leagueUrl(here, 'score', { game: game.id })}
      >
        {t('admin.games.way.live')}
      </a>
    ) : null;
    const fill = ways.fill ? (
      <a
        key="fill"
        className="ui-button"
        data-way="fill"
        {...(ways.main === 'fill' ? { 'data-kind': 'main' } : {})}
        href={
          // A sport with no tracker keeps no sheet (step 2.291): its score boxes on Games.
          game.finalScoreOnly
            ? `${leagueUrl(here, 'admin-area', { area: 'games' })}#${gameAnchor(game.id)}`
            : leagueUrl(here, 'admin-area', { area: 'games', subpath: [game.id] })
        }
      >
        {t(game.finalScoreOnly ? 'admin.games.way.finalScore' : 'admin.games.way.fill')}
      </a>
    ) : null;
    const [first, second] = ways.main === 'live' ? [live, fill] : [fill, live];
    return (
      <p data-ways={ways.main}>
        {first}
        {second === null ? null : <> {second}</>}{' '}
        {/* A copy saved on a device that cannot get back online (step 2.70): kept taps of
            any game it may still take, its day passed or not (T-846). */}
        <a data-upload-copy-link="" href={leagueUrl(here, 'score-upload', { game: game.id })}>
          {t('tracker.upload.link')}
        </a>
      </p>
    );
  };
  return (
    <main className="admin-my-games ui-stack">
      <PageHead title={t('admin.myGames.title')} sub={t('admin.myGames.intro')} />
      {/* Its times are the league's own: its zone, named once (step 2.165). */}
      <p className="staff-quiet" data-times-zone="">
        {timesAreText(times)}
      </p>
      {stopped !== null ? (
        <p className="ui-notice" role="status">
          {t(`admin.myGames.${stopped}`)}
        </p>
      ) : games.some((g) => !g.scorable) ? (
        <p className="ui-notice">{t('admin.games.notScorable')}</p>
      ) : null}
      {/* Plays this device still holds for any game, however old (step 2.38; S-88). */}
      <HeldGamesPanel
        leagueId={here.id}
        accountId={commandContextOf(view.context).accountId}
        scoreHref={leagueUrl(here, 'score', { game: heldGameMark })}
        locale={locale}
        timeZone={times.timeZone}
        catalog={Object.fromEntries(
          Object.entries(catalogs[locale] ?? en).filter(
            ([key]) => key.startsWith(heldGamesPrefix) || key === 'admin.games.when',
          ),
        )}
      />
      {!listed.ok ? (
        <p className="ui-notice" data-kind="error" role="alert">
          {t('admin.games.listProblem')}
        </p>
      ) : games.length === 0 ? (
        <EmptyPanel text={t('admin.myGames.empty')} />
      ) : (
        <ul className="ui-card-grid" data-my-games="">
          {games.map((game) => (
            <li key={game.id} data-game={game.id} data-today={game.isToday ? '' : undefined}>
              <div className="admin-game-panel admin-my-game">
                <GameCard
                  marks="emblem"
                  home={{ name: names[game.homeTeamId] ?? '', score: game.homeScore }}
                  away={{ name: names[game.awayTeamId] ?? '', score: game.awayScore }}
                  status={statusOf(game.status)}
                  finalPill={finalPillOf(t, game.overtimePeriods)}
                  whenText={gameWhenText(game.startsAt, times, { today: game.isToday })}
                  labels={labels}
                />
                {waysOf(game)}
                <ReopenLine
                  view={reopens.get(game.id)}
                  href={leagueUrl(here, 'admin-area', { area: 'games', subpath: [game.id] })}
                  times={times}
                  ruledForfeit={game.ruledForfeit === true}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="admin-my-games-foot" data-shared-device="">
        {t('tracker.sharedDevice.text')}{' '}
        <a href={platformUrl('account')}>{t('tracker.sharedDevice.link')}</a>
      </p>
    </main>
  );
}
