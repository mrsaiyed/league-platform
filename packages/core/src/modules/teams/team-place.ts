// Where a team is (step 2.353; S-404, S-405, S-415; T-1093, T-1094). A team's place is, in
// this order: its home venue's point, when that venue has one and is not in the bin; else
// its own typed place (a ZIP code or "Town, ST"); else its club's (a school's) place, given
// once for every team of the school and not in the bin; else none. The point of each was found when it was
// saved and is never looked up again on reading (T-1092). Staff only: no public read has it.
import { z } from 'zod';
import type { PlaceFinder, PlacePoint, TravelEstimator } from '../scheduling/index.ts';

/** What a place's typed text may be: a ZIP code or "Town, ST", 1 to 80 characters. */
export const placeText = z.string().trim().min(1).max(80);

/** A team's or a club's place as kept: what was typed and the point found when saved. */
export type KeptPlace = { readonly text: string; readonly point: PlacePoint | null };

/** One team's place as stored, before the order above is applied. */
export type TeamPlaceRow = {
  readonly teamId: string;
  readonly name: string;
  /** The team's division, or null for none (step 2.357, the divisions check). */
  readonly divisionId: string | null;
  readonly homeVenue: {
    readonly id: string;
    readonly name: string;
    readonly binned: boolean;
    readonly point: PlacePoint | null;
  } | null;
  readonly own: KeptPlace | null;
  /**
   * The admin chose "No place yet" (step 2.364, S-450): the team takes no place from its
   * school. Kept only with no home venue and no typed place (0071).
   */
  readonly noPlace: boolean;
  readonly club: {
    readonly id: string;
    readonly name: string;
    /** The school is in the bin: its place is no longer the team's (fix 2). */
    readonly binned: boolean;
    readonly place: KeptPlace | null;
  } | null;
};

/** Where the team's point came from, or null for "no place yet". */
export type PlaceSource = 'venue' | 'team' | 'club';

export type ResolvedPlace = {
  readonly from: PlaceSource | null;
  readonly point: PlacePoint | null;
};

/** The order of S-404 and S-415: the home venue, the team's own place, its club's, none. */
export function resolveTeamPlace(row: TeamPlaceRow): ResolvedPlace {
  const venue = row.homeVenue;
  if (venue !== null && !venue.binned && venue.point !== null) {
    return { from: 'venue', point: venue.point };
  }
  if (row.own?.point != null) return { from: 'team', point: row.own.point };
  if (row.noPlace) return { from: null, point: null };
  const club = row.club?.binned === false ? row.club.place?.point : null;
  if (club != null) return { from: 'club', point: club };
  return { from: null, point: null };
}

/** A team near or far, by miles in a straight line (exact, not rounded). */
export type TeamAway = { readonly teamId: string; readonly name: string; readonly miles: number };

/** A team's place as the staff's team page shows it (S-404): never on a public page. */
export type TeamPlace = ResolvedPlace & {
  readonly homeVenueId: string | null;
  readonly homeVenueName: string | null;
  /** The home venue is in the bin: it is no longer a home, and the team falls back. */
  readonly homeVenueBinned: boolean;
  readonly own: KeptPlace | null;
  /** "No place yet" was chosen for it, whatever its school says (S-450). */
  readonly noPlace: boolean;
  readonly clubId: string | null;
  readonly clubName: string | null;
  readonly clubPlace: KeptPlace | null;
  /** Of the other teams of its season that have a place; null when there is none to compare. */
  readonly nearest: TeamAway | null;
  readonly farthest: TeamAway | null;
};

/** The team's place, with its nearest and farthest teams of the same season. */
export function teamPlace(
  row: TeamPlaceRow,
  season: readonly TeamPlaceRow[],
  travel: TravelEstimator,
): TeamPlace {
  const resolved = resolveTeamPlace(row);
  const others: { teamId: string; name: string; point: PlacePoint }[] = [];
  for (const other of season) {
    if (other.teamId === row.teamId) continue;
    const point = resolveTeamPlace(other).point;
    if (point !== null) others.push({ teamId: other.teamId, name: other.name, point });
  }
  let nearest: TeamAway | null = null;
  let farthest: TeamAway | null = null;
  const from = resolved.point;
  if (from !== null && others.length > 0) {
    const estimates = travel.estimate(others.map((o) => ({ from, to: o.point })));
    others.forEach((o, i) => {
      const miles = estimates[i]?.miles;
      if (miles === undefined) return;
      const away = { teamId: o.teamId, name: o.name, miles };
      if (nearest === null || miles < nearest.miles) nearest = away;
      if (farthest === null || miles > farthest.miles) farthest = away;
    });
  }
  return {
    ...resolved,
    homeVenueId: row.homeVenue?.id ?? null,
    homeVenueName: row.homeVenue?.name ?? null,
    homeVenueBinned: row.homeVenue?.binned ?? false,
    own: row.own,
    noPlace: row.noPlace,
    clubId: row.club?.id ?? null,
    clubName: row.club?.name ?? null,
    clubPlace: row.club?.place ?? null,
    nearest,
    farthest,
  };
}

/** What looking a typed place up gave: its point, or why it was refused, naming the text. */
export type FoundPoint =
  | { readonly ok: true; readonly text: string; readonly point: PlacePoint }
  | { readonly ok: false; readonly code: 'place-not-found'; readonly text: string }
  | {
      readonly ok: false;
      readonly code: 'place-has-choices';
      readonly text: string;
      /** "Town, ST" of each, for the admin to pick from. */
      readonly choices: readonly string[];
    };

/** Looks a typed place up once, when it is saved (T-1092). */
export function findPoint(places: PlaceFinder, typed: string): FoundPoint {
  const text = typed.trim().replace(/\s+/gu, ' ');
  const found = places.find(text);
  if (found.kind === 'found') return { ok: true, text, point: found.place.point };
  if (found.kind === 'choices') {
    return {
      ok: false,
      code: 'place-has-choices',
      text,
      choices: found.choices.map((c) => (c.state === null ? c.name : `${c.name}, ${c.state}`)),
    };
  }
  return { ok: false, code: 'place-not-found', text };
}

/**
 * What a team's place is set to: a home venue, a typed place with its point, or neither;
 * with neither, `noPlace` says "No place yet" was chosen rather than its school's (S-450).
 */
export type TeamPlaceChange = {
  readonly homeVenueId: string | null;
  readonly own: { readonly text: string; readonly point: PlacePoint } | null;
  readonly noPlace: boolean;
};

/** A club (a school, T3 §4) as its place command needs it. */
export type ClubRecord = {
  readonly id: string;
  readonly name: string;
  readonly place: KeptPlace | null;
  readonly binned: boolean;
  readonly version: number;
};

/** Where teams and clubs are, as stored (step 2.353), bound to one league's transaction. */
export type TeamPlacesStore = {
  /** The teams of a season not in the bin, or the one team named (in the bin or not). */
  readonly list: (
    where: { readonly seasonId: string } | { readonly teamId: string },
  ) => Promise<readonly TeamPlaceRow[]>;
  /** Saves the team's place at its version; the new version, or undefined when it changed. */
  readonly setTeamPlace: (
    teamId: string,
    change: TeamPlaceChange,
    version: number,
  ) => Promise<number | undefined>;
  /** A venue of the league, held shared so a bin waits; undefined when there is none. */
  readonly lockVenueShared: (venueId: string) => Promise<{ readonly binned: boolean } | undefined>;
  readonly findClub: (clubId: string) => Promise<ClubRecord | undefined>;
  /** The same club held shared until the transaction ends, so a bin of it waits. */
  readonly lockClubShared: (clubId: string) => Promise<ClubRecord | undefined>;
  readonly setClubPlace: (
    clubId: string,
    place: { readonly text: string; readonly point: PlacePoint } | null,
    version: number,
  ) => Promise<number | undefined>;
  /** Makes a school (fix 1 of step 2.353); 'slug-taken' when its short name is in use. */
  readonly createClub: (club: {
    readonly name: string;
    readonly slug: string;
  }) => Promise<string | 'slug-taken'>;
  /** Puts the team in the school or none, at its version; undefined when it changed. */
  readonly setTeamClub: (
    teamId: string,
    clubId: string | null,
    version: number,
  ) => Promise<number | undefined>;
};

/** What the place commands and the team read need beside the teams store (T-1092). */
export type PlacesTx = {
  readonly places: PlaceFinder;
  readonly travel: TravelEstimator;
  readonly teamPlaces: TeamPlacesStore;
};
