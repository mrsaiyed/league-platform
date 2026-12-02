// S-259 in the made-up world, as packages/database/src/queries/roster-visibility-sql.ts
// answers it (fix 5 of step 2.219): the roster setting belongs to the lineage (the same
// team in other seasons, T-605). A team's roster is withheld when its own row or ANY team
// of its lineage, in any season, the bin included, says "staff only"; no order of seasons
// decides. The save writes the one value on every team of the lineage.

type Team = {
  readonly id?: string;
  readonly lineageId: string;
  readonly rosterVisibility: string;
};
type World = { readonly teams: readonly Team[] };

/** The other teams of the lineage, every season, the bin included, by id. */
export function worldLineageTeamIds(s: World, team: Team): readonly string[] {
  return s.teams
    .filter((t) => t.lineageId === team.lineageId && t.id !== team.id)
    .flatMap((t) => (t.id === undefined ? [] : [t.id]))
    .sort();
}

/** 'staff' when any team of the lineage (the bin included) says so, else 'shown'. */
export function worldLineageRosterVisibility(s: World, lineageId: string): 'staff' | 'shown' {
  return s.teams.some((t) => t.lineageId === lineageId && t.rosterVisibility === 'staff')
    ? 'staff'
    : 'shown';
}

/** 'staff' or 'shown': the roster setting the public site follows for this team. */
export function worldRosterVisibility(s: World, team: Team): 'staff' | 'shown' {
  return team.rosterVisibility === 'staff' ||
    worldLineageRosterVisibility(s, team.lineageId) === 'staff'
    ? 'staff'
    : 'shown';
}

/**
 * The world's teams with the value saved on every team of the lineage (each changed one a
 * version on), and the ids changed.
 */
export function worldSetLineageRosterVisibility<T extends Team & { readonly version: number }>(
  teams: readonly T[],
  lineageId: string,
  rosterVisibility: string,
): { readonly teams: T[]; readonly changed: readonly string[] } {
  const changed: string[] = [];
  const next = teams.map((t) => {
    if (t.lineageId !== lineageId || t.rosterVisibility === rosterVisibility) return t;
    if (t.id !== undefined) changed.push(t.id);
    return { ...t, rosterVisibility, version: t.version + 1 };
  });
  return { teams: next, changed: changed.sort() };
}
