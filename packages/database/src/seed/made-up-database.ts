// A database of made-up data, in memory, for running the apps on one computer and for
// their tests (T-195, T-201): every migration applied, the made-up seed leagues loaded,
// and then logged in as a login role fit for the app (T-60): a member of app_user (and of
// sign_in_store, record 052) that is not a superuser and owns nothing, as a hosted login
// is meant to be. So the app's
// start-up check (checkLoginRole) passes here for the same reasons it must pass on a
// hosted database, and the app's queries run as that login, not as the superuser.
// That shows the app needs no more than the login's powers; it is not a wall. The
// session was opened by the superuser, so SQL run on it could switch back (`set
// session authorization postgres`), which a hosted login cannot do.
//
// It takes nothing and opens no address, so it cannot reach a real database. It is
// gone when closed: nothing is written to disk.
import { PGlite } from '@electric-sql/pglite';
import type { Audience } from '@srleagues/core';
import type { DatabaseSource } from '../db/create-database.ts';
import { applyMigrations } from '../migrations/apply-migrations.ts';
import { pgliteDriver } from '../migrations/pglite-driver.ts';
import { seedLeaguesInto } from './seed-leagues.ts';
import { putSeedSeasonsUnderWay } from './seed-season-under-way.ts';
import { seedDemoLeagueInto } from './seed-demo-league.ts';
import { addSeedSchools } from './seed-schools.ts';
import { addSeedTrackedGames } from './seed-tracked-games.ts';
import type { SimulationOptions } from './simulate-league-plan.ts';
import { checkSimulatedLeague, type SimulationReport } from './simulate-league-check.ts';
import { simulateLeagueInto, type PlayedLeague } from './simulate-league.ts';
import { simulateAssociationInto, type AssociationOptions } from './simulate-association.ts';
import {
  transferIntoDraftLeague,
  type ExportToTransfer,
  type TransferIntoDraft,
} from './transfer-into-draft-league.ts';

/** The login role a made-up database is used as. */
export const madeUpLoginRole = 'made_up_app_login';

export type MadeUpLeague = {
  readonly slug: string;
  readonly leagueId: string;
  readonly ownerAccountId: string;
};

export type MadeUpDatabase = {
  /** For createDatabase, and for anything else that takes a database. */
  readonly source: DatabaseSource;
  /** The seed leagues it holds. */
  readonly leagues: readonly MadeUpLeague[];
  /** The simulated league, when `simulate` asked for one. */
  readonly simulated?: PlayedLeague;
  /** The simulated league's self-check (the command's seven checks), run once it is played. */
  readonly simulatedReport?: SimulationReport;
  /**
   * The simulated association, when `association` asked for one (step 2.294): each season
   * played (the first league's two programs, then each other league), with its check.
   */
  readonly association?: {
    readonly played: readonly PlayedLeague[];
    readonly reports: readonly SimulationReport[];
    readonly seconds: number;
  };
  /** How the source export went in, when `sourceExport` gave one (step 2.260). */
  readonly transferred?: TransferIntoDraft;
  /** Ends it; everything in it is gone. */
  readonly close: () => Promise<void>;
};

export type MadeUpOptions = {
  /** Seed leagues, by short name, to put in the bin once loaded: for tests of the bin. */
  readonly inBin?: readonly string[];
  /**
   * Seed leagues, by short name, told another audience once loaded (who plays: adult,
   * youth or mixed, R-15): for the name scans of a league of mixed ages (T-81).
   */
  readonly audiences?: Readonly<Record<string, Audience>>;
  /**
   * Each seed league's season opened, with a published schedule and a result
   * (seed-season-under-way.ts): what the web app runs on locally, so its public pages
   * have something to show. Off by default: the seeded season is still being set up.
   */
  readonly underWay?: boolean;
  /**
   * With `underWay`: each seed league's venue and one game scored live through the
   * tracker as well (seed-tracked-games.ts), as `npm run seed` loads them and the web app
   * runs on them. Off by default: the database tests here start from the season under way
   * alone.
   */
  readonly tracked?: boolean;
  /**
   * The seed's demo-shaped league as well (seed-demo-league.ts): a large league's one
   * program, its districts and teams, every game final, one team's tracked. Off by
   * default: it takes some seconds to load.
   */
  readonly demo?: boolean;
  /**
   * A simulated league of that size as well, its season played to the end
   * (simulate-league.ts, step 2.236): for reading its pages through the web app's ports.
   */
  readonly simulate?: SimulationOptions;
  /**
   * A made-up association of school leagues of that size as well, owned by one person
   * (simulate-association.ts, step 2.294), each league played and checked.
   */
  readonly association?: AssociationOptions;
  /**
   * A source export brought into a draft league of its own by the source transfer itself
   * (transfer-into-draft-league.ts, step 2.260): for looking at a practice transfer.
   */
  readonly sourceExport?: ExportToTransfer;
  /**
   * Whose login it is (step 2.209 part 2): 'worker' also holds queue_owner, as a hosted
   * worker's login does (record 053), so the worker's beat may be written (T-680). Default
   * 'website', which never holds it (checkLoginRole).
   */
  readonly as?: 'website' | 'worker';
  /** That many made-up schools, each with a team, in every current season (step 2.354). */
  readonly schools?: number;
};

/** Opens a new made-up database in memory. Close it when done. */
export async function madeUpDatabase(options: MadeUpOptions = {}): Promise<MadeUpDatabase> {
  const pglite = new PGlite();
  try {
    const run = await applyMigrations(pgliteDriver(pglite));
    if (!run.ok) throw new Error(`The made-up database could not be built: ${run.error.code}.`);
    await seedLeaguesInto(pglite);
    if (options.underWay === true) await putSeedSeasonsUnderWay(pglite);
    if (options.underWay === true && options.tracked === true) await addSeedTrackedGames(pglite);
    if (options.demo === true) await seedDemoLeagueInto(pglite);
    if (options.schools !== undefined) await addSeedSchools(pglite, options.schools);
    const simulated =
      options.simulate === undefined
        ? undefined
        : await simulateLeagueInto(pglite, options.simulate);
    // Checked as the command checks it, while the session may still read every row.
    const simulatedReport =
      simulated === undefined ? undefined : await checkSimulatedLeague(pglite, simulated);
    const played =
      options.association === undefined
        ? undefined
        : await simulateAssociationInto(pglite, options.association);
    const association =
      played === undefined
        ? undefined
        : {
            played: played.played,
            seconds: played.seconds,
            reports: await checkEach(pglite, played.played),
          };
    const transferred =
      options.sourceExport === undefined
        ? undefined
        : await transferIntoDraftLeague(pglite, options.sourceExport);
    for (const [slug, audience] of Object.entries(options.audiences ?? {})) {
      const told = await pglite.query('update leagues set audience = $2 where slug = $1', [
        slug,
        audience,
      ]);
      if (told.affectedRows !== 1) {
        throw new Error('The made-up database has no seed league of one of those short names.');
      }
    }
    const inBin = options.inBin ?? [];
    if (inBin.length > 0) {
      const binned = await pglite.query(
        'update leagues set deleted_at = now() where slug = any($1::text[])',
        [inBin],
      );
      if (binned.affectedRows !== new Set(inBin).size) {
        throw new Error('The made-up database has no seed league of one of those short names.');
      }
    }
    const { rows } = await pglite.query<MadeUpLeague>(
      `select slug, id as "leagueId", owner_account_id as "ownerAccountId"
       from leagues order by slug`,
    );
    // From here on the session is the fit login, no longer the superuser that built it.
    await pglite.exec(`
      create role ${madeUpLoginRole} login nosuperuser nocreatedb nocreaterole nobypassrls;
      grant app_user to ${madeUpLoginRole};
      grant sign_in_store to ${madeUpLoginRole};
      ${options.as === 'worker' ? `grant queue_owner to ${madeUpLoginRole};` : ''}
      set session authorization ${madeUpLoginRole};
    `);
    return {
      source: { kind: 'pglite', pglite },
      leagues: Object.freeze(rows.map((row) => Object.freeze({ ...row }))),
      ...(simulated === undefined ? {} : { simulated }),
      ...(simulatedReport === undefined ? {} : { simulatedReport }),
      ...(association === undefined ? {} : { association }),
      ...(transferred === undefined ? {} : { transferred }),
      close: () => pglite.close(),
    };
  } catch (error) {
    await pglite.close();
    throw error;
  }
}

/** Each season's check, one after another on the one database. */
async function checkEach(
  pglite: PGlite,
  played: readonly PlayedLeague[],
): Promise<SimulationReport[]> {
  const reports: SimulationReport[] = [];
  for (const season of played) reports.push(await checkSimulatedLeague(pglite, season));
  return reports;
}
