// The "edit box score" grid of a live-tracked game (step 2.65, T6 §8, T-122, T-405): its
// boxes' names, reading what was typed into the lines the grid wants, and the plays a save
// made, as plain sentences and as the short marks the one-time notice carries. Pure.
//
// A lowered basket is the engine's take-back of that player's newest standing basket of
// that value (step 2.247, T-436): core works out which; what the plays cannot explain is
// refused by the command, beside its box.
import type { GridPlay, TrackedBoxScore, TrackedGridRow, WantedLine } from '@srleagues/core';
import type { TypedFields } from './form-state.ts';

/** The counts the grid can change, in its column order; turnovers only when kept. */
export type TrackedGridCount = 'fg1' | 'fg2' | 'fg3' | 'fouls' | 'turnovers';

const baskets: readonly TrackedGridCount[] = ['fg1', 'fg2', 'fg3'];

/** The grid's columns for a game whose box score keeps these statistics. */
export function trackedGridColumns(statKeys: readonly string[]): readonly TrackedGridCount[] {
  return [
    'fg1',
    'fg2',
    'fg3',
    'fouls',
    ...(statKeys.includes('turnovers') ? ['turnovers' as const] : []),
  ];
}

/** The name of a player's box for one count. */
export function trackedGridField(personId: string, stat: TrackedGridCount): string {
  return `grid-${personId}-${stat}`;
}

export type TrackedGridRead =
  | { readonly ok: true; readonly lines: readonly WantedLine[] }
  | {
      readonly ok: false;
      readonly code: 'invalid-input';
      /** The boxes to mark, in screen order. */
      readonly wrong: readonly string[];
    };

const countShape = /^\d{1,3}$/;

/**
 * What was typed, as the lines the grid wants: only the counts that differ from the read,
 * only the players with one; a box the form did not hold is left as it is. A box that is not a whole number from 0 to 999 is refused by
 * name.
 */
export function readTrackedGrid(
  read: Pick<TrackedBoxScore, 'lines'>,
  columns: readonly TrackedGridCount[],
  fields: TypedFields,
): TrackedGridRead {
  const notCounts: string[] = [];
  const lines: WantedLine[] = [];
  for (const row of read.lines) {
    const changed: Partial<Record<TrackedGridCount, number>> = {};
    for (const stat of columns) {
      const field = trackedGridField(row.personId, stat);
      // A box the form did not hold (a column drawn before the season kept it) stays.
      const raw = fields[field];
      if (raw === undefined) continue;
      const text = raw.trim();
      if (!countShape.test(text)) {
        notCounts.push(field);
        continue;
      }
      const value = Number(text);
      if (value === row[stat]) continue;
      changed[stat] = value;
    }
    if (Object.keys(changed).length > 0) {
      lines.push({ teamId: row.teamId, personId: row.personId, ...changed });
    }
  }
  if (notCounts.length > 0) return { ok: false, code: 'invalid-input', wrong: notCounts };
  return { ok: true, lines };
}

/** The read's lines as the plays give them, in the shape the plays are worked out from. */
export function replayedOf(rows: readonly TrackedGridRow[]) {
  return rows.map((row) => ({
    teamId: row.teamId,
    personId: row.personId,
    stats: {
      fg1: row.fg1,
      fg2: row.fg2,
      fg3: row.fg3,
      fouls: row.fouls,
      turnovers: row.turnovers,
    },
  }));
}

/** A play the grid made, as the notice carries it: "foul:{person}", "score2:{person}". */
export function playMark(play: GridPlay & { readonly basketPeriod?: number }): string {
  const kind =
    play.type === 'score' || play.type === 'unscore' || play.type === 'move-score'
      ? `${play.type}${play.points}`
      : play.type;
  // A basket taken back or moved carries the period it was made in (step 2.247, L3).
  const period = play.basketPeriod === undefined ? '' : `:${play.basketPeriod}`;
  // A basket moved to a teammate also carries whose it was (step 2.250): "move-score2:{to}:{period}:{from}".
  const from = play.type === 'move-score' ? `${period === '' ? ':' : ''}:${play.fromId}` : '';
  return `${kind}:${play.playerId}${period}${from}`;
}

/** The message key of a play's sentence, by its mark's first part. */
const sentenceKeys = {
  foul: 'admin.boxScore.tracked.added.foul',
  turnover: 'admin.boxScore.tracked.added.turnover',
  score1: 'admin.boxScore.tracked.added.score1',
  score2: 'admin.boxScore.tracked.added.score2',
  score3: 'admin.boxScore.tracked.added.score3',
  unfoul: 'admin.boxScore.tracked.removed.foul',
  'move-score1': 'admin.boxScore.tracked.moved.score1',
  'move-score2': 'admin.boxScore.tracked.moved.score2',
  'move-score3': 'admin.boxScore.tracked.moved.score3',
  unscore1: 'admin.boxScore.tracked.removed.score1',
  unscore2: 'admin.boxScore.tracked.removed.score2',
  unscore3: 'admin.boxScore.tracked.removed.score3',
  unturnover: 'admin.boxScore.tracked.removed.turnover',
} as const;

export type PlaySentenceKey = (typeof sentenceKeys)[keyof typeof sentenceKeys];

/** A notice's marks as sentence keys and the player each is about; an unknown mark is left out. */
export function playSentences(marks: readonly string[]): readonly {
  readonly key: PlaySentenceKey;
  readonly personId: string;
  /** A basket taken back or moved: the period it was made in. */
  readonly period?: string;
  /** A basket moved to a teammate: the player it was taken from. */
  readonly fromPersonId?: string;
}[] {
  return marks.flatMap((mark) => {
    const [kind = '', personId = '', period = '', fromPersonId = ''] = mark.split(':');
    return Object.hasOwn(sentenceKeys, kind) && personId !== ''
      ? [
          {
            key: sentenceKeys[kind as keyof typeof sentenceKeys],
            personId,
            ...(/^[1-9][0-9]?$/.test(period) ? { period } : {}),
            ...(fromPersonId === '' ? {} : { fromPersonId }),
          },
        ]
      : [];
  });
}

export type GridScore = { readonly home: number; readonly away: number };

const pointsOf = (counts: { readonly fg1: number; readonly fg2: number; readonly fg3: number }) =>
  counts.fg1 + 2 * counts.fg2 + 3 * counts.fg3;

const winnerOf = (score: GridScore) => Math.sign(score.home - score.away);

/**
 * A save that changes who won the reopened game (step 2.327, S-354): the score as the game
 * stands now and the score the typed baskets give, when the winner (or a tie) differs; else
 * undefined. The game's own score is the start, so points the lines do not hold still count.
 */
export function winnerChangeOf(
  game: { readonly homeTeamId: string; readonly homeScore: number; readonly awayScore: number },
  read: Pick<TrackedBoxScore, 'lines'>,
  wanted: readonly WantedLine[],
): { readonly before: GridScore; readonly after: GridScore } | undefined {
  const before = { home: game.homeScore, away: game.awayScore };
  const after = { ...before };
  for (const line of wanted) {
    const row = read.lines.find((r) => r.personId === line.personId);
    if (row === undefined) continue;
    const typed = { fg1: line.fg1 ?? row.fg1, fg2: line.fg2 ?? row.fg2, fg3: line.fg3 ?? row.fg3 };
    const side = row.teamId === game.homeTeamId ? 'home' : 'away';
    after[side] += pointsOf(typed) - pointsOf(row);
  }
  return winnerOf(before) === winnerOf(after) ? undefined : { before, after };
}

/** What "Save it anyway" sends back: the very change it was asked about, and no other. */
export function winnerChangeToken(change: {
  readonly before: GridScore;
  readonly after: GridScore;
}): string {
  return [change.before.home, change.before.away, change.after.home, change.after.away].join('-');
}
