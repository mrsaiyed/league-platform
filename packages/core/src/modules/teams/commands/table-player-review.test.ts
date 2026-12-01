// Tests of the admin's review of players added at a scorer's table (P7 §5.2; S-6, S-44,
// S-45, step 2.71) on the module's in-memory storage; the same commands run against the
// real database in packages/database (table-player-review-commands.test.ts).
import { describe, expect, it } from 'vitest';
import {
  entry,
  entryUuid,
  gameUuid,
  memoryTeams,
  ownerId,
  person,
  personUuid,
  schedulerGrant,
  schedulerId,
  seasonId,
  seasons,
  team,
} from '../memory-teams.test-helper.ts';
import { binTablePlayer } from './bin-table-player.ts';
import { listTablePlayers } from './list-table-players.ts';
import { reviewTablePlayer } from './review-table-player.ts';

// Entry 2 is "#12", added at game 1 and waiting; entry 1 is the league's own #12.
const world = (fields: Record<string, unknown> = {}) =>
  memoryTeams({
    teams: [team(1)],
    people: [person(1), { id: personUuid(2), firstName: '', lastName: '', binned: false }],
    roster: [
      entry(1, { jerseyNumber: '12' }),
      entry(2, { personId: personUuid(2), jerseyNumber: '12', sort: 1 }),
    ],
    waitingForReview: [entryUuid(2)],
    addedAt: { [entryUuid(2)]: gameUuid(1) },
    grants: [schedulerGrant],
    ...fields,
  });

describe('listTablePlayers', () => {
  it('lists each walk-up waiting for review with their game and number, nobody else', async () => {
    const { deps, as } = world();
    const result = await listTablePlayers(as(ownerId), { seasonId }, deps);
    expect(result).toMatchObject({
      ok: true,
      value: [
        { rosterEntryId: entryUuid(2), jerseyNumber: '12', gameId: gameUuid(1), firstName: '' },
      ],
    });
    if (result.ok) expect(result.value).toHaveLength(1);
  });

  it('is refused to whoever has no roster permission', async () => {
    const { deps, as } = world({ grants: [] });
    expect(await listTablePlayers(as(schedulerId), { seasonId }, deps)).toMatchObject({
      error: { code: 'not-allowed' },
    });
  });
});

describe('reviewTablePlayer', () => {
  it('gives "#12" a name and keeps them waiting until confirmed', async () => {
    const { db, deps, as } = world();
    const named = await reviewTablePlayer(
      as(ownerId),
      {
        rosterEntryId: entryUuid(2),
        version: 1,
        firstName: 'Sam',
        lastName: 'Lee',
        confirm: false,
      },
      deps,
    );
    expect(named).toMatchObject({ ok: true, value: { version: 2 } });
    expect(db.state.people[1]).toMatchObject({ firstName: 'Sam', lastName: 'Lee' });
    expect(db.state.waitingForReview).toEqual([entryUuid(2)]);
    expect(db.state.activity.map((a) => a.action)).toEqual(['teams.review_table_player']);
  });

  it('never wipes a name the table gave: an empty box keeps it, and names are tidied as at the table', async () => {
    const { db, deps, as } = world();
    // Tidied as splitTableName tidies a name at the table: NFKC, spaces run together.
    const tidied = await reviewTablePlayer(
      as(ownerId),
      {
        rosterEntryId: entryUuid(2),
        version: 1,
        firstName: ' Ｓａｍ ',
        lastName: ' Lee \u00a0  Smith ',
        confirm: false,
      },
      deps,
    );
    expect(tidied).toMatchObject({ ok: true });
    expect(db.state.people[1]).toMatchObject({ firstName: 'Sam', lastName: 'Lee Smith' });
    // Nothing typed and nothing confirmed is not a save.
    expect(
      await reviewTablePlayer(
        as(ownerId),
        { rosterEntryId: entryUuid(2), version: 2, firstName: ' ', confirm: false },
        deps,
      ),
    ).toMatchObject({ error: { code: 'needs-name-or-number' } });
    // Empty boxes give no name: confirming keeps the one there.
    const emptied = await reviewTablePlayer(
      as(ownerId),
      { rosterEntryId: entryUuid(2), version: 2, firstName: '  ', lastName: '', confirm: true },
      deps,
    );
    expect(emptied).toMatchObject({ ok: true });
    expect(db.state.people[1]).toMatchObject({ firstName: 'Sam', lastName: 'Lee Smith' });
  });

  it('confirming applies the season’s unique numbers (S-44), then ends the review (S-45)', async () => {
    const { db, deps, as } = world({ uniqueJerseys: true });
    const confirm = (version: number) =>
      reviewTablePlayer(as(ownerId), { rosterEntryId: entryUuid(2), version, confirm: true }, deps);
    expect(await confirm(1)).toMatchObject({ error: { code: 'jersey-taken' } });
    expect(db.state.waitingForReview).toEqual([entryUuid(2)]);
    db.state.roster[0] = { ...db.state.roster[0]!, jerseyNumber: '4' };
    expect(await confirm(1)).toMatchObject({ ok: true, value: { version: 2 } });
    expect(db.state.waitingForReview).toEqual([]);
    // Confirmed: nothing more to review, here or at the table.
    expect(await confirm(2)).toMatchObject({ error: { code: 'not-to-review' } });
  });

  it('refuses the league’s own roster, a stale version and an entry not there', async () => {
    const { deps, as } = world();
    const review = (rosterEntryId: string, version: number, extra = {}) =>
      reviewTablePlayer(as(ownerId), { rosterEntryId, version, confirm: true, ...extra }, deps);
    expect(await review(entryUuid(1), 1)).toMatchObject({ error: { code: 'not-to-review' } });
    expect(await review(entryUuid(2), 7)).toMatchObject({ error: { code: 'changed-since-read' } });
    expect(await review(entryUuid(9), 1)).toMatchObject({
      error: { code: 'roster-entry-not-found' },
    });
  });

  it('is refused to whoever has no roster permission', async () => {
    const { deps, as } = world({ grants: [] });
    const result = await reviewTablePlayer(
      as(schedulerId),
      { rosterEntryId: entryUuid(2), version: 1, confirm: true },
      deps,
    );
    expect(result).toMatchObject({ error: { code: 'not-allowed' } });
  });

  it('is refused in an archived season (O-12), as is the bin', async () => {
    const archived = seasons.map((s) => (s.id === seasonId ? { ...s, status: 'completed' } : s));
    const { db, deps, as } = world({ seasons: archived });
    const input = { rosterEntryId: entryUuid(2), version: 1 };
    expect(await reviewTablePlayer(as(ownerId), { ...input, confirm: true }, deps)).toMatchObject({
      error: { code: 'season-archived' },
    });
    expect(await binTablePlayer(as(ownerId), input, deps)).toMatchObject({
      error: { code: 'season-archived' },
    });
    expect(db.state.waitingForReview).toEqual([entryUuid(2)]);
  });
});

describe('binTablePlayer', () => {
  it('sends a walk-up with no line to the bin', async () => {
    const { db, deps, as } = world();
    const result = await binTablePlayer(
      as(ownerId),
      { rosterEntryId: entryUuid(2), version: 1 },
      deps,
    );
    expect(result).toMatchObject({ ok: true });
    expect(db.state.roster.map((e) => e.id)).toEqual([entryUuid(1)]);
    expect(db.state.people[1]).toMatchObject({ binned: true });
  });

  it('refuses one with a box score line (S-45) and the league’s own roster', async () => {
    const { db, deps, as } = world({ withLines: [personUuid(2)] });
    const bin = (n: number) =>
      binTablePlayer(as(ownerId), { rosterEntryId: entryUuid(n), version: 1 }, deps);
    expect(await bin(2)).toMatchObject({ error: { code: 'has-lines' } });
    expect(await bin(1)).toMatchObject({ error: { code: 'not-to-review' } });
    expect(db.state.roster).toHaveLength(2);
  });

  it('refuses one whose game is not final yet (S-261): a phone may still hold their taps', async () => {
    const { db, deps, as } = world();
    const gameId = db.state.addedAt[entryUuid(2)] ?? '';
    db.state.gamesGoing = [gameId];
    const result = await binTablePlayer(
      as(ownerId),
      { rosterEntryId: entryUuid(2), version: 1 },
      deps,
    );
    expect(result).toMatchObject({ error: { code: 'game-going' } });
    expect(db.state.roster).toHaveLength(2);
    expect(db.state.people[1]).not.toMatchObject({ binned: true });
  });
});
