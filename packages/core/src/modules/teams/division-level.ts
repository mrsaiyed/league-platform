// One level of a season's divisions with its teams (step 2.358, T-1138): what the division
// suggestion reads and what `Use these divisions` checks again before it saves. A level is
// the season's top divisions (with the teams in no division), or the children of one
// division; a level whose divisions have divisions under them is not suggested, as its teams
// sit lower down.
import type { DivisionRecord, DivisionsStore } from '../leagues/index.ts';
import type { TeamsTx } from './ports.ts';
import { teamGamesOf } from './team-games.ts';
import type { PlacesTx } from './team-place.ts';
import type { LevelTeam } from './division-suggestion.ts';

/** The suggestion's transaction: the teams, their places and the season's divisions. */
export type DivisionMoveTx = TeamsTx & PlacesTx & { readonly divisions: DivisionsStore };

export type LevelRead =
  | {
      readonly ok: true;
      readonly divisions: readonly DivisionRecord[];
      readonly teams: readonly LevelTeam[];
    }
  | {
      readonly ok: false;
      readonly code: 'season-not-found' | 'division-not-found' | 'level-has-subdivisions';
    };

export async function readLevel(
  tx: DivisionMoveTx,
  seasonId: string,
  parentDivisionId: string | null,
): Promise<LevelRead> {
  if ((await tx.teams.seasonProgramId(seasonId)) === undefined) {
    return { ok: false, code: 'season-not-found' };
  }
  const all = await tx.divisions.list(seasonId);
  if (parentDivisionId !== null && !all.some((d) => d.id === parentDivisionId)) {
    return { ok: false, code: 'division-not-found' };
  }
  const divisions = all.filter((d) => d.parentDivisionId === parentDivisionId);
  if (divisions.some((d) => all.some((under) => under.parentDivisionId === d.id))) {
    return { ok: false, code: 'level-has-subdivisions' };
  }
  const ids = new Set(divisions.map((d) => d.id));
  const rows = (await tx.teamPlaces.list({ seasonId })).filter((row) =>
    row.divisionId === null ? parentDivisionId === null : ids.has(row.divisionId),
  );
  const teams: LevelTeam[] = [];
  for (const row of rows) {
    const team = await tx.teams.find(row.teamId);
    if (team === undefined || team.binned) continue;
    const games = await teamGamesOf(tx, team);
    teams.push({ row, version: team.version, hasGames: games.played + games.toPlay > 0 });
  }
  return { ok: true, divisions, teams };
}
