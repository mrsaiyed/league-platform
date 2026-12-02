// The sports a league may be made for (step 2.290, B-6, S-285): a data list, not code.
// Each row says what a game of it ends in, the starting points for a win, a draw and a
// loss, how its table is ranked, its period word, and whether a live tracker exists (only
// basketball's does). A sport without a tracker is "final score only". Every value a row
// gives a season is a starting value: the admin changes any of it in Season settings.
//
// This file and the basketball tracker are the only places that name a sport
// (`tests/sports-named-once.test.mjs` fails on any other). A sport's name is in the
// message files under `leagueSetup.sport.<key>`; "Another sport" takes a name the owner types.
import type { SeasonRules } from './season-rules.ts';

/** What a game of the sport ends in. */
export type SportEnding = 'win-draw-loss' | 'win-loss';

/** The word for a part of a game, as data (shown once a page needs it, step 2.291). */
export type SportPeriodWord = 'quarter' | 'half' | 'inning' | 'set' | 'period';

export type Sport = {
  /** Stored in `programs.sport_key`. */
  readonly key: string;
  readonly ending: SportEnding;
  /** The table's starting points for a win, a draw and a loss. */
  readonly points: { readonly win: number; readonly draw: number; readonly loss: number };
  /** How the table is ranked to start with. */
  readonly rankBy: 'points' | 'win-percentage';
  readonly periodWord: SportPeriodWord;
  /** Whether a live tracker exists; without one a game takes its final score only. */
  readonly tracker: boolean;
  /** "Another sport": the owner types its name (kept in `programs.sport_name`). */
  readonly typedName: boolean;
};

const finalScoreOnly = { tracker: false, typedName: false } as const;
const winLoss = {
  ending: 'win-loss',
  points: { win: 2, draw: 1, loss: 0 },
  rankBy: 'win-percentage',
} as const;

/** The sports, in the order "Sport" offers them; the first is the default. */
export const sports = [
  { key: 'basketball', ...winLoss, periodWord: 'quarter', tracker: true, typedName: false },
  {
    key: 'soccer',
    ending: 'win-draw-loss',
    points: { win: 3, draw: 1, loss: 0 },
    rankBy: 'points',
    periodWord: 'half',
    ...finalScoreOnly,
  },
  { key: 'volleyball', ...winLoss, periodWord: 'set', ...finalScoreOnly },
  { key: 'baseball', ...winLoss, periodWord: 'inning', ...finalScoreOnly },
  { key: 'softball', ...winLoss, periodWord: 'inning', ...finalScoreOnly },
  { key: 'football', ...winLoss, periodWord: 'quarter', ...finalScoreOnly },
  { key: 'flag_football', ...winLoss, periodWord: 'half', ...finalScoreOnly },
  {
    key: 'other',
    ending: 'win-draw-loss',
    points: { win: 2, draw: 1, loss: 0 },
    rankBy: 'win-percentage',
    periodWord: 'period',
    tracker: false,
    typedName: true,
  },
] as const satisfies readonly Sport[];

export type SportKey = (typeof sports)[number]['key'];

export const sportKeys: readonly SportKey[] = sports.map((sport) => sport.key);

/** The sport a league is made for when none is chosen. */
export const defaultSportKey: SportKey = sports[0].key;

/** The longest typed name of "Another sport" (the column's own limit, migration 0054). */
export const sportNameMax = 60;

/** Whether a stored or sent value is one of the sports' keys. */
export function isSportKey(value: unknown): value is SportKey {
  return typeof value === 'string' && (sportKeys as readonly string[]).includes(value);
}

/** The row of a sport's key; undefined for a key the list does not hold. */
export function sportOf(key: string): Sport | undefined {
  return sports.find((sport) => sport.key === key);
}

/**
 * Whether a league of this sport takes the final score only (step 2.291, P7 §5.2): no live
 * scoring, no box score, no statistics or leaders. A key the list does not hold (none
 * stored) reads as having a tracker, as `withSportRules` does: a league made before sports
 * were asked is a basketball league.
 */
export function isFinalScoreOnly(key: string | null | undefined): boolean {
  return key !== null && key !== undefined && sportOf(key)?.tracker === false;
}

/**
 * A season's starting rules for a sport: unchanged for a sport with a tracker (basketball
 * stays exactly as it was); otherwise final score only, draws on or off, and the table's
 * ranking and points from the sport's row. The admin changes any of it afterwards.
 */
export function withSportRules(rules: SeasonRules, sport: Sport | undefined): SeasonRules {
  if (sport === undefined || sport.tracker) return rules;
  const draws = sport.ending === 'win-draw-loss';
  return {
    ...rules,
    recording: 'final-score',
    statistics: 'points-only',
    allowTies: draws,
    standings: {
      ...rules.standings,
      rankBy: sport.rankBy,
      pointsPerWin: sport.points.win,
      pointsPerTie: sport.points.draw,
      pointsPerLoss: sport.points.loss,
      columns: [
        'played',
        'wins',
        'losses',
        ...(draws ? (['ties'] as const) : []),
        sport.rankBy === 'points' ? 'points' : 'win-percentage',
        'point-difference',
      ],
    },
  };
}
