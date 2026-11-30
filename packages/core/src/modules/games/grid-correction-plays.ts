// The plays that turn a tracked game's lines into the lines an admin's box score grid
// wants (step 2.65, T6 §8, T-122). A grid on a tracked game never writes lines: its
// edits become the tracker's own commands, so the event log always explains the final
// numbers. One more foul is a foul, one fewer is the tracker's own take-back (unfoul);
// turnovers the same; one more basket of 1, 2 or 3 is that basket. One fewer basket is
// the engine's take-back of one earlier basket (`unscore`, T-432), naming it by its play
// ID (step 2.247, T-436): the player's newest standing basket of that value first. Points
// moved from one player to a teammate (one fewer basket of a value, one more of the same
// value on the same team) are the engine's move of that basket (`move-score`, step 2.250,
// T-738), which keeps its period and clock time; a move to the other team is still a
// take-back and a new basket. Minutes are the clock's, never typed. Pure: the command
// judges and applies the plays.
import { basketball } from '@srleagues/sports';

/** The counts the grid can change on a tracked game: the tracker's own. */
export const gridCounts = ['fg1', 'fg2', 'fg3', 'fouls', 'turnovers'] as const;
export type GridCount = (typeof gridCounts)[number];

/** One player's line as the game's plays give it (linesOf): counts by stat key. */
export type ReplayedLine = {
  readonly teamId: string;
  readonly personId: string;
  readonly stats: Readonly<Record<string, number>>;
};

/** One player's line as the grid wants it: a count left out stays as it is. */
export type WantedLine = { readonly teamId: string; readonly personId: string } & {
  readonly [K in GridCount]?: number | undefined;
};

/** A play the grid makes, in the engine's command shape. */
export type GridPlay =
  | {
      readonly type: 'score';
      readonly side: basketball.Side;
      readonly playerId: string;
      readonly points: 1 | 2 | 3;
    }
  | {
      /** One earlier basket taken back, named by its own play ID (T-432). */
      readonly type: 'unscore';
      readonly side: basketball.Side;
      readonly playerId: string;
      readonly points: 1 | 2 | 3;
      readonly playId: string;
    }
  | {
      /** One earlier basket given to a teammate, where it was made (T-736). */
      readonly type: 'move-score';
      readonly side: basketball.Side;
      readonly playerId: string;
      readonly fromId: string;
      readonly points: 1 | 2 | 3;
      readonly playId: string;
    }
  | {
      readonly type: 'foul' | 'unfoul' | 'turnover' | 'unturnover';
      readonly side: basketball.Side;
      readonly playerId: string;
    };

/** Why the wanted lines cannot be made of plays. */
export type GridProblem =
  | { readonly problem: 'team-not-in-game'; readonly teamId: string }
  | { readonly problem: 'player-listed-twice'; readonly personId: string }
  /** Fewer baskets wanted than the player has standing in the plays: cannot be explained. */
  | {
      readonly problem: 'basket-not-in-plays';
      readonly personId: string;
      readonly stat: 'fg1' | 'fg2' | 'fg3';
    };

export type GridCorrection =
  | { readonly ok: true; readonly plays: readonly GridPlay[] }
  | { readonly ok: false; readonly problems: readonly GridProblem[] };

const points = { fg1: 1, fg2: 2, fg3: 3 } as const;
const takeBack = { fouls: 'unfoul', turnovers: 'unturnover' } as const;
const add = { fouls: 'foul', turnovers: 'turnover' } as const;

const keyOf = (teamId: string, personId: string) =>
  `${teamId.toLowerCase()}|${personId.toLowerCase()}`;

/**
 * The player's standing baskets of `points` (made, not taken back), newest first: the
 * ones a lower count takes back (T-436). The newest is the likeliest mistake (a correction
 * is most often of the latest), it lies in the latest period, where the grid's new
 * baskets are stamped, so the score by period moves least, and it is the one the
 * scorer's own Undo would have taken.
 */
function standingBaskets(
  plays: readonly basketball.LoggedPlay[],
  side: basketball.Side,
  playerId: string,
  value: 1 | 2 | 3,
): string[] {
  const takenBack = new Set<string>();
  for (const play of plays) if (play.type === 'unscore') takenBack.add(play.playId);
  // Whose a basket is now: a basket moved before counts for the player it was moved to.
  const owner = basketball.basketOwners(plays);
  const ids: string[] = [];
  for (const play of plays) {
    if (play.type !== 'score' || takenBack.has(play.id)) continue;
    if (play.side !== side || play.points !== value) continue;
    if ((owner.get(play.id) ?? play.playerId).toLowerCase() === playerId) ids.push(play.id);
  }
  return ids.reverse();
}

/**
 * The plays, in order: every take-back first (so a foul moved from one player to another
 * never counts as one too many on the way), then every basket moved to a teammate, then
 * every foul and turnover added, then every basket. A lowered count of a value is paired
 * with a raised count of the same value on the same team, both in the grid's order, and
 * each pair is a move; what is left over is a take-back or a new basket. Players in the
 * grid's order. Nothing changed gives no plays.
 */
export function gridCorrectionPlays(
  teams: { readonly homeTeamId: string; readonly awayTeamId: string },
  replayed: readonly ReplayedLine[],
  wanted: readonly WantedLine[],
  /** The game's plays, so a basket taken back is named by its play ID. */
  plays: readonly basketball.LoggedPlay[],
): GridCorrection {
  const now = new Map(replayed.map((line) => [keyOf(line.teamId, line.personId), line.stats]));
  const problems: GridProblem[] = [];
  const takeBacks: GridPlay[] = [];
  const added: GridPlay[] = [];
  // Per team and value: the baskets lowered (with their owner) and the players raised.
  const lowered = new Map<string, { playerId: string; playId: string }[]>();
  const raised = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const line of wanted) {
    const teamId = line.teamId.toLowerCase();
    const side: basketball.Side | undefined =
      teamId === teams.homeTeamId.toLowerCase()
        ? 'home'
        : teamId === teams.awayTeamId.toLowerCase()
          ? 'away'
          : undefined;
    if (side === undefined) {
      problems.push({ problem: 'team-not-in-game', teamId: line.teamId });
      continue;
    }
    const playerId = line.personId.toLowerCase();
    if (seen.has(playerId)) {
      problems.push({ problem: 'player-listed-twice', personId: line.personId });
      continue;
    }
    seen.add(playerId);
    const stats = now.get(keyOf(teamId, playerId)) ?? {};
    for (const stat of gridCounts) {
      const want = line[stat];
      if (want === undefined) continue;
      const change = want - (stats[stat] ?? 0);
      if (change === 0) continue;
      if (stat === 'fouls' || stat === 'turnovers') {
        const type = change > 0 ? add[stat] : takeBack[stat];
        const list = change > 0 ? added : takeBacks;
        for (let i = 0; i < Math.abs(change); i += 1) list.push({ type, side, playerId });
      } else if (change < 0) {
        const value = points[stat];
        const ids = standingBaskets(plays, side, playerId, value).slice(0, -change);
        if (ids.length < -change) {
          problems.push({ problem: 'basket-not-in-plays', personId: line.personId, stat });
          continue;
        }
        const list = lowered.get(`${side}|${value}`) ?? [];
        for (const playId of ids) list.push({ playerId, playId });
        lowered.set(`${side}|${value}`, list);
      } else {
        const list = raised.get(`${side}|${points[stat]}`) ?? [];
        for (let i = 0; i < change; i += 1) list.push(playerId);
        raised.set(`${side}|${points[stat]}`, list);
      }
    }
  }
  if (problems.length > 0) return { ok: false, problems };
  const moves: GridPlay[] = [];
  const baskets: GridPlay[] = [];
  for (const side of basketball.SIDES) {
    for (const value of [1, 2, 3] as const) {
      const down = lowered.get(`${side}|${value}`) ?? [];
      const up = raised.get(`${side}|${value}`) ?? [];
      down.forEach(({ playerId: fromId, playId }, i) => {
        const to = up[i];
        if (to === undefined) {
          takeBacks.push({ type: 'unscore', side, playerId: fromId, points: value, playId });
        } else {
          moves.push({ type: 'move-score', side, playerId: to, fromId, points: value, playId });
        }
      });
      for (const playerId of up.slice(down.length)) {
        baskets.push({ type: 'score', side, playerId, points: value });
      }
    }
  }
  return { ok: true, plays: [...takeBacks, ...moves, ...added, ...baskets] };
}
