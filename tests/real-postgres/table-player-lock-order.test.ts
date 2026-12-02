// The two waits step 2.71's confirming look feared could turn into a deadlock, on two
// real connections (step 2.278). PGlite has one session, so only here can two saves meet.
// Each side runs the app's own queries through app_login.
//
// (a) "Allowed, no review": a tracker batch adds a player who counts as confirmed (0015
// takes the season's jersey lock) and then renumbers walk-up E; an admin's Confirm of E
// at the same moment. The Confirm now takes the jersey lock before E's row, the order
// the batch takes them in, so it waits for the batch, which then finishes.
// (a2) The other tap order: the batch renames walk-up E first, then adds a confirmed
// player. A rename takes the jersey lock before E too (lock-entry-jerseys.ts, fix 1), so
// the Confirm again waits for the jersey lock and holds nothing the batch wants.
// (b) The admin's bin of a walk-up locks the team's games in id order; a publication
// that bins many games now locks them in id order too, so while it waits for one game
// it holds none after it.
// (c) The same for a publication's removal of rounds (delete-rounds.ts): the binned games
// that lose their round are locked in id order before the one update of them all.
// A case whose second side did not wait fails by name ("did not race").
import {
  binPublishedGames,
  changeTablePlayer,
  deleteRounds,
  insertTablePlayer,
  lockTeamGames,
  reviewTablePlayer,
  withTransaction,
  type PostgresDriver,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const db = appDatabase(3);
let owner: PostgresDriver;

beforeAll(async () => {
  owner = await ownerSession();
}, 120_000);
afterAll(async () => {
  await owner.close();
  await db.close();
});

/** True once exactly one other session waits on a lock held by exactly one; false after 10 s. */
async function theTwoMet(): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ waiting: number; held: number }>(
      `select pid as waiting, cardinality(pg_blocking_pids(pid)) as held
       from (select distinct l.pid from pg_locks l
             where not l.granted and l.pid <> pg_backend_pid()) w`,
    );
    const only = row.rows.length === 1 ? row.rows[0]! : undefined;
    if (only !== undefined && only.held === 1) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

function gate() {
  let reached: () => void = () => {};
  const locked = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { reached, locked, open, opened };
}

const one = async <T>(text: string, values: unknown[]) =>
  (await owner.query<T>(text, values)).rows[0]!;

/** A made-up league's season with a stage, and a way to make teams and games in it. */
async function madeUpSeason() {
  const leagueId = await makeMadeUpLeague(`locks-${fresh()}`);
  const facts = await one<{ season: string; owner: string }>(
    `select s.id as season, l.owner_account_id as owner
     from public.seasons s join public.leagues l on l.id = s.league_id
     where s.league_id = $1 limit 1`,
    [leagueId],
  );
  const stage = (
    await one<{ id: string }>(
      `insert into public.stages (league_id, season_id, name) values ($1, $2, 'Made-up stage')
       returning id`,
      [leagueId, facts.season],
    )
  ).id;
  const team = async () =>
    (
      await one<{ id: string }>(
        `insert into public.teams (league_id, season_id, slug, name, stats_visibility, lineage_id)
         values ($1, $2, $3, $4, 'everyone', public.uuid_v7()) returning id`,
        [leagueId, facts.season, `team-${fresh()}`, `Made-up Team ${fresh()}`],
      )
    ).id;
  const game = async (home: string, away: string, id?: string) =>
    (
      await one<{ id: string }>(
        `insert into public.games (id, league_id, season_id, stage_id, home_team_id, away_team_id, capture_mode)
         values (coalesce($6::uuid, public.uuid_v7()), $1, $2, $3, $4, $5, 'final') returning id`,
        [leagueId, facts.season, stage, home, away, id ?? null],
      )
    ).id;
  const context = { leagueId, accountId: facts.owner };
  return { leagueId, seasonId: facts.season, context, team, game };
}

describe('the locks of players added at the scorer’s table, on real Postgres', () => {
  it('(a) a batch adding a confirmed player then renumbering a walk-up, and an admin confirming that walk-up: both finish', async () => {
    const s = await madeUpSeason();
    const home = await s.team();
    const gameId = await s.game(home, await s.team());
    const walkUp = await one<{ id: string }>(
      `insert into public.people (league_id, first_name, last_name) values ($1, '', '') returning id`,
      [s.leagueId],
    );
    const entry = await one<{ id: string }>(
      `insert into public.roster_entries
         (league_id, team_id, person_id, role, sort, jersey_number, added_at_game_id, needs_review)
       values ($1, $2, $3, 'player', 0, '12', $4, true) returning id`,
      [s.leagueId, home, walkUp.id, gameId],
    );
    const held = gate();
    const batch = withTransaction(db, s.context, async (scope) => {
      const added = await insertTablePlayer(scope, {
        personId: randomUUID(),
        teamId: home,
        gameId,
        jerseyNumber: '7',
        firstName: 'Made-up',
        lastName: 'Walker',
        needsReview: false,
      });
      held.reached();
      await held.opened;
      return {
        added,
        changed: await changeTablePlayer(scope, entry.id, walkUp.id, { jerseyNumber: '13' }),
      };
    });
    await held.locked;
    const confirm = withTransaction(db, s.context, (scope) =>
      reviewTablePlayer(scope, entry.id, 1, { confirm: true }),
    );
    const met = await theTwoMet();
    held.open();
    const [batchDone, confirmDone] = await Promise.allSettled([batch, confirm]);
    expect(met, 'did not race').toBe(true);
    expect(batchDone).toEqual({
      status: 'fulfilled',
      value: { added: 'added', changed: 'changed' },
    });
    // The Confirm waited for the batch, then found the entry moved on: the admin is asked
    // to open the list again, and #13 still waits for review.
    expect(confirmDone).toEqual({ status: 'fulfilled', value: undefined });
    const after = await one<{ jersey_number: string; needs_review: boolean }>(
      'select jersey_number, needs_review from public.roster_entries where id = $1',
      [entry.id],
    );
    expect(after).toEqual({ jersey_number: '13', needs_review: true });
  }, 60_000);

  it('(a2) a batch renaming a walk-up then adding a confirmed player, and an admin confirming that walk-up: both finish', async () => {
    const s = await madeUpSeason();
    const home = await s.team();
    const gameId = await s.game(home, await s.team());
    const walkUp = await one<{ id: string }>(
      `insert into public.people (league_id, first_name, last_name) values ($1, '', '') returning id`,
      [s.leagueId],
    );
    const entry = await one<{ id: string }>(
      `insert into public.roster_entries
         (league_id, team_id, person_id, role, sort, jersey_number, added_at_game_id, needs_review)
       values ($1, $2, $3, 'player', 0, '12', $4, true) returning id`,
      [s.leagueId, home, walkUp.id, gameId],
    );
    const held = gate();
    const batch = withTransaction(db, s.context, async (scope) => {
      const changed = await changeTablePlayer(scope, entry.id, walkUp.id, {
        firstName: 'Made-up',
        lastName: 'Renamed',
      });
      held.reached();
      await held.opened;
      return {
        changed,
        added: await insertTablePlayer(scope, {
          personId: randomUUID(),
          teamId: home,
          gameId,
          jerseyNumber: '7',
          firstName: 'Made-up',
          lastName: 'Walker',
          needsReview: false,
        }),
      };
    });
    await held.locked;
    const confirm = withTransaction(db, s.context, (scope) =>
      reviewTablePlayer(scope, entry.id, 1, { confirm: true }),
    );
    const met = await theTwoMet();
    held.open();
    const [batchDone, confirmDone] = await Promise.allSettled([batch, confirm]);
    expect(met, 'did not race').toBe(true);
    expect(batchDone).toEqual({
      status: 'fulfilled',
      value: { changed: 'changed', added: 'added' },
    });
    // The Confirm waited for the batch, then found the entry moved on (the rename moved
    // its version): the admin opens the list again and sees the new name.
    expect(confirmDone).toEqual({ status: 'fulfilled', value: undefined });
    const after = await one<{ first_name: string; needs_review: boolean }>(
      `select p.first_name, r.needs_review from public.roster_entries r
       join public.people p on p.id = r.person_id where r.id = $1`,
      [entry.id],
    );
    expect(after).toEqual({ first_name: 'Made-up', needs_review: true });
  }, 60_000);

  it('(b) a publication binning games waits for the first game held, holding none after it', async () => {
    const s = await madeUpSeason();
    const x = await s.team();
    const y = await s.team();
    // Two ids in order; the later one written first, so the table's own order is not the ids'.
    const ids = (
      await owner.query<{ id: string }>('select public.uuid_v7() as id from generate_series(1, 2)')
    ).rows
      .map((r) => r.id)
      .sort();
    const later = await s.game(y, await s.team(), ids[1]);
    const first = await s.game(x, await s.team(), ids[0]);
    const held = gate();
    // The admin's bin of a walk-up of team x: its games, the first id among them, held.
    const bin = withTransaction(db, s.context, async (scope) => {
      const games = await lockTeamGames(scope, x, first);
      held.reached();
      await held.opened;
      return games;
    });
    await held.locked;
    const publication = withTransaction(db, s.context, (scope) =>
      binPublishedGames(scope, s.seasonId, [first, later]),
    );
    const met = await theTwoMet();
    // While the publication waits for the first game, the later one is free: the admin's
    // bin of a walk-up of team y takes it at once.
    const other = await Promise.race([
      withTransaction(db, s.context, (scope) => lockTeamGames(scope, y, later)),
      new Promise<'blocked'>((resolve) => setTimeout(() => resolve('blocked'), 5000)),
    ]);
    held.open();
    const [binDone, publicationDone] = await Promise.allSettled([bin, publication]);
    expect(met, 'did not race').toBe(true);
    expect(other).toBe('quiet');
    expect(binDone).toEqual({ status: 'fulfilled', value: 'quiet' });
    expect(publicationDone).toEqual({ status: 'fulfilled', value: 2 });
  }, 60_000);

  it('(c) a publication removing a round waits for the first binned game held, holding none after it', async () => {
    const s = await madeUpSeason();
    const x = await s.team();
    const y = await s.team();
    const ids = (
      await owner.query<{ id: string }>('select public.uuid_v7() as id from generate_series(1, 2)')
    ).rows
      .map((r) => r.id)
      .sort();
    const later = await s.game(y, await s.team(), ids[1]);
    const first = await s.game(x, await s.team(), ids[0]);
    const round = await one<{ id: string }>(
      `insert into public.rounds (league_id, season_id, number) values ($1, $2, 1) returning id`,
      [s.leagueId, s.seasonId],
    );
    // Both games in the bin, in the round: the round is free, and both lose it.
    await owner.query(
      'update public.games set round_id = $1, deleted_at = now() where id = any($2::uuid[])',
      [round.id, [first, later]],
    );
    const held = gate();
    const bin = withTransaction(db, s.context, async (scope) => {
      const games = await lockTeamGames(scope, x, first);
      held.reached();
      await held.opened;
      return games;
    });
    await held.locked;
    const removal = withTransaction(db, s.context, (scope) =>
      deleteRounds(scope, s.seasonId, [round.id]),
    );
    const met = await theTwoMet();
    const other = await Promise.race([
      withTransaction(db, s.context, (scope) => lockTeamGames(scope, y, later)),
      new Promise<'blocked'>((resolve) => setTimeout(() => resolve('blocked'), 5000)),
    ]);
    held.open();
    const [binDone, removalDone] = await Promise.allSettled([bin, removal]);
    expect(met, 'did not race').toBe(true);
    expect(other).toBe('quiet');
    expect(binDone).toEqual({ status: 'fulfilled', value: 'quiet' });
    expect(removalDone).toEqual({
      status: 'fulfilled',
      value: { roundIds: [round.id], gameIds: [first, later] },
    });
  }, 60_000);
});
