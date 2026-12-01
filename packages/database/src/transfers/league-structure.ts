// A league's structure (districts and their member schools) loaded from a file the
// founder keeps OUTSIDE the repository, for the association demo (step 2.271, T-880).
// The file names districts and schools only: no people, no games. Each district becomes a
// division of the league's current season, each school a team in it, through the
// product's own commands (`leagues.create_division`, `teams.create_team`), acting as the
// `--as` account. A dry run changes nothing and says what it would make. Running it again
// makes only what is not there yet (found by name in that season), so a run cut off
// part-way is carried on by the next one.
//
// Where it runs: a database folder on this computer (`loadLeagueStructureInFolder`, never
// an address), the tests' PGlite, or, with --hosted (step 2.271 part 2, T-883), a hosted
// target the script opens and guards as the source transfer's (SourceTransferWhere).
// Made-up data only in the repository (T-201).
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import {
  createDivision,
  createTeam,
  eventHandlers,
  hasPermission,
  shortNameOf,
  systemClock,
  type Clock,
  type CommandContext,
  type CommandDeps,
  type LeaguesTx,
  type StandingsTx,
  type TeamsTx,
} from '@srleagues/core';
import { z } from 'zod';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { settingUpTransaction } from './setting-up-transaction.ts';
import { isDatabaseAddress } from './transfer-in-folder.ts';
import { sessionOf, type SourceTransferWhere } from './source-transfer.ts';
import {
  accessStore,
  activityLogStore,
  divisionsStore,
  gamesStore,
  jobsStore,
  leaguesStore,
  peopleStore,
  schedulingStore,
  scoringSessionsStore,
  standingsStore,
  teamsStore,
} from '../stores/index.ts';

/** The file's shape: districts, each with the names of its member schools. */
const structureFile = z
  .object({
    districts: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(120),
            schools: z.array(z.string().trim().min(1).max(120)).max(200),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export type LeagueStructure = z.infer<typeof structureFile>;

/** Why nothing was done: what it was told to find is not there, or the file is wrong. */
export type LeagueStructureProblem =
  | { readonly kind: 'address-not-allowed' }
  | { readonly kind: 'no-database' }
  | { readonly kind: 'file-missing' }
  | { readonly kind: 'file-not-json' }
  /** The file is JSON but not the shape; `where` names the first wrong place. */
  | { readonly kind: 'file-wrong-shape'; readonly where: string }
  /** The same school or district is named twice in the file. */
  | { readonly kind: 'file-names-twice'; readonly name: string }
  | { readonly kind: 'league-not-found' }
  | { readonly kind: 'no-current-season' }
  | { readonly kind: 'account-not-found' }
  | { readonly kind: 'not-allowed' };

export type StructureItem = {
  readonly name: string;
  /** For a school, its district's name; for a district, null. */
  readonly district: string | null;
  /** Found in the season already, by name: left as it is. */
  readonly there: boolean;
};

export type StructureRefusal = {
  readonly name: string;
  readonly district: string | null;
  /** The command's own error code, or `skipped` when its district was not made. */
  readonly code: string;
};

export type LeagueStructureOutcome =
  | { readonly ok: false; readonly problem: LeagueStructureProblem }
  | {
      readonly ok: true;
      readonly seasonName: string;
      readonly districts: readonly StructureItem[];
      readonly schools: readonly StructureItem[];
      /** Null for a dry run. */
      readonly report: {
        readonly madeDistricts: number;
        readonly madeSchools: number;
        readonly refused: readonly StructureRefusal[];
      } | null;
    };

/** The work and where: a PGlite, or an opened hosted target (the caller closes it). */
export type LeagueStructureOptions = SourceTransferWhere & LeagueStructureWork;

/** What the load is told, wherever it runs. */
export type LeagueStructureWork = {
  /** The structure file (JSON), kept outside the repository. */
  readonly file: string;
  /** The league's short name. */
  readonly league: string;
  /** The email of the league's owner or an admin the load acts as. */
  readonly actorEmail: string;
  /** True: say what it would make, change nothing. */
  readonly dryRun: boolean;
  readonly clock?: Clock;
};

/** Reads and checks the structure file. */
export async function readLeagueStructure(
  file: string,
): Promise<{ ok: true; value: LeagueStructure } | { ok: false; problem: LeagueStructureProblem }> {
  if (!existsSync(file)) return { ok: false, problem: { kind: 'file-missing' } };
  let json: unknown;
  try {
    json = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return { ok: false, problem: { kind: 'file-not-json' } };
  }
  const parsed = structureFile.safeParse(json);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      problem: { kind: 'file-wrong-shape', where: (issue?.path ?? []).join('.') || '(top)' },
    };
  }
  const seen = new Set<string>();
  for (const name of [
    ...parsed.data.districts.map((d) => `district:${d.name.toLowerCase()}`),
    ...parsed.data.districts.flatMap((d) => d.schools.map((s) => `school:${s.toLowerCase()}`)),
  ]) {
    if (seen.has(name)) {
      return {
        ok: false,
        problem: { kind: 'file-names-twice', name: name.slice(name.indexOf(':') + 1) },
      };
    }
    seen.add(name);
  }
  return { ok: true, value: parsed.data };
}

type Tx = LeaguesTx & TeamsTx & StandingsTx;

/** The transaction the commands run in: each write also marks the league set up. */
export function structureDeps(db: DatabaseHandle, clock: Clock): CommandDeps<Tx> {
  return {
    transaction: settingUpTransaction(db, (scope: LeagueScope) => ({
      jobs: jobsStore(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
      leagues: leaguesStore(scope),
      divisions: divisionsStore(scope),
      scheduling: schedulingStore(scope),
      games: gamesStore(scope),
      scoringSessions: scoringSessionsStore(scope),
      standings: standingsStore(scope),
      teams: teamsStore(scope),
      people: peopleStore(scope),
      clock,
    })),
    events: eventHandlers,
    log: () => {},
    now: () => clock.now(),
  };
}

const lower = (text: string) => text.trim().toLowerCase();

/** Finds the league, its current season and the account, then plans and (unless dry) makes. */
export async function loadLeagueStructure(
  options: LeagueStructureOptions,
): Promise<LeagueStructureOutcome> {
  const session = sessionOf(options);
  const read = await readLeagueStructure(options.file);
  if (!read.ok) return read;
  const league = (
    await session.query<{ id: string }>(
      'select id from leagues where slug = $1 and deleted_at is null',
      [options.league],
    )
  ).rows[0];
  if (league === undefined) return { ok: false, problem: { kind: 'league-not-found' } };
  const season = (
    await session.query<{ id: string; name: string }>(
      `select id, name from seasons
       where league_id = $1 and is_current and deleted_at is null
       order by created_at limit 1`,
      [league.id],
    )
  ).rows[0];
  if (season === undefined) return { ok: false, problem: { kind: 'no-current-season' } };
  const account = (
    await session.query<{ id: string }>('select id from accounts where lower(email) = lower($1)', [
      options.actorEmail,
    ])
  ).rows[0];
  if (account === undefined) return { ok: false, problem: { kind: 'account-not-found' } };

  const clock = options.clock ?? systemClock;
  const db =
    options.pglite !== undefined
      ? createDatabase({ kind: 'pglite', pglite: options.pglite })
      : options.on.db;
  try {
    const context: CommandContext = {
      leagueId: league.id,
      accountId: account.id,
      requestId: 'league-structure',
    };
    // Checked before anything of the league is read for the plan.
    const allowed = await withTransaction(
      db,
      { leagueId: league.id, accountId: account.id },
      async (scope) => {
        const tx = { jobs: jobsStore(scope), access: accessStore(scope) };
        return (
          (await hasPermission(context, tx, 'divisions.manage')) &&
          (await hasPermission(context, tx, 'teams.manage'))
        );
      },
    );
    if (!allowed) return { ok: false, problem: { kind: 'not-allowed' } };

    const existing = async () => {
      const divisions = (
        await session.query<{ id: string; name: string }>(
          `select id, name from divisions
           where league_id = $1 and season_id = $2 and deleted_at is null`,
          [league.id, season.id],
        )
      ).rows;
      const teams = (
        await session.query<{ name: string; slug: string }>(
          `select name, slug from teams
           where league_id = $1 and season_id = $2 and deleted_at is null`,
          [league.id, season.id],
        )
      ).rows;
      return {
        divisionIdOf: new Map(divisions.map((d) => [lower(d.name), d.id])),
        teamNames: new Set(teams.map((t) => lower(t.name))),
        slugs: new Set(teams.map((t) => t.slug)),
      };
    };
    const before = await existing();
    const structure = read.value;
    const districts = structure.districts.map((d) => ({
      name: d.name,
      district: null,
      there: before.divisionIdOf.has(lower(d.name)),
    }));
    const schools = structure.districts.flatMap((d) =>
      d.schools.map((name) => ({
        name,
        district: d.name,
        there: before.teamNames.has(lower(name)),
      })),
    );
    if (options.dryRun) {
      return { ok: true, seasonName: season.name, districts, schools, report: null };
    }

    const deps = structureDeps(db, clock);
    const refused: StructureRefusal[] = [];
    let madeDistricts = 0;
    let madeSchools = 0;
    const divisionIdOf = new Map(before.divisionIdOf);
    const slugs = new Set(before.slugs);
    for (const [at, d] of structure.districts.entries()) {
      if (divisionIdOf.has(lower(d.name))) continue;
      const r = await createDivision(
        context,
        { seasonId: season.id, name: d.name, sort: at + 1 },
        deps,
      );
      if (r.ok) {
        divisionIdOf.set(lower(d.name), r.value.divisionId);
        madeDistricts += 1;
      } else refused.push({ name: d.name, district: null, code: r.error.code });
    }
    const teamNames = new Set(before.teamNames);
    for (const d of structure.districts) {
      const divisionId = divisionIdOf.get(lower(d.name));
      for (const name of d.schools) {
        if (teamNames.has(lower(name))) continue;
        if (divisionId === undefined) {
          refused.push({ name, district: d.name, code: 'skipped' });
          continue;
        }
        const base = shortNameOf(name);
        let shortName = base;
        for (let n = 2; slugs.has(shortName); n += 1) {
          shortName = `${base.slice(0, 56).replace(/-+$/g, '')}-${n}`;
        }
        const r = await createTeam(
          context,
          { seasonId: season.id, name, shortName, divisionId },
          deps,
        );
        if (r.ok) {
          slugs.add(shortName);
          teamNames.add(lower(name));
          madeSchools += 1;
        } else refused.push({ name, district: d.name, code: r.error.code });
      }
    }
    return {
      ok: true,
      seasonName: season.name,
      districts,
      schools,
      report: { madeDistricts, madeSchools, refused },
    };
  } finally {
    if (options.pglite !== undefined) await db.close();
  }
}

/** The same, on a database folder on this computer; never an address (T-201). */
export async function loadLeagueStructureInFolder(
  databaseFolder: string,
  options: LeagueStructureWork,
): Promise<LeagueStructureOutcome> {
  if (isDatabaseAddress(databaseFolder)) {
    return { ok: false, problem: { kind: 'address-not-allowed' } };
  }
  const folder = path.resolve(databaseFolder);
  if (!existsSync(path.join(folder, 'PG_VERSION'))) {
    return { ok: false, problem: { kind: 'no-database' } };
  }
  const pglite = new PGlite(folder);
  try {
    return await loadLeagueStructure({ ...options, pglite });
  } finally {
    await pglite.close();
  }
}
