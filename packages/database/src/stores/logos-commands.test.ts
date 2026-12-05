// Step 2.274's logo commands and reads against the real database (0046): a logo is kept
// beside its team or its league, replaced by a new row, removed, and never reached
// through another league, by the commands, by the reads or past the row fence. The
// isolation cases are in ../isolation; the archived season in archived-season-guards.
import type { PGlite } from '@electric-sql/pglite';
import {
  removeLeagueLogo,
  removeTeamLogo,
  setLeagueLogo,
  setTeamLogo,
  type CommandDeps,
  type Job,
  type LeaguesTx,
  type LogosTx,
  type TeamsTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { withTransaction } from '../db/index.ts';
import { findLogo, findLogoFile, listLogos } from '../queries/index.ts';
import { freshSchema, newLeague, newSeason, newTeam } from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { divisionsStore } from './divisions-store.ts';
import { leaguesStore } from './leagues-store.ts';
import { madeUpPng } from './logo-png.test-helper.ts';
import { logosStore } from './logos-store.ts';
import { teamsStore } from './teams-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<TeamsTx & LeaguesTx & LogosTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  const transaction = commandTransaction(db, (scope) => ({
    jobs: { enqueue: async (_job: Job) => {} },
    leagues: leaguesStore(scope),
    divisions: divisionsStore(scope),
    teams: teamsStore(scope),
    logos: logosStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  }));
  deps = { transaction, events: [], log: () => {}, now: () => 0 };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

async function league() {
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const teamId = await newTeam(pglite, made.leagueId, seasonId);
  return {
    ...made,
    teamId,
    as: { leagueId: made.leagueId, accountId: made.ownerId, requestId: 'r' },
  };
}

const read = (leagueId: string) =>
  withTransaction(db, { leagueId }, (scope) => listLogos(scope), { snapshot: 'page' });
const file = (leagueId: string, logoId: string) =>
  withTransaction(db, { leagueId }, (scope) => findLogoFile(scope, logoId), { snapshot: 'page' });

describe('a logo kept beside its team and its league (0046)', () => {
  it('keeps, replaces with a new row and removes a team logo and the league crest', async () => {
    const a = await league();
    const png = madeUpPng(64, 32);
    const first = await setTeamLogo(a.as, { teamId: a.teamId, png: madeUpPng(8, 8) }, deps);
    const second = await setTeamLogo(a.as, { teamId: a.teamId, png }, deps);
    const crest = await setLeagueLogo(a.as, { png: madeUpPng(16, 16) }, deps);
    if (!first.ok || !second.ok || !crest.ok) throw new Error('not kept');
    expect(second.value.logoId).not.toBe(first.value.logoId);
    expect(await read(a.leagueId)).toEqual(
      expect.arrayContaining([
        { id: second.value.logoId, teamId: a.teamId, width: 64, height: 32 },
        { id: crest.value.logoId, teamId: null, width: 16, height: 16 },
      ]),
    );
    expect(await read(a.leagueId)).toHaveLength(2);
    // The crest read alone, what every page's header draws (step 2.216 fix, M4).
    expect(
      await withTransaction(db, { leagueId: a.leagueId }, (scope) => findLogo(scope, null)),
    ).toEqual({ id: crest.value.logoId, teamId: null, width: 16, height: 16 });
    expect(await file(a.leagueId, second.value.logoId)).toEqual(png);
    expect(await file(a.leagueId, first.value.logoId)).toBeUndefined();
    expect(await removeTeamLogo(a.as, { teamId: a.teamId }, deps)).toEqual({
      ok: true,
      value: { removed: true },
    });
    expect(await removeLeagueLogo(a.as, {}, deps)).toEqual({ ok: true, value: { removed: true } });
    expect(await read(a.leagueId)).toEqual([]);
  });

  it("never reads or writes another league's logo through this league", async () => {
    const a = await league();
    const b = await league();
    const theirs = await setTeamLogo(b.as, { teamId: b.teamId, png: madeUpPng(8, 8) }, deps);
    const theirCrest = await setLeagueLogo(b.as, { png: madeUpPng(8, 8) }, deps);
    if (!theirs.ok || !theirCrest.ok) throw new Error('not kept');
    // Their team named from this league: no such team here, and nothing is written.
    expect(await setTeamLogo(a.as, { teamId: b.teamId, png: madeUpPng(4, 4) }, deps)).toMatchObject(
      { error: { code: 'team-not-found' } },
    );
    expect(await removeTeamLogo(a.as, { teamId: b.teamId }, deps)).toMatchObject({
      error: { code: 'team-not-found' },
    });
    // Their logo's id read through this league: no row.
    expect(await file(a.leagueId, theirs.value.logoId)).toBeUndefined();
    expect(await file(a.leagueId, theirCrest.value.logoId)).toBeUndefined();
    expect(await read(a.leagueId)).toEqual([]);
    // This league's crest removed leaves theirs.
    await removeLeagueLogo(a.as, {}, deps);
    expect(await read(b.leagueId)).toHaveLength(2);
    expect(await file(b.leagueId, theirs.value.logoId)).toEqual(madeUpPng(8, 8));
  });

  it('refuses, in the database itself, a file that is not a PNG, too big, or too large a size', async () => {
    const a = await league();
    const insert = (png: string, width = 8) =>
      pglite.query(
        `insert into logos (league_id, team_id, png, width, height)
         values ($1, null, ${png}, $2, 8)`,
        [a.leagueId, width],
      );
    const svg = `convert_to('<svg xmlns="http://www.w3.org/2000/svg">' || repeat(' ', 40) || '</svg>', 'UTF8')`;
    await expect(insert(svg)).rejects.toThrow(/logos_png_signature/);
    const big = `decode('89504e470d0a1a0a' || repeat('00', 65536), 'hex')`;
    await expect(insert(big)).rejects.toThrow(/logos_png_size/);
    const fine = `decode('89504e470d0a1a0a' || repeat('00', 40), 'hex')`;
    await expect(insert(fine, 257)).rejects.toThrow(/logos_width/);
    await insert(fine);
    // One per league: a second crest is refused (the store replaces, never adds).
    await expect(insert(fine)).rejects.toThrow(/logos_one_for_the_league/);
  });
});
