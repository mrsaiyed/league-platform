// Turns the published schedule (step 2.39) into what the home and schedule pages draw:
// each game's words and address, the rounds with their open or closed state, the team
// and round choices, and the home page's recent and upcoming lists. Every word comes from
// the message file (T-187); nothing here reads anything.
import {
  leagueUrl,
  publicGameState,
  type LeagueAddressee,
  type PublicGame,
  type PublicGameState,
  type PublicGameTruth,
  type PublicSchedule,
} from '@srleagues/core';
import { finalLinkState, finalPillOf } from '@srleagues/site';
import type { FinalPill, GameStatus } from '@srleagues/ui';
import type { LeagueClock } from '../../server/public-schedule.ts';
import { locale, t } from '../../server/messages.ts';

/** A team's kept logo's address (step 2.274), null where it has none. */
export type TeamLogoOf = (teamId: string) => string | null;

export type GameView = {
  readonly id: string;
  readonly home: {
    readonly name: string;
    readonly score: number | null;
    readonly color: string | null;
    /** Its kept logo's address (step 2.274), drawn in place of its shield. */
    readonly logo?: string | null;
  };
  readonly away: {
    readonly name: string;
    readonly score: number | null;
    readonly color: string | null;
    readonly logo?: string | null;
  };
  readonly status: GameStatus;
  /**
   * A final game won in overtime (P7 §5.6): what its pill says, "Final, OT", and what its
   * link says to a screen reader in place of "final", "final after overtime". Left out for
   * any other game, which its pill and link name as before.
   */
  readonly finalPill?: FinalPill;
  readonly finalSaid?: string;
  /**
   * The regulation periods of the rules it is played under, 2 or 4: a card open while the
   * game is played works out its overtime from the live channel's last period when it ends.
   */
  readonly periods: 2 | 4;
  readonly whenText: string;
  /**
   * The same line as it reads beside the state's pill, where that is shorter: a scoreboard
   * card of a postponed game says "Postponed" in its pill, so its date line says only
   * "From Nov 1". Left out when the line is the same.
   */
  readonly whenBesidePill?: string;
  /** Where the game is played; left out for a game with no place yet. */
  readonly placeText?: string;
  readonly numberText?: string;
  /**
   * The game's own page, which its card leads to in every state (live, still to play,
   * postponed, cancelled, decided): docs/build/DESIGN.md, section 4, line 11.
   */
  readonly detailsHref: string;
  readonly teamSlugs: readonly string[];
  /**
   * Still marked to be played, but its start has passed (or, with a day and no time, its
   * day is over): it is not still to come and it is not decided, and its card says so in
   * a quiet word of its own instead of standing among the coming games as one of them.
   */
  readonly awaiting?: boolean;
  /**
   * The pill a card draws in place of its state's own (step 2.159): "Awaiting score" for a
   * game waiting for its score, "Being corrected" for a result being corrected. Left out
   * for every other game, whose state's own pill says it.
   */
  readonly pill?: string;
  /**
   * A decided game reopened for correction (S-47, T-384): its card shows the result as it
   * stood and does not follow the correction's live taps, until the game is decided again.
   */
  readonly held?: boolean;
};

export type RoundView = {
  readonly key: string;
  readonly number: number | null;
  readonly title: string;
  readonly phase: 'past' | 'current' | 'upcoming' | null;
  /**
   * What a finished round's mark does not say: that it still holds a game waiting for a new
   * day ("1 game postponed"). Left out for every other round.
   */
  readonly note?: string | undefined;
  readonly summary: string;
  readonly open: boolean;
  readonly games: readonly GameView[];
};

const statuses: readonly GameStatus[] = [
  'scheduled',
  'live',
  'final',
  'forfeit',
  'postponed',
  'cancelled',
];
const statusOf = (value: string): GameStatus => statuses.find((s) => s === value) ?? 'scheduled';

/** How many games the home page lists in each of its two lists. */
export const homeListSize = 5;

/**
 * Whether a day is written with its year (step 2.172, T-918): always in a past season's
 * pages (the clock says so), and on any page for a day of another year than today's.
 */
export function yearShown(day: string, clock: LeagueClock): boolean {
  return clock.pastSeason === true || day.slice(0, 4) !== clock.today.slice(0, 4);
}

/** The league's clock for the pages of one season: a past one writes its dates' years. */
export function seasonClock(
  clock: LeagueClock,
  season: { readonly isCurrent: boolean } | undefined,
): LeagueClock {
  return season === undefined || season.isCurrent ? clock : { ...clock, pastSeason: true };
}

const year = (day: string, clock: LeagueClock) =>
  yearShown(day, clock) ? ({ year: 'numeric' } as const) : {};

function dayText(day: string, clock: LeagueClock): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...year(day, clock),
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

/** The league's own day a game is on (yyyy-mm-dd); null for a game with no day yet. */
function dayOf(game: PublicGame, clock: LeagueClock): string | null {
  if (game.localDate !== null) return game.localDate;
  if (game.startsAt === null) return null;
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: clock.timeZone,
  }).format(new Date(game.startsAt));
}

/**
 * A round's heading line (step 2.261, F2): how many of its shown games there are and the
 * league's own days they are on ("2 games on Sun, Nov 29 and Mon, Nov 30"; three days or
 * more, the first and the last). Games with no day yet are counted and name no day; with
 * none of them on a day, the round's own date, else no day at all. A game whose day the
 * old site never recorded (S-216) never makes its best-guess day read as fact (step 2.275):
 * it is counted and named apart, and a round of only such games says its days with the
 * mark, never with the round's own date (worked out the same way).
 */
export function roundSummary(
  games: readonly PublicGame[],
  roundDate: string | null,
  clock: LeagueClock,
): string {
  const daysOf = (list: readonly PublicGame[]) =>
    [...new Set(list.map((g) => dayOf(g, clock)).filter((d): d is string => d !== null))].sort();
  const unrecorded = games.filter((g) => g.dayNotRecorded === true);
  const dated = games.filter((g) => g.dayNotRecorded !== true);
  const days = daysOf(dated);
  if (days.length === 0 && unrecorded.length > 0) {
    const guessed = daysOf(unrecorded);
    const [first, last] = [guessed[0], guessed.at(-1)];
    if (first === undefined || last === undefined) {
      return t.plural('schedule.gamesDayNotRecordedNoDate', games.length);
    }
    return guessed.length === 1
      ? t.plural('schedule.gamesDayNotRecorded', games.length, { date: dayText(first, clock) })
      : t.plural('schedule.gamesDaysNotRecorded', games.length, {
          first: dayText(first, clock),
          last: dayText(last, clock),
        });
  }
  const first = days[0] ?? roundDate;
  const last = days.at(-1) ?? first;
  // Only the dated games are counted on their days (fix 1, M3); the others apart below.
  const count = dated.length;
  const summary = (): string => {
    if (first === null || last === null) return t.plural('schedule.gamesNoDate', count);
    if (days.length <= 1) return t.plural('schedule.games', count, { date: dayText(first, clock) });
    const words = { first: dayText(first, clock), last: dayText(last, clock) };
    return days.length === 2
      ? t.plural('schedule.gamesOnTwoDays', count, words)
      : t.plural('schedule.gamesAcrossDays', count, words);
  };
  return unrecorded.length === 0
    ? summary()
    : t.plural('schedule.gamesSomeDaysNotRecorded', unrecorded.length, { summary: summary() });
}

/** "Oct 31": a day without its weekday, short enough to sit on a card's first line. */
function shortDayText(day: string, clock: LeagueClock): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    ...year(day, clock),
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

function whenOf(game: PublicGame, clock: LeagueClock): string {
  // A postponed game has no day to come: its old day is said as the day it was postponed
  // from, never bare, as if the game were still on it.
  if (game.status === 'postponed') {
    const day = dayOf(game, clock);
    return day === null
      ? t('schedule.postponedNoDate')
      : t('schedule.postponedFrom', { date: shortDayText(day, clock) });
  }
  // A game whose day the old site never recorded (S-216): its best-guess day and the mark,
  // never a time, which would read as fact (step 2.273).
  if (game.dayNotRecorded === true) {
    const day = dayOf(game, clock);
    return day === null
      ? t('schedule.dayNotRecordedNoDate')
      : t('schedule.dayNotRecorded', { date: dayText(day, clock) });
  }
  if (game.startsAt !== null) {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...year(dayOf(game, clock) ?? clock.today, clock),
      hour: 'numeric',
      minute: '2-digit',
      timeZone: clock.timeZone,
    }).format(new Date(game.startsAt));
  }
  return game.localDate !== null
    ? t('schedule.dateAndTimeToBeSet', { date: dayText(game.localDate, clock) })
    : t('schedule.dateToBeSet');
}

/** The venue, and the court when the game has one; undefined for a game with no place yet. */
export function placeOf(game: Pick<PublicGame, 'venue' | 'courtName'>): string | undefined {
  if (game.venue === null) return undefined;
  return game.courtName === null
    ? game.venue.name
    : t('schedule.venueCourt', { venue: game.venue.name, court: game.courtName });
}

/**
 * The one public truth of a game (publicGameState, T-382): what every public page says it
 * is, from its facts and the league's clock. A list read does not keep when a game ended.
 */
export function gameTruth(game: PublicGame, clock: LeagueClock): PublicGameTruth {
  return publicGameState(
    {
      status: game.status,
      startsAt: game.startsAt,
      localDate: game.localDate,
      homeScore: game.homeScore,
      awayScore: game.awayScore,
      finalizedAt: null,
      beingCorrected: game.beingCorrected,
    },
    clock,
  );
}

/** A game the lists show with a result: decided, or being corrected (its result as it stood). */
export const hasResult = (state: PublicGameState): boolean =>
  state === 'final' || state === 'forfeit' || state === 'being-corrected';

export function gameView(
  game: PublicGame,
  clock: LeagueClock,
  league: LeagueAddressee,
  seasonSlug: string,
  logoOf?: TeamLogoOf,
): GameView {
  const status = statusOf(game.status);
  const place = placeOf(game);
  const day = dayOf(game, clock);
  const overtime = status === 'final' ? game.overtimePeriods : null;
  const finalPill = finalPillOf(t, overtime);
  const finalSaid = finalLinkState(t, overtime);
  const truth = gameTruth(game, clock);
  const awaiting = truth.state === 'awaiting-score';
  // Being corrected: the result as it stood, drawn as that result with its own pill.
  const stood = truth.state === 'being-corrected' ? truth.result : null;
  return {
    id: game.id,
    home: {
      name: game.homeTeam.name,
      score: stood === null ? game.homeScore : stood.home,
      color: game.homeTeam.color,
      ...(logoOf === undefined ? {} : { logo: logoOf(game.homeTeam.id) }),
    },
    away: {
      name: game.awayTeam.name,
      score: stood === null ? game.awayScore : stood.away,
      color: game.awayTeam.color,
      ...(logoOf === undefined ? {} : { logo: logoOf(game.awayTeam.id) }),
    },
    status: stood === null ? status : stood.decided,
    ...(finalPill === undefined ? {} : { finalPill }),
    ...(finalSaid === undefined ? {} : { finalSaid }),
    periods: game.periods,
    whenText: whenOf(game, clock),
    // Beside a pill that says "Postponed" the old day is still never written bare.
    ...(status === 'postponed' && day !== null
      ? { whenBesidePill: t('schedule.postponedFromDay', { date: shortDayText(day, clock) }) }
      : {}),
    ...(place === undefined ? {} : { placeText: place }),
    ...(game.number === null
      ? {}
      : { numberText: t('schedule.gameNumber', { number: game.number }) }),
    // Every game has a page, whatever its state, and its card leads there.
    detailsHref: leagueUrl(league, 'game', { game: game.id, season: seasonSlug }),
    teamSlugs: [game.homeTeam.slug, game.awayTeam.slug],
    ...(awaiting ? { awaiting: true, pill: t('game.awaitingScore') } : {}),
    ...(stood === null ? {} : { held: true, pill: t('game.beingCorrected') }),
  };
}

/**
 * A final game's pill and link words for each count of overtime periods, written by the
 * server in the league's language (`pill[2]` is "Final, 2OT"): what a card open while the
 * game ends says, as its page drawn afresh would. Index 0 is regulation: nothing more.
 */
export type OvertimeWords = {
  readonly pill: readonly (FinalPill | null)[];
  readonly said: readonly string[];
};

/** The most overtime periods a game has: the engine's last period, 20, less 2 halves. */
const mostOvertimes = 18;

export function overtimeWords(): OvertimeWords {
  const counts = Array.from({ length: mostOvertimes + 1 }, (_, count) => count);
  return {
    pill: counts.map((count) => finalPillOf(t, count) ?? null),
    said: counts.map((count) => finalLinkState(t, count) ?? ''),
  };
}

export type ScheduleChoices = {
  /** A team's short name (`?team=`), or undefined for every team. */
  readonly team?: string | undefined;
  /** A round's number (`?round=`), or undefined for every round. */
  readonly round?: number | undefined;
};

/** The round number a `?round=` value names; undefined for anything else. */
export function parseRound(value: string | undefined): number | undefined {
  return value !== undefined && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : undefined;
}

export const roundTitle = (round: { number: number; label: string | null }): string =>
  round.label ?? t('schedule.roundName', { number: round.number });

export type ScheduleView = {
  readonly rounds: readonly RoundView[];
  /** Every round of the season, for the round picker. */
  readonly roundOptions: readonly { readonly value: string; readonly label: string }[];
  /** Every team that plays, for the team filter. */
  readonly teamOptions: readonly { readonly value: string; readonly label: string }[];
  /** The season has no published game at all. */
  readonly seasonIsEmpty: boolean;
  /**
   * The games shown whose start has passed with no score, latest first: listed apart, in a
   * short list of their own over the rounds, as well as in their own round (step 2.159).
   */
  readonly awaiting: readonly GameView[];
};

export function buildScheduleView(
  schedule: PublicSchedule,
  clock: LeagueClock,
  league: LeagueAddressee,
  choices: ScheduleChoices,
  logoOf?: TeamLogoOf,
): ScheduleView {
  const everyGame = [...schedule.rounds.flatMap((r) => r.games), ...schedule.unplacedGames];
  const teams = new Map<string, string>();
  for (const g of everyGame) {
    // A team in the bin is offered only while it has a game here that was not cancelled
    // (A-17): one whose games are all cancelled has nothing left to pick it for.
    for (const team of [g.homeTeam, g.awayTeam]) {
      if (team.removed === true && g.status === 'cancelled') continue;
      teams.set(team.slug, team.name);
    }
  }
  const keep = (g: PublicGame) =>
    choices.team === undefined ||
    g.homeTeam.slug === choices.team ||
    g.awayTeam.slug === choices.team;
  const startOf = new Map(everyGame.map((g) => [g.id, lastTime(g)]));
  const views = (games: readonly PublicGame[]) =>
    games.filter(keep).map((g) => gameView(g, clock, league, schedule.season.slug, logoOf));
  const oneRound = schedule.rounds.some((r) => r.number === choices.round)
    ? choices.round
    : undefined;
  const rounds: RoundView[] = [];
  for (const round of schedule.rounds) {
    if (oneRound !== undefined && round.number !== oneRound) continue;
    const games = views(round.games);
    // A team's filter hides the rounds it does not play in; an empty round stays so the
    // round list matches the league's own.
    if (choices.team !== undefined && games.length === 0) continue;
    // The heading names its games' own days (step 2.261, F2), never the round's one day
    // for all: one day, two days, or the first and the last.
    const summary = roundSummary(round.games.filter(keep), round.date, clock);
    // A finished round that still holds a game waiting for a new day is not finished for
    // that game's teams: it says so beside its mark, and is not folded shut.
    const waiting =
      round.phase === 'past' ? games.filter((g) => g.status === 'postponed').length : 0;
    rounds.push({
      key: round.id,
      number: round.number,
      title: roundTitle(round),
      phase: round.phase,
      ...(waiting === 0 ? {} : { note: t.plural('schedule.postponedCount', waiting) }),
      summary,
      open: oneRound !== undefined || round.phase !== 'past' || waiting > 0,
      games,
    });
  }
  const unplaced = oneRound === undefined ? views(schedule.unplacedGames) : [];
  const shownGames = [...rounds.flatMap((r) => r.games), ...unplaced];
  const awaiting = shownGames
    .filter((g) => g.awaiting === true)
    .sort((a, b) => (startOf.get(b.id) ?? 0) - (startOf.get(a.id) ?? 0));
  if (unplaced.length > 0) {
    rounds.push({
      key: 'other-games',
      number: null,
      title: t('schedule.otherGames'),
      phase: null,
      summary: t.plural('schedule.gamesNoDate', unplaced.length),
      open: true,
      games: unplaced,
    });
  }
  return {
    rounds,
    roundOptions: [
      { value: '', label: t('schedule.allRounds') },
      ...schedule.rounds.map((r) => ({ value: String(r.number), label: roundTitle(r) })),
    ],
    teamOptions: [
      { value: '', label: t('schedule.allTeams') },
      ...[...teams]
        .sort((a, b) => a[1].localeCompare(b[1], locale))
        .map(([value, label]) => ({ value, label })),
    ],
    seasonIsEmpty: everyGame.length === 0,
    awaiting,
  };
}

export type HomeGames = {
  readonly recent: readonly GameView[];
  readonly upcoming: readonly GameView[];
  /**
   * Games whose start has passed with no score, latest first: the home page lists them in
   * a short list of their own, "Waiting for a score", never among the games to come and
   * never among the results (step 2.159).
   */
  readonly awaiting: readonly GameView[];
};

/** How many games waiting for a score the home page lists. */
export const homeAwaitingSize = 2;

/** When a game is, for ordering: its start, else noon of its day, else nothing (undefined). */
const timeOf = (g: PublicGame): number | undefined =>
  g.startsAt !== null
    ? Date.parse(g.startsAt)
    : g.localDate !== null
      ? Date.parse(`${g.localDate}T12:00:00Z`)
      : undefined;
/** Games with no time sort last among the finished ones, and last among the coming ones. */
const lastTime = (g: PublicGame): number => timeOf(g) ?? Number.NEGATIVE_INFINITY;
const nextTime = (g: PublicGame): number => timeOf(g) ?? Number.POSITIVE_INFINITY;

/**
 * The order of games still to play, so that the first one listed is the next one a
 * visitor can go to:
 * 1. a game under way;
 * 2. games still to start, soonest first: a start time later than now, or, for a game
 *    with a day and no time yet, a day from today on (after that day's timed games);
 * 3. games whose start has passed with no result, today's included, latest first;
 * 4. games with no day yet;
 * 5. postponed games, which have no day to come until they are given a new one.
 * "Now" and "today" are the league's own (its clock), so a game late on the league's
 * evening is still tonight's when the date has already changed elsewhere.
 */
export function comingOrder(clock: LeagueClock): (a: PublicGame, b: PublicGame) => number {
  const now = Date.parse(clock.now);
  /** Still to start: its time is ahead, or it has only a day and that day is not over. */
  const ahead = (g: PublicGame, day: string): boolean =>
    g.startsAt !== null ? Date.parse(g.startsAt) > now : day >= clock.today;
  const rank = (g: PublicGame): number => {
    if (g.status === 'live') return 0;
    if (g.status === 'postponed') return 4;
    const day = dayOf(g, clock);
    if (day === null) return 3;
    return ahead(g, day) ? 1 : 2;
  };
  return (a, b) => {
    const [ra, rb] = [rank(a), rank(b)];
    if (ra !== rb) return ra - rb;
    if (ra === 1) {
      // By day; within a day the games with a time first, by that time.
      const [da, db] = [dayOf(a, clock) ?? '', dayOf(b, clock) ?? ''];
      if (da !== db) return da < db ? -1 : 1;
      if ((a.startsAt === null) !== (b.startsAt === null)) return a.startsAt === null ? 1 : -1;
      return nextTime(a) - nextTime(b);
    }
    // Passed with no result: the latest first. Everything else: earliest first.
    return ra === 2 ? lastTime(b) - lastTime(a) : nextTime(a) - nextTime(b);
  };
}

/**
 * The home page's lists: the latest finished games, newest first; and the games still to
 * play in the order a visitor needs them (comingOrder), followed by the postponed ones
 * still waiting for a new day, which never take a coming game's place in the list.
 */
export function buildHomeGames(
  schedule: PublicSchedule,
  clock: LeagueClock,
  league: LeagueAddressee,
  logoOf?: TeamLogoOf,
): HomeGames {
  const everyGame = [...schedule.rounds.flatMap((r) => r.games), ...schedule.unplacedGames];
  const view = (g: PublicGame) => gameView(g, clock, league, schedule.season.slug, logoOf);
  const truthOf = new Map(everyGame.map((g) => [g.id, gameTruth(g, clock).state]));
  const stateOf = (g: PublicGame): PublicGameState => truthOf.get(g.id) ?? 'upcoming';
  // A recent result has a result: decided, or being corrected (the result as it stood).
  const recent = everyGame
    .filter((g) => hasResult(stateOf(g)))
    .sort((a, b) => lastTime(b) - lastTime(a))
    .slice(0, homeListSize)
    .map(view);
  const order = comingOrder(clock);
  const coming = everyGame
    .filter((g) => stateOf(g) === 'live' || stateOf(g) === 'upcoming')
    .sort(order)
    .slice(0, homeListSize);
  const postponed = everyGame
    .filter((g) => g.status === 'postponed')
    .sort(order)
    .slice(0, homeListSize);
  const awaiting = everyGame
    .filter((g) => stateOf(g) === 'awaiting-score')
    .sort((a, b) => lastTime(b) - lastTime(a))
    .slice(0, homeAwaitingSize)
    .map(view);
  return { recent, upcoming: [...coming, ...postponed].map(view), awaiting };
}
