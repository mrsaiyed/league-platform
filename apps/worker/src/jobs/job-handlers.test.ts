// T-626 (step 2.133): a job of a league its owner deleted does nothing. Each handler that
// takes a league's id says one line and is done, never opening its league's transaction,
// sending, or clearing a page; `bin.empty` still runs, as it carries the purge; a job of a
// league in use runs as before.
import type { QueuedJob } from '@srleagues/core';
import { createLocalPageCache } from '@srleagues/providers';
import { describe, expect, it } from 'vitest';
import { jobHandlers, type JobHandlerDeps } from './job-handlers.ts';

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

const kinds: readonly (readonly [string, Record<string, string>])[] = [
  ['email.send', { invitationId: '01900000-0000-7000-8000-0000000000e1' }],
  [
    'cache.clear',
    {
      seasonId: '01900000-0000-7000-8000-0000000000c1',
      gameId: '01900000-0000-7000-8000-0000000000f1',
    },
  ],
  ['imports.run', { importId: '01900000-0000-7000-8000-0000000000b1' }],
  ['exports.build', { exportId: '01900000-0000-7000-8000-0000000000a1' }],
];

describe('jobs of a deleted league (T-626)', () => {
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
    expect(reached).toEqual(['the bin transaction']);
    expect(skipped).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('a job of a league in use runs as before', async () => {
    const { handlers, skipped, asked, pageCache } = handlersFor();
    const handler = handlers['cache.clear'];
    if (handler === undefined) throw new Error('no cache.clear handler');
    const [, ids] = kinds[1] ?? ['', {}];
    await handler(job('cache.clear', liveLeagueId, ids));
    expect(asked).toEqual([liveLeagueId]);
    expect(skipped).toEqual([]);
    expect(pageCache.cleared()).toContain(`league:${liveLeagueId}:game:${ids.gameId}`);
  });
});
