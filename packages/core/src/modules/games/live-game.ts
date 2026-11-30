// What applying the tracker's commands (step 2.29) needs besides the engine: reading a
// saved state, the box score lines a state gives, and the checks the platform makes on
// a command before the engine sees it. The engine (packages/sports) is used as it is
// (T-110); the Al-Hadi tracker's server makes the same player check (apps/live-stats).
import { correctionPlaySource, type PlaySource, type TrackerCommand } from '@srleagues/contracts';
import { basketball } from '@srleagues/sports';
import type { GamePlayer, GameRecord, LiveGameLine } from './ports.ts';

/** The engine's command as the tracker sends it (the current protocol's shape). */
export type TrackerInput = TrackerCommand['input'];

/**
 * A saved state, read as the engine's document. Only states this server wrote are
 * saved, so anything else is a fault, not a refusal.
 */
export function readState(stored: unknown): basketball.GameState {
  if (
    typeof stored !== 'object' ||
    stored === null ||
    (stored as { version?: unknown }).version !== 1 ||
    !Array.isArray((stored as { plays?: unknown }).plays)
  ) {
    throw new Error('A saved game state is not the engine’s version 1 document.');
  }
  return stored as basketball.GameState;
}

/**
 * Commands the platform takes through other doors, refused here with the reason:
 * the rules come from the league (S-1), and reopening a final game needs the
 * permission to correct games and a reason, which a tap carries neither of, so it is
 * done through games.reopen_game (T6 §8, S-7). Ending a game is taken here: it ends
 * the game in the batch's transaction (step 2.30, T6 §7). Resetting is refused too:
 * it clears the plays and the lines and puts a live game back to scheduled, which may
 * need a reason and leaves a trace in the activity log, so a game is marked not
 * started through its own command (games.mark_not_started, S-40), not a tap.
 */
export function platformProblem(input: TrackerInput, source?: PlaySource): string | undefined {
  // An earlier basket is taken back by an admin's correction (T-433), never a tap.
  if (input.type === 'unscore' && source !== correctionPlaySource)
    return 'A basket is taken back by correcting the game, not a tap.';
  // So is a basket moved to a teammate (T-736).
  if (input.type === 'move-score' && source !== correctionPlaySource)
    return 'A basket is moved to another player by correcting the game, not a tap.';
  if (input.type === 'rules') return 'The game’s rules come from the league’s settings.';
  if (input.type === 'reopen') return 'A final game is reopened by an admin, with a reason.';
  if (input.type === 'reset') return 'A game is marked not started with its own button, not a tap.';
  return undefined;
}

/** Why ending a game level on points is refused, when its rules allow no ties (P7 §5.6). */
export const tieProblem = 'The score is level and this season allows no ties. Play overtime.';

const lower = (id: string) => id.toLowerCase();

/**
 * The command with its player ids in lower case, as the database spells them. The
 * engine compares ids as text, so one player sent as `AB…` and as `ab…` would
 * otherwise count as two, and the second's line would replace the first's.
 */
export function withLowerIds(input: TrackerInput): TrackerInput {
  switch (input.type) {
    case 'lineup':
      return { ...input, playerIds: input.playerIds.map(lower) };
    case 'sub':
      return { ...input, inId: lower(input.inId), outId: lower(input.outId) };
    case 'move-score':
      return { ...input, playerId: lower(input.playerId), fromId: lower(input.fromId) };
    case 'score':
    case 'unscore':
    case 'foul':
    case 'unfoul':
    case 'turnover':
    case 'unturnover':
      return { ...input, playerId: lower(input.playerId) };
    default:
      return input;
  }
}

/**
 * The game's rules put into a state that has not started (S-1): one that is still
 * scheduled and whose clock has never run holds only line-ups, so it takes the rules
 * the game has now, as if it were made today. The clock moves to the new first
 * period unless the scorer set it by hand. A state that has started keeps its rules.
 */
export function withCurrentRules(
  state: basketball.GameState,
  rules: basketball.Rules,
): basketball.GameState {
  if (state.status !== 'scheduled' || state.clock.running || state.clock.elapsedMs > 0) {
    return state;
  }
  const untouched = state.clock.remainingMs === basketball.periodMs(state.rules, 1);
  const moved = {
    ...state,
    rules: { ...rules },
    clock: {
      ...state.clock,
      remainingMs: untouched ? basketball.periodMs(rules, 1) : state.clock.remainingMs,
    },
  };
  // A state saved before minutes followed the game clock, moved onto it now (record 077):
  // it gains that rule's facts, the clock's running time and, if the scorer set the clock
  // before tip-off, that set as made at the period's first moment, where the period starts.
  if (rules.minutesFollow !== 'game-clock' || state.rules.minutesFollow === 'game-clock') {
    return moved;
  }
  return {
    ...moved,
    clock: { ...moved.clock, ranMs: 0 },
    clockSets: untouched ? [] : [{ segment: 0, ranMs: 0, ms: state.clock.remainingMs }],
  };
}

/** The players a command names. A team's own play (a timeout, a team turnover) names none. */
export function playersNamed(input: TrackerInput): readonly string[] {
  switch (input.type) {
    case 'lineup':
      return input.playerIds;
    case 'sub':
      return [input.inId, input.outId];
    case 'move-score':
      return [input.playerId, input.fromId];
    case 'score':
    case 'unscore':
    case 'foul':
    case 'unfoul':
    case 'turnover':
    case 'unturnover':
      return [input.playerId];
    default:
      return [];
  }
}

/** The team a side of the game is. */
export const teamOfSide = (game: GameRecord, side: basketball.Side) =>
  side === 'home' ? game.homeTeamId : game.awayTeamId;

/** A player key: one person on one team. */
const keyOf = (teamId: string, personId: string) => `${teamId}|${personId}`;

/** The key `rosterOf` files a player under (the person's id in lower case). */
export const playerKey = (teamId: string, personId: string) =>
  keyOf(teamId, personId.toLowerCase());

/** The game's players by team and person. */
export function rosterOf(players: readonly GamePlayer[]): Map<string, GamePlayer> {
  const byKey = new Map<string, GamePlayer>();
  for (const player of players) {
    const key = keyOf(player.teamId, player.personId.toLowerCase());
    // Listed with the game day's entry first (one who left and rejoined): keep that one.
    if (!byKey.has(key)) byKey.set(key, player);
  }
  return byKey;
}

/**
 * The first player a command names who is not on that side's roster (their id in lower
 * case), or undefined. Such a command is refused (`not-on-team`, naming them).
 */
export function playerNotOnTeam(
  game: GameRecord,
  roster: ReadonlyMap<string, GamePlayer>,
  input: TrackerInput,
): string | undefined {
  if (!('side' in input)) return undefined;
  const teamId = teamOfSide(game, input.side);
  return playersNamed(input)
    .map((id) => id.toLowerCase())
    .find((id) => !roster.has(keyOf(teamId, id)));
}

/**
 * The box score lines a state gives, by person: whether they played, their time on
 * court in whole seconds, and the counts the Al-Hadi tracker keeps (T3 §8). The number
 * is the one on their roster entry. On the side kept as a team (`asTeam`, T-770) a
 * player who is no one on its roster is a stand-in, never a person: they get no line,
 * and their plays count in the team's totals only, which are read from the state.
 */
export function linesOf(
  game: GameRecord,
  roster: ReadonlyMap<string, GamePlayer>,
  state: basketball.GameState,
  asTeam: basketball.Side | undefined,
): ReadonlyMap<string, LiveGameLine> {
  const lines = new Map<string, LiveGameLine>();
  for (const [personId, line] of Object.entries(basketball.derive(state).players)) {
    const teamId = teamOfSide(game, line.side);
    if (line.side === asTeam && !roster.has(keyOf(teamId, personId.toLowerCase()))) continue;
    lines.set(personId.toLowerCase(), {
      gameId: game.id,
      teamId,
      personId: personId.toLowerCase(),
      jerseyNumber: roster.get(keyOf(teamId, personId.toLowerCase()))?.jerseyNumber ?? null,
      played: line.appeared,
      secondsPlayed: Math.floor(line.ms / 1000),
      stats: {
        points: line.points,
        fg1: line.fg1,
        fg2: line.fg2,
        fg3: line.fg3,
        fouls: line.fouls,
        turnovers: line.turnovers,
      },
    });
  }
  return lines;
}

/**
 * The box score lines of a game that has ended (T6 §7): the lines its state gives, and
 * a "did not play" line for everyone on either team's roster on the game's day who
 * never entered, so the game's page lists them (P7 §5.6). The game's day, not today:
 * an old game transferred later (step 2.58) lists the roster it was played with. A
 * did-not-play line has no time and no counts, and never counts as a game played.
 */
export function settledLines(
  game: GameRecord,
  players: readonly GamePlayer[],
  state: basketball.GameState,
  asTeam: basketball.Side | undefined,
): ReadonlyMap<string, LiveGameLine> {
  const roster = rosterOf(players);
  const lines = new Map(linesOf(game, roster, state, asTeam));
  for (const player of roster.values()) {
    const personId = player.personId.toLowerCase();
    if (!player.onGameDay || lines.has(personId)) continue;
    lines.set(personId, {
      gameId: game.id,
      teamId: player.teamId,
      personId,
      jerseyNumber: player.jerseyNumber,
      played: false,
      secondsPlayed: 0,
      stats: {},
    });
  }
  return lines;
}

/** Lines by person, as a saved game's lines are read back. */
export const linesByPerson = (lines: readonly LiveGameLine[]): ReadonlyMap<string, LiveGameLine> =>
  new Map(lines.map((line) => [line.personId.toLowerCase(), line]));

/** The same counts: the same stats with the same numbers, in whatever order they come. */
function sameStats(a: LiveGameLine['stats'], b: LiveGameLine['stats']): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && a[key] === b[key])
  );
}

/**
 * The same line, field by field. A line read back from the database has its fields
 * and its stats in another order than one the state gives, so comparing them as text
 * would find every line changed and write them all again.
 */
const sameLine = (a: LiveGameLine, b: LiveGameLine) =>
  a.gameId === b.gameId &&
  a.teamId === b.teamId &&
  a.personId === b.personId &&
  a.jerseyNumber === b.jerseyNumber &&
  a.played === b.played &&
  a.secondsPlayed === b.secondsPlayed &&
  sameStats(a.stats, b.stats);

/** The lines to write (new or changed) and the people whose lines are gone (undone). */
export function changedLines(
  before: ReadonlyMap<string, LiveGameLine>,
  after: ReadonlyMap<string, LiveGameLine>,
): { readonly lines: LiveGameLine[]; readonly removed: string[] } {
  const lines = [...after.values()].filter((line) => {
    const old = before.get(line.personId);
    return old === undefined || !sameLine(old, line);
  });
  const removed = [...before.keys()].filter((personId) => !after.has(personId));
  return { lines, removed };
}

/**
 * Plays that do not make a period played: the period picked and the clock mode switched
 * (S-40), and a basket's take-back (T-432), which records no play of the game.
 */
const notPlayed: ReadonlySet<string> = new Set(['period', 'clock-mode', 'unscore', 'move-score']);

/**
 * How many overtime periods a state's game was played in (P7 §5.6): the latest period past
 * regulation that holds a standing play other than a clock tap (a basket, a foul, a
 * turnover, a timeout, a substitution, a line-up), less the regulation periods of its
 * rules; 0 when nothing stands past regulation. Not the period the screen stands on when
 * End is tapped: a game reopened and put right in an earlier period keeps the overtime it
 * was won in, and an overtime picked by mistake with nothing in it counts for nothing.
 * Undone plays are not standing and count for nothing; nor do a take-back and the basket
 * it takes back, which reads as never made (T-432): an overtime whose only play is a basket
 * taken back counts for nothing, as the engine's score by period has no column for it. The
 * two do not always agree: an overtime holding a basket taken back and a foul counts 1.
 * Read when the tracker ends a game.
 */
export function overtimePeriodsOf(state: basketball.GameState): number {
  const regulation = state.rules.periods;
  const takenBack = new Set<string>();
  for (const play of state.plays) if (play.type === 'unscore') takenBack.add(play.playId);
  let latest: number = regulation;
  for (const play of state.plays) {
    if (notPlayed.has(play.type) || takenBack.has(play.id)) continue;
    if (play.period > latest) latest = play.period;
  }
  return latest - regulation;
}

/** The score each side has in a state. */
export function scoreOf(state: basketball.GameState): { home: number; away: number } {
  const teams = basketball.derive(state).teams;
  return { home: teams.home.score, away: teams.away.score };
}
