import { describe, expect, it } from 'vitest';
import {
  court,
  courtUuid,
  memoryScheduling,
  ownerId,
  programId,
  schedulerGrant,
  schedulerId,
  seasonId,
  teamUuid,
  venue,
  venueUuid,
} from '../memory-scheduling.test-helper.ts';
import { parseDraftDocument } from '../draft-document.ts';
import type { GenerationInputs } from '../generation-document.ts';
import { applyDraft } from '../rules/apply-draft.ts';
import { findClashes } from '../rules/find-clashes.ts';
import { runScheduleGeneration, scheduleGenerateJob } from '../run-schedule-generation.ts';
import { getScheduleDraft } from './get-schedule-draft.ts';
import { addDraftRound } from './add-draft-round.ts';
import { startScheduleGeneration } from './start-schedule-generation.ts';

const generationUuid = (n: number) =>
  `01900000-0000-7000-8000-0000001a${String(n).padStart(4, '0')}`;
const teams = Array.from({ length: 12 }, (_, i) => teamUuid(i + 1));

/** A 12-team season with one venue of two courts, nothing scheduled yet. */
const season = (status?: string) =>
  memoryScheduling({
    venues: [venue(1)],
    courts: [court(1, 1), court(2, 1)],
    teamIds: teams,
    grants: [schedulerGrant],
    seasons: [{ id: seasonId, programId, ...(status === undefined ? {} : { status }) }],
  });

const inputs = (fields: Partial<GenerationInputs> = {}): GenerationInputs => ({
  teams: teams.map((id) => ({ id, divisionId: null })),
  howMuch: { kind: 'times-each-pair', times: 2 },
  rules: {
    noTeamTwiceInOneDay: true,
    spreadEarlyAndLateSlots: true,
    balanceHomeAndAway: true,
    avoidSameMatchupTwoWeeksRunning: true,
    keepGamesWithinDivision: false,
  },
  firstDate: '2027-01-03',
  lastDate: '2027-06-27',
  playingDays: [0],
  times: ['18:00', '19:00', '20:00'],
  courts: [
    { venueId: venueUuid(1), court: 'Court 1' },
    { venueId: venueUuid(1), court: 'Court 2' },
  ],
  skipDates: ['2027-04-04'],
  unavailableDates: [{ teamId: teamUuid(3), date: '2027-01-10' }],
  arrangement: 0,
  lockedGameIds: [],
  ...fields,
});

/** The request as the screen sends it: the teams by id only, their divisions are the store's. */
const asRequest = ({ teams: given, ...rest }: GenerationInputs) => ({
  ...rest,
  teamIds: given.map((t) => t.id),
});

/** Fresh ids for the job, as the worker gives them. */
const ids = (generation = 1) => {
  let n = 0;
  return () =>
    `01900000-0000-7000-8000-00${String(generation).padStart(2, '0')}002b${String((n += 1)).padStart(4, '0')}`;
};

type World = ReturnType<typeof season>;

const draftOf = (world: World) => {
  const draft = world.db.state.draft;
  if (draft === undefined) throw new Error('no draft');
  const document = parseDraftDocument(draft.changes);
  if (document === undefined) throw new Error('draft unreadable');
  const state = applyDraft(world.db.state.schedule, document.changes, []).state;
  return { draft, document, state };
};

const basisOf = (world: World) => {
  const draft = world.db.state.draft;
  return {
    seasonId,
    basedOnRevision: null,
    version: draft?.version ?? null,
    draftId: draft?.id ?? null,
  };
};

async function generate(world: World, n: number, given: GenerationInputs, newId = ids(n)) {
  const started = await startScheduleGeneration(
    world.as(ownerId),
    { ...basisOf(world), generationId: generationUuid(n), inputs: asRequest(given) },
    world.deps,
  );
  if (!started.ok) throw new Error(`not started: ${started.error.code}`);
  const job = {
    leagueId: world.db.jobs.at(-1)?.leagueId ?? '',
    seasonId,
    generationId: generationUuid(n),
  };
  return world.deps.transaction(world.as(null), (tx) => runScheduleGeneration(tx, job, newId));
}

describe('generating a schedule (P7 §4.1, §4.2; step 2.74)', () => {
  it('generates a 12-team season into the draft, with its fairness report, and queues one job', async () => {
    const world = season();
    const started = await startScheduleGeneration(
      world.as(ownerId),
      { ...basisOf(world), generationId: generationUuid(1), inputs: asRequest(inputs()) },
      world.deps,
    );
    expect(started).toMatchObject({ ok: true, value: { generationId: generationUuid(1) } });
    expect(world.db.jobs).toEqual([
      {
        type: scheduleGenerateJob,
        leagueId: world.as(null).leagueId,
        ids: { seasonId, generationId: generationUuid(1) },
        dedupeKey: generationUuid(1),
      },
    ]);
    expect(draftOf(world).document.generation).toMatchObject({
      status: 'waiting',
      requestedBy: ownerId,
    });
    // Nothing is generated until the job runs.
    expect(draftOf(world).state.games).toEqual([]);

    const outcome = await world.deps.transaction(world.as(null), (tx) =>
      runScheduleGeneration(tx, { seasonId, generationId: generationUuid(1) }, ids()),
    );
    expect(outcome).toBe('done');
    const { document, state } = draftOf(world);
    // Every pair twice: 66 pairs, 132 games, none clashing, none on the skipped date.
    expect(state.games).toHaveLength(132);
    expect(findClashes(state.games, ['2027-04-04'])).toEqual([]);
    expect(state.games.some((g) => g.date === '2027-04-04')).toBe(false);
    expect(
      state.games.some(
        (g) => g.date === '2027-01-10' && [g.homeTeamId, g.awayTeamId].includes(teamUuid(3)),
      ),
    ).toBe(false);
    expect(state.rounds.length).toBeGreaterThanOrEqual(22);
    expect(state.rounds.every((r) => r.label === null)).toBe(true);
    expect(document.generation?.status).toBe('done');
    expect(document.generation?.unplaced).toEqual([]);
    expect(document.generation?.report?.teams).toHaveLength(12);
    expect(document.generation?.report?.teams.every((t) => t.games === 22)).toBe(true);
    // A job run twice does no harm (T-137).
    const version = world.db.state.draft?.version;
    expect(
      await world.deps.transaction(world.as(null), (tx) =>
        runScheduleGeneration(tx, { seasonId, generationId: generationUuid(1) }, ids()),
      ),
    ).toBe('nothing-to-do');
    expect(world.db.state.draft?.version).toBe(version);
  });

  it('keeps three locked games exactly as they are when generating again', async () => {
    const world = season();
    expect(await generate(world, 1, inputs())).toBe('done');
    const first = draftOf(world).state.games;
    const lockedGames = [first[0], first[40], first[100]].flatMap((g) =>
      g === undefined ? [] : [g],
    );
    expect(lockedGames).toHaveLength(3);
    const again = await generate(
      world,
      2,
      inputs({ arrangement: 7, lockedGameIds: lockedGames.map((g) => g.id) }),
    );
    expect(draftOf(world).document.generation?.failure).toBeUndefined();
    expect(again).toBe('done');
    const { state, document } = draftOf(world);
    for (const g of lockedGames) expect(state.games.find((s) => s.id === g.id)).toEqual(g);
    expect(state.games).toHaveLength(132);
    expect(findClashes(state.games, ['2027-04-04'])).toEqual([]);
    // Another arrangement: the rest are not the same as before.
    const unlocked = (games: typeof first) =>
      games
        .filter((g) => !lockedGames.some((l) => l.id === g.id))
        .map((g) => [g.date, g.time, g.homeTeamId, g.awayTeamId].join());
    expect(unlocked(state.games)).not.toEqual(unlocked(first));
    // The first generation's games leave no trace in the draft (compaction, T-848).
    const added = document.changes.filter((c) => c.kind === 'add-game');
    expect(added).toHaveLength(132);
    expect(document.changes.some((c) => c.kind === 'remove-game')).toBe(false);
  });

  it('gives each team the games per team asked for, when that is the measure', async () => {
    const world = season();
    expect(
      await generate(world, 1, inputs({ howMuch: { kind: 'games-per-team', games: 14 } })),
    ).toBe('done');
    const { document, state } = draftOf(world);
    expect(state.games).toHaveLength(84);
    expect(document.generation?.report?.teams.map((t) => t.games)).toEqual(teams.map(() => 14));
    expect(document.generation?.report?.issues.filter((i) => i.rule === 'games-per-team')).toEqual(
      [],
    );
  });

  it('writes why when the inputs cannot work, and adds nothing', async () => {
    const world = season();
    expect(await generate(world, 1, inputs({ lastDate: '2026-12-01' }))).toBe('failed');
    expect(draftOf(world).document.generation).toMatchObject({
      status: 'failed',
      failure: { code: 'season-ends-before-it-starts' },
    });
    expect(await generate(world, 2, inputs({ times: [] }))).toBe('failed');
    expect(draftOf(world).document.generation?.failure).toEqual({ code: 'no-times' });
    expect(draftOf(world).state.games).toEqual([]);
    // A season too short for every game: what fits is placed, the rest is listed as unplaced.
    expect(await generate(world, 3, inputs({ lastDate: '2027-02-28' }))).toBe('done');
    const { document } = draftOf(world);
    expect(document.generation?.unplaced?.length).toBeGreaterThan(0);
    expect(document.generation?.report?.issues.some((i) => i.rule === 'times-each-pair')).toBe(
      true,
    );
  });

  it("keeps each team's division as the store holds it, never the request's", async () => {
    const world = season();
    const east = '01900000-0000-7000-8000-0000000e0001';
    world.db.state.teamDivisions = { [teamUuid(1)]: east, [teamUuid(2)]: east };
    const started = await startScheduleGeneration(
      world.as(ownerId),
      { ...basisOf(world), generationId: generationUuid(1), inputs: asRequest(inputs()) },
      world.deps,
    );
    expect(started).toMatchObject({ ok: true });
    const kept = draftOf(world).document.generation?.inputs.teams ?? [];
    expect(kept).toHaveLength(12);
    expect(kept.filter((t) => t.divisionId === east).map((t) => t.id)).toEqual([
      teamUuid(1),
      teamUuid(2),
    ]);
    expect(kept.filter((t) => t.divisionId === null)).toHaveLength(10);
    // A division named in the request is refused outright: the request names teams only.
    const named = await startScheduleGeneration(
      world.as(ownerId),
      {
        ...basisOf(world),
        generationId: generationUuid(2),
        inputs: { ...asRequest(inputs()), teams: [{ id: teamUuid(3), divisionId: east }] },
      },
      world.deps,
    );
    expect(named).toMatchObject({ ok: false });
  });

  it('refuses what the season does not hold, before queuing anything', async () => {
    const world = season();
    const start = (given: GenerationInputs) =>
      startScheduleGeneration(
        world.as(ownerId),
        { ...basisOf(world), generationId: generationUuid(1), inputs: asRequest(given) },
        world.deps,
      );
    const stranger = '01900000-0000-7000-8000-0000000dffff';
    expect(await start(inputs({ teams: [{ id: stranger, divisionId: null }] }))).toMatchObject({
      ok: false,
      error: { code: 'unknown-team' },
    });
    expect(
      await start(inputs({ courts: [{ venueId: venueUuid(1), court: 'Court 9' }] })),
    ).toMatchObject({
      ok: false,
      error: { code: 'unknown-court' },
    });
    expect(await start(inputs({ lockedGameIds: [courtUuid(1)] }))).toMatchObject({
      ok: false,
      error: { code: 'unknown-locked-game' },
    });
    // Step 2.63 fix A (S-264): fewer than two teams, and a start time the generator cannot
    // read, are refused here, naming the time, never after a job has run.
    expect(await start(inputs({ teams: [{ id: teams[0] ?? '', divisionId: null }] }))).toEqual({
      ok: false,
      error: { code: 'too-few-teams' },
    });
    expect(await start(inputs({ times: ['18:00', '6:00', '20:00'] }))).toEqual({
      ok: false,
      error: { code: 'invalid-time', value: '6:00' },
    });
    expect(await start(inputs({ times: ['6pm'] }))).toEqual({
      ok: false,
      error: { code: 'invalid-time', value: '6pm' },
    });
    expect(world.db.jobs).toEqual([]);
    expect(world.db.state.draft).toBeUndefined();
  });

  it('starts once for a retried request, and a newer request makes the older job do nothing', async () => {
    const world = season();
    const request = (n: number) => ({
      ...basisOf(world),
      generationId: generationUuid(n),
      inputs: asRequest(inputs()),
    });
    const first = request(1);
    expect(await startScheduleGeneration(world.as(ownerId), first, world.deps)).toMatchObject({
      ok: true,
    });
    expect(await startScheduleGeneration(world.as(ownerId), first, world.deps)).toMatchObject({
      ok: true,
    });
    expect(world.db.jobs).toHaveLength(1);
    expect(await startScheduleGeneration(world.as(ownerId), request(2), world.deps)).toMatchObject({
      ok: true,
    });
    expect(
      await world.deps.transaction(world.as(null), (tx) =>
        runScheduleGeneration(tx, { seasonId, generationId: generationUuid(1) }, ids()),
      ),
    ).toBe('nothing-to-do');
    expect(draftOf(world).state.games).toEqual([]);
  });

  it('lets a scheduler start it, nobody without a role, and nobody in an archived season', async () => {
    const world = season();
    const asked = (accountId: string | null, w: World = world) =>
      startScheduleGeneration(
        w.as(accountId),
        { ...basisOf(w), generationId: generationUuid(1), inputs: asRequest(inputs()) },
        w.deps,
      );
    expect(await asked(null)).toMatchObject({ ok: false, error: { code: 'not-allowed' } });
    expect(await asked('01900000-0000-7000-8000-0000000000a9')).toMatchObject({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(world.db.jobs).toEqual([]);
    expect(await asked(schedulerId)).toMatchObject({ ok: true });
    const archived = season('completed');
    expect(await asked(ownerId, archived)).toMatchObject({ ok: false });
    expect(archived.db.jobs).toEqual([]);
    expect(archived.db.state.draft).toBeUndefined();
  });

  it("gives the request's inputs and who asked only to whoever may change the schedule", async () => {
    // A club admin reads the schedule (schedule.read) and may not change it (P4 §4).
    const readerId = '01900000-0000-7000-8000-0000000000c7';
    const world = memoryScheduling({
      venues: [venue(1)],
      courts: [court(1, 1), court(2, 1)],
      teamIds: teams,
      grants: [
        schedulerGrant,
        {
          id: '01900000-0000-7000-8000-0000000000f7',
          accountId: readerId,
          role: 'club_admin',
          scope: { type: 'league' },
          grantedByAccountId: ownerId,
          revokedAt: null,
        },
      ],
      seasons: [{ id: seasonId, programId }],
    });
    const started = await startScheduleGeneration(
      world.as(schedulerId),
      { ...basisOf(world), generationId: generationUuid(1), inputs: asRequest(inputs()) },
      world.deps,
    );
    expect(started.ok).toBe(true);
    await world.deps.transaction(world.as(null), (tx) =>
      runScheduleGeneration(tx, { seasonId, generationId: generationUuid(1) }, ids()),
    );
    const seenBy = async (accountId: string) => {
      const read = await getScheduleDraft(world.as(accountId), { seasonId }, world.deps);
      if (!read.ok) throw new Error(read.error.code);
      return read.value.generation;
    };
    const editor = await seenBy(schedulerId);
    expect(editor).toMatchObject({ status: 'done', requestedBy: schedulerId });
    expect(editor?.inputs?.unavailableDates).toEqual([{ teamId: teamUuid(3), date: '2027-01-10' }]);
    const reader = await seenBy(readerId);
    expect(reader?.status).toBe('done');
    expect(reader?.report?.teams).toHaveLength(12);
    expect(reader).not.toHaveProperty('inputs');
    expect(reader).not.toHaveProperty('requestedBy');
    expect(JSON.stringify(reader)).not.toContain('2027-01-10');
  });
});

/** A round added by hand, as the grid adds one. */
const addRoundByHand = (world: World, n: number) =>
  addDraftRound(
    world.as(ownerId),
    {
      ...basisOf(world),
      roundId: `01900000-0000-7000-8000-0000003c${String(n).padStart(4, '0')}`,
      label: `By hand ${n}`,
      date: '2027-07-04',
    },
    world.deps,
  );

const runJob = (world: World, n: number) =>
  world.deps.transaction(world.as(null), (tx) =>
    runScheduleGeneration(tx, { seasonId, generationId: generationUuid(n) }, ids(n)),
  );

const start = async (world: World, n: number, given: GenerationInputs = inputs()) => {
  const started = await startScheduleGeneration(
    world.as(ownerId),
    { ...basisOf(world), generationId: generationUuid(n), inputs: asRequest(given) },
    world.deps,
  );
  if (!started.ok) throw new Error(`not started: ${started.error.code}`);
};

describe('the generator and the draft meanwhile (step 2.74 fix 1)', () => {
  it('keeps the report, the inputs and the ticked games through an edit by hand (T-847)', async () => {
    const world = season();
    expect(await generate(world, 1, inputs({ arrangement: 7 }))).toBe('done');
    const before = draftOf(world).document.generation;
    expect(await addRoundByHand(world, 1)).toMatchObject({ ok: true });
    const after = draftOf(world);
    expect(after.document.generation).toEqual(before);
    expect(after.document.generation?.inputs.arrangement).toBe(7);
    expect(after.document.generation?.report?.teams).toHaveLength(12);
    expect(after.state.games).toHaveLength(132);
  });

  it('keeps a waiting request through an edit by hand, and its job says the draft changed (T-847)', async () => {
    const world = season();
    await start(world, 1, inputs({ arrangement: 3 }));
    expect(await addRoundByHand(world, 1)).toMatchObject({ ok: true });
    expect(draftOf(world).document.generation).toMatchObject({
      id: generationUuid(1),
      status: 'waiting',
      draftChanged: true,
    });
    expect(await runJob(world, 1)).toBe('failed');
    const { document, state } = draftOf(world);
    expect(document.generation).toMatchObject({
      status: 'failed',
      failure: { code: 'draft-changed' },
      inputs: { arrangement: 3 },
    });
    // Nothing generated; the edit by hand is still there.
    expect(state.games).toEqual([]);
    expect(state.rounds.map((r) => r.label)).toEqual(['By hand 1']);
    // Generating again on the edited draft works.
    expect(await generate(world, 2, inputs())).toBe('done');
    expect(draftOf(world).document.generation?.draftChanged).toBeUndefined();
  });

  it('writes nothing into a season archived while its request waited (O-12)', async () => {
    const world = season();
    await start(world, 1);
    const version = world.db.state.draft?.version;
    world.db.state.seasons = world.db.state.seasons.map((x) => ({ ...x, status: 'completed' }));
    expect(await runJob(world, 1)).toBe('nothing-to-do');
    expect(world.db.state.draft?.version).toBe(version);
    expect(draftOf(world).document.generation?.status).toBe('waiting');
    expect(draftOf(world).state.games).toEqual([]);
  });

  it('refuses to save when a game started after the job read the schedule', async () => {
    const published = {
      id: '01900000-0000-7000-8000-0000004d0001',
      roundId: '01900000-0000-7000-8000-0000004e0001',
      date: '2027-01-03',
      time: '18:00',
      venueId: venueUuid(1),
      court: 'Court 1',
      homeTeamId: teamUuid(1),
      awayTeamId: teamUuid(2),
      status: 'scheduled' as const,
    };
    const world = memoryScheduling({
      venues: [venue(1)],
      courts: [court(1, 1), court(2, 1)],
      teamIds: teams,
      grants: [schedulerGrant],
      seasons: [{ id: seasonId, programId }],
      schedule: {
        rounds: [{ id: published.roundId, number: 1, label: null, date: '2027-01-03' }],
        games: [published],
      },
    });
    await start(world, 1);
    const version = world.db.state.draft?.version;
    let reads = 0;
    const outcome = await world.deps.transaction(world.as(null), (tx) => {
      const loadSchedule = tx.scheduling.loadSchedule;
      const scheduling = {
        ...tx.scheduling,
        loadSchedule: async (id: string) => {
          reads += 1;
          // The game goes live between the job's first read and its save.
          const read = await loadSchedule(id);
          if (reads < 2) return read;
          return { ...read, games: read.games.map((g) => ({ ...g, status: 'live' as const })) };
        },
      };
      return runScheduleGeneration(
        { ...tx, scheduling },
        { seasonId, generationId: generationUuid(1) },
        ids(),
      );
    });
    expect(reads).toBe(2);
    expect(outcome).toBe('failed');
    expect(world.db.state.draft?.version).toBe((version ?? 0) + 1);
    const { document, state } = draftOf(world);
    expect(document.generation?.failure).toEqual({ code: 'game-played-meanwhile' });
    // Nothing generated: the published game is still the draft's only game.
    expect(state.games).toEqual([published]);
  });
});
