// Which of the grid's controls the person looking gets for one season (step 2.160): edit
// and publish at the season's own program, the scope the scheduling commands check
// (`mayAtSeason`), so a scheduler limited to one program gets the controls on its seasons
// and none on another program's. The commands check again; this only hides what cannot work.
import { mayAtSeason, type AccessHolder, type LeagueStatus } from '@srleagues/core';
import { leagueLocked } from '../../server/league-locked.ts';

export type SeasonControls = { readonly canEdit: boolean; readonly canPublish: boolean };

export function seasonControls(
  holder: AccessHolder | undefined,
  season: { readonly programId: string; readonly archived: boolean },
  /** The league's own state: archived or suspended, nothing is changed (U-9, step 2.167). */
  leagueStatus: LeagueStatus,
): SeasonControls {
  // An archived season is read-only for everyone (O-12): its schedule commands refuse.
  // So is every season of an archived or suspended league (U-9).
  if (season.archived || leagueLocked(leagueStatus)) return { canEdit: false, canPublish: false };
  return {
    canEdit: mayAtSeason(holder, 'schedule.edit', season),
    canPublish: mayAtSeason(holder, 'schedule.publish', season),
  };
}
