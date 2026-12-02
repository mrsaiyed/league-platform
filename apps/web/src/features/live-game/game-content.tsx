// The content of a game's page (step 2.45), drawn from what game-page.tsx worked out on
// the server. Nothing here reads anything, so tests can draw it from made-up games.
// Its look (step 2.85) is the shared pieces': the page head, the scoreboard, sections
// with their rule, tables in their frame two across on a laptop, and calm panels where
// there is nothing to list.
import type { GameSnapshot } from '@srleagues/contracts';
import type { PublicGameTruth } from '@srleagues/core';
import { Section, TableKey, TeamCard } from '@srleagues/ui';
import { t } from '../../server/messages.ts';
import {
  boardStateText,
  forfeitNote,
  gameWords,
  liveGameLabels,
  statusNote,
  truthPill,
  type BoxScoresView,
  type GameBoard,
  type PlayPeriodView,
} from './build-game.ts';
import { webLiveAddress } from '../live-updates/index.ts';
import { GameCorrection, GameOffer, scoringAddressOf } from '../schedule-pages/index.ts';
import { LiveGameView } from './live-game-view.tsx';
import { GameNumbersDrawn } from './game-numbers-drawn.tsx';
import { gameNumbersView } from './game-numbers-view.ts';
import { StaffGameNumbers } from './staff-game-numbers.tsx';

export type GameView = {
  readonly leagueId: string;
  readonly title: string;
  /** The game's own status: the snapshot calls a postponed or cancelled game "scheduled". */
  readonly status: string;
  /** The game's one public truth (publicGameState, step 2.159), as every public page reads it. */
  readonly truth: PublicGameTruth;
  /** Null: a postponed or cancelled game with no date. */
  readonly start: string | null;
  /**
   * "Times are Central Time (Chicago).": said once, beside the start (step 2.165). Null
   * for a game whose day the old site never recorded: it shows no time (step 2.273, L2).
   */
  readonly timesAre: string | null;
  readonly corrected: string | null;
  /** "The old site did not record the day…" (S-216), or absent. */
  readonly dayNotRecorded?: string | null;
  /** "The old site kept a score of 50–48…" (S-218), or absent. */
  readonly forfeitOldScore?: string | null;
  /** "Ruled a forfeit by the league; the numbers count as played" (S-300), or nothing. */
  readonly ruledForfeitCounted?: string | null;
  readonly snapshot: GameSnapshot;
  readonly snapshotAddress: string;
  /** This page's own address, to show newer plays. */
  readonly selfAddress: string;
  readonly boxScores: BoxScoresView | null;
  /** False for a side whose roster this viewer is not sent (S-259); absent: both shared. */
  readonly rosterShared?: { readonly home: boolean; readonly away: boolean } | undefined;
  /** A sport with no tracker (step 2.291): a game under way shows no live board. */
  readonly finalScoreOnly?: true;
  /** The play-by-play, newest first, a period at a time. */
  readonly plays: readonly PlayPeriodView[];
  /** The plays were brought from the old site (step 2.284): the section says so. */
  readonly playsFromOldSite?: true;
  /**
   * The two teams, away team first as on the board, each with the address of its page:
   * the way back to a team whose page the game was reached from (step 2.164). A team in
   * the bin has no address: its name is plain text.
   */
  readonly teamLinks?:
    | readonly { readonly name: string; readonly href?: string | undefined }[]
    | undefined;
  /** The way back: the league's schedule. */
  readonly scheduleAddress?: string | undefined;
  /** "Game 8", for a game the schedule numbers. */
  readonly numberText?: string | undefined;
  /** "Playoffs", for a game of the season's playoff stage (step 2.303, S-298). */
  readonly stageText?: string | undefined;
  /** The teams' colors, and when and where the game is played. */
  readonly board?: GameBoard | undefined;
  /**
   * The two teams with their records, away team first, for the foot of the page of a game
   * still to come or put off: such a page has no box score and no plays to end with.
   */
  readonly teams?: readonly GameTeamCard[] | undefined;
  /**
   * Where the page asks, after it has arrived, for the numbers it leaves out (step 2.46):
   * only for a game whose box score or plays keep a team's players from the public.
   */
  readonly staffNumbersAddress?: string | undefined;
  /** The league's reopen minutes (S-36): how long a page that sees the game final checks it (S-197). */
  readonly reopenMinutes?: number | undefined;
};

/** A team as the foot of a game's page draws it: the same facts as on the teams page. */
export type GameTeamCard = {
  readonly slug: string;
  readonly name: string;
  readonly color: string | null;
  /** Its kept logo's address (step 2.274), drawn in place of its shield. */
  readonly logo?: string | null;
  readonly href: string;
  readonly seedText: string;
  readonly recordText: string;
  readonly divisionName: string | null;
  /** Its page shows someone (step 2.232): its card says "Roster", else "Games". */
  readonly showsPeople: boolean;
};

/** The page's content, drawn from what the server worked out. Nothing here reads anything. */
export function GameContent({ view }: { readonly view: GameView }) {
  // A game being corrected is drawn as the result stood, and held there (S-47).
  const stood = view.truth.state === 'being-corrected' ? view.truth.result : null;
  const initial: GameSnapshot =
    stood === null
      ? view.snapshot
      : { ...view.snapshot, status: 'final', score: { home: stood.home, away: stood.away } };
  const arrivedFinal = initial.status === 'final';
  const pending = ['scheduled', 'postponed', 'cancelled'].includes(view.status);
  const numbers = (
    <GameNumbersDrawn
      view={gameNumbersView({
        boxScores: view.boxScores,
        plays: view.plays,
        // A game being corrected is drawn as it stood: no live plays section (T-384).
        live: initial.status === 'live',
        selfAddress: view.selfAddress,
        liveGameId: view.snapshot.gameId,
        fromOldSite: view.playsFromOldSite === true,
      })}
    />
  );
  return (
    <main className="game-page">
      {view.scheduleAddress === undefined ? null : (
        <nav className="ui-crumbs">
          <a href={view.scheduleAddress}>{t('game.back')}</a>
          {(view.teamLinks ?? []).map((team, index) =>
            team.href === undefined ? (
              <span key={index} className="game-team-link" dir="auto">
                {team.name}
              </span>
            ) : (
              <a key={index} href={team.href} className="game-team-link" dir="auto">
                {team.name}
              </a>
            ),
          )}
        </nav>
      )}
      <header className="ui-page-head">
        {view.stageText === undefined ? null : (
          <p className="ui-kicker" data-stage="playoff">
            {view.stageText}
          </p>
        )}
        {view.numberText === undefined ? null : <p className="ui-kicker">{view.numberText}</p>}
        {/* The board under this head says the two names at title size, so the title is
            kept for screen readers and the browser's tab and not drawn. */}
        <h1 className="ui-visually-hidden" dir="auto">
          {view.title}
        </h1>
        {view.start === null ? null : (
          <>
            <p className="ui-page-sub">{view.start}</p>
            {view.timesAre === null ? null : (
              <p className="ui-page-sub" data-times-zone="">
                {view.timesAre}
              </p>
            )}
          </>
        )}
        {view.dayNotRecorded === undefined || view.dayNotRecorded === null ? null : (
          <p className="ui-page-sub game-day-not-recorded">{view.dayNotRecorded}</p>
        )}
        {view.forfeitOldScore === undefined || view.forfeitOldScore === null ? null : (
          <p className="ui-page-sub game-forfeit-old-score">{view.forfeitOldScore}</p>
        )}
        {view.ruledForfeitCounted === undefined || view.ruledForfeitCounted === null ? null : (
          <p className="ui-page-sub game-ruled-forfeit-counted">{view.ruledForfeitCounted}</p>
        )}
        {view.corrected === null ? null : (
          <p className="ui-page-sub game-corrected">{view.corrected}</p>
        )}
        {/* "Score this game" or "Enter the score", drawn on the device of a signed-in person
            who may, after the page; the page itself is the same for everyone (step 2.153). */}
        <GameOffer
          address={scoringAddressOf(view.leagueId)}
          gameId={view.snapshot.gameId}
          status={view.status}
        />
        {/* The public pencil (step 2.56, H5): "Correct this result" on a decided game, for
            whoever may reopen it, drawn the same way, after the page. */}
        <GameCorrection
          address={scoringAddressOf(view.leagueId)}
          gameId={view.snapshot.gameId}
          status={view.status}
        />
      </header>
      <LiveGameView
        leagueId={view.leagueId}
        gameId={view.snapshot.gameId}
        snapshotAddress={view.snapshotAddress}
        liveAddress={webLiveAddress}
        initial={initial}
        held={stood !== null}
        reopenMinutes={view.reopenMinutes}
        showPlayers={!arrivedFinal}
        finalScoreOnly={view.finalScoreOnly === true}
        words={gameWords()}
        labels={liveGameLabels(
          view.status,
          view.truth.state,
          view.snapshot.foulRules?.counted,
          view.rosterShared,
        )}
        board={{
          ...view.board,
          stateText:
            view.finalScoreOnly === true && view.status === 'live'
              ? t('game.underWayFinalToCome')
              : (truthPill(view.truth.state) ?? boardStateText(view.status)),
          noteText:
            view.status === 'forfeit' || stood?.decided === 'forfeit'
              ? forfeitNote(
                  { name: view.snapshot.teams.away.name, score: initial.score.away },
                  { name: view.snapshot.teams.home.name, score: initial.score.home },
                )
              : (statusNote(view.status) ?? undefined),
        }}
      />
      {/* A game still to come, or put off, has no box score and no plays: its page ends with
          the two teams, each with its record and the way to its own page, and the way back
          to the whole schedule. */}
      {pending && view.teams !== undefined && view.teams.length > 0 ? (
        <Section
          title={t('game.teams')}
          more={
            view.scheduleAddress === undefined
              ? undefined
              : { href: view.scheduleAddress, label: t('home.fullSchedule') }
          }
        >
          {/* As on the teams page: upright and side by side from a tablet up, away team
              first as on the board above; one row each on a phone. */}
          <ul className="ui-card-grid" data-layout="teams">
            {view.teams.map((team) => (
              <li key={team.slug}>
                <TeamCard
                  name={team.name}
                  href={team.href}
                  color={team.color}
                  logo={team.logo ?? null}
                  level={3}
                  way={team.showsPeople ? t('team.roster') : t('teams.wayGames')}
                  figure={{ label: t('teams.col.record'), value: team.recordText }}
                  facts={[
                    { key: 'seed', label: t('teams.col.seed'), value: team.seedText },
                    ...(team.divisionName === null
                      ? []
                      : [
                          {
                            key: 'division',
                            label: t('teams.col.division'),
                            value: team.divisionName,
                          },
                        ]),
                  ]}
                />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {view.staffNumbersAddress === undefined ? (
        numbers
      ) : (
        // Drawn again from the start when the page is drawn again as the game starts or ends
        // (record 051), so it asks again then.
        <StaffGameNumbers key={view.snapshot.status} address={view.staffNumbersAddress}>
          {numbers}
        </StaffGameNumbers>
      )}
      {/* The box score's short words spelled out under its tables, drawn here on the server
          (step 2.164): the tables themselves are drawn on the device too, and the page has no
          room to grow there. */}
      {view.boxScores?.kind === 'tables' && view.boxScores.tables[0] !== undefined ? (
        <TableKey columns={view.boxScores.tables[0].columns} />
      ) : null}
    </main>
  );
}
