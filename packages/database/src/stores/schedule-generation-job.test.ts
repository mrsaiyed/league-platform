// Step 2.74 fix 1 (M3): the `schedule.generate` job's work against the real database, in the
// transaction the worker builds for it (wire-worker.ts: jobs, scheduling, access, activity
// stores, no account). The worker's own handler only checks the job's ids before calling
// runScheduleGeneration (apps/worker/src/jobs/schedule-generation-job.ts); a package may not
// import an app, so the handler's call is repeated here as it is. Covered: the request and its
// fairness report through jsonb and back, a second run changing nothing, a draft that moved on
// (retryable, and the retry generates), another league's job writing nothing, and an archived
// season never written (the job's check and the store's own guard).
import type { PGlite } from '@electric-sql/pglite';
import {
  DraftMovedOnError,
  parseDraftDocument,
  runScheduleGeneration,
  startScheduleGeneration,
  type CommandDeps,
  type Job,
  type SchedulingTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import {
  freshSchema,
  newCourt,
  newLeague,
  newSeason,
  newTeam,
  newVenue,
  one,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { schedulingStore } from './scheduling-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<SchedulingTx>;
let jobs: Job[];
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  jobs = [];
  const transaction = commandTransaction<SchedulingTx>(db, (scope) => ({
    jobs: { enqueue: async (job: Job) => void jobs.push(job) },
    scheduling: schedulingStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  deps = { transaction, events: [], log: () => {}, now: () => 0 };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

let idCount = 0;
const newId = () => `01900000-0000-7000-8000-0000005f${String((idCount += 1)).padStart(4, '0')}`;
const generationUuid = (n: number) =>
  `01900000-0000-7000-8000-0000006a${String(n).padStart(4, '0')}`;

/** A made-up league's season of four teams and one court, a generation request waiting. */
async function waiting(n: number) {
  const l = await newLeague(pglite);
  const seasonId = await newSeason(pglite, l.leagueId, l.defaultProgramId);
  const venueId = await newVenue(pglite, l.leagueId);
  await newCourt(pglite, l.leagueId, venueId, 'Court A');
  const teamIds: string[] = [];
  for (let i = 0; i < 4; i += 1) teamIds.push(await newTeam(pglite, l.leagueId, seasonId));
  const started = await startScheduleGeneration(
    { leagueId: l.leagueId, accountId: l.ownerId, requestId: 'r-1' },
    {
      seasonId,
      basedOnRevision: null,
      version: null,
      draftId: null,
      generationId: generationUuid(n),
      inputs: {
        teamIds,
        howMuch: { kind: 'times-each-pair', times: 1 },
        rules: {
          noTeamTwiceInOneDay: true,
          spreadEarlyAndLateSlots: true,
          balanceHomeAndAway: true,
          avoidSameMatchupTwoWeeksRunning: true,
          keepGamesWithinDivision: false,
        },
        firstDate: '2027-01-03',
        lastDate: '2027-03-28',
        playingDays: [0],
        times: ['18:00', '19:00'],
        courts: [{ venueId, court: 'Court A' }],
        skipDates: [],
        unavailableDates: [],
        arrangement: 0,
        lockedGameIds: [],
      },
    },
    deps,
  );
  if (!started.ok) throw new Error(`not started: ${started.error.code}`);
  return { leagueId: l.leagueId, seasonId, generationId: generationUuid(n) };
}

type Waiting = Awaited<ReturnType<typeof waiting>>;

/** The worker's call (runScheduleGenerationJob): the job's league, no account. */
const runJob = (
  w: Waiting,
  leagueId = w.leagueId,
  swap: (tx: SchedulingTx) => SchedulingTx = (tx) => tx,
) =>
  deps.transaction({ leagueId, accountId: null, requestId: 'job-1' }, (tx) =>
    runScheduleGeneration(swap(tx), { seasonId: w.seasonId, generationId: w.generationId }, newId),
  );

const draftRow = (seasonId: string) =>
  one<{ version: number; changes: unknown }>(
    pglite,
    'select version, changes from schedule_drafts where season_id = $1',
    [seasonId],
  );

describe('the schedule.generate job against the real database (step 2.74 fix 1)', () => {
  it('writes the schedule and its report through jsonb and back; a second run changes nothing', async () => {
    const w = await waiting(1);
    expect(jobs.at(-1)).toMatchObject({ type: 'schedule.generate', leagueId: w.leagueId });
    expect(await runJob(w)).toBe('done');
    const row = await draftRow(w.seasonId);
    const document = parseDraftDocument(row.changes);
    expect(document?.generation).toMatchObject({ id: w.generationId, status: 'done' });
    // Four teams once each: six games, each team three.
    expect(document?.generation?.report?.teams).toHaveLength(4);
    expect(document?.generation?.report?.teams.every((t) => t.games === 3)).toBe(true);
    expect(document?.changes.filter((c) => c.kind === 'add-game')).toHaveLength(6);
    expect(await runJob(w)).toBe('nothing-to-do');
    expect((await draftRow(w.seasonId)).version).toBe(row.version);
  });

  it('fails retryably when the draft moved on, and the retry generates', async () => {
    const w = await waiting(2);
    const before = await draftRow(w.seasonId);
    // The job read the draft one version back, as if the admin saved it meanwhile.
    const stale = (tx: SchedulingTx): SchedulingTx => ({
      ...tx,
      scheduling: {
        ...tx.scheduling,
        findDraft: async (id) => {
          const found = await tx.scheduling.findDraft(id);
          return found === undefined ? undefined : { ...found, version: found.version - 1 };
        },
      },
    });
    const moved = await runJob(w, w.leagueId, stale).then(
      () => 'saved',
      (e: unknown) => e,
    );
    expect(moved).toBeInstanceOf(DraftMovedOnError);
    expect(moved).toMatchObject({ retryable: true });
    expect((await draftRow(w.seasonId)).version).toBe(before.version);
    expect(await runJob(w)).toBe('done');
    expect((await draftRow(w.seasonId)).version).toBe(before.version + 1);
  });

  it("writes nothing for a job whose league is another league's", async () => {
    const w = await waiting(3);
    const other = await waiting(4);
    const before = await draftRow(w.seasonId);
    expect(await runJob(w, other.leagueId)).toBe('nothing-to-do');
    expect(await draftRow(w.seasonId)).toEqual(before);
  });

  it('never writes into an archived season: the job stops, and the store refuses the save', async () => {
    const w = await waiting(5);
    const before = await draftRow(w.seasonId);
    await pglite.query("update seasons set status = 'completed' where id = $1", [w.seasonId]);
    expect(await runJob(w)).toBe('nothing-to-do');
    // Past the job's own check, the store's guard still keeps the draft as it was.
    const blind = (tx: SchedulingTx): SchedulingTx => ({
      ...tx,
      scheduling: { ...tx.scheduling, seasonArchived: async () => false },
    });
    const saved = await runJob(w, w.leagueId, blind).then(
      () => 'saved',
      (e: unknown) => e,
    );
    expect(saved).toBeInstanceOf(DraftMovedOnError);
    expect(await draftRow(w.seasonId)).toEqual(before);
  });
});
