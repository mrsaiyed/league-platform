// "Use these divisions" (step 2.358; P7 §2.1, S-407; T-1096, T-1139): one save, all or none,
// of a division suggestion as the screen showed it. It names each group (an existing division
// of the level, or a new one with its name in the league's word) with its teams, and the
// version of every team and division of the level the screen read. Anything changed since
// (a team moved, added or saved, a division added, renamed or removed, a moved team given a
// game) refuses the whole save and the screen suggests again. It writes through the teams'
// and divisions' own writers, creates the new divisions, never deletes one, and is one
// activity-log entry naming each team moved. Its name is the leagues' (T-1096); it lives in
// the teams module, which reads places and games and already depends on leagues (T-1139).
//
// The race with a game being added: every team of the level is held (T-780, in id order,
// FOR NO KEY UPDATE) before its games are read, and a schedule save holds its teams shared
// first, so a game saved meanwhile is either seen here or waits for this save to end.
import { z } from 'zod';
import { hasPermission, readOnlyLeagueStatuses, recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { seasonArchivedForTeams } from '../archived-season.ts';
import { readLevel, type DivisionMoveTx } from '../division-level.ts';
import { seasonScope } from '../policy.ts';

export type ApplyDivisionSuggestionError = {
  readonly code:
    | 'season-not-found'
    | 'division-not-found'
    | 'level-has-subdivisions'
    | 'changed-since-read'
    | 'team-has-games'
    | 'division-name-taken';
};

export type DivisionSuggestionApplied = {
  readonly moved: number;
  readonly created: readonly string[];
};

const group = z
  .object({
    /** An existing division of the level, or null for a new one named `name`. */
    divisionId: z.uuid().nullable(),
    name: z.string().trim().min(1).max(120).optional(),
    teamIds: z.array(z.uuid()).max(400),
  })
  .refine((g) => g.divisionId !== null || g.name !== undefined, { path: ['name'] });

export const applyDivisionSuggestion = defineCommand({
  name: 'leagues.apply_division_suggestion',
  permission: 'divisions.manage',
  refusedInArchivedSeason: seasonArchivedForTeams,
  input: z.object({
    seasonId: z.uuid(),
    parentDivisionId: z.uuid().nullable().default(null),
    groups: z.array(group).min(1).max(200),
    teams: z.array(z.object({ teamId: z.uuid(), version: z.number().int().positive() })).max(400),
    divisions: z
      .array(z.object({ divisionId: z.uuid(), version: z.number().int().positive() }))
      .max(200),
  }),
  // As every change: not in a read-only (archived or suspended) league (U-9).
  allowed: async (context, input, tx: DivisionMoveTx) => {
    if (
      !(await hasPermission(context, tx, 'divisions.manage', await seasonScope(tx, input.seasonId)))
    ) {
      return false;
    }
    const status = await tx.access.leagueStatus();
    return status !== undefined && !readOnlyLeagueStatuses.includes(status);
  },
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<DivisionSuggestionApplied, ApplyDivisionSuggestionError>> => {
    // T-780: the teams first, in id order, before anything about them is read.
    for (const { teamId } of [...input.teams].sort((a, b) => a.teamId.localeCompare(b.teamId))) {
      await tx.teams.lockToBin(teamId);
    }
    const level = await readLevel(tx, input.seasonId, input.parentDivisionId);
    if (!level.ok) return fail({ code: level.code });
    const changed = () => fail({ code: 'changed-since-read' as const });
    // The level as the screen read it: the same divisions and teams, at the same versions.
    const readDivisions = new Map(input.divisions.map((d) => [d.divisionId, d.version]));
    if (
      readDivisions.size !== level.divisions.length ||
      level.divisions.some((d) => readDivisions.get(d.id) !== d.version)
    ) {
      return changed();
    }
    const readTeams = new Map(input.teams.map((t) => [t.teamId, t.version]));
    if (
      readTeams.size !== level.teams.length ||
      level.teams.some((t) => readTeams.get(t.row.teamId) !== t.version)
    ) {
      return changed();
    }
    const target = new Map<string, number>();
    for (const [index, g] of input.groups.entries()) {
      if (g.divisionId !== null && !readDivisions.has(g.divisionId)) return changed();
      for (const teamId of g.teamIds) {
        if (!readTeams.has(teamId) || target.has(teamId)) return changed();
        target.set(teamId, index);
      }
    }
    const moving = level.teams.filter((t) => {
      const index = target.get(t.row.teamId);
      if (index === undefined) return false;
      const to = input.groups[index]?.divisionId ?? null;
      return to === null || to !== t.row.divisionId;
    });
    // A team with games stays where it is (S-326): one given a game since refuses it all.
    if (moving.some((t) => t.hasGames)) return fail({ code: 'team-has-games' });
    // The new divisions, after the level's own in order; none is ever deleted.
    const created: string[] = [];
    const divisionOf: string[] = [];
    let sort = Math.max(0, ...level.divisions.map((d) => d.sort));
    for (const g of input.groups) {
      if (g.divisionId !== null) {
        if (!(await tx.teams.lockDivisionShared(g.divisionId))) return changed();
        divisionOf.push(g.divisionId);
        continue;
      }
      sort += 1;
      const made = await tx.divisions.create({
        seasonId: input.seasonId,
        parentDivisionId: input.parentDivisionId,
        name: g.name ?? '',
        color: null,
        sort,
      });
      if (made === 'name-taken') return fail({ code: 'division-name-taken' });
      created.push(made);
      divisionOf.push(made);
    }
    const moves: string[] = [];
    for (const t of moving) {
      const to = divisionOf[target.get(t.row.teamId) ?? -1];
      if (to === undefined || to === t.row.divisionId) continue;
      const saved = await tx.teams.update(t.row.teamId, { divisionId: to }, t.version);
      if (typeof saved !== 'number') return changed();
      moves.push(`${t.row.teamId}>${to}`);
    }
    await recordActivity(tx, context, {
      action: 'leagues.apply_division_suggestion',
      target: { type: 'season', id: input.seasonId },
      details: { moved: moves.join(','), count: moves.length, created: created.length },
    });
    return ok({ moved: moves.length, created });
  },
});
