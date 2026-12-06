// A game's page, `/{league}/games/{game}` (step 2.45; P7 §5.3; T6 §6). The game arrives
// drawn with how it stands, read as a visitor so the page is the same for everyone (T-87,
// S-22), and its live part then keeps itself current on the device (live-game-view.tsx).
// A finished game shows both box scores; a live game, or one with plays, shows its
// play-by-play as it stood when the page was read, and the page is drawn again when the
// game starts or ends (record 051); a corrected game shows "corrected" with the date, not the
// reason (S-7).
import { leagueApiUrl, leagueUrl } from '@srleagues/core';
import { teamFill } from '@srleagues/site';
import { notFound } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { logoAddresses } from '../../server/logos.ts';
import { isGameIdFormat } from '../../server/league-api.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { timesAreText } from '../../server/game-when.ts';
import { locale, t } from '../../server/messages.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { placeOf, seasonClock, yearShown } from '../schedule-pages/index.ts';
import { isPastSeason } from '../stats-pages/index.ts';
import { staffNumbersAddress } from '../staff-numbers/index.ts';
import { loadTeamCardsOf, teamsShowingPeople } from '../team-pages/index.ts';
import {
  boardColors,
  boardFinalPill,
  boardWhen,
  buildBoxScores,
  buildPlays,
  correctedText,
  gameTitle,
  gameTruthOf,
  shownParts,
  gameWords,
  truthLine,
} from './build-game.ts';
import { GameContent } from './game-content.tsx';
import { gamePageReadOf } from './game-page-read.ts';

export async function GamePage({
  league,
  game,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  /** The route's `[game]` value. */
  readonly game: string;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  if (!isGameIdFormat(game)) return notFound();
  const { publicStats, logos } = await webPorts();
  // The game, its snapshot, the clock and the schedule's facts of it, read once for this
  // request and shared with the page's link preview (game-page-read.ts).
  const read = await gamePageReadOf(addressee.id, game);
  if (read === null) return notFound();
  const { snapshot, page, clock, reopenMinutes, listed } = read;
  const words = gameWords();
  const place = listed === undefined ? undefined : placeOf(listed);
  // The game's one public truth, as the home page, the schedule and a team's page read it
  // (step 2.159): a game whose start has passed with no score is awaiting it, a reopened
  // game shows the result as it stood (S-47).
  // A game with a day and no time is read with its day, as the schedule's lists read it.
  const truth = gameTruthOf(page, clock, listed?.localDate ?? null);
  // A game whose day the old site never recorded shows its day, never a time (step 2.273).
  const noDay = page.game.dayNotRecorded === true;
  // A past season's game, or one of another year than today's, writes its day's year, by
  // the rule the header and the schedule follow (step 2.172, fix 1).
  const past = isPastSeason(await seasonsOfLeague(addressee.id), { id: page.game.seasonId });
  const withYear = yearShown(
    gameDayOf(page.game.startsAt, listed?.localDate ?? null, clock),
    seasonClock(clock, past),
  );
  // Only a game still to come says its day on the board.
  const when =
    truth.state === 'upcoming'
      ? boardWhen(page.game.startsAt, clock.timeZone, page.game.status, noDay, withYear)
      : undefined;
  // A forfeit has no box scores (P7 §5.6), and a game being corrected shows its result as
  // it stood, not the sheet or plays the correction is changing (T-384).
  const parts = shownParts(truth.state);
  // A game still to come, or put off, ends with its two teams and their records. Read only
  // for such a game: never for one under way, whose page is read again and again.
  const pending = ['scheduled', 'postponed', 'cancelled'].includes(page.game.status);
  const teams =
    pending && listed !== undefined
      ? await loadTeamCardsOf(
          publicStats.readStoreOf(addressee.id),
          addressee,
          { id: page.game.seasonId, slug: listed.season.slug },
          listed.season.isCurrent,
          [page.scoreboard.away.teamId, page.scoreboard.home.teamId],
        )
      : [];
  // As on the teams list: "Roster" only on the card of a team whose page shows someone.
  const rostered = await teamsShowingPeople(
    publicStats,
    addressee.id,
    teams.map((team) => team.id),
  );
  // Where the teams are shown large (the board's sides, their cards) each wears its own
  // color fitted to the league's design, so a white team shows on a light page and a black
  // one on a dark page (step 2.272, fix 1).
  const { design } = await siteOfThisRequest(addressee.id, addressee.slug);
  const colors = boardColors(page);
  const kept = logoAddresses(addressee, await logos.logosOf(addressee.id));
  return (
    <GameContent
      view={{
        leagueId: addressee.id,
        title: gameTitle(page),
        status: page.game.status,
        truth,
        start: truthLine(
          page.game.startsAt,
          clock.timeZone,
          truth,
          listed?.localDate ?? null,
          noDay,
          withYear,
        ),
        // The zone named as it is at the game's own start (review M1).
        // No time is shown for a game with no recorded day, so no time zone either (L2).
        timesAre: noDay
          ? null
          : timesAreText(
              { locale, timeZone: clock.timeZone },
              page.game.startsAt === null ? undefined : Date.parse(page.game.startsAt),
            ),
        corrected: correctedText(snapshot.correctedOn ?? page.game.correctedOn),
        dayNotRecorded: page.game.dayNotRecorded === true ? t('game.dayNotRecorded') : null,
        forfeitOldScore:
          page.game.forfeitOldScore === undefined
            ? null
            : t('game.forfeitOldScore', {
                home: String(page.game.forfeitOldScore.home),
                away: String(page.game.forfeitOldScore.away),
              }),
        ruledForfeitCounted:
          page.game.ruledForfeitCounted === true ? t('game.ruledForfeitCounted') : null,
        snapshot: snapshot,
        reopenMinutes,
        snapshotAddress: leagueApiUrl(addressee, ['games', snapshot.gameId, 'snapshot']),
        selfAddress: leagueUrl(addressee, 'game', { game: snapshot.gameId }),
        boxScores: parts.boxScores ? buildBoxScores(page) : null,
        ...(page.game.finalScoreOnly === true ? { finalScoreOnly: true as const } : {}),
        rosterShared: {
          home: page.boxScores.find((box) => box.side === 'home')?.rosterShared ?? true,
          away: page.boxScores.find((box) => box.side === 'away')?.rosterShared ?? true,
        },
        // A sport with no tracker shows no plays (step 2.291), whatever it was given before.
        plays:
          parts.plays && page.game.finalScoreOnly !== true
            ? buildPlays(page, words, (color) => teamFill(color, design.colors))
            : [],
        ...(page.playsFromOldSite === true ? { playsFromOldSite: true as const } : {}),
        // Back to the schedule the game is on: an earlier season's, when it is one of those.
        // Each side's name leads to its team's page (step 2.164), drawn here on the server:
        // the board itself is drawn on the device, and the page has no room to grow there.
        // A team in the bin has no page (A-17): its name is plain text.
        teamLinks: (['away', 'home'] as const).map((side) => ({
          name: page.scoreboard[side].name,
          ...(page.scoreboard[side].removed
            ? {}
            : {
                href: leagueUrl(addressee, 'team', {
                  team: page.scoreboard[side].slug,
                  ...(listed === undefined || listed.season.isCurrent
                    ? {}
                    : { season: listed.season.slug }),
                }),
              }),
        })),
        scheduleAddress: leagueUrl(
          addressee,
          'schedule',
          listed === undefined || listed.season.isCurrent ? {} : { season: listed.season.slug },
        ),
        ...(listed?.playoff === true ? { stageText: t('game.stage.playoff') } : {}),
        ...(listed === undefined || listed.number === null
          ? {}
          : { numberText: t('schedule.gameNumber', { number: listed.number }) }),
        board: {
          colors: {
            home: teamFill(colors.home, design.colors),
            away: teamFill(colors.away, design.colors),
          },
          logos: {
            home: kept.ofTeam(page.scoreboard.home.teamId),
            away: kept.ofTeam(page.scoreboard.away.teamId),
          },
          ...(when === undefined ? {} : { when }),
          ...(place === undefined ? {} : { placeText: place }),
          // "Final, OT" for a game won in overtime (P7 §5.6); "Final" alone otherwise.
          finalPill: boardFinalPill(page),
        },
        teams: teams.map((team) => ({
          ...team,
          color: teamFill(team.color, design.colors),
          logo: kept.ofTeam(team.id),
          showsPeople: rostered.has(team.id),
        })),
        // A team whose players are kept from the public: the box score says so already.
        ...(page.boxScores.some((box) => !box.playerLinesShown)
          ? {
              staffNumbersAddress: staffNumbersAddress(addressee, {
                page: 'game',
                game: snapshot.gameId,
              }),
            }
          : {}),
      }}
    />
  );
}

/** The league's own day of a game (yyyy-mm-dd): its day with no time, else its start's day. */
function gameDayOf(
  startsAt: string | null,
  localDate: string | null,
  clock: { readonly today: string; readonly timeZone: string },
): string {
  if (localDate !== null) return localDate;
  if (startsAt === null) return clock.today;
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: clock.timeZone,
  }).format(new Date(startsAt));
}
