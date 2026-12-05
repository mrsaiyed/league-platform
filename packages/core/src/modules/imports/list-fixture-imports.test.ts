import { describe, expect, it } from 'vitest';
import { parseDraftDocument } from '../scheduling/index.ts';
import { applyFixtureImport } from './apply-fixture-import.ts';
import { getFixtureImport } from './get-fixture-import.ts';
import { listFixtureImports } from './list-fixture-imports.ts';
import {
  editorGrant,
  editorId,
  memoryImports,
  otherSeasonId,
  ownerId,
  seasonId,
} from './memory-imports.test-helper.ts';
import { readFixtureImport } from './read-fixture-import.ts';
import { startFixtureImport } from './start-fixture-import.ts';
import { undoFixtureImport } from './undo-fixture-import.ts';

type World = ReturnType<typeof memoryImports>;

/** The Done test's made-up file (step 2.166): four games over "Week 1" and "Week 2". */
const weeksCsv = [
  'Date,Time,Home,Away,Round',
  '2027-01-02,18:00,Team 1,Team 2,Week 1',
  '2027-01-02,19:00,Team 3,Team 4,Week 1',
  '2027-01-09,18:00,Team 2,Team 3,Week 2',
  '2027-01-09,19:00,Team 4,Team 1,week 2',
].join('\n');

async function uploaded(world: World, text: string) {
  const started = await startFixtureImport(
    world.as(ownerId),
    { seasonId, fileName: 'weeks.csv', fileText: text },
    world.deps,
  );
  if (!started.ok) throw new Error(`start refused: ${started.error.code}`);
  const importId = started.value.importId;
  await world.deps.transaction(world.as(null), (tx) => readFixtureImport(tx, importId));
  const view = await getFixtureImport(world.as(ownerId), { importId }, world.deps);
  if (!view.ok) throw new Error('no view');
  return view.value;
}

async function appliedImport(world: World) {
  const view = await uploaded(world, weeksCsv);
  const applied = await applyFixtureImport(
    world.as(ownerId),
    { importId: view.id, version: view.version },
    world.deps,
  );
  if (!applied.ok) throw new Error(`apply refused: ${applied.error.code}`);
  return view.id;
}

const listed = async (world: World) => {
  const result = await listFixtureImports(world.as(ownerId), { seasonId }, world.deps);
  if (!result.ok) throw new Error('list refused');
  return result.value;
};

describe('an import that keeps its promises (step 2.166)', () => {
  it('puts the games of "Week 1" and "Week 2" in those rounds', async () => {
    const world = memoryImports();
    await appliedImport(world);
    const changes = parseDraftDocument(world.db.state.draft?.changes)?.changes ?? [];
    const rounds = changes.flatMap((c) => (c.kind === 'add-round' ? [c.round] : []));
    const games = changes.flatMap((c) => (c.kind === 'add-game' ? [c.game] : []));
    expect(rounds.map((r) => r.label)).toEqual(['Week 1', 'Week 2']);
    const roundOf = new Map(rounds.map((r) => [r.id, r.label]));
    expect(games.map((g) => roundOf.get(g.roundId ?? ''))).toEqual([
      'Week 1',
      'Week 1',
      'Week 2',
      'Week 2',
    ]);
  });

  it('lists a past import with its undo, which works from the list after leaving the page', async () => {
    const world = memoryImports();
    const importId = await appliedImport(world);
    const [past] = await listed(world);
    expect(past).toEqual({
      id: importId,
      fileName: 'weeks.csv',
      appliedAt: '2026-11-13T12:00:00.000Z',
      undoneAt: null,
      version: 3,
      gamesAdded: 4,
      undo: 'possible',
    });
    if (past === undefined) throw new Error('not listed');
    const undone = await undoFixtureImport(
      world.as(ownerId),
      { importId: past.id, version: past.version },
      world.deps,
    );
    expect(undone).toEqual({ ok: true, value: { gamesRemoved: 4 } });
    expect(world.db.state.draft).toBeUndefined();
    expect(await listed(world)).toMatchObject([{ id: importId, undo: 'undone' }]);
  });

  it('says why the undo can no longer work: the draft edited, or published or thrown away', async () => {
    const world = memoryImports();
    await appliedImport(world);
    const draft = world.db.state.draft;
    if (draft === undefined) throw new Error('no draft');
    world.db.state.draft = { ...draft, version: draft.version + 1 };
    expect(await listed(world)).toMatchObject([{ undo: 'draft-edited' }]);
    world.db.state.draft = undefined;
    expect(await listed(world)).toMatchObject([{ undo: 'draft-gone' }]);
    world.db.state.draft = { ...draft, id: '0000f000-0000-4000-8000-000000000099' };
    expect(await listed(world)).toMatchObject([{ undo: 'draft-gone' }]);
    world.db.state.imports = world.db.state.imports.map((x) => ({ ...x, created: { version: 1 } }));
    expect(await listed(world)).toMatchObject([{ undo: 'record-unreadable', gamesAdded: 0 }]);
  });

  it('lists only applied fixtures imports of that season, and only to those who may import', async () => {
    const world = memoryImports({ grants: [editorGrant] });
    await uploaded(world, weeksCsv);
    expect(await listed(world)).toEqual([]);
    const importId = await appliedImport(world);
    expect((await listed(world)).map((p) => p.id)).toEqual([importId]);
    const elsewhere = await listFixtureImports(
      world.as(ownerId),
      { seasonId: otherSeasonId },
      world.deps,
    );
    expect(elsewhere).toEqual({ ok: true, value: [] });
    expect(await listFixtureImports(world.as(editorId), { seasonId }, world.deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
  });

  it('names the games already in the schedule before anything is added', async () => {
    const world = memoryImports();
    const first = await uploaded(world, weeksCsv);
    expect(first.alreadyScheduled).toEqual([]);
    await applyFixtureImport(
      world.as(ownerId),
      { importId: first.id, version: first.version },
      world.deps,
    );
    const changesBefore = JSON.stringify(world.db.state.draft);
    // The same file again, plus one new game and one with home and away the other way.
    const again = await uploaded(
      world,
      `${weeksCsv}\n2027-01-16,18:00,Team 1,Team 3,Week 3\n2027-01-02,20:00,Team 2,Team 1,Week 1`,
    );
    expect(again.alreadyScheduled).toEqual([2, 3, 4, 5]);
    expect(again.status).toBe('ready');
    expect(JSON.stringify(world.db.state.draft)).toBe(changesBefore);
  });
});
