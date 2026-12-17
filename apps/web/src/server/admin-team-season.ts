// A team's own season, for the admin's Teams screens and the admin frame's season picker
// (step 2.293, T-928): read by the teams module (teams.get_team), so an admin limited to
// one program is refused another program's team, then found among the seasons whose
// teams this person may manage. Here, not in features/teams-area, so the admin frame
// (features/staff) uses it without importing the Teams screens.
import { getTeam, type CommandContext, type TeamWithPlace } from '@srleagues/core';
import type { AdminTeamsPorts, ManagedSeason } from './admin-teams.ts';

/**
 * A team and its own season, for someone who may manage it; undefined for a team that is
 * not there, another program's for an admin limited to one, or anyone else.
 */
export async function teamWithSeason(
  context: CommandContext,
  ports: Pick<AdminTeamsPorts, 'deps' | 'seasons'>,
  teamId: string,
): Promise<
  | {
      /** With its place, which only staff see (teams.get_team, S-404). */
      readonly team: TeamWithPlace;
      readonly season: ManagedSeason;
      readonly seasons: readonly ManagedSeason[];
    }
  | undefined
> {
  const read = await getTeam(context, { teamId }, ports.deps);
  if (!read.ok) return undefined;
  const seasons = await ports.seasons(context);
  const season = seasons.find((s) => s.id === read.value.seasonId);
  return season === undefined ? undefined : { team: read.value, season, seasons };
}

/**
 * The season a form of a team's page works on: the team's own, when the form names a team
 * this person may manage; else the league's current one (the list's forms).
 */
export async function formSeasonId(
  context: CommandContext,
  ports: Pick<AdminTeamsPorts, 'deps' | 'seasons' | 'currentSeason'>,
  teamId: string | undefined,
): Promise<string | undefined> {
  if (teamId !== undefined && uuidShape.test(teamId)) {
    const found = await teamWithSeason(context, ports, teamId.toLowerCase());
    if (found !== undefined) return found.season.id;
  }
  return (await ports.currentSeason(context))?.id;
}

const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
