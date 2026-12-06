// What the public teams list and a team's page are given (P2 §4, P7 §2, U-5, T-29),
// and the one place a roster line becomes public. A name goes through the one name
// function (T-81); a person's id, birth date, contact details and sign-in link never
// appear. A person who asked to be taken off the public pages stays as a nameless
// entry with their number (R-17).
import type { Audience } from '../leagues/index.ts';
import {
  rosterShown,
  showName,
  statsShown,
  type NamePolicy,
  type NameRequest,
  type ShownName,
  type StatsShown,
  type StatsVisibility,
  type Viewer,
} from '../people/index.ts';

/** Who is looking and the league's name rules: what a public query needs besides the league. */
export type PublicDisplay = {
  readonly viewer: Viewer;
  readonly policy: NamePolicy;
};

export type PublicDivision = {
  readonly id: string;
  readonly name: string;
  readonly color: string | null;
};

/** A team on the teams list and at the top of its page. */
export type PublicTeam = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly color: string | null;
  readonly division: PublicDivision | null;
  /** Whether this viewer may see the team's player lines or only its totals (S-22). */
  readonly statsShown: StatsShown;
  /**
   * Whether this viewer is sent the team's people (S-259). False for a staff-only roster
   * and a viewer who is neither the team's staff nor the league's admin: its roster then
   * comes empty, marked not shared, and its player lines are its totals only.
   */
  readonly rosterShared: boolean;
};

export type PublicRosterLine = {
  /** The roster entry's id, for a list key; not the person's. */
  readonly entryId: string;
  /** Null for no number, and for someone taken off public pages or in the bin (S-398). */
  readonly jerseyNumber: string | null;
  /** 'player', 'captain' or 'coach'. */
  readonly role: string;
  readonly name: ShownName;
  /** True for someone who left the team: they stay in its history, marked (R-17). */
  readonly former: boolean;
  /** The day they left (yyyy-mm-dd), or null while on the team. */
  readonly leftOn: string | null;
};

export type PublicRoster = {
  /**
   * False when the team's roster is kept to its staff and this viewer is not sent it
   * (S-259): `lines` is then empty, and the page says the roster is not shared rather
   * than that no one is on the team.
   */
  readonly shared: boolean;
  readonly lines: readonly PublicRosterLine[];
};

/** A team's roster setting as stored, with whom it belongs to, for rosterShared. */
export type TeamRosterSource = {
  readonly leagueId: string;
  readonly teamId: string;
  readonly rosterVisibility: string;
};

/** Whether this viewer is sent the team's people (S-259): the one check every read uses. */
export function rosterShared(team: TeamRosterSource, viewer: Viewer): boolean {
  return rosterShown(team, viewer);
}

/** The roster a viewer not sent the team's people gets: no one, marked not shared. */
export const rosterNotShared: PublicRoster = Object.freeze({
  shared: false,
  lines: Object.freeze([]),
});

/** What a roster line is built from: the entry and the person's name fields. */
export type RosterLineSource = {
  readonly entryId: string;
  readonly jerseyNumber: string | null;
  readonly role: string;
  readonly leftOn: string | null;
  readonly firstName: string;
  readonly lastName: string;
  readonly isMinor: boolean | null;
  /** Present, and true, only for a walk-up of unknown age (S-136): showName's `walkUp`. */
  readonly walkUp?: true;
  readonly nameRequest: string;
  /** A person in the bin has no name on a public page. */
  readonly personBinned: boolean;
};

function nameRequestOf(value: string): NameRequest {
  // Anything not known counts as a request to be taken off (R-17); showName agrees.
  return value === 'none' || value === 'initials' ? value : 'removed';
}

/** The public team card: statistics shown as this viewer may see them. */
export function publicTeam(
  source: {
    readonly leagueId: string;
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly color: string | null;
    readonly statsVisibility: string;
    readonly rosterVisibility: string;
    readonly division: PublicDivision | null;
  },
  viewer: Viewer,
): PublicTeam {
  // Levels the code does not know yet show totals only.
  const level: StatsVisibility | 'unknown' =
    source.statsVisibility === 'everyone' || source.statsVisibility === 'staff'
      ? source.statsVisibility
      : 'unknown';
  return {
    id: source.id,
    slug: source.slug,
    name: source.name,
    color: source.color,
    division: source.division,
    statsShown:
      level === 'unknown'
        ? 'team_totals'
        : statsShown(
            {
              leagueId: source.leagueId,
              teamId: source.id,
              statsVisibility: level,
              rosterVisibility: source.rosterVisibility,
            },
            viewer,
          ),
    rosterShared: rosterShown(
      { leagueId: source.leagueId, teamId: source.id, rosterVisibility: source.rosterVisibility },
      viewer,
    ),
  };
}

/**
 * One roster line. A roster stands beside no statistics, so S-22's level does not hide it;
 * its own setting (S-259) does, before a line is made: see rosterShared.
 */
export function publicRosterLine(
  source: RosterLineSource,
  audience: Audience,
  display: PublicDisplay,
): PublicRosterLine {
  const name: ShownName = source.personBinned
    ? { shown: false, why: 'removed' }
    : showName(
        {
          firstName: source.firstName,
          lastName: source.lastName,
          isMinor: source.isMinor,
          nameRequest: nameRequestOf(source.nameRequest),
          ...(source.walkUp === true ? { walkUp: true as const } : {}),
        },
        { audience, policy: display.policy, viewer: display.viewer, statsOf: null },
      );
  return {
    entryId: source.entryId,
    // S-134: a name the league hides ("Hidden", R-24) or never recorded keeps its number in
    // the roster's number column. S-398: someone taken off public pages (R-17, R-23, R-25: a
    // guardian's request for a child among them) or in the bin is a nameless line with no
    // number, as on the statistics (numberInPlace), so the roster cannot point to them.
    jerseyNumber: !name.shown && name.why === 'removed' ? null : source.jerseyNumber,
    role: source.role,
    name,
    former: source.leftOn !== null,
    leftOn: source.leftOn,
  };
}
