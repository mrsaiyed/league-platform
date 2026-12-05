// A season's awards as its public page shows them (step 2.282): by week, newest first, each
// award's winners named by the one name function (T-81) under the league's audience and name
// rules. A kept note is the old site's typed name that matched nobody: it may be a child's,
// so it is shown only where nobody can be a child and the league shows full names; anywhere
// else the page says the name was not matched, and the note is for admins alone (T-921).
// A person is named only as a box score or a roster names them (fix 1): by every roster
// place they hold in the award's season, each team's roster setting (S-259) and its
// statistics level (S-22); one place withheld, or none at all, and the name is not shown.
import type { Audience } from '../leagues/index.ts';
import {
  showName,
  type NamePolicy,
  type PersonForDisplay,
  type TeamStatsSetting,
} from '../people/index.ts';
import { publicViewer } from '../people/index.ts';
import type { AwardCadence } from './ports.ts';

/** One award given, as the database reads it for a season's page (no person id leaves it). */
export type SeasonAwardRow = {
  /** The award given: the admin's screen matches a winner's public name to it (2.305). */
  readonly awardId: string;
  readonly awardTypeId: string;
  readonly typeName: string;
  readonly typeSort: number;
  /** A week's award or the season's own (step 2.305): the page lists them apart. */
  readonly cadence: AwardCadence;
  readonly roundId: string | null;
  readonly roundNumber: number | null;
  readonly roundLabel: string | null;
  readonly sortOrder: number;
  /** The person given it, read for display only; null when none. */
  readonly person: PersonForDisplay | null;
  /**
   * The person's roster places in the award's season (their teams' roster and statistics
   * settings, the bin and those who left included); empty when none or no person.
   */
  // A place on a team now in the bin still vetoes a name, but cannot be the only one
  // (fix 2): no public roster or box score of that team is left to show the name.
  readonly places: readonly (TeamStatsSetting & { readonly teamInBin?: true })[];
  readonly teamName: string | null;
  /** The team given it, for the champion card's roster (2.305); null for none. */
  readonly teamId: string | null;
  readonly note: string | null;
};

export type PublicAwardWinner =
  | { readonly kind: 'person'; readonly text: string }
  | { readonly kind: 'team'; readonly text: string }
  | { readonly kind: 'note'; readonly text: string }
  /** The old name matched nobody, and is not shown here (it may be a child's). */
  | { readonly kind: 'not-matched' }
  /** A person whose name the league's rules or their own request keep off this page. */
  | { readonly kind: 'not-shown' };

export type PublicAward = {
  readonly typeName: string;
  readonly winners: readonly PublicAwardWinner[];
};

export type PublicAwardWeek = {
  /** The round's number, or null for awards on no round (the season's own). */
  readonly roundNumber: number | null;
  readonly roundLabel: string | null;
  readonly awards: readonly PublicAward[];
};

/** Whether a kept note may be shown on a public page: an adults' league showing full names. */
export function keptNoteShown(audience: Audience, policy: NamePolicy): boolean {
  return audience === 'adult' && policy.names === 'full_name';
}

/** One award's winner as a visitor sees it: the one name function under the league's rules. */
export function winnerOf(
  row: SeasonAwardRow,
  leagueId: string,
  audience: Audience,
  policy: NamePolicy,
): PublicAwardWinner {
  if (row.person !== null) {
    const person = row.person;
    // On no team of the season: nothing says the public may see them, so they are not shown.
    if (!row.places.some((place) => place.teamInBin !== true)) return { kind: 'not-shown' };
    const named = row.places.map((place) =>
      showName(person, { audience, policy, viewer: publicViewer(leagueId), statsOf: place }),
    );
    const first = named[0];
    return first !== undefined && first.shown && named.every((n) => n.shown)
      ? { kind: 'person', text: first.text }
      : { kind: 'not-shown' };
  }
  if (row.teamName !== null) return { kind: 'team', text: row.teamName };
  if (row.note !== null && keptNoteShown(audience, policy)) return { kind: 'note', text: row.note };
  return { kind: 'not-matched' };
}

/** A season award's winner: a team carries its id, for its roster on the champion card. */
export type PublicSeasonWinner =
  | Exclude<PublicAwardWinner, { readonly kind: 'team' }>
  | { readonly kind: 'team'; readonly text: string; readonly teamId: string };

/** One of the season's own awards (step 2.305), as "Season awards" lists it. */
export type PublicSeasonAward = {
  readonly typeName: string;
  readonly winners: readonly PublicSeasonWinner[];
};

type Where = {
  readonly leagueId: string;
  readonly audience: Audience;
  readonly policy: NamePolicy;
};

/**
 * The season's own awards (step 2.305), by the award's order, each with its winners named
 * by the same rules as a week's. A team winner keeps its id: the page draws its roster.
 */
export function publicSeasonHonours(
  rows: readonly SeasonAwardRow[],
  where: Where,
): readonly PublicSeasonAward[] {
  const byType = new Map<string, { typeName: string; typeSort: number; rows: SeasonAwardRow[] }>();
  for (const row of rows) {
    if (row.cadence !== 'season') continue;
    const type = byType.get(row.awardTypeId);
    if (type === undefined) {
      byType.set(row.awardTypeId, { typeName: row.typeName, typeSort: row.typeSort, rows: [row] });
    } else type.rows.push(row);
  }
  return [...byType.values()]
    .sort((a, b) => a.typeSort - b.typeSort || a.typeName.localeCompare(b.typeName))
    .map((type) => ({
      typeName: type.typeName,
      winners: [...type.rows]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((row): PublicSeasonWinner => {
          const winner = winnerOf(row, where.leagueId, where.audience, where.policy);
          return winner.kind === 'team' && row.teamId !== null
            ? { ...winner, teamId: row.teamId }
            : winner.kind === 'team'
              ? { kind: 'not-shown' }
              : winner;
        }),
    }));
}

/**
 * The season's weekly awards by week, newest first; within a week, by the award's own order.
 * The season's own awards are publicSeasonHonours' (step 2.305), never a week here.
 */
export function publicSeasonAwards(
  rows: readonly SeasonAwardRow[],
  where: Where,
): readonly PublicAwardWeek[] {
  const weeks = new Map<
    string,
    { roundNumber: number | null; roundLabel: string | null; rows: SeasonAwardRow[] }
  >();
  for (const row of rows) {
    if (row.cadence === 'season') continue;
    const key = row.roundId ?? '';
    const week = weeks.get(key);
    if (week === undefined) {
      weeks.set(key, { roundNumber: row.roundNumber, roundLabel: row.roundLabel, rows: [row] });
    } else week.rows.push(row);
  }
  const ordered = [...weeks.values()].sort(
    (a, b) =>
      (b.roundNumber ?? Number.MAX_SAFE_INTEGER) - (a.roundNumber ?? Number.MAX_SAFE_INTEGER),
  );
  return ordered.map((week) => {
    const byType = new Map<
      string,
      { typeName: string; typeSort: number; rows: SeasonAwardRow[] }
    >();
    for (const row of week.rows) {
      const type = byType.get(row.awardTypeId);
      if (type === undefined) {
        byType.set(row.awardTypeId, {
          typeName: row.typeName,
          typeSort: row.typeSort,
          rows: [row],
        });
      } else type.rows.push(row);
    }
    return {
      roundNumber: week.roundNumber,
      roundLabel: week.roundLabel,
      awards: [...byType.values()]
        .sort((a, b) => a.typeSort - b.typeSort || a.typeName.localeCompare(b.typeName))
        .map((type) => ({
          typeName: type.typeName,
          winners: [...type.rows]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((row) => winnerOf(row, where.leagueId, where.audience, where.policy)),
        })),
    };
  });
}
