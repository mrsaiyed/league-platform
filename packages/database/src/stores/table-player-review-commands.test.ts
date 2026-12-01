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
async function leagueWithWalkUp({ jersey = '12' as string | null } = {}) {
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

  it('refuses a walk-up with no number left with no name (needs-name-or-number)', async () => {
    const l = await leagueWithWalkUp({ jersey: null });
    await pglite.query(`update people set first_name = 'Nour' where id = $1`, [l.personId]);
    const emptied = await reviewTablePlayer(
      l.as,
      { rosterEntryId: l.entryId, version: 1, firstName: ' ', lastName: '', confirm: true },
      deps,
    );
    expect(emptied).toEqual({ ok: false, error: { code: 'needs-name-or-number' } });
    expect(await entryRow(l.entryId)).toEqual({ version: 1, needs_review: true });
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
