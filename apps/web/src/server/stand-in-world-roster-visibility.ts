// S-259 in the made-up world, as packages/database/src/queries/roster-visibility-sql.ts
// answers it (fix 3 of step 2.219): a lineage (the same team in other seasons, T-605)
// follows its newest team not in the bin, by its season's start, whatever that season's
// status; when that team is staff only, every season of the lineage is withheld, and a
// team's own "staff only" row is always withheld in its own season. The world keeps no
// day a season was made, so a season with no start date counts after every dated one,
// and seasons of one start (the world's are undated) count completed, then running, then
// being set up, then by the order the world holds them.

type Season = {
  readonly id: string;
  readonly startsOn: string | null;
  readonly status: 'draft' | 'active' | 'completed';
};

const statusOrder = { completed: 0, active: 1, draft: 2 } as const;
type Team = {
  readonly id?: string;
  readonly seasonId: string;
  readonly lineageId: string;
  readonly binned: boolean;
  readonly rosterVisibility: string;
};
type World = { readonly seasons: readonly Season[]; readonly teams: readonly Team[] };

/** Where a team's season stands in its lineage's order: later seasons sort after. */
function seasonOrder(s: World, team: Team): string {
  const at = s.seasons.findIndex((x) => x.id === team.seasonId);
  const season = s.seasons[at];
  const rank = season === undefined ? 0 : statusOrder[season.status];
  return `${season?.startsOn ?? '9999-12-31'}/${rank}/${String(at).padStart(6, '0')}`;
}

/**
 * The ids of the lineage's teams whose season comes after this team's (not in the bin),
 * oldest first: setting the team's roster setting sets them too (fix 4 of step 2.219).
 */
export function worldLaterLineageTeamIds(s: World, team: Team): readonly string[] {
  const own = seasonOrder(s, team);
  return s.teams
    .filter((t) => !t.binned && t.lineageId === team.lineageId)
    .filter((t) => s.seasons.some((x) => x.id === t.seasonId) && seasonOrder(s, t) > own)
    .sort((a, b) => seasonOrder(s, a).localeCompare(seasonOrder(s, b)))
    .flatMap((t) => (t.id === undefined ? [] : [t.id]));
}

/** The roster setting of the newest team of the lineage not in the bin, or undefined. */
export function worldLineageRosterVisibility(s: World, lineageId: string): string | undefined {
  const when = (team: Team): string => seasonOrder(s, team);
  let newest: Team | undefined;
  for (const team of s.teams) {
    if (team.binned || team.lineageId !== lineageId) continue;
    if (!s.seasons.some((x) => x.id === team.seasonId)) continue;
    if (newest === undefined) {
      newest = team;
      continue;
    }
    if (when(team) > when(newest)) newest = team;
  }
  return newest?.rosterVisibility;
}

/** 'staff' or 'shown': the roster setting the public site follows for this team. */
export function worldRosterVisibility(s: World, team: Team): 'staff' | 'shown' {
  return team.rosterVisibility === 'staff' ||
    worldLineageRosterVisibility(s, team.lineageId) === 'staff'
    ? 'staff'
    : 'shown';
}
