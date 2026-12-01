// What the admin's home lists (step 2.129, part 1): "To do", "This season" and, while the
// chosen season has no published schedule, the first-time list in the manner of the first
// demo's "Before the first tip-off". Worked out here from what the home read, so the rules
// are tested without a page: the page reads (each read applies its own role rule) and
// draws what these return.
import type { AdminArea } from '@srleagues/core';

/** The Games screen's "Needs a result" list, where the home's first "To do" button lands. */
export const needsResultAnchor = 'needs-result';

/** One kind of thing waiting on the admin's home, each a button to its task. */
export type TodoKind = 'needs-result' | 'no-time' | 'unpublished' | 'postponed' | 'walk-ups';

/** The area whose screen does each kind: a person sees a line only with that area. */
export const todoArea: Readonly<Record<TodoKind, AdminArea>> = {
  'needs-result': 'games',
  'no-time': 'schedule',
  unpublished: 'schedule',
  // Its button lands on Games (`#to-reschedule`), so it is Games' line (step 2.129 fix 1).
  postponed: 'games',
  // People added at a scorer's table with no age recorded (S-136), on People's own list of
  // them (step 2.129 part 2). Ages are private: the read is empty for anyone who may not
  // see them (people.read_sensitive), so the line shows only to who may act on it.
  'walk-ups': 'people',
};

/** How many of each kind there are; null where the read was refused or not made. */
export type TodoCounts = Readonly<Record<TodoKind, number | null>>;

export type TodoLine = { readonly kind: TodoKind; readonly count: number };

/** The most walk-up players the home names exactly; above it the line says "100+". */
export const walkUpsCounted = 100;

/** How many walk-ups the home asks for: one more than it names, so 100 is told from 101. */
export const walkUpsAsked = walkUpsCounted + 1;

/** The number a "To do" line shows: its count, or "100+" for more walk-ups than are named. */
export function todoCountText(line: TodoLine): string {
  return line.kind === 'walk-ups' && line.count > walkUpsCounted
    ? `${walkUpsCounted}+`
    : String(line.count);
}

/**
 * The "To do" lines in their order, for the areas this person can use: only kinds with
 * something waiting, and only those whose screen is this person's (each role sees only the
 * lines it can act on).
 */
export function todoLines(counts: TodoCounts, areas: readonly AdminArea[]): readonly TodoLine[] {
  const order: readonly TodoKind[] = [
    'needs-result',
    'no-time',
    'unpublished',
    'postponed',
    'walk-ups',
  ];
  return order.flatMap((kind) => {
    const count = counts[kind];
    return count !== null && count > 0 && areas.includes(todoArea[kind]) ? [{ kind, count }] : [];
  });
}

/** A game of the published schedule, as far as "This season" needs it. */
export type SeasonGame = { readonly status: string };

/** "This season": games played (a result or a forfeit) of every game not cancelled. */
export function seasonTally(
  games: readonly SeasonGame[],
  undated: number,
): { readonly played: number; readonly total: number } {
  const counted = games.filter((g) => g.status !== 'cancelled');
  const played = counted.filter((g) => g.status === 'final' || g.status === 'forfeit').length;
  return { played, total: counted.length + undated };
}

/** One line of the first-time list, in the order a league is set up. */
export type FirstStepKind =
  | 'publish-league'
  | 'settle-season'
  | 'add-teams'
  | 'build-schedule'
  | 'show-season'
  | 'publish-schedule';

export const firstStepArea: Readonly<Record<FirstStepKind, AdminArea>> = {
  'publish-league': 'settings',
  'settle-season': 'season',
  'add-teams': 'teams',
  'build-schedule': 'schedule',
  'show-season': 'season',
  'publish-schedule': 'schedule',
};

/** What the first-time list is worked out from. */
export type LeagueStart = {
  /** The league is published (not a draft). */
  readonly leaguePublished: boolean;
  /** The chosen season, if the league has one. */
  readonly season: {
    readonly isPublic: boolean;
    /** Teams in it, those in the bin left out. */
    readonly teams: number;
    /** Games in the schedule as it is being built (published or drafted, dated or not). */
    readonly games: number;
    /** A revision of its schedule has been published. */
    readonly published: boolean;
  } | null;
};

export type FirstStep = { readonly kind: FirstStepKind; readonly done: boolean };

/**
 * The first-time list (P4 line 26, step 2.129): null once the season's schedule is
 * published. Otherwise every line, ticked when done, for the areas this person can use.
 */
/**
 * Whether the chosen season's schedule counts as published, so the first-time list goes
 * (step 2.129 fix 1): once a revision is, or its published schedule holds games (games
 * brought in hold no revision of their own). Someone the draft is refused to (a registrar,
 * a club admin) is told by the public schedule instead: a season visitors cannot see, or
 * one with no published game, is not published, so a registrar of a new league still sees
 * the first-time list and its "Add teams" line.
 */
export function schedulePublished(
  draft: { readonly hasRevision: boolean; readonly publishedGames: number } | undefined,
  publicGames: number,
): boolean {
  return draft === undefined ? publicGames > 0 : draft.hasRevision || draft.publishedGames > 0;
}

export function firstSteps(
  start: LeagueStart,
  areas: readonly AdminArea[],
): readonly FirstStep[] | null {
  const season = start.season;
  if (season?.published === true) return null;
  const steps: readonly FirstStep[] = [
    { kind: 'publish-league', done: start.leaguePublished },
    { kind: 'settle-season', done: season !== null },
    { kind: 'add-teams', done: (season?.teams ?? 0) > 0 },
    { kind: 'build-schedule', done: (season?.games ?? 0) > 0 },
    { kind: 'show-season', done: season?.isPublic === true },
    { kind: 'publish-schedule', done: false },
  ];
  const shown = steps.filter((step) => areas.includes(firstStepArea[step.kind]));
  return shown.length === 0 ? null : shown;
}
