// A game's page as a visitor gets it (P7 §5.3, §8; S-22; T-29, T-87): the scoreboard,
// both box scores and the play-by-play. Where a team's player numbers are hidden from
// this viewer, its box score is its totals and no player lines, and its players' names,
// jerseys and ids drop out of the play-by-play. Scores and results are never hidden.
// Names come only through the one name function (T-81).
import { fail, ok, type Result } from '../../../command/index.ts';
import type { Audience } from '../../leagues/index.ts';
import {
  rosterShown,
  showName,
  takenOff,
  statsShown,
  type NamePolicy,
  type TeamStatsSetting,
  type Viewer,
} from '../../people/index.ts';
import { isFinalScoreOnly } from '@srleagues/contracts';
import { recordingOf } from '../game-fields.ts';
import { inPlayOrder } from '../play-order.ts';
import type { MarkResult } from '../corrected-mark.ts';
import { rulesOfGame } from '../season-rules-of.ts';
import { statisticsShown } from '../statistics-kept.ts';
import { teamOwnCounts, unlinedCounts } from '../team-own-counts.ts';
import type { PlayerKeyOf } from './read-game-snapshot.ts';
import type {
  GamePageTeam,
  GamePersonRecord,
  GamePlayerLine,
  GamesReadStore,
} from '../read-ports.ts';

export type GameViewing = {
  /** The league the page is for. A viewer of another league sees only team totals. */
  readonly leagueId: string;
  readonly viewer: Viewer;
  readonly audience: Audience;
  readonly policy: NamePolicy;
};

type Side = 'home' | 'away';

export type PlayerRef = {
  readonly personId: string;
  /** Null when the person asked to be taken off or no name was recorded. */
  readonly name: string | null;
  readonly jersey: string | null;
  /**
   * True when no name was ever recorded: a player added at the scorer's table by number
   * only (S-34), shown as "#12", not as a name withheld.
   */
  readonly unnamed: boolean;
};

export type BoxScorePlayer = PlayerRef & {
  readonly played: boolean;
  readonly seconds: number | null;
  readonly stats: Readonly<Record<string, number>>;
};

export type BoxScore = {
  readonly side: Side;
  readonly teamId: string;
  readonly name: string;
  readonly color: string | null;
  /** False: this viewer sees the team's totals and no player lines. */
  readonly playerLinesShown: boolean;
  /**
   * False: the team keeps its roster to its staff and this viewer is not one of them
   * (S-259), so the page says the roster is not shared, not only that numbers are hidden.
   */
  readonly rosterShared: boolean;
  /**
   * The team's Total (step 2.196): its players' lines added up, with what was charged to
   * the team itself (`teamTurnovers`) in its turnovers, and its points the game's score
   * once there is one, which a typed score may make different from its players' points
   * (S-26; `playersPoints` says what those add to). Recorded games only (P7 §8).
   */
  readonly totals: Readonly<Record<string, number>>;
  /** What the players' points add to; null when no line of the team has points. */
  readonly playersPoints: number | null;
  /** Turnovers charged to the team rather than a player, read from the saved plays. */
  readonly teamTurnovers: number;
  readonly players: readonly BoxScorePlayer[];
};

export const playTypes = [
  'lineup',
  'score',
  'unscore',
  'move-score',
  'foul',
  'unfoul',
  'turnover',
  'unturnover',
  'team-turnover',
  'team-unturnover',
  'timeout',
  'untimeout',
  'sub',
  'period',
] as const;
export type PlayType = (typeof playTypes)[number];

export type PlayLine = {
  readonly number: number;
  /**
   * The play's own ID in the game's log, as a live message's recent plays give it (T-753),
   * so the page can redraw the plays a message brings over the ones it was drawn with
   * (step 2.104, T-755). Absent for a play saved without one.
   */
  readonly playId?: string;
  readonly type: PlayType;
  readonly side: Side | null;
  readonly period: number | null;
  readonly clockMs: number | null;
  readonly points: 1 | 2 | 3 | null;
  readonly timeoutSeconds: 30 | 60 | null;
  /** Null for a hidden team's players, and for plays with no player. */
  readonly player: PlayerRef | null;
  /** A substitution: who came in and who went out. Only for a team whose lines are shown. */
  readonly playersIn: readonly PlayerRef[];
  readonly playersOut: readonly PlayerRef[];
  readonly score: { readonly home: number; readonly away: number };
  /**
   * A play an admin's correction wrote (step 2.250, T-737): a basket the grid added, and
   * every basket moved to a teammate. Absent for the scoring screen's own plays.
   */
  readonly correction?: true;
  /** A basket moved to a teammate: the period it was made in, where it still counts. */
  readonly basketPeriod?: number;
  /** A basket moved to a teammate: whose it was; null for a hidden team (`player` is whose it is now). */
  readonly playerFrom?: PlayerRef | null;
};

export type GamePage = {
  readonly game: {
    readonly id: string;
    readonly seasonId: string;
    readonly status: string;
    /** final-score, box-score or live, as the season's rules spell it. */
    readonly recording: ReturnType<typeof recordingOf>;
    /**
     * Present, and true, when its sport has no tracker (step 2.291, P7 §5.2): its final
     * score only, no box score and no plays.
     */
    readonly finalScoreOnly?: true;
    readonly startsAt: string | null;
    /** Present, and true, when the day was worked out because the old site recorded none (S-216). */
    readonly dayNotRecorded?: true;
    /** The old site's score of a game it ruled a forfeit, kept and not counted (S-218). */
    readonly forfeitOldScore?: { readonly home: number; readonly away: number };
    /** Present, and true, while a played game the old site ruled a forfeit counts as played (S-300). */
    readonly ruledForfeitCounted?: true;
    readonly finalizedAt: string | null;
    /** The date a final game was last corrected, never the reason (S-7). */
    readonly correctedOn: string | null;
    /**
     * While a reopen is open, the result as it stood before it (S-47, step 2.159): what the
     * public is shown, marked "Being corrected". Null when no reopen is open.
     */
    readonly beingCorrected: MarkResult | null;
    /**
     * How many overtime periods a final game had (P7 §5.6), as its result keeps them: 0 in
     * regulation; null when not known (a score typed in, a box score, a game final before
     * the count was kept) and for every game that is not final.
     */
    readonly overtimePeriods: number | null;
    /**
     * "Statistics kept" (P7 §1), in order: what the box score's columns may be. The
     * season's, as it is today, by the same function and from the same reads as the
     * statistics page (statisticsKept), so the two pages agree after a season's
     * statistics change, for games decided before it too (step 2.196). Minutes first
     * where the season keeps them (statisticsShown, step 2.197).
     */
    readonly statKeys: readonly string[];
    /**
     * The personal foul limit this game is played under (T-128, step 2.197): the one its
     * engine judged it by, else its season's. Null when off.
     */
    readonly playerFoulLimit: number | null;
  };
  readonly scoreboard: {
    readonly home: {
      readonly teamId: string;
      /** The team's address word, for the way to its page (step 2.164). */
      readonly slug: string;
      /** Set when the team is in the bin: it has no page, so its name is plain text. */
      readonly removed?: true;
      readonly name: string;
      readonly score: number | null;
    };
    readonly away: {
      readonly teamId: string;
      readonly slug: string;
      readonly removed?: true;
      readonly name: string;
      readonly score: number | null;
    };
    readonly period: number | null;
    readonly periods: 2 | 4 | null;
    /** As the live messages carry it (T-121); null when there is no live state. */
    readonly clock:
      | { readonly state: 'running'; readonly remainingMs: number; readonly asOf: number }
      | { readonly state: 'stopped'; readonly remainingMs: number }
      | null;
  };
  readonly boxScores: readonly [BoxScore, BoxScore];
  readonly plays: readonly PlayLine[];
  /**
   * Present, and true, when `plays` are the old site's (step 2.284): a transferred game has
   * no events here, so its play-by-play is the one the transfer kept from the old site's log.
   */
  readonly playsFromOldSite?: true;
};

export type ReadGamePageError = { readonly code: 'game-not-found' };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
const sideOf = (v: unknown): Side | null => (v === 'home' || v === 'away' ? v : null);
const idsOf = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

const pointsOf = (play: Record<string, unknown>): 1 | 2 | 3 | null =>
  play['points'] === 1 || play['points'] === 2 || play['points'] === 3 ? play['points'] : null;

/** The score the saved plays add to: a live game's scoreboard. */
function scoreOfPlays(plays: readonly unknown[]): Record<Side, number> {
  const score = { home: 0, away: 0 };
  for (const play of plays) {
    if (!isRecord(play) || (play['type'] !== 'score' && play['type'] !== 'unscore')) continue;
    const side = sideOf(play['side']);
    const points = pointsOf(play);
    // A basket taken back (T-432) counts no more.
    if (side !== null && points !== null)
      score[side] += play['type'] === 'score' ? points : -points;
  }
  return score;
}

const PLAYER_KEYS = ['playerId', 'inId', 'outId'] as const;

/** The old site's plays, each player without a line in the game made no one (S-296). */
function onlyWithALine(
  kept: readonly unknown[],
  lines: readonly GamePlayerLine[],
): readonly unknown[] {
  const hasLine = new Set(lines.map((l) => l.personId));
  const who = (id: unknown): unknown => (typeof id === 'string' && !hasLine.has(id) ? null : id);
  return kept.map((play) => {
    if (!isRecord(play)) return play;
    const out: Record<string, unknown> = { ...play };
    for (const key of PLAYER_KEYS) if (key in out) out[key] = who(out[key]);
    if (Array.isArray(out['playerIds'])) out['playerIds'] = out['playerIds'].map(who);
    return out;
  });
}

function countsOf(document: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isRecord(document)) return out;
  for (const [key, value] of Object.entries(document)) {
    const n = count(value);
    if (n !== null) out[key] = n;
  }
  return out;
}

export async function readGamePage(
  store: GamesReadStore,
  input: { readonly gameId: string },
  viewing: GameViewing,
  /**
   * Each player's key in this game, the snapshot's (T-462): the box score's last order
   * where two players share a number, or have none, and the same name shown. Never the
   * person's id, whose order tells when they were added. Without it such players keep the
   * store's order.
   */
  keyOf?: PlayerKeyOf,
): Promise<Result<GamePage, ReadGamePageError>> {
  const game = await store.findGame(input.gameId);
  if (game === undefined || game.binned) return fail({ code: 'game-not-found' });
  const [teamRows, state, lines, correctedOn, season, stood] = await Promise.all([
    store.teams([game.homeTeamId, game.awayTeamId]),
    store.state(game.id),
    store.lines(game.id),
    store.correctedOn(game.id),
    store.seasonStatistics(game.seasonId),
    store.resultBeingCorrected(game.id),
  ]);
  const team = (id: string): GamePageTeam | undefined => teamRows.find((t) => t.id === id);
  const home = team(game.homeTeamId);
  const away = team(game.awayTeamId);
  if (home === undefined || away === undefined) return fail({ code: 'game-not-found' });
  const teamOf: Record<Side, GamePageTeam> = { home, away };
  const settingOf = (t: GamePageTeam): TeamStatsSetting => ({
    leagueId: viewing.leagueId,
    teamId: t.id,
    statsVisibility: t.statsVisibility as TeamStatsSetting['statsVisibility'],
    rosterVisibility: t.rosterVisibility,
  });
  // The side kept as a team (T-771) is shown as a team whose numbers are not public, to
  // everyone: its players are stand-ins, no one's, and never named or listed.
  const asTeam = game.sideAsTeam;
  const shown: Record<Side, boolean> = {
    home: asTeam !== 'home' && statsShown(settingOf(home), viewing.viewer) === 'player_lines',
    away: asTeam !== 'away' && statsShown(settingOf(away), viewing.viewer) === 'player_lines',
  };

  // Everyone whose name may be needed: the lines and the plays of teams that are shown.
  const plays =
    isRecord(state) && Array.isArray(state['plays']) ? (state['plays'] as unknown[]) : [];
  // A game with no plays of its own shows the old site's, when a transfer kept them (step
  // 2.284): for the play-by-play only, never for the scores or the box score (T-806). Only
  // while it is still a box score (S-296): a correction that made it a forfeit or a final
  // score only took its lines away, and its old plays go with them. Once the game has been
  // corrected, a play names a person only while that person still has a line in it: one a
  // correction took out of the box score is shown without a name. (Before any correction
  // the plays stand as the transfer brought them: the old site kept no line for a player
  // who only fouled.)
  const keepsOldPlays =
    plays.length === 0 &&
    store.oldSitePlays !== undefined &&
    game.captureMode === 'box' &&
    game.status !== 'forfeit';
  const kept = keepsOldPlays ? await store.oldSitePlays?.(game.id) : undefined;
  const oldSite =
    kept === undefined ? undefined : correctedOn == null ? kept : onlyWithALine(kept, lines);
  const listed = oldSite ?? plays;
  const needed = new Set<string>();
  for (const line of lines) {
    if (shown[line.teamId === home.id ? 'home' : 'away']) needed.add(line.personId);
  }
  for (const play of listed) {
    if (!isRecord(play)) continue;
    const side = sideOf(play['side']);
    if (side === null || !shown[side]) continue;
    const ids = [play['playerId'], play['fromId'], play['inId'], play['outId']];
    for (const id of [...ids, ...idsOf(play['playerIds'])]) {
      if (typeof id === 'string') needed.add(id);
    }
  }
  const people = await store.people([...needed]);
  const personOf = new Map<string, GamePersonRecord>(people.map((p) => [p.id, p]));
  const jerseyOf = new Map<string, string | null>(
    lines.map((l: GamePlayerLine) => [l.personId, l.jerseyNumber]),
  );
  const refOf = (side: Side, personId: string): PlayerRef => {
    const person = personOf.get(personId);
    const name =
      person === undefined
        ? null
        : showName(
            {
              firstName: person.firstName,
              lastName: person.lastName,
              isMinor: person.isMinor,
              nameRequest: person.visibility as 'none' | 'initials' | 'removed',
              ...(person.walkUp === true ? { walkUp: true as const } : {}),
            },
            {
              audience: viewing.audience,
              policy: viewing.policy,
              viewer: viewing.viewer,
              statsOf: settingOf(teamOf[side]),
            },
          );
    return {
      personId,
      name: name !== null && name.shown ? name.text : null,
      // S-398: no number for someone taken off public pages.
      jersey:
        person !== undefined && takenOff(person.visibility)
          ? null
          : (jerseyOf.get(personId) ?? null),
      unnamed: name !== null && !name.shown && name.why === 'no_name',
    };
  };

  // The scoreboard's scores: a live game's from its plays, otherwise the game's own.
  const live = game.status === 'live' && plays.length > 0;
  const running = scoreOfPlays(plays);
  const scoreOf = (side: Side): number | null =>
    live ? running[side] : side === 'home' ? game.homeScore : game.awayScore;
  const teamOwn = teamOwnCounts(state);

  // Box scores. The Total counts everything the team did (step 2.196): its players' lines,
  // the turnovers charged to the team itself, and, for points, the game's score.
  const boxOf = (side: Side): BoxScore => {
    const t = teamOf[side];
    const own = lines.filter((l) => l.teamId === t.id);
    const totals: Record<string, number> = {};
    for (const line of own) {
      if (!line.played) continue;
      for (const [key, value] of Object.entries(countsOf(line.stats))) {
        totals[key] = (totals[key] ?? 0) + value;
      }
    }
    // What the stand-ins of a side kept as a team did, from the plays (T-771).
    if (side === asTeam) {
      const lined = new Set(own.map((l) => l.personId.toLowerCase()));
      for (const [key, value] of Object.entries(unlinedCounts(state, side, lined).counts)) {
        totals[key] = (totals[key] ?? 0) + value;
      }
    }
    const teamTurnovers = teamOwn[side].turnovers;
    if (teamTurnovers > 0) totals['turnovers'] = (totals['turnovers'] ?? 0) + teamTurnovers;
    // What the players' points add to, said only where their lines are shown: a viewer
    // who sees the team's Total alone has nothing to add up, and is handed nothing more.
    const linesPoints = totals['points'] ?? null;
    const playersPoints = shown[side] ? linesPoints : null;
    const score = scoreOf(side);
    if (linesPoints !== null && score !== null) totals['points'] = score;
    // By number; then by the name shown (none last); then by the player's key in this game.
    const keyOfLine = (personId: string) =>
      keyOf === undefined ? '' : keyOf(game.id.toLowerCase(), personId.toLowerCase());
    const players: BoxScorePlayer[] = shown[side]
      ? own
          .map((line) => ({
            line,
            ref: refOf(side, line.personId),
            key: keyOfLine(line.personId),
          }))
          .sort(
            (a, b) =>
              Number(a.line.jerseyNumber ?? '999') - Number(b.line.jerseyNumber ?? '999') ||
              (a.ref.name === null ? 1 : 0) - (b.ref.name === null ? 1 : 0) ||
              (a.ref.name ?? '').localeCompare(b.ref.name ?? '') ||
              a.key.localeCompare(b.key),
          )
          .map(({ line, ref }) => ({
            ...ref,
            played: line.played,
            seconds: line.secondsPlayed,
            stats: countsOf(line.stats),
          }))
      : [];
    return {
      side,
      teamId: t.id,
      name: t.name,
      color: t.color,
      playerLinesShown: shown[side],
      rosterShared: rosterShown(settingOf(t), viewing.viewer),
      totals,
      playersPoints,
      teamTurnovers,
      players,
    };
  };

  // Play-by-play from the engine's saved plays, with a running score, in the order the
  // plays count: a play a correction put in an earlier period stands there (T-1067).
  const ordered = inPlayOrder(listed);
  const runningScore = { home: 0, away: 0 };
  const periodOfPlay = new Map<string, number>();
  for (const raw of listed) {
    const at = isRecord(raw) ? count(raw['period']) : null;
    if (isRecord(raw) && typeof raw['id'] === 'string' && at !== null)
      periodOfPlay.set(raw['id'], at);
  }
  const playLines: PlayLine[] = [];
  let period: number | null = null;
  for (const raw of ordered) {
    if (!isRecord(raw)) continue;
    const type = playTypes.find((t) => t === raw['type']);
    if (type === undefined) continue;
    const side = sideOf(raw['side']);
    const points = pointsOf(raw);
    // A basket taken back (T-432) is said where the correction was made, and the score from
    // there on is the corrected one, as the engine's runningScores gives it.
    if (type === 'score' && side !== null && points !== null) runningScore[side] += points;
    if (type === 'unscore' && side !== null && points !== null) runningScore[side] -= points;
    if (type === 'period' && count(raw['period']) !== null) period = raw['period'] as number;
    const open = side === null || shown[side];
    // A hidden team's substitutions and line-ups say only who played: left out.
    if (side !== null && !open && (type === 'sub' || type === 'lineup')) continue;
    const playerId = typeof raw['playerId'] === 'string' ? raw['playerId'] : null;
    const fromId = typeof raw['fromId'] === 'string' ? raw['fromId'] : null;
    const movedFrom =
      type === 'move-score' && typeof raw['playId'] === 'string'
        ? periodOfPlay.get(raw['playId'])
        : undefined;
    // A basket moved, or a basket the grid added, says it is a correction (T-737).
    const correction =
      type === 'move-score' || (type === 'score' && raw['source'] === 'correction');
    playLines.push({
      number: playLines.length + 1,
      ...(typeof raw['id'] === 'string' ? { playId: raw['id'] } : {}),
      type,
      side,
      period: count(raw['period']) ?? period,
      clockMs: count(raw['clockMs']),
      points: type === 'score' || type === 'unscore' || type === 'move-score' ? points : null,
      timeoutSeconds: raw['seconds'] === 30 || raw['seconds'] === 60 ? raw['seconds'] : null,
      player: side !== null && open && playerId !== null ? refOf(side, playerId) : null,
      playersIn:
        side !== null && open
          ? [
              ...(typeof raw['inId'] === 'string' ? [raw['inId']] : []),
              ...(type === 'lineup' ? idsOf(raw['playerIds']) : []),
            ].map((id) => refOf(side, id))
          : [],
      playersOut:
        side !== null && open && typeof raw['outId'] === 'string'
          ? [refOf(side, raw['outId'])]
          : [],
      score: { home: runningScore.home, away: runningScore.away },
      ...(correction ? { correction: true as const } : {}),
      ...(movedFrom === undefined ? {} : { basketPeriod: movedFrom }),
      ...(type === 'move-score'
        ? { playerFrom: side !== null && open && fromId !== null ? refOf(side, fromId) : null }
        : {}),
    });
  }

  // The scoreboard.
  const clockDoc = isRecord(state) && isRecord(state['clock']) ? state['clock'] : null;
  const remaining = clockDoc === null ? null : count(clockDoc['remainingMs']);
  const anchor = clockDoc === null ? null : count(clockDoc['anchorAt']);
  const periodsRaw = isRecord(state) && isRecord(state['rules']) ? state['rules']['periods'] : null;
  // The engine leaves the limit out of its rules when it is off (T-265).
  const engineLimit = isRecord(state) && isRecord(state['rules']) ? state['rules'] : null;
  const limitRaw =
    engineLimit === null
      ? rulesOfGame(null, season?.rules).fouls.playerFoulLimit
      : engineLimit['playerFoulLimit'];
  const playerFoulLimit =
    typeof limitRaw === 'number' && Number.isInteger(limitRaw) && limitRaw > 0 ? limitRaw : null;
  return ok({
    game: {
      id: game.id,
      seasonId: game.seasonId,
      status: game.status,
      recording: recordingOf(game.captureMode),
      ...(isFinalScoreOnly(season?.sportKey) ? { finalScoreOnly: true as const } : {}),
      startsAt: game.startsAt,
      ...(game.dayNotRecorded === true ? { dayNotRecorded: true as const } : {}),
      ...(game.forfeitOldScore === undefined ? {} : { forfeitOldScore: game.forfeitOldScore }),
      ...(game.ruledForfeitCounted === true ? { ruledForfeitCounted: true as const } : {}),
      finalizedAt: game.finalizedAt,
      correctedOn: correctedOn ?? null,
      beingCorrected: stood ?? null,
      overtimePeriods: game.status === 'final' ? game.overtimePeriods : null,
      statKeys: statisticsShown(season?.statKeys ?? [], season?.rules),
      playerFoulLimit,
    },
    scoreboard: {
      home: {
        teamId: home.id,
        slug: home.slug,
        ...(home.binned ? { removed: true as const } : {}),
        name: home.name,
        score: scoreOf('home'),
      },
      away: {
        teamId: away.id,
        slug: away.slug,
        ...(away.binned ? { removed: true as const } : {}),
        name: away.name,
        score: scoreOf('away'),
      },
      period: plays.length > 0 ? (period ?? 1) : null,
      periods: periodsRaw === 2 || periodsRaw === 4 ? periodsRaw : null,
      clock:
        remaining === null
          ? null
          : clockDoc !== null && clockDoc['running'] === true && anchor !== null
            ? { state: 'running', remainingMs: remaining, asOf: anchor }
            : { state: 'stopped', remainingMs: remaining },
    },
    boxScores: [boxOf('home'), boxOf('away')],
    plays: playLines,
    ...(oldSite === undefined ? {} : { playsFromOldSite: true as const }),
  });
}
