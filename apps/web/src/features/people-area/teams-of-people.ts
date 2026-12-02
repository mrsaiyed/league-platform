// Which teams of the league's current seasons hold each person on their roster now (no
// leaving date), read as Admin → Teams reads them (step 2.50): the list writes them
// beside each name so two people of the same name can be told apart, the record names
// them in its Teams part, and adding someone whose name is taken says where the other is.
// A league has few teams, so every roster is read once. A team whose roster this role may
// not read is left out; the people commands still check for themselves. A league of several
// programs has a current season per program: every one whose teams this person may manage
// is read (step 2.293 fix 1), and no other, so each sees only their programs' teams.
import {
  listRoster,
  listTablePlayers,
  type CommandContext,
  type TeamRecord,
} from '@srleagues/core';
import type { AdminTeamsPorts } from '../../server/admin-teams.ts';
import { webPorts } from '../../server/container.ts';

/** The current seasons whose teams this person may manage: one per program at most. */
async function currentSeasonIds(
  context: CommandContext,
  ports: Pick<AdminTeamsPorts, 'seasons'>,
): Promise<readonly string[]> {
  return (await ports.seasons(context)).filter((s) => s.isCurrent).map((s) => s.id);
}

/** The teams of every current season this person may manage, season by season, by name. */
export async function teamsOfCurrentSeasons(
  context: CommandContext,
  ports: Pick<AdminTeamsPorts, 'seasons' | 'teams'>,
): Promise<readonly TeamRecord[]> {
  const seasons = await currentSeasonIds(context, ports);
  return (await Promise.all(seasons.map((id) => ports.teams(context, id)))).flat();
}

type TableLines = Extract<Awaited<ReturnType<typeof listTablePlayers>>, { ok: true }>['value'];

/**
 * The players added at a scorer's table who wait for review, of every current season this
 * person may manage (P7 §5.2, step 2.293 fix 1), with the seasons read. Each season is read
 * by `teams.list_table_players`, which checks at its program; undefined when none could be.
 */
export async function tablePlayersOfCurrentSeasons(
  context: CommandContext,
  ports: Pick<AdminTeamsPorts, 'seasons' | 'deps'>,
): Promise<{ readonly seasonIds: readonly string[]; readonly lines: TableLines } | undefined> {
  const seasons = await currentSeasonIds(context, ports);
  const reads = await Promise.all(
    seasons.map(async (seasonId) => ({
      seasonId,
      read: await listTablePlayers(context, { seasonId }, ports.deps),
    })),
  );
  const read = reads.flatMap(({ seasonId, read: r }) =>
    r.ok ? [{ seasonId, lines: r.value }] : [],
  );
  if (read.length === 0) return undefined;
  return { seasonIds: read.map((r) => r.seasonId), lines: read.flatMap((r) => r.lines) };
}

export type TeamsByPerson = ReadonlyMap<string, readonly TeamRecord[]>;

export async function currentTeamsByPerson(context: CommandContext): Promise<TeamsByPerson> {
  const ports = (await webPorts()).adminTeams;
  const held = new Map<string, TeamRecord[]>();
  const teams = await teamsOfCurrentSeasons(context, ports);
  const rosters = await Promise.all(
    teams.map((team) => listRoster(context, { teamId: team.id }, ports.deps)),
  );
  teams.forEach((team, at) => {
    const roster = rosters[at];
    if (roster === undefined || !roster.ok) return;
    for (const line of roster.value) {
      if (line.leftOn !== null) continue;
      const mine = held.get(line.personId) ?? [];
      if (!mine.some((t) => t.id === team.id)) held.set(line.personId, [...mine, team]);
    }
  });
  return held;
}

/**
 * The current seasons' teams this person may put people on (none for a role that may not
 * manage them), by name: the record's "Add to a team" offers those not holding them yet,
 * so someone past the team page's picker is never made twice (step 2.50).
 */
export async function currentTeams(context: CommandContext): Promise<readonly TeamRecord[]> {
  return teamsOfCurrentSeasons(context, (await webPorts()).adminTeams);
}
