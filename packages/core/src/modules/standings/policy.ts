// Who may act on a season's standings: `standings.adjust` at the season's program
// (P4 §4), and not while the league is archived or suspended (U-9).
import type { CommandContext } from '../../command/index.ts';
import { hasPermission, leagueScope, readOnlyLeagueStatuses } from '../access/index.ts';
import type { StandingsTx } from './ports.ts';

export async function mayAdjustStandings(
  context: CommandContext,
  tx: StandingsTx,
  seasonId: string | undefined,
): Promise<boolean> {
  // A season that is not here (or not known, as for an adjustment not in the bin) is
  // checked league-wide, so only those who may act on every program's standings learn
  // it is missing.
  const season = seasonId === undefined ? undefined : await tx.games.findSeason(seasonId);
  const scope =
    season === undefined ? leagueScope : { type: 'program' as const, id: season.programId };
  if (!(await hasPermission(context, tx, 'standings.adjust', scope))) return false;
  const status = await tx.access.leagueStatus();
  return status !== undefined && !readOnlyLeagueStatuses.includes(status);
}

/**
 * Who may mark a round "Playoffs" or take the mark off (step 2.302, T-938): whoever may
 * publish the season's schedule (`schedule.publish` at its program: the admin, the
 * scheduler), as the mark is a schedule fact the standings follow; not while the league
 * is archived or suspended (U-9).
 */
export async function mayMarkPlayoffs(
  context: CommandContext,
  tx: StandingsTx,
  seasonId: string,
): Promise<boolean> {
  const season = await tx.games.findSeason(seasonId);
  const scope =
    season === undefined ? leagueScope : { type: 'program' as const, id: season.programId };
  if (!(await hasPermission(context, tx, 'schedule.publish', scope))) return false;
  const status = await tx.access.leagueStatus();
  return status !== undefined && !readOnlyLeagueStatuses.includes(status);
}
