// T-626 (step 2.133): a job of a league its owner deleted does nothing. Each handler that
// takes a league's id says one line and is done, never opening its league's transaction,
// sending, or clearing a page; `bin.empty` still runs, as it carries the purge; a job of a
// league in use runs as before. T-627: the cases loop over the handler map itself, so a new
// kind is covered without being named here, and every kind has its entry in core's
// workRedoneOnRestore (what restoring the league queues again).
import { workRedoneOnRestore, type QueuedJob } from '@srleagues/core';
import { createLocalPageCache } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';
import { jobHandlers, runsForDeletedLeague, type JobHandlerDeps } from './job-handlers.ts';

const deletedLeagueId = '01900000-0000-7000-8000-0000000000d1';
const liveLeagueId = '01900000-0000-7000-8000-0000000000d2';

/** Every dependency records that it was reached, then refuses. */
function handlersFor() {
  const reached: string[] = [];
  const skipped: QueuedJob[] = [];
  const asked: string[] = [];
  const refuse = (what: string) => async () => {
    reached.push(what);
    throw new Error(`${what} was reached`);
  };
  const pageCache = createLocalPageCache();
  const deps: JobHandlerDeps = {
    deletedLeague: {
      isDeleted: async (leagueId) => {
        asked.push(leagueId);
        return leagueId === deletedLeagueId;
      },
      onSkipped: (job) => void skipped.push(job),
    },
    transaction: refuse('the invitation transaction') as never,
    email: { send: refuse('the email sender') } as never,
    siteOrigin: 'https://leagues.example.test',
    sendingAddress: 'leagues@mail.example.test',
    pageCache,
    importsTransaction: refuse('the imports transaction') as never,
    bin: {
      transaction: refuse('the bin transaction') as never,
      exportsTransaction: refuse('the exports transaction') as never,
      now: () => new Date(0),
    },
    exports: { transaction: refuse('the exports transaction') as never, now: () => new Date(0) },
    scheduling: {
      transaction: refuse('the scheduling transaction') as never,
      newId: () => '01900000-0000-7000-8000-0000000000d9',
    },
  };
  return { handlers: jobHandlers(deps), reached, skipped, asked, pageCache };
}

const job = (type: string, leagueId: string, ids: Record<string, string>): QueuedJob => ({
  id: '01900000-0000-7000-8000-0000000000aa',
  type,
  leagueId,
  ids,
  attempt: 1,
});

/** Ids each kind's own test gives; a kind not here gets none, and still must do nothing. */
const idsOf: Readonly<Record<string, Record<string, string>>> = {
  'email.send': { invitationId: '01900000-0000-7000-8000-0000000000e1' },
  'cache.clear': {
    seasonId: '01900000-0000-7000-8000-0000000000c1',
    gameId: '01900000-0000-7000-8000-0000000000f1',
  },
  'imports.run': { importId: '01900000-0000-7000-8000-0000000000b1' },
  'exports.build': { exportId: '01900000-0000-7000-8000-0000000000a1' },
  'schedule.generate': {
    seasonId: '01900000-0000-7000-8000-0000000000c1',
    generationId: '01900000-0000-7000-8000-0000000000c2',
  },
};

/** Every kind the worker carries out, with every dependency given: read from the map. */
const everyKind = Object.keys(handlersFor().handlers);
const kinds = everyKind
  .filter((type) => !runsForDeletedLeague.has(type))
  .map((type) => [type, idsOf[type] ?? {}] as const);

describe('jobs of a deleted league (T-626, T-627)', () => {
  it('reads the kinds from the map: bin.empty is the one exception, every other kind is checked', () => {
    expect(everyKind).toContain('bin.empty');
    expect([...runsForDeletedLeague]).toEqual(['bin.empty']);
    expect(kinds.map(([type]) => type).sort()).toEqual(
      ['cache.clear', 'email.send', 'exports.build', 'imports.run', 'schedule.generate'].sort(),
    );
  });

  it.each(everyKind)('%s says what restoring a league redoes of it', (type) => {
    expect(Object.keys(workRedoneOnRestore)).toContain(type);
  });

  it.each(kinds)(
    '%s of a restored league runs again: it reaches its own work',
    async (type, ids) => {
      const { handlers, reached, skipped, pageCache } = handlersFor();
      const handler = handlers[type];
      if (handler === undefined) throw new Error(`no ${type} handler`);
      // Its stand-in dependencies refuse once reached; the local page cache clears.
      const outcome = await handler(job(type, liveLeagueId, ids)).then(
        () => 'done',
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
      if (outcome === 'done') expect(pageCache.cleared().length).toBeGreaterThan(0);
      else expect(outcome).toMatch(/ was reached$/);
      expect(skipped).toEqual([]);
      expect(reached.length + pageCache.cleared().length).toBeGreaterThan(0);
    },
  );

  it.each(kinds)('%s of a deleted league says one line and is done', async (type, ids) => {
    const { handlers, reached, skipped, pageCache } = handlersFor();
    const handler = handlers[type];
    if (handler === undefined) throw new Error(`no ${type} handler`);
    const deletedJob = job(type, deletedLeagueId, ids);
    await expect(handler(deletedJob)).resolves.toBeUndefined();
    expect(skipped).toEqual([deletedJob]);
    expect(reached).toEqual([]);
    expect(pageCache.cleared()).toEqual([]);
  });

  it('bin.empty of a deleted league still runs: it carries the purge', async () => {
    const { handlers, reached, skipped, asked } = handlersFor();
    const handler = handlers['bin.empty'];
    if (handler === undefined) throw new Error('no bin.empty handler');
    await expect(
      handler(job('bin.empty', deletedLeagueId, { night: '1970-01-01' })),
    ).rejects.toThrow('the bin transaction was reached');
    // The purge's transaction first; its failure does not stop the bin's or the exports'
    // (step 2.133 fix round 2), and the first failure is the job's.
    expect(reached).toEqual([
      'the bin transaction',
      'the bin transaction',
      'the exports transaction',
    ]);
    expect(skipped).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('a job of a league in use runs as before', async () => {
    const { handlers, skipped, asked, pageCache } = handlersFor();
    const handler = handlers['cache.clear'];
    if (handler === undefined) throw new Error('no cache.clear handler');
    const ids = idsOf['cache.clear'] ?? {};
    await handler(job('cache.clear', liveLeagueId, ids));
    expect(asked).toEqual([liveLeagueId]);
    expect(skipped).toEqual([]);
    expect(pageCache.cleared()).toContain(`league:${liveLeagueId}:game:${ids.gameId}`);
  });
});
