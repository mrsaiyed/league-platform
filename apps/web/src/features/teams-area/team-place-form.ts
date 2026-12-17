// What the form "Where the team is (staff only)" sends and is answered with (step 2.354,
// P7 §2.1, S-404). Its choice: the team's home gym, a ZIP code or town typed, its school's
// place, or no place yet. A home gym keeps the typed place it had, so the team falls back
// to it if the gym goes to the bin (`teams.set_team_place`).
import type { TeamPlace } from '@srleagues/core';
import type { TextKey } from '../../server/messages.ts';

/** The part of the team's page the form sits in, and its place there. */
export const teamPlaceAnchor = 'team-place';

/** The form's choices, in the order they are offered. */
export const placeChoices = ['gym', 'place', 'school', 'none'] as const;
export type PlaceChoice = (typeof placeChoices)[number];

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The choice the form opens on: where the team's place comes from now. */
export function placeChoiceOf(place: TeamPlace): PlaceChoice {
  if (place.homeVenueId !== null && !place.homeVenueBinned) return 'gym';
  if (place.own !== null) return 'place';
  // "No place yet" chosen for a team in a school holds (step 2.364, S-450).
  return place.clubId === null || place.noPlace ? 'none' : 'school';
}

export type TeamPlaceInput = {
  readonly teamId: string;
  readonly version: number;
  readonly homeVenueId: string | null;
  readonly placeText: string | null;
  /** "No place yet": the team takes no place from its school (S-450). */
  readonly noPlace: boolean;
};

/** The command's input from the form, or why the form is refused before it runs. */
export function teamPlaceInput(
  fields: Readonly<Record<string, string>>,
):
  | { readonly ok: true; readonly value: TeamPlaceInput }
  | { readonly ok: false; readonly code: string } {
  const teamId = (fields['team'] ?? '').toLowerCase();
  const version = Number(fields['version']);
  if (!uuidShape.test(teamId) || !Number.isInteger(version) || version < 1) {
    return { ok: false, code: 'invalid-input' };
  }
  const choice = fields['where'] ?? '';
  const typed = (fields['place'] ?? '').trim();
  const kept = (fields['keptPlace'] ?? '').trim();
  const base = { teamId, version };
  if (choice === 'gym') {
    const gym = (fields['homeVenueId'] ?? '').toLowerCase();
    if (!uuidShape.test(gym)) return { ok: false, code: 'gym-needed' };
    return {
      ok: true,
      value: { ...base, homeVenueId: gym, placeText: kept === '' ? null : kept, noPlace: false },
    };
  }
  if (choice === 'place') {
    if (typed === '') return { ok: false, code: 'place-needed' };
    if (typed.length > 80) return { ok: false, code: 'invalid-input' };
    return { ok: true, value: { ...base, homeVenueId: null, placeText: typed, noPlace: false } };
  }
  if (choice === 'school' || choice === 'none') {
    return {
      ok: true,
      value: { ...base, homeVenueId: null, placeText: null, noPlace: choice === 'none' },
    };
  }
  return { ok: false, code: 'invalid-input' };
}

export type TeamPlaceRefusal = {
  readonly key: TextKey;
  readonly values?: Readonly<Record<string, string>>;
  /** The boxes to mark. */
  readonly wrong: readonly string[];
};

/** Why the place was not saved, and the box it is about. */
export function teamPlaceRefusal(
  refused: {
    readonly code: string;
    readonly text?: string | undefined;
    readonly choices?: readonly string[] | undefined;
  },
  fields: Readonly<Record<string, string>>,
): TeamPlaceRefusal {
  const text = refused.text ?? (fields['place'] ?? '').trim();
  switch (refused.code) {
    case 'gym-needed':
      return { key: 'adminTeams.where.gymNeeded', wrong: ['homeVenueId'] };
    case 'venue-not-found':
      return { key: 'adminTeams.where.gymGone', wrong: ['homeVenueId'] };
    case 'place-needed':
      return { key: 'adminTeams.where.placeNeeded', wrong: ['place'] };
    case 'place-not-found':
      return { key: 'adminTeams.places.notFound', values: { text }, wrong: ['place'] };
    case 'place-has-choices':
      return {
        key: 'adminTeams.where.typeOne',
        values: { text, choices: (refused.choices ?? []).join('; ') },
        wrong: ['place'],
      };
    case 'invalid-input':
      return { key: 'adminTeams.places.tooLong', wrong: ['place'] };
    case 'changed-since-read':
      return { key: 'adminTeams.places.changed', wrong: [] };
    case 'league-archived':
      return { key: 'error.league-archived', wrong: [] };
    case 'season-archived':
      return { key: 'error.season-archived', wrong: [] };
    case 'league-suspended':
      return { key: 'error.league-suspended', wrong: [] };
    default:
      return { key: 'adminTeams.places.refused', wrong: [] };
  }
}
