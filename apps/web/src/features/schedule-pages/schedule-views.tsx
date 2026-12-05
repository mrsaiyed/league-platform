import { leagueApiUrl } from '@srleagues/core';
import { Group } from '@srleagues/ui';
import { displayLabels, teamFill, type DesignDocument } from '@srleagues/site';
import { t } from '../../server/messages.ts';
import { overtimeWords, type GameView, type RoundView } from './build-schedule.ts';
import type { GameLinkWords } from './game-link-text.ts';
import { LiveGameList } from './live-game-list.tsx';

/**
 * Where a page's script asks which of its games the signed-in person may score (step 2.153):
 * the same address for everyone, so it is no trace of anyone in the page.
 */
export const scoringAddressOf = (leagueId: string): string =>
  leagueApiUrl({ id: leagueId }, ['scoring']);

/** The words of a game card's link, braces and all, for the page to fill (game-link-text.ts). */
export function gameLinkWords(): GameLinkWords {
  const teams = { away: '{away}', home: '{home}' };
  return {
    score: t('schedule.link.score', {
      ...teams,
      state: '{state}',
      awayScore: '{awayScore}',
      homeScore: '{homeScore}',
    }),
    state: t('schedule.link.state', { ...teams, state: '{state}' }),
    when: t('schedule.link.when', { ...teams, when: '{when}' }),
    awaiting: t('schedule.link.awaiting', { ...teams, when: '{when}' }),
    beingCorrected: t('schedule.link.beingCorrected'),
    states: {
      live: t('schedule.link.live'),
      final: t('schedule.link.final'),
      forfeit: t('schedule.link.forfeit'),
      postponed: t('schedule.link.postponed'),
      cancelled: t('schedule.link.cancelled'),
    },
  };
}

/**
 * A list of games as cards, kept up to date from the league's live channel. `layout`
 * draws them as scoreboards: `two` across where the list has the page's width, `one`
 * where it stands in a column of its own, and `featured` for the game being played now.
 */
export function GameList({
  leagueId,
  games,
  layout = 'rows',
  across = 'two',
  featured = false,
  colors,
}: {
  readonly leagueId: string;
  readonly games: readonly GameView[];
  /**
   * The league's design colors, where the cards are shown large (the home page): each
   * team wears its own color fitted to them, so a white team shows on a light page and a
   * black one on a dark page (step 2.272, fix 1).
   */
  readonly colors?: DesignDocument['colors'] | undefined;
  readonly layout?: 'rows' | 'board';
  readonly across?: 'one' | 'two' | 'pair';
  readonly featured?: boolean;
}) {
  return (
    <LiveGameList
      leagueId={leagueId}
      games={
        colors === undefined
          ? games
          : games.map((game) => ({
              ...game,
              home: { ...game.home, color: teamFill(game.home.color, colors) },
              away: { ...game.away, color: teamFill(game.away.color, colors) },
            }))
      }
      layout={layout}
      across={across}
      featured={featured}
      scoringAddress={scoringAddressOf(leagueId)}
      snapshotAddresses={Object.fromEntries(
        games.map((g) => [g.id, leagueApiUrl({ id: leagueId }, ['games', g.id, 'snapshot'])]),
      )}
      labels={displayLabels(t).game}
      linkWords={gameLinkWords()}
      overtimeWords={overtimeWords()}
      announcement={t('schedule.liveAnnouncement', {
        away: '{away}',
        awayScore: '{awayScore}',
        home: '{home}',
        homeScore: '{homeScore}',
        status: '{status}',
      })}
    />
  );
}

/**
 * The rounds of a season: finished ones closed, the current and coming ones open, the
 * current one picked out. A finished round that still holds a postponed game says so
 * beside its mark and is open. Each is a plain disclosure, so it opens and closes without
 * any script.
 */
export function RoundSections({
  leagueId,
  rounds,
}: {
  readonly leagueId: string;
  readonly rounds: readonly RoundView[];
}) {
  return (
    <>
      {rounds.map((round) => (
        <Group
          key={round.key}
          id={round.key}
          title={round.title}
          mark={round.phase === null ? undefined : t(`schedule.phase.${round.phase}`)}
          note={round.note}
          summary={round.summary}
          open={round.open}
          phase={round.phase ?? 'other'}
        >
          <GameList leagueId={leagueId} games={round.games} layout="board" across="two" />
        </Group>
      ))}
    </>
  );
}
