// Step 2.321 (P4 §3): where a people-and-teams file puts its teams when it has a Division
// column (an association's districts). Read against the season as it is now, both for the
// preview and again on apply, so neither is ever out of date. A division the season has not
// got (by name, capitals and marks ignored) is created; a new team goes into its division; a
// team of the season with no division is put in one; a team in another division is moved
// only while it has no games (S-326), else that row's division is refused with its reason
// and the team stays where it is.
import type { DivisionRecord } from '../leagues/index.ts';
import { teamGamesOf } from '../teams/index.ts';
import type { PeopleImportTx } from './people-import-documents.ts';
import { nameKey, type PersonRow } from './read-people.ts';

export type DivisionChangeKind =
  /** A team the import creates, made in its division. */
  | 'new-team'
  /** A team of the season in no division, put in one. */
  | 'placed'
  /** A team of the season moved from another division (it has no games). */
  | 'moved'
  /** Already in that division: nothing changes. */
  | 'stays';

export type DivisionPlacement = {
  readonly rowNumber: number;
  readonly teamName: string;
  readonly divisionName: string;
  readonly change: DivisionChangeKind;
  /** The team's division now, for a moved team; else null. */
  readonly from: string | null;
  /** The team of the season, or null for a team the import creates. */
  readonly teamId: string | null;
  /** The team's version when read, for the move to name (T-46). */
  readonly teamVersion: number | null;
  /** The season's division of that name, or null when the import creates it. */
  readonly divisionId: string | null;
};

/** A team in another division that has games: it is not moved (S-326). */
export type DivisionRefusal = {
  readonly rowNumber: number;
  readonly teamName: string;
  readonly divisionName: string;
  readonly from: string;
  readonly code: 'team-has-games';
};

export type DivisionPlan = {
  /** Names the season has not got, as the file first writes each. */
  readonly divisionsToCreate: readonly string[];
  readonly placements: readonly DivisionPlacement[];
  readonly refused: readonly DivisionRefusal[];
};

/** The season's division a name means: one at the top first, then one under another. */
export function divisionNamed(
  divisions: readonly DivisionRecord[],
  name: string,
): DivisionRecord | undefined {
  const key = nameKey(name);
  const same = divisions.filter((d) => !d.binned && nameKey(d.name) === key);
  return same.find((d) => d.parentDivisionId === null) ?? same[0];
}

export async function planDivisions(
  tx: PeopleImportTx,
  seasonId: string,
  rows: readonly PersonRow[],
): Promise<DivisionPlan> {
  const named = rows.filter(
    (r): r is PersonRow & { teamName: string; divisionName: string } =>
      r.teamName !== null && r.divisionName !== undefined,
  );
  if (named.length === 0) return { divisionsToCreate: [], placements: [], refused: [] };
  const divisions = await tx.divisions.list(seasonId);
  const nameOf = new Map(divisions.map((d) => [d.id, d.name]));
  const teamIdOf = new Map(
    (await tx.imports.seasonNames(seasonId)).teams.map((t) => [nameKey(t.name), t.id]),
  );
  const toCreate = new Map<string, string>();
  const placements: DivisionPlacement[] = [];
  const refused: DivisionRefusal[] = [];
  const seen = new Set<string>();
  for (const r of named) {
    // The reader refuses a team given two divisions: its first row decides.
    if (seen.has(nameKey(r.teamName))) continue;
    seen.add(nameKey(r.teamName));
    const division = divisionNamed(divisions, r.divisionName);
    if (division === undefined && !toCreate.has(nameKey(r.divisionName))) {
      toCreate.set(nameKey(r.divisionName), r.divisionName);
    }
    const divisionName = division?.name ?? toCreate.get(nameKey(r.divisionName)) ?? '';
    const base = {
      rowNumber: r.rowNumber,
      teamName: r.teamName,
      divisionName,
      divisionId: division?.id ?? null,
    };
    const teamId = teamIdOf.get(nameKey(r.teamName));
    const team = teamId === undefined ? undefined : await tx.teams.find(teamId);
    if (team === undefined || team.binned) {
      placements.push({ ...base, change: 'new-team', from: null, teamId: null, teamVersion: null });
      continue;
    }
    const at = { teamId: team.id, teamVersion: team.version };
    if (team.divisionId === null) {
      placements.push({ ...base, ...at, change: 'placed', from: null });
    } else if (division !== undefined && team.divisionId === division.id) {
      placements.push({ ...base, ...at, change: 'stays', from: null });
    } else {
      const from = nameOf.get(team.divisionId) ?? '';
      const games = await teamGamesOf(tx, team);
      if (games.played > 0 || games.toPlay > 0) {
        refused.push({
          rowNumber: r.rowNumber,
          teamName: r.teamName,
          divisionName,
          from,
          code: 'team-has-games',
        });
      } else {
        placements.push({ ...base, ...at, change: 'moved', from });
      }
    }
  }
  return { divisionsToCreate: [...toCreate.values()], placements, refused };
}
