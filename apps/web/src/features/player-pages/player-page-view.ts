// A player's page as words ready to draw (step 2.131): core's readPlayerPage turned into
// the heading, one games table and one totals table a season, and the career table. Nothing
// here reads anything, and every word comes from the message files (T-187). A row key is
// its place on this page: no person's or game's id is a row's key. A game's line links to
// the game's own page, whose address is public already.
import type { PlayerPage, PlayerTotals, StatEntry } from '@srleagues/core';
import type { StatRow, StatsColumn } from '@srleagues/ui';
import { locale, t } from '../../server/messages.ts';
import { playerNameText, statLabel } from '../stats-pages/index.ts';

export type PlayerTableView = {
  readonly title: string;
  readonly note: string | null;
  readonly columns: readonly StatsColumn[];
  readonly rows: readonly StatRow[];
};

export type PlayerSeasonView = {
  readonly key: string;
  readonly title: string;
  readonly teams: string;
  readonly games: PlayerTableView | null;
  readonly gamesNone: string;
  readonly totals: PlayerTableView;
};

export type PlayerPageView = {
  readonly name: string;
  readonly kicker: string;
  /** The teams of the newest season shown, with the player's number on each. */
  readonly sub: string;
  readonly seasons: readonly PlayerSeasonView[];
  readonly career: PlayerTableView;
};

const oneDecimal = new Intl.NumberFormat(locale, {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const whole = new Intl.NumberFormat(locale);

/**
 * The statistics a season keeps besides minutes: this page shows a player's minutes in
 * every season in a column of its own (a season's named list may keep them too, S-239).
 */
const counted = (keys: readonly string[]): readonly string[] =>
  keys.filter((key) => key !== 'minutes');

const statColumns = (keys: readonly string[]): StatsColumn[] =>
  counted(keys).map((key) => ({
    key,
    label: statLabel(key).short,
    fullName: statLabel(key).full,
    numeric: true,
  }));

const minutesColumn: StatsColumn = {
  key: 'minutes',
  label: t('player.col.minutes'),
  fullName: t('player.col.minutesFull'),
  numeric: true,
};

const gamesColumn: StatsColumn = {
  key: 'games',
  label: t('stats.col.games'),
  fullName: t('stats.col.gamesFull'),
  numeric: true,
};

/** Totals and averages as two rows: a statistic never recorded is no number (a dash). */
function totalsRows(totals: PlayerTotals, keys: readonly string[], prefix: string): StatRow[] {
  const row = (kind: 'total' | 'average'): StatRow => {
    const valueOf = (entry: StatEntry | undefined): string | null => {
      if (entry === undefined || entry.gamesRecorded === 0) return null;
      return kind === 'total' ? whole.format(entry.total) : oneDecimal.format(entry.average);
    };
    const minutes = (entry: StatEntry): StatEntry => ({
      total: Math.round(entry.total / 60),
      gamesRecorded: entry.gamesRecorded,
      average: entry.average / 60,
    });
    return {
      id: `${prefix}-${kind}`,
      cells: {
        what: t(kind === 'total' ? 'player.row.total' : 'player.row.average'),
        games: kind === 'total' ? totals.gamesPlayed : null,
        minutes: valueOf(minutes(totals.seconds)),
        ...Object.fromEntries(counted(keys).map((key) => [key, valueOf(totals.stats[key])])),
      },
    };
  };
  return [row('total'), row('average')];
}

function totalsTable(
  title: string,
  note: string | null,
  totals: PlayerTotals,
  keys: readonly string[],
  prefix: string,
): PlayerTableView {
  return {
    title,
    note,
    columns: [
      { key: 'what', label: t('player.col.what') },
      gamesColumn,
      minutesColumn,
      ...statColumns(keys),
    ],
    rows: totalsRows(totals, keys, prefix),
  };
}

/** A game's day in the league's own time zone, as "Nov 3, 2026"; null with no start. */
function dayOf(startsAt: string | null, timeZone: string): string | null {
  if (startsAt === null) return null;
  const at = new Date(startsAt);
  if (Number.isNaN(at.getTime())) return null;
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(at);
}

/** A game's day as listed: one the old site never recorded carries its mark (S-216). */
function dateCell(startsAt: string | null, timeZone: string, notRecorded: boolean) {
  const day = dayOf(startsAt, timeZone);
  if (!notRecorded) return day;
  return day === null
    ? t('schedule.dayNotRecordedNoDate')
    : t('schedule.dayNotRecorded', { date: day });
}

function resultOf(us: number | null, them: number | null): string | null {
  if (us === null || them === null) return null;
  const key =
    us > them ? 'player.result.win' : us < them ? 'player.result.loss' : 'player.result.tie';
  return t(key, { us: String(us), them: String(them) });
}

export function playerPageView(
  page: PlayerPage,
  /** A game's page address. */
  gameHref: (gameId: string) => string,
  /** The league's own time zone, its games' days are told in. */
  timeZone: string,
): PlayerPageView {
  const newest = page.seasons[0];
  const sub = (newest?.teams ?? [])
    .map((team) =>
      team.number === null || team.number === ''
        ? team.name
        : t('player.teamNumber', { team: team.name, number: team.number }),
    )
    .join(t('player.teamsJoin'));
  return {
    name: playerNameText(page.name),
    kicker: t('player.kicker'),
    sub,
    seasons: page.seasons.map((season, s) => ({
      key: `season-${s}`,
      title: season.seasonName,
      teams: season.teams.map((team) => team.name).join(t('player.teamsJoin')),
      gamesNone: t('player.gamesNone'),
      games:
        season.games.length === 0
          ? null
          : {
              title: t('player.games'),
              note: null,
              columns: [
                { key: 'date', label: t('player.col.date') },
                { key: 'game', label: t('player.col.game') },
                { key: 'result', label: t('player.col.result') },
                minutesColumn,
                ...statColumns(season.statKeys),
              ],
              rows: season.games.map((game, g) => {
                const opponent = game.opponentName ?? t('player.opponentGone');
                return {
                  id: `season-${s}-game-${g}`,
                  href: gameHref(game.gameId),
                  cells: {
                    date: dateCell(game.startsAt, timeZone, game.dayNotRecorded === true),
                    game: t(game.home ? 'player.home' : 'player.away', { team: opponent }),
                    result: resultOf(game.teamScore, game.opponentScore),
                    minutes: game.seconds === null ? null : Math.round(game.seconds / 60),
                    ...Object.fromEntries(
                      counted(season.statKeys).map((key) => [key, game.stats[key] ?? null]),
                    ),
                  },
                };
              }),
            },
      totals: totalsTable(t('player.totals'), null, season.totals, season.statKeys, `season-${s}`),
    })),
    career: totalsTable(
      t('player.career'),
      t('player.careerNote'),
      page.career,
      page.career.statKeys,
      'career',
    ),
  };
}
