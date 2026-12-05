'use client';
// The live part of a game's page (step 2.45; P7 §5.3; T6 §6): the scoreboard with its
// clock, the team fouls, the latest play and both teams' players. It is drawn first from
// the snapshot the page arrived with, then kept current by followGame: each live message,
// a snapshot on a gap, and a snapshot every 5 seconds (60 for a game not live) where the
// live connection cannot be made, none while the page is out of sight. It listens on the
// real service where the page carries its mark (step 2.116, T-996), else the local hub.
// The clock counts down on this device from the reference it was given (T-121).
// When the game starts or ends, the page is drawn again from the server, so a page opened
// before tip-off gets its play-by-play and one kept open to the end its box scores
// (record 051). Subscribing only; this page can never publish (T-120).
import { GameSnapshotReading, type GameSnapshot } from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import {
  BoxScoreTable,
  lettersWide,
  Scoreboard,
  type BoxScoreColumn,
  type BoxScoreLabels,
  type BoxScorePlayer,
  type FinalPill,
  type ScoreboardLabels,
} from '@srleagues/ui';
import { useEffect, useRef, useState } from 'react';
import { subscriberOnThisPage } from '../live-updates/index.ts';
import { clockIsRunning, clockRemainingMs, playedTime, serverOffsetMs } from './clock.ts';
import { followGame, type FollowedGame } from './follow-game.ts';
import {
  boxScoreName,
  fill,
  periodClockText,
  periodName,
  playSentence,
  playerText,
  type GameWords,
} from './game-words.ts';
import { browserRedrawDevice, redrawPage } from './redraw-page.ts';
import { feedLivePlays } from './live-plays-feed.ts';
import type { ViewerGame } from './viewer-state.ts';

/** The words this part shows, from the message file (T-187). */
export type LiveGameLabels = {
  /** Names the region while the game is not live. */
  readonly region: string;
  /** Names the region while the game is live. */
  readonly regionLive: string;
  /** The score as said to a screen reader, with {away} {awayScore} {home} {homeScore}. */
  readonly spokenScore: string;
  readonly notStarted: string;
  /** With {away} {awayFouls} {home} {homeFouls}. */
  readonly teamFouls: string;
  /** With {team}: the team that shoots the bonus, and the double bonus (step 2.123). */
  readonly bonus: { readonly 1: string; readonly 2: string };
  /** With {play}. */
  readonly latestPlay: string;
  /**
   * Each side's sentence where its players' numbers are not drawn: that its roster is not
   * shared, for a team that keeps it to its staff (S-259), else that only its total is shown.
   */
  readonly playersHidden: { readonly home: string; readonly away: string };
  readonly nameNotShown: string;
  /** A player known by number only (S-34), with {jersey}: "#12". */
  readonly jerseyOnly: string;
  /** The heading over the two teams' players while the game is under way. */
  readonly playersTitle: string;
  /** Beside a player on the floor in the live lines (step 2.104, M11). */
  readonly onFloor: string;
  /** Points and fouls, then the rest of a line, each drawn only when the season keeps it (T-754). */
  readonly columns: readonly BoxScoreColumn[];
  /** With {away} {awayFull} {awayShort} {home} {homeFull} {homeShort} (step 2.104). */
  readonly timeoutsLeft: string;
  /** Beside the scoreboard while the live connection has been lost a few seconds (2.106, M18). */
  readonly reconnecting: string;
  /** A basket's score in the play-by-play, drawn and said, with {away} {awayScore} {home} {homeScore}. */
  readonly playScore: { readonly text: string; readonly spoken: string };
  readonly scoreboard: ScoreboardLabels;
  readonly boxScore: BoxScoreLabels;
};

export type LiveGameViewProps = {
  readonly leagueId: string;
  readonly gameId: string;
  /** The game's snapshot address (leagueApiUrl). */
  readonly snapshotAddress: string;
  /** The web app's live address (T-14). */
  readonly liveAddress: string;
  readonly initial: GameSnapshot;
  /** False for a game that arrived final: its full box scores are drawn by the page. */
  readonly showPlayers: boolean;
  readonly words: GameWords;
  readonly labels: LiveGameLabels;
  /** What the scoreboard shows beside the scores: the teams' colors, when and where. */
  readonly board?: LiveGameBoard | undefined;
  /**
   * A game being corrected (S-47, step 2.159): `initial` carries the result as it stood,
   * and the board keeps it, whatever the correction does meanwhile, until the game is
   * decided again; only then is the page drawn again (redrawsWhileHeld).
   */
  readonly held?: boolean | undefined;
  /**
   * The league's minutes in which a scorekeeper may reopen a game they ended (S-36): a page
   * that sees the game final keeps checking that long, and never less than 10 (S-197).
   */
  readonly reopenMinutes?: number | undefined;
  /** A sport with no tracker (step 2.291): while under way, no clock, fouls, score or plays. */
  readonly finalScoreOnly?: boolean;
};

/** How long after it sees a game final the page checks for its reopening (S-197). */
export const finalWatchMsOf = (reopenMinutes: number | undefined): number =>
  Math.max(10, reopenMinutes ?? 0) * 60_000;

/**
 * How long the page may be cut off (its last snapshot could not be had, whatever the live
 * connection says, cutOff) before it says it is reconnecting (S-197, T-756).
 */
export const reconnectingAfterMs = 2_000;

/**
 * Whether a live page is cut off (2.106, M18, T-756): its latest snapshot could not be had,
 * whatever the live connection says, since a connection can stay "open" and bring nothing
 * (a server stopped, a phone's half-open connection). A page whose live connection is
 * refused but whose snapshots come keeps its score current every 5 seconds (T-119):
 * nothing to catch up, so nothing said. The line shows after `reconnectingAfterMs`.
 */
export const cutOff = (
  live: boolean,
  followed: Pick<FollowedGame, 'connection' | 'fetchFailed'>,
): boolean => live && followed.fetchFailed === true;

/** The scoreboard's facts that do not change while the game is played. */
export type LiveGameBoard = {
  readonly colors?: { readonly home: string | null; readonly away: string | null } | undefined;
  /** The two teams' kept logos' addresses (step 2.274). */
  readonly logos?: { readonly home: string | null; readonly away: string | null } | undefined;
  /** In the pill of a game not played or decided off the court: "Postponed", "Forfeit". */
  readonly stateText?: string | undefined;
  /** A game still to play: its day and time. */
  readonly when?: { readonly day: string; readonly time?: string | undefined } | undefined;
  readonly placeText?: string | undefined;
  /** A sentence under a decided game: a forfeit says so. */
  readonly noteText?: string | undefined;
  /**
   * A final game won in overtime: its pill, "Final, OT" (P7 §5.6), as the result the page
   * was drawn with keeps it. Drawn only while the game is still that result.
   */
  readonly finalPill?: FinalPill | undefined;
};

type Side = 'home' | 'away';

async function fetchSnapshot(address: string): Promise<GameSnapshot | null> {
  try {
    const answer = await fetch(address, { headers: { accept: 'application/json' } });
    if (!answer.ok) return null;
    const parsed = GameSnapshotReading.safeParse(await answer.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * Whether the page must be drawn again from the server: the game has started, ended,
 * been reopened or been marked not started since the snapshot the page arrived with, by a newer message or snapshot. The page's
 * server-drawn parts (the play-by-play, the box scores) stand on how it arrived.
 */
export function redrawsFor(
  arrived: Pick<GameSnapshot, 'status' | 'sequence'>,
  now: Pick<ViewerGame, 'status' | 'sequence'>,
): boolean {
  if (now.sequence <= arrived.sequence) return false;
  if (arrived.status === 'scheduled') return now.status !== 'scheduled';
  if (arrived.status === 'final') return now.status !== 'final'; // reopened
  // Ended, or marked not started (S-40): either way its plays are no longer the page's.
  return arrived.status === 'live' && now.status !== 'live';
}

/**
 * Whether a page held at the result as it stood (a game being corrected) must be drawn
 * again: only once the game is final again. A tracked correction's own taps are not news
 * to the public (S-47). A correction made by hand and ended again saves no play, so its
 * snapshot (fetched every 30 seconds while the page is open, follow-game.ts) comes back
 * final at the same sequence number the page arrived at: that is news too. A page is held
 * only while the game is not decided, so a final snapshot no older than it is the end.
 */
export function redrawsWhileHeld(
  arrived: Pick<GameSnapshot, 'sequence'>,
  now: Pick<ViewerGame, 'status' | 'sequence'>,
): boolean {
  return now.sequence >= arrived.sequence && now.status === 'final';
}

/**
 * " Hawks shoot the bonus.", for each team the other team's fouls have put there, as the
 * tracker's badge says it (step 2.123, S-115); nothing when the snapshot does not say how fouls
 * count, or nobody is there.
 */
export function bonusWords(
  rules: GameSnapshot['foulRules'],
  fouls: { readonly home: number; readonly away: number },
  teams: { readonly home: { readonly name: string }; readonly away: { readonly name: string } },
  labels: LiveGameLabels['bonus'],
  status?: GameSnapshot['teamStatus'],
): string {
  if (rules === undefined && status === undefined) return '';
  // The server's word while live (T-754), else the engine's own rule, as the tracker's
  // badge reads it, so the two cannot drift (S-115).
  const level = (side: Side, count: number) =>
    status?.[side].bonus ?? (rules === undefined ? 0 : basketball.bonusLevel(count, rules));
  let said = '';
  for (const [side, other] of [
    ['away', 'home'],
    ['home', 'away'],
  ] as const) {
    const shoots = level(side, fouls[other]);
    if (shoots !== 0) said += ` ${fill(labels[shoots], { team: teams[side].name })}`;
  }
  return said;
}

/**
 * "Latest play: …", or nothing. A clock tap, an undo or a lineup leaves an "other" play:
 * that says nothing a viewer can use, so no line is shown for it.
 */
export function latestPlayText(
  game: ViewerGame,
  words: GameWords,
  labels: Pick<LiveGameLabels, 'latestPlay'>,
): string {
  const play = game.latestPlay;
  const teams = game.teams;
  if (play === null || play.type === 'other' || teams === undefined) return '';
  const sentence = playSentence(words, {
    type: play.type,
    team: play.side === undefined ? null : teams[play.side].name,
    player: playerText(words, play.playerName, play.jersey),
    points: play.points ?? null,
    period: periodName(words, game.period, game.periods ?? 4),
  });
  return fill(labels.latestPlay, { play: sentence });
}

function PlayersTable({
  game,
  side,
  labels,
}: {
  readonly game: ViewerGame;
  readonly side: Side;
  readonly labels: LiveGameLabels;
}) {
  const team = game.teams?.[side];
  if (team === undefined) return null;
  const own = (game.players ?? []).filter((p) => p.side === side);
  const players: BoxScorePlayer[] | null = team.statsVisible
    ? own.map((p) => ({
        id: p.playerId,
        jersey: p.jersey,
        name: boxScoreName(labels.jerseyOnly, labels.nameNotShown, p),
        ...(p.onCourt && game.status === 'live' ? { mark: labels.onFloor } : {}),
        cells: {
          points: p.points ?? '',
          fouls: p.fouls ?? '',
          minutes: p.seconds == null ? '' : playedTime(p.seconds),
          fg3: p.fg3 ?? '',
          fg2: p.fg2 ?? '',
          fg1: p.fg1 ?? '',
          turnovers: p.turnovers ?? '',
        },
      }))
    : null;
  // Points and fouls always; the rest of a line only when the season keeps it (T-754).
  const kept = (key: string) =>
    key === 'points' ||
    key === 'fouls' ||
    (game.players ?? []).some((p) => (key === 'minutes' ? p.seconds : p[key as 'fg3']) != null);
  const fouls = own.reduce((sum, p) => sum + (p.fouls ?? 0), 0);
  // The two teams' tables give their names the same room: the longest name of either.
  const nameRoom = Math.max(
    0,
    ...(game.players ?? []).map((p) =>
      lettersWide(boxScoreName(labels.jerseyOnly, labels.nameNotShown, p)),
    ),
  );
  return (
    <BoxScoreTable
      teamName={team.name}
      columns={labels.columns.filter((c) => kept(c.key))}
      players={players}
      totals={{ points: game.score[side], fouls: team.statsVisible ? fouls : '' }}
      hiddenNotice={labels.playersHidden[side]}
      labels={labels.boxScore}
      nameRoom={nameRoom}
    />
  );
}

export function LiveGameView({
  leagueId,
  gameId,
  snapshotAddress,
  liveAddress,
  initial,
  showPlayers,
  words,
  labels,
  board,
  held,
  reopenMinutes,
  finalScoreOnly = false,
}: LiveGameViewProps) {
  const [followed, setFollowed] = useState<FollowedGame>(() => ({
    game: { ...initial, playersAsOfSequence: initial.sequence },
    connection: 'connecting',
    offsetMs: 0,
  }));
  // Null until the page runs on the device: the server and the first drawing on the
  // device both show the clock as it stood when the snapshot was read.
  const [deviceNow, setDeviceNow] = useState<number | null>(null);

  useEffect(() => {
    const arrivedAt = Date.now();
    setDeviceNow(arrivedAt);
    // The first measurement: the 0 drawn before this is a stand-in, not a measurement.
    // followGame starts from the same one and only ever raises it (largestOffsetMs).
    setFollowed((f) => ({ ...f, offsetMs: serverOffsetMs(initial.sentAt, arrivedAt) }));
    const handle = followGame({
      leagueId,
      gameId,
      initial,
      initialReceivedAt: arrivedAt,
      // The real service where the page carries its mark, else the local hub (step 2.116).
      subscriber: subscriberOnThisPage(liveAddress),
      fetchSnapshot: () => fetchSnapshot(snapshotAddress),
      onChange: setFollowed,
      finalWatchMs: finalWatchMsOf(reopenMinutes),
    });
    return () => handle.close();
  }, [leagueId, gameId, snapshotAddress, liveAddress, initial, reopenMinutes]);

  const game =
    held === true ? { ...initial, playersAsOfSequence: initial.sequence } : followed.game;
  const redraw =
    held === true ? redrawsWhileHeld(initial, followed.game) : redrawsFor(initial, followed.game);
  const sequence = useRef(followed.game.sequence);
  const status = useRef(followed.game.status);
  useEffect(() => {
    sequence.current = followed.game.sequence;
    status.current = followed.game.status;
  });
  useEffect(() => {
    // The server reads the same store the change came from, so the page drawn again
    // arrives at least this new. Spread over a few seconds, only when the page answers,
    // and once per sequence number and status (redraw-page.ts).
    if (!redraw) return undefined;
    return redrawPage(
      { gameId, sequence: sequence.current, status: status.current },
      browserRedrawDevice,
    );
  }, [redraw, gameId]);
  const serverNow = deviceNow === null ? initial.sentAt : deviceNow + followed.offsetMs;
  const running = game.status === 'live' && clockIsRunning(game.clock, serverNow);
  useEffect(() => {
    if (!running) return undefined;
    const tick = setInterval(() => setDeviceNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, [running]);

  const teams = game.teams ?? initial.teams;
  const periods = game.periods ?? initial.periods;
  const live = game.status === 'live' && held !== true;
  // The play-by-play further down follows the recent plays (live-play-tables.tsx, T-755).
  useEffect(() => {
    const recent = live ? followed.game.recentPlays : undefined;
    feedLivePlays(
      recent === undefined
        ? null
        : {
            gameId,
            recent,
            words,
            periods: periods ?? 4,
            teams: { home: teams.home.name, away: teams.away.name },
            colors: board?.colors ?? { home: null, away: null },
            score: followed.game.score,
            scoreWords: labels.playScore,
          },
    );
  }, [live, followed.game, gameId, words, periods, teams, board, labels]);
  useEffect(() => () => feedLivePlays(null), []);
  const [lost, setLost] = useState(false);
  const away = cutOff(live, followed);
  useEffect(() => {
    if (!away) {
      setLost(false);
      return undefined;
    }
    const wait = setTimeout(() => setLost(true), reconnectingAfterMs);
    return () => clearTimeout(wait);
  }, [away]);
  const teamStatus = game.teamStatus;
  // The latest play is news while the game is played; a finished game's result says it all.
  const started = game.status !== 'scheduled';
  // A sport with no tracker (step 2.291): a game under way has no clock, fouls or plays,
  // only "under way, final score to come" (the board's state text).
  const boardLive = game.status === 'live' && !finalScoreOnly;
  const scoreShown = started && !(finalScoreOnly && game.status === 'live');
  const latest = boardLive ? latestPlayText(game, words, labels) : '';
  return (
    <section
      className="game-live"
      aria-label={game.status === 'live' ? labels.regionLive : labels.region}
      data-live-connection={followed.connection}
      data-live-sequence={game.sequence}
      data-live-status={game.status}
    >
      <Scoreboard
        home={{
          name: teams.home.name,
          score: scoreShown ? game.score.home : null,
          color: board?.colors?.home,
          logo: board?.logos?.home ?? null,
        }}
        away={{
          name: teams.away.name,
          score: scoreShown ? game.score.away : null,
          color: board?.colors?.away,
          logo: board?.logos?.away ?? null,
        }}
        state={game.status === 'live' ? 'live' : game.status === 'final' ? 'final' : 'other'}
        periodText={
          boardLive
            ? periodClockText(words, game.period, periods, clockRemainingMs(game.clock, serverNow))
            : undefined
        }
        stateText={boardLive ? undefined : board?.stateText}
        // The result's overtime as the page was drawn: only while it is still that result
        // (a game reopened since is drawn again from the server, redrawsFor).
        finalPill={
          game.status === 'final' && game.sequence === initial.sequence
            ? board?.finalPill
            : undefined
        }
        when={started ? undefined : board?.when}
        placeText={board?.placeText}
        noteText={started ? board?.noteText : labels.notStarted}
        labels={labels.scoreboard}
      >
        {boardLive ? (
          <p>
            {fill(labels.teamFouls, {
              away: teams.away.name,
              awayFouls: game.teamFouls.away,
              home: teams.home.name,
              homeFouls: game.teamFouls.home,
            })}
            {bonusWords(initial.foulRules, game.teamFouls, teams, labels.bonus, teamStatus)}
          </p>
        ) : null}
        {boardLive && teamStatus !== undefined ? (
          <p className="game-timeouts">
            {fill(labels.timeoutsLeft, {
              away: teams.away.name,
              awayFull: teamStatus.away.timeoutsLeft.full,
              awayShort: teamStatus.away.timeoutsLeft.short,
              home: teams.home.name,
              homeFull: teamStatus.home.timeoutsLeft.full,
              homeShort: teamStatus.home.timeoutsLeft.short,
            })}
          </p>
        ) : null}
        {lost && away ? (
          <p className="game-reconnecting" data-reconnecting="">
            {labels.reconnecting}
          </p>
        ) : null}
        {/* Always there, so a screen reader hears each change; out of sight when it has
            nothing to show. */}
        <p
          role="status"
          aria-live="polite"
          className={latest === '' ? 'game-latest-play ui-visually-hidden' : 'game-latest-play'}
        >
          {scoreShown ? (
            <span className="ui-visually-hidden">
              {fill(labels.spokenScore, {
                away: teams.away.name,
                awayScore: game.score.away,
                home: teams.home.name,
                homeScore: game.score.home,
              })}{' '}
            </span>
          ) : null}
          {latest === '' ? null : <span>{latest}</span>}
        </p>
      </Scoreboard>
      {showPlayers && started && !finalScoreOnly ? (
        <section className="ui-section" aria-labelledby="game-players">
          <div className="ui-section-head">
            <h2 id="game-players">{labels.playersTitle}</h2>
          </div>
          <div className="game-tables">
            <PlayersTable game={game} side="away" labels={labels} />
            <PlayersTable game={game} side="home" labels={labels} />
          </div>
        </section>
      ) : null}
    </section>
  );
}
