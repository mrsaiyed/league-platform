// A fresh database with every migration in supabase/migrations applied, and small
// helpers that make the made-up rows the schema tests need.
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { expect } from 'vitest';
import { applyMigrations, pgliteDriver } from '../migrations/index.ts';

// `Sql`, `one` and `unique` live in a file without vitest, so a script can seed with them.
import { one, unique, type Sql } from '../seed/seed-sql.ts';
export { one, unique, type Sql };

/** Opens an in-memory database and applies every migration. Throws if one fails. */
export async function freshSchema(): Promise<PGlite> {
  const db = new PGlite();
  const run = await applyMigrations(pgliteDriver(db));
  if (!run.ok) throw new Error(`migrations failed: ${run.error.code}: ${run.error.message}`);
  return db;
}

/** The first row of a query; throws when there is none. */

/** Makes an account and returns its id. */
export async function newAccount(db: Sql, email = `${unique('person')}@example.test`) {
  const row = await one<{ id: string }>(
    db,
    'insert into accounts (email, display_name) values ($1, $2) returning id',
    [email, 'Made-up Person'],
  );
  return row.id;
}

export type MadeLeague = { leagueId: string; ownerId: string; defaultProgramId: string };

/** Makes a league and its default program in one transaction, as the leagues command will. */
/**
 * Makes `accountId` the league's owner the one way 0042 allows (O-7, T-707): a league-wide
 * admin (granted if it is not one), named by an open offer, the same update clearing it.
 */
export async function handLeagueTo(db: PGlite, leagueId: string, accountId: string): Promise<void> {
  await db.query(
    `insert into role_grants (league_id, account_id, role, scope_type)
     select $1, $2, 'admin', 'league'
     where not exists (
       select 1 from role_grants g
       where g.league_id = $1 and g.account_id = $2 and g.role = 'admin'
         and g.scope_type = 'league' and g.revoked_at is null
     )`,
    [leagueId, accountId],
  );
  await db.query(
    `update leagues set ownership_offered_to_account_id = $2, ownership_offered_at = now(),
       ownership_offer_owner_stays_admin = true where id = $1`,
    [leagueId, accountId],
  );
  await db.query(
    `update leagues set owner_account_id = $2, ownership_offered_to_account_id = null,
       ownership_offered_at = null, ownership_offer_owner_stays_admin = null where id = $1`,
    [leagueId, accountId],
  );
}

export async function newLeague(db: PGlite, slug = unique('league')): Promise<MadeLeague> {
  const ownerId = await newAccount(db);
  return db.transaction(async (tx) => {
    const league = await one<{ id: string }>(
      tx,
      `insert into leagues (slug, name, time_zone, audience, listed, owner_account_id, contact_email)
       values ($1, 'Made-up League', 'America/Chicago', 'adult', true, $2, 'hello@example.test')
       returning id`,
      [slug, ownerId],
    );
    const program = await one<{ id: string }>(
      tx,
      `insert into programs (league_id, slug, name, sport_key, is_default)
       values ($1, 'main', 'Main', 'basketball', true) returning id`,
      [league.id],
    );
    return { leagueId: league.id, ownerId, defaultProgramId: program.id };
  });
}

/**
 * Adds a non-default program to a league and returns its id: a basketball one, as the
 * default program, since a sport with no tracker takes the final score only (step 2.291,
 * T-934) and the tests that add one score its games live and as box scores.
 */
export async function newProgram(db: Sql, leagueId: string, slug = unique('program')) {
  const row = await one<{ id: string }>(
    db,
    `insert into programs (league_id, slug, name, sport_key)
     values ($1, $2, 'Made-up Program', 'basketball') returning id`,
    [leagueId, slug],
  );
  return row.id;
}

/** Adds a season to a program and returns its id. */
export async function newSeason(
  db: Sql,
  leagueId: string,
  programId: string,
  options: { slug?: string; isCurrent?: boolean } = {},
) {
  const row = await one<{ id: string }>(
    db,
    `insert into seasons (league_id, program_id, slug, name, is_current)
     values ($1, $2, $3, 'Made-up Season', $4) returning id`,
    [leagueId, programId, options.slug ?? unique('season'), options.isCurrent ?? false],
  );
  return row.id;
}

/** Adds a division to a season (under `parentId` if given) and returns its id. */
export async function newDivision(
  db: Sql,
  leagueId: string,
  seasonId: string,
  options: { name?: string; parentId?: string } = {},
) {
  const row = await one<{ id: string }>(
    db,
    `insert into divisions (league_id, season_id, parent_division_id, name)
     values ($1, $2, $3, $4) returning id`,
    [leagueId, seasonId, options.parentId ?? null, options.name ?? unique('Division')],
  );
  return row.id;
}

/** Adds a venue to a league and returns its id. */
export async function newVenue(db: Sql, leagueId: string, name = unique('Venue')) {
  const row = await one<{ id: string }>(
    db,
    'insert into venues (league_id, name) values ($1, $2) returning id',
    [leagueId, name],
  );
  return row.id;
}

/** Adds a court to a venue and returns its id. */
export async function newCourt(db: Sql, leagueId: string, venueId: string, name = unique('Court')) {
  const row = await one<{ id: string }>(
    db,
    'insert into courts (league_id, venue_id, name) values ($1, $2, $3) returning id',
    [leagueId, venueId, name],
  );
  return row.id;
}

/** Adds a person to a league and returns their id. */
export async function newPerson(
  db: Sql,
  leagueId: string,
  options: { firstName?: string; lastName?: string; profileId?: string } = {},
) {
  const row = await one<{ id: string }>(
    db,
    `insert into people (league_id, first_name, last_name, profile_id)
     values ($1, $2, $3, $4) returning id`,
    [
      leagueId,
      options.firstName ?? 'Made-up',
      options.lastName ?? unique('Player'),
      options.profileId ?? null,
    ],
  );
  return row.id;
}

/** Adds a team to a season (in `divisionId` if given) and returns its id. */
export async function newTeam(
  db: Sql,
  leagueId: string,
  seasonId: string,
  options: { slug?: string; name?: string; divisionId?: string; lineageId?: string } = {},
) {
  const row = await one<{ id: string }>(
    db,
    `insert into teams (league_id, season_id, division_id, slug, name, stats_visibility, lineage_id)
     values ($1, $2, $3, $4, $5, 'everyone', coalesce($6::uuid, public.uuid_v7())) returning id`,
    [
      leagueId,
      seasonId,
      options.divisionId ?? null,
      options.slug ?? unique('team'),
      options.name ?? unique('Team'),
      options.lineageId ?? null,
    ],
  );
  return row.id;
}

/** Puts a person on a team and returns the roster entry's id. */
export async function newRosterEntry(
  db: Sql,
  leagueId: string,
  teamId: string,
  personId: string,
  options: { jersey?: string | null; role?: string } = {},
) {
  const row = await one<{ id: string }>(
    db,
    `insert into roster_entries (league_id, team_id, person_id, jersey_number, role)
     values ($1, $2, $3, $4, $5) returning id`,
    [leagueId, teamId, personId, options.jersey ?? null, options.role ?? 'player'],
  );
  return row.id;
}

/** Adds a season's regular-season stage and returns its id. */
export async function newStage(
  db: Sql,
  leagueId: string,
  seasonId: string,
  name = 'Regular season',
) {
  const row = await one<{ id: string }>(
    db,
    'insert into stages (league_id, season_id, name) values ($1, $2, $3) returning id',
    [leagueId, seasonId, name],
  );
  return row.id;
}

/** Adds a round to a season and returns its id. */
export async function newRound(db: Sql, leagueId: string, seasonId: string, roundNumber: number) {
  const row = await one<{ id: string }>(
    db,
    'insert into rounds (league_id, season_id, number) values ($1, $2, $3) returning id',
    [leagueId, seasonId, roundNumber],
  );
  return row.id;
}

/** A game's place and teams, and any columns to set besides. */
export type GameOptions = {
  leagueId: string;
  seasonId: string;
  stageId: string;
  homeTeamId: string;
  awayTeamId: string;
  /** Further columns and their values, such as `{ status: 'final', home_score: 50 }`. */
  columns?: Record<string, unknown>;
};

/** The rules a started test game is played under, unless `columns` gives its own. */
export const gameRules = '{"version": 1, "periods": 2}';

/**
 * Adds a game (scheduled, final score only, unless `columns` says otherwise) and
 * returns its id. A live, final or forfeited game gets `gameRules` as its format
 * unless `columns` names one (games_format_when_started).
 */
export async function newGame(db: Sql, game: GameOptions) {
  const started = ['live', 'final', 'forfeit'].includes(String(game.columns?.status));
  const columns: Record<string, unknown> = {
    league_id: game.leagueId,
    season_id: game.seasonId,
    stage_id: game.stageId,
    home_team_id: game.homeTeamId,
    away_team_id: game.awayTeamId,
    capture_mode: 'final',
    ...(started ? { format: gameRules } : {}),
    ...game.columns,
  };
  const names = Object.keys(columns);
  const row = await one<{ id: string }>(
    db,
    `insert into games (${names.join(', ')})
     values (${names.map((_, k) => `$${k + 1}`).join(', ')}) returning id`,
    Object.values(columns),
  );
  return row.id;
}

/** Which league and account a transaction is for (T-61). Missing means not set. */
export type AppContext = { league?: string; account?: string };

/**
 * Runs `work` in one transaction as the app's restricted role (app_user, T-60),
 * with the league and account set for that transaction only, as the app does.
 */
export function asApp<T>(
  db: PGlite,
  context: AppContext,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query('set local role app_user');
    if (context.league !== undefined) {
      await tx.query("select set_config('app.league_id', $1, true)", [context.league]);
    }
    if (context.account !== undefined) {
      await tx.query("select set_config('app.account_id', $1, true)", [context.account]);
    }
    return work(tx);
  });
}

/** PostgreSQL error codes the tests expect. */
export const refused = {
  unique: { code: '23505' },
  check: { code: '23514' },
  foreignKey: { code: '23503' },
  notNull: { code: '23502' },
  restrict: { code: '23001' },
  /** The role lacks the privilege, or must own the object. */
  privilege: { code: '42501' },
  /** A written row fails a row-level security policy (WITH CHECK). */
  policy: { code: '42501', message: expect.stringContaining('row-level security') },
} as const;
