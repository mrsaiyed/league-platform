// League settings → Export on the made-up stand-in (step 2.132): the owner's list is empty
// and "Prepare export" answers that exports need the database, while someone who may not
// export is still refused by the exports module's own read.
import { listMyExports } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import type { LeagueRequestContext } from './context.ts';
import { mayOpenExport, prepareExport } from './exports.ts';
import { standInLeagues, standInPeople, standInPorts } from './stand-in-ports.ts';

const ports = standInPorts({
  appEnv: 'test',
  publicBaseUrl: 'http://localhost:3000',
  log: () => {},
  emailFrom: 'hello@example.test',
});

async function requestOf(
  who: 'owner' | 'scheduler' | 'programAdmin',
  leagueId: string = standInLeagues.live.id,
): Promise<LeagueRequestContext> {
  const byId = await ports.findLeagueById(leagueId);
  const found = byId === undefined ? undefined : await ports.findLeague(byId.slug);
  if (found === undefined) throw new Error(`the stand-in has no league ${leagueId}`);
  const session = await ports.identify(standInPeople[who].token);
  if (!session.ok) throw new Error(`${who} not signed in`);
  const now = new Date();
  return {
    kind: 'league',
    requestId: 'stand-in-exports-test',
    league: { id: found.leagueId, slug: found.slug, status: found.status },
    account: {
      accountId: session.value.accountId,
      sessionId: session.value.sessionId,
      hasPassword: true,
      passwordEnteredAt: now,
      lastSignInAt: now,
    },
  };
}

const commandContext = (request: LeagueRequestContext) => ({
  leagueId: request.league.id,
  accountId: request.account?.accountId ?? null,
  requestId: request.requestId,
});

describe('exports on the made-up stand-in', () => {
  it("draws League settings' Export row for the league's owner only, not for an admin of one program or a scheduler", async () => {
    expect(await mayOpenExport(await requestOf('owner'), ports.exports)).toBe(true);
    expect(await mayOpenExport(await requestOf('scheduler'), ports.exports)).toBe(false);
    // An admin, but of one program of the draft league: the Export page refuses them.
    const draft = standInLeagues.draft.id;
    expect(await mayOpenExport(await requestOf('programAdmin', draft), ports.exports)).toBe(false);
  });

  it('lists none for the owner, and refuses one who may not export', async () => {
    const owner = await requestOf('owner');
    expect(await listMyExports(commandContext(owner), {}, ports.exports.deps)).toEqual({
      ok: true,
      value: [],
    });
    const scheduler = await requestOf('scheduler');
    const refused = await listMyExports(commandContext(scheduler), {}, ports.exports.deps);
    expect(refused.ok).toBe(false);
  });

  it('answers "Prepare export" with: exports need the database', async () => {
    expect(ports.exports.onTheDatabase).toBe(false);
    const asked = await prepareExport(
      await requestOf('owner'),
      'stand-in-key',
      ports.exports,
      new Date(),
      '/north-valley/admin/settings/export',
    );
    expect(asked).toEqual({ kind: 'refused', code: 'needs-database' });
  });
});
