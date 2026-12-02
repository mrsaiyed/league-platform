// Step 2.71 against the real database: the admin's review of players added at a scorer's
// table (P7 §5.2; S-6, S-45, S-261). Naming alone moves the entry's version (the 0002
// trigger adds one, the query sets it to itself); a nameless player with no number is
// refused; confirming ends the review; one with a box score line never goes to the bin
// (S-261); and another league's walk-up is never listed, named or binned. The isolation
// cases are in ../isolation, the roles in role-matrix.test.ts.
import type { PGlite } from '@electric-sql/pglite';
import {
  binTablePlayer,
  listTablePlayers,
  reviewTablePlayer,
  type CommandContext,
  type CommandDeps,
  type Job,
  type TeamsTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import {
  freshSchema,
  newGame,
  newLeague,
  newPerson,
  newSeason,
  newStage,
  newTeam,
  one,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { liveGamesStore } from './live-games-store.ts';
import { teamsStore } from './teams-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<TeamsTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(
    db,
    (scope): TeamsTx => ({
      jobs: { enqueue: async (_job: Job) => {} },
      teams: teamsStore(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
    }),
  );
  deps = { transaction, events: [], log: () => {}, now: () => 0 };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

/** A league with a season, two teams, one game, and a walk-up "#12" added at that game. */
async function leagueWithWalkUp({ jersey = '12' as string | null, final = true } = {}) {
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const stageId = await newStage(pglite, made.leagueId, seasonId);
  const home = await newTeam(pglite, made.leagueId, seasonId, { name: 'Herons' });
  const away = await newTeam(pglite, made.leagueId, seasonId, { name: 'Falcons' });
  const gameId = await newGame(pglite, {
    leagueId: made.leagueId,
    seasonId,
    stageId,
    homeTeamId: home,
    awayTeamId: away,
  });
  // The game was played (S-261: the bin waits for a game still going).
  if (final) {
    await pglite.query(
      `update games set status = 'final', finalized_at = now(), home_score = 40, away_score = 38,
         format = '{"version": 1}'::jsonb
       where id = $1`,
      [gameId],
    );
  }
  const personId = await newPerson(pglite, made.leagueId, { firstName: '', lastName: '' });
  const entry = await one<{ id: string }>(
    pglite,
    `insert into roster_entries (league_id, team_id, person_id, jersey_number, added_at_game_id, needs_review)
     values ($1, $2, $3, $4, $5, true) returning id`,
    [made.leagueId, home, personId, jersey, gameId],
  );
  const as: CommandContext = { leagueId: made.leagueId, accountId: made.ownerId, requestId: 'r' };
  return { ...made, seasonId, gameId, home, personId, entryId: entry.id, as };
}

const entryRow = async (id: string) =>
  one<{ version: number; needs_review: boolean }>(
    pglite,
    'select version, needs_review from roster_entries where id = $1',
    [id],
  );
const personRow = async (id: string) =>
  one<{ first_name: string; last_name: string; deleted_at: Date | null }>(
    pglite,
    'select first_name, last_name, deleted_at from people where id = $1',
    [id],
  );

describe('the review of players added at a scorer table, on the database', () => {
  it('names a walk-up alone: the version moves by one and they still wait for review', async () => {
    const l = await leagueWithWalkUp();
    const named = await reviewTablePlayer(
      l.as,
      {
        rosterEntryId: l.entryId,
        version: 1,
        firstName: 'Sami',
        lastName: 'Haddad',
        confirm: false,
      },
      deps,
    );
    expect(named).toEqual({ ok: true, value: { version: 2 } });
    expect(await entryRow(l.entryId)).toEqual({ version: 2, needs_review: true });
    expect(await personRow(l.personId)).toMatchObject({ first_name: 'Sami', last_name: 'Haddad' });
    // The old version is now refused: the page read before the rename is out of date.
    const again = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1, firstName: 'Other', confirm: false },
      deps,
    );
    expect(again).toEqual({ ok: false, error: { code: 'changed-since-read' } });
  });

  it('confirms a walk-up: the review ends and the list no longer holds them', async () => {
    const l = await leagueWithWalkUp();
    const listed = await listTablePlayers(l.as, { seasonId: l.seasonId }, deps);
    expect(listed.ok && listed.value.map((line) => line.rosterEntryId)).toEqual([l.entryId]);
    expect(listed.ok && listed.value[0]).toMatchObject({
      jerseyNumber: '12',
      teamName: 'Herons',
      gameId: l.gameId,
    });
    const confirmed = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1, confirm: true },
      deps,
    );
    expect(confirmed.ok).toBe(true);
    expect((await entryRow(l.entryId)).needs_review).toBe(false);
    const after = await listTablePlayers(l.as, { seasonId: l.seasonId }, deps);
    expect(after).toEqual({ ok: true, value: [] });
  });

  it('keeps the name the table gave a walk-up with no number when the boxes are empty', async () => {
    const l = await leagueWithWalkUp({ jersey: null });
    await pglite.query(`update people set first_name = 'Nour' where id = $1`, [l.personId]);
    const emptied = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1, firstName: ' ', lastName: '', confirm: true },
      deps,
    );
    expect(emptied).toEqual({ ok: true, value: { version: 2 } });
    expect(await entryRow(l.entryId)).toEqual({ version: 2, needs_review: false });
    expect((await personRow(l.personId)).first_name).toBe('Nour');
  });

  it('never bins a walk-up with a box score line (S-261); one with none goes to the bin', async () => {
    const l = await leagueWithWalkUp();
    await pglite.query(
      `insert into player_game_stats (league_id, game_id, team_id, person_id, jersey_number, played)
       values ($1, $2, $3, $4, '12', true)`,
      [l.leagueId, l.gameId, l.home, l.personId],
    );
    const binned = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(binned).toEqual({ ok: false, error: { code: 'has-lines' } });
    expect((await personRow(l.personId)).deleted_at).toBeNull();
    expect((await entryRow(l.entryId)).needs_review).toBe(true);

    const clean = await leagueWithWalkUp();
    const gone = await binTablePlayer(clean.as, { rosterEntryId: clean.entryId, version: 1 }, deps);
    expect(gone).toEqual({ ok: true, value: null });
    expect((await personRow(clean.personId)).deleted_at).not.toBeNull();
  });

  it('never bins a walk-up while their game is live or held by a scoring session (S-261): their taps may still be on a phone', async () => {
    const l = await leagueWithWalkUp({ final: false });
    await pglite.query(
      `update games set status = 'live', capture_mode = 'live', format = '{"version": 1}'::jsonb where id = $1`,
      [l.gameId],
    );
    const binned = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(binned).toEqual({ ok: false, error: { code: 'game-going' } });
    // Put back to "not started" (update-game-not-started.ts) while a phone still holds it.
    await pglite.query(`update games set status = 'scheduled' where id = $1`, [l.gameId]);
    await pglite.query(
      `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
       values ($1, $2, $3, 'tablet', now() + interval '1 minute')`,
      [l.leagueId, l.gameId, l.ownerId],
    );
    const held = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(held).toEqual({ ok: false, error: { code: 'game-going' } });
    expect((await personRow(l.personId)).deleted_at).toBeNull();
    expect(await entryRow(l.entryId)).toEqual({ version: 1, needs_review: true });
  });

  it('bins a walk-up whose game was put back to not started, its session ended (step 2.278)', async () => {
    const l = await leagueWithWalkUp({ final: false });
    // A scorekeeper opened the wrong game, added #12, and the game was marked not started.
    await pglite.query(`update games set status = 'scheduled' where id = $1`, [l.gameId]);
    const gone = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(gone).toEqual({ ok: true, value: null });
    expect((await personRow(l.personId)).deleted_at).not.toBeNull();
  });

  it('a session whose hold ran out still holds the walk-up until it is left or taken over (S-261, step 2.278)', async () => {
    const l = await leagueWithWalkUp({ final: false });
    await pglite.query(`update games set status = 'scheduled' where id = $1`, [l.gameId]);
    // Not heard from for an hour: the phone may still come back with taps.
    const session = await one<{ id: string }>(
      pglite,
      `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
       values ($1, $2, $3, 'tablet', now() - interval '1 hour') returning id`,
      [l.leagueId, l.gameId, l.ownerId],
    );
    const lapsed = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(lapsed).toEqual({ ok: false, error: { code: 'game-going' } });
    expect((await personRow(l.personId)).deleted_at).toBeNull();
    // Taken over (lost_at written, lose-scoring-session.ts), and the taker has left it.
    await pglite.query(`update scoring_sessions set lost_at = now() where id = $1`, [session.id]);
    const gone = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(gone).toEqual({ ok: true, value: null });
  });

  it('bins a walk-up of a final game whose scorer never left it: a closed game cannot be scored or taken over (step 2.278, fix 1)', async () => {
    const l = await leagueWithWalkUp();
    // The phone died after the final whistle: its session row stays, never lost.
    await pglite.query(
      `insert into scoring_sessions (league_id, game_id, account_id, device_id, held_until)
       values ($1, $2, $3, 'tablet', now() - interval '3 days')`,
      [l.leagueId, l.gameId, l.ownerId],
    );
    const binned = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(binned).toEqual({ ok: true, value: null });
    expect((await personRow(l.personId)).deleted_at).not.toBeNull();
  });

  it('never bins a walk-up while another game of the team is live (a phone may still name them there)', async () => {
    const l = await leagueWithWalkUp();
    const other = await one<{ season_id: string; stage_id: string; away_team_id: string }>(
      pglite,
      'select season_id, stage_id, away_team_id from games where id = $1',
      [l.gameId],
    );
    const live = await newGame(pglite, {
      leagueId: l.leagueId,
      seasonId: other.season_id,
      stageId: other.stage_id,
      homeTeamId: other.away_team_id,
      awayTeamId: l.home,
    });
    await pglite.query(
      `update games set status = 'live', capture_mode = 'live', format = '{"version": 1}'::jsonb where id = $1`,
      [live],
    );
    const binned = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
    expect(binned).toEqual({ ok: false, error: { code: 'game-going' } });
    expect((await personRow(l.personId)).deleted_at).toBeNull();
  });

  it('saves nothing for a walk-up whose person is already in the bin: the name would be lost (step 2.278)', async () => {
    const l = await leagueWithWalkUp();
    await pglite.query(`update people set deleted_at = now() where id = $1`, [l.personId]);
    // The command finds no such entry (its read leaves out a person in the bin).
    const named = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1, firstName: 'Sam', confirm: true },
      deps,
    );
    expect(named).toEqual({ ok: false, error: { code: 'roster-entry-not-found' } });
    // The store's own write, asked directly: nothing saved, the review not ended either.
    const direct = await deps.transaction(l.as, (tx) =>
      tx.teams.reviewTablePlayer(l.entryId, 1, { firstName: 'Sam', confirm: true }),
    );
    expect(direct).toBeUndefined();
    expect(await entryRow(l.entryId)).toEqual({ version: 1, needs_review: true });
    expect((await personRow(l.personId)).first_name).toBe('');
  });

  it('refuses the bin when another admin confirmed the walk-up after this one read it (changed-since-read)', async () => {
    const l = await leagueWithWalkUp();
    // Admin A's read, as the command makes it, kept from before B's Confirm.
    const stale = commandTransaction(db, (scope): TeamsTx => {
      const teams = teamsStore(scope);
      return {
        jobs: { enqueue: async (_job: Job) => {} },
        teams: {
          ...teams,
          findTableEntry: async () => ({
            teamId: l.home,
            personId: l.personId,
            addedAtGameId: l.gameId,
            needsReview: true,
            version: 1,
          }),
        },
        access: accessStore(scope),
        activity: activityLogStore(scope),
      };
    });
    // Admin B confirms #12 and is told "Confirmed".
    const confirmed = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1, confirm: true },
      deps,
    );
    expect(confirmed.ok).toBe(true);
    const binned = await binTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1 },
      { ...deps, transaction: stale },
    );
    expect(binned).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(await entryRow(l.entryId)).toEqual({ version: 2, needs_review: false });
    expect((await personRow(l.personId)).deleted_at).toBeNull();
  });

  // PGlite runs one transaction at a time, so what can be shown here is the order the bin
  // works in: the team's games locked (as a tracker batch locks its game, T-111) before
  // the box score lines are read, so a batch writing the player's first line either
  // committed first (the line is read) or waits for the bin.
  it("locks the team's games before it reads the walk-up's box score lines", async () => {
    const l = await leagueWithWalkUp();
    const seen: string[] = [];
    const query = pglite.query.bind(pglite);
    pglite.query = ((text: string, ...rest: unknown[]) => {
      seen.push(text);
      return (query as (t: string, ...r: unknown[]) => Promise<unknown>)(text, ...rest);
    }) as typeof pglite.query;
    try {
      const gone = await binTablePlayer(l.as, { rosterEntryId: l.entryId, version: 1 }, deps);
      expect(gone).toEqual({ ok: true, value: null });
    } finally {
      pglite.query = query;
    }
    const lock = seen.findIndex((t) => /from "games".*for no key update/su.test(t));
    const lines = seen.findIndex((t) => t.includes('from "player_game_stats"'));
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lines).toBeGreaterThan(lock);
  });

  it('refuses an admin save from a list read before the table renamed the walk-up (changed-since-read)', async () => {
    const l = await leagueWithWalkUp();
    const listed = await listTablePlayers(l.as, { seasonId: l.seasonId }, deps);
    const version = listed.ok ? (listed.value[0]?.version ?? 0) : 0;
    expect(version).toBe(1);
    // The scorekeeper renames #12 at the table, as the tracker's batch does.
    const table = commandTransaction(db, (scope) => ({
      jobs: { enqueue: async (_job: Job) => {} },
      access: accessStore(scope),
      activity: activityLogStore(scope),
      liveGames: liveGamesStore(scope),
    }));
    const renamed = await table(l.as, (tx) =>
      tx.liveGames.changeTablePlayer(l.entryId, l.personId, { firstName: 'Sam', lastName: 'Lee' }),
    );
    expect(renamed).toBe('changed');
    const stale = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version, firstName: 'Sami', confirm: false },
      deps,
    );
    expect(stale).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(await personRow(l.personId)).toMatchObject({ first_name: 'Sam', last_name: 'Lee' });
  });

  it('the table neither takes off nor renames a walk-up an admin confirmed after its read: reviewed (step 2.278, fix 1)', async () => {
    const l = await leagueWithWalkUp();
    // The batch read #12 waiting for review (findTablePlayer); the admin's Confirm
    // commits before the take-off locks the entry.
    const confirmed = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1, confirm: true },
      deps,
    );
    expect(confirmed.ok).toBe(true);
    const table = commandTransaction(db, (scope) => ({
      jobs: { enqueue: async (_job: Job) => {} },
      access: accessStore(scope),
      activity: activityLogStore(scope),
      liveGames: liveGamesStore(scope),
    }));
    const removed = await table(l.as, (tx) =>
      tx.liveGames.removeTablePlayer(l.entryId, l.personId, l.gameId, false),
    );
    expect(removed).toBe('reviewed');
    const renamed = await table(l.as, (tx) =>
      tx.liveGames.changeTablePlayer(l.entryId, l.personId, { firstName: 'Sam', lastName: 'Lee' }),
    );
    expect(renamed).toBe('reviewed');
    // The player the admin was told is confirmed is still there, under their name.
    expect(await entryRow(l.entryId)).toMatchObject({ needs_review: false });
    expect(await personRow(l.personId)).toMatchObject({ first_name: '', deleted_at: null });
    // A renumber of a confirmed player is still the table's (S-45 limits the name only).
    const renumbered = await table(l.as, (tx) =>
      tx.liveGames.changeTablePlayer(l.entryId, l.personId, { jerseyNumber: '14' }),
    );
    expect(renumbered).toBe('changed');
  });

  it("never lists, names or bins another league's walk-up", async () => {
    const a = await leagueWithWalkUp();
    const b = await leagueWithWalkUp();
    // B's owner asks about A's season and A's entry: refused or nothing, and A's rows stay.
    const listed = await listTablePlayers(b.as, { seasonId: a.seasonId }, deps);
    expect(listed.ok ? listed.value : []).toEqual([]);
    const named = await reviewTablePlayer(
      b.as,
      { rosterEntryId: a.entryId, version: 1, firstName: 'Leak', confirm: true },
      deps,
    ).catch((thrown: unknown) => ({ ok: false as const, thrown }));
    expect(named.ok).toBe(false);
    const binned = await binTablePlayer(b.as, { rosterEntryId: a.entryId, version: 1 }, deps).catch(
      (thrown: unknown) => ({ ok: false as const, thrown }),
    );
    expect(binned.ok).toBe(false);
    expect(await entryRow(a.entryId)).toEqual({ version: 1, needs_review: true });
    expect(await personRow(a.personId)).toEqual({
      first_name: '',
      last_name: '',
      deleted_at: null,
    });
    // B's own list holds B's walk-up only.
    const own = await listTablePlayers(b.as, { seasonId: b.seasonId }, deps);
    expect(own.ok && own.value.map((line) => line.rosterEntryId)).toEqual([b.entryId]);
  });
});
