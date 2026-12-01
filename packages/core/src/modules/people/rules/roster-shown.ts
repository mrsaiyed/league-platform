// Whether a team's people are public (S-259, T-889): its roster's own setting, beside
// S-22's statistics level, set by the league's admins team by team.
import type { Viewer } from './viewer.ts';

/** The values that can be chosen: shown (every team's starting value) or staff only. */
export const rosterVisibilities = ['shown', 'staff'] as const;
export type RosterVisibility = (typeof rosterVisibilities)[number];

/** A team and its roster setting, as stored (anything not known reads as staff only). */
export interface TeamRosterSetting {
  /** The team's league. A viewer from another league is never the team's staff. */
  readonly leagueId: string;
  readonly teamId: string;
  readonly rosterVisibility: string;
}

/**
 * Whether this viewer is sent the team's people (names and shirt numbers): always for a
 * shown roster; for a staff-only one, only the team's own staff and the league's admins.
 * Anything it does not recognise (a missing setting, an unknown value, a viewer from
 * another league) sends nothing: the careful reading.
 */
export function rosterShown(team: TeamRosterSetting, viewer: Viewer): boolean {
  const t: Partial<TeamRosterSetting> | null | undefined = team;
  const v: Partial<Viewer> | null | undefined = viewer;
  if (!t || !v || typeof t.leagueId !== 'string' || t.leagueId === '') return false;
  if (t.leagueId !== v.leagueId) return false;
  if (t.rosterVisibility === 'shown') return true;
  if (t.rosterVisibility !== 'staff') return false;
  return (
    v.leagueAdmin === true ||
    (typeof t.teamId === 'string' &&
      Array.isArray(v.staffOfTeamIds) &&
      v.staffOfTeamIds.includes(t.teamId))
  );
}
