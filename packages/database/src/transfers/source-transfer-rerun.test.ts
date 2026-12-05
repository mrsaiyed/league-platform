// The fix round of step 2.79 (the review's H1, H2, M1, M2, M3 and the fidelity items),
// against the made-up database (T-201): every row the transfer makes has an id worked out
// from the league and the source row (T-608), so a later run finds it whatever an admin
// renamed it to; a run cut off after the schedule draft resumes; a league with rows of its
// own is refused; a refused roster place loses a line, never the game. A fresh league each.
import type { PGlite } from '@electric-sql/pglite';
import { sourceTransferId, type SourceData } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { insertTeam } from '../queries/insert-team.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { transferSourceExport, type SourceTransferOptions } from './source-transfer.ts';

let pglite: PGlite;
const clock = { now: () => Date.UTC(2026, 10, 29, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
});
afterAll(async () => {
  await pglite.close();
});

type Made = { leagueId: string; programId: string; slug: string; email: string };
async function madeUpLeague(): Promise<Made> {
  const league = await newLeague(pglite);
  // As `npm run league:make` leaves it: a first season, current, with nothing in it.
  await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  const { slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    league.leagueId,
  ]);
  const { email } = await one<{ email: string }>(
    pglite,
    'select email from accounts where id = $1',
    [league.ownerId],
  );
  return { leagueId: league.leagueId, programId: league.defaultProgramId, slug, email };
}

const run = (
  at: Made,
  dryRun: boolean,
  more: { data?: SourceData } & Pick<SourceTransferOptions, 'afterScheduleDraft'> = {},
) =>
  transferSourceExport({
    pglite,
    league: at.slug,
    actorEmail: at.email,
    data: more.data ?? sampleExport(),
    dryRun,
    clock,
    ...(more.afterScheduleDraft === undefined
      ? {}
      : { afterScheduleDraft: more.afterScheduleDraft }),
  });

const tables = ['seasons', 'divisions', 'teams', 'people', 'roster_entries', 'games'];
async function counts(leagueId: string) {
  const out: Record<string, number> = {};
  for (const table of tables) {
    out[table] = (
      await one<{ n: number }>(
        pglite,
        `select count(*)::int as n from ${table} where league_id = $1`,
        [leagueId],
      )
    ).n;
  }
  return out;
}
const nothing = {
  seasons: 0,
  divisions: 0,
  teams: 0,
  people: 0,
  rosterPlaces: 0,
  games: 0,
  results: 0,
  awards: 0,
  sponsors: 0,
  plays: 0,
};
const decidedGames = async (leagueId: string) =>
  (
    await one<{ n: number }>(
      pglite,
      `select count(*)::int as n from games where league_id = $1 and status in ('final', 'forfeit')`,
      [leagueId],
    )
  ).n;

describe('transferSourceExport, the fix round (T-608)', () => {
  it('keeps two people of one name on one team apart on the first run (H1)', async () => {
    const at = await madeUpLeague();
    const data = sampleExport();
    // The second Ada Lane plays on the first Ada's team of the second season.
    const moved: SourceData = {
      ...data,
      rosters: data.rosters.map((r) =>
        r.teamId === ids.teamB2 && r.playerId.endsWith('68') ? { ...r, teamId: ids.teamA2 } : r,
      ),
    };
    const outcome = await run(at, false, { data: moved });
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.found).toEqual(nothing);
    const adas = await pglite.query<{ id: string; jersey_number: string | null }>(
      `select p.id, r.jersey_number from people p
       join roster_entries r on r.league_id = p.league_id and r.person_id = p.id
       join teams t on t.id = r.team_id
       where p.league_id = $1 and p.first_name = 'Ada' and p.last_name = 'Lane'
         and t.name = 'Made-up Comets Two'`,
      [at.leagueId],
    );
    expect(adas.rows.map((r) => r.jersey_number).sort()).toEqual(['12', '4']);
    expect(new Set(adas.rows.map((r) => r.id)).size).toBe(2);
  });

  it('keeps an admin’s renames and makes nothing twice on the next run (H2)', async () => {
    const at = await madeUpLeague();
    const first = await run(at, false);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.refused).toEqual([]);
    const before = await counts(at.leagueId);
    const fixed = (kind: 'season' | 'team' | 'person', id: string) =>
      sourceTransferId(at.leagueId, kind, id);
    // As an admin would change them: a person, a team of each season (name and short
    // name), and a season's short name.
    await pglite.query(`update people set first_name = 'Bob' where id = $1`, [
      await fixed('person', ids.bo),
    ]);
    await pglite.query(`update teams set name = 'Comets FC', slug = 'comets-fc' where id = $1`, [
      await fixed('team', ids.teamA),
    ]);
    await pglite.query(`update teams set name = 'Rockets FC', slug = 'rockets-fc' where id = $1`, [
      await fixed('team', ids.teamB2),
    ]);
    await pglite.query(`update seasons set slug = 'autumn-25' where id = $1`, [
      await fixed('season', ids.s1),
    ]);
    const again = await run(at, false);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.made).toEqual(nothing);
    expect(again.done.skipped).toEqual(nothing);
    expect(again.done.refused).toEqual([]);
    expect(await counts(at.leagueId)).toEqual(before);
    const names = await pglite.query<{ name: string }>(
      `select name from teams where league_id = $1 order by name`,
      [at.leagueId],
    );
    expect(names.rows.map((r) => r.name)).toContain('Comets FC');
    expect(names.rows.map((r) => r.name)).toContain('Rockets FC');
    expect(
      (
        await one<{ first_name: string }>(pglite, 'select first_name from people where id = $1', [
          await fixed('person', ids.bo),
        ])
      ).first_name,
    ).toBe('Bob');
  });

  it('resumes a run cut off after the schedule draft: the games are published and scored (M1)', async () => {
    const at = await madeUpLeague();
    let cut = false;
    await expect(
      run(at, false, {
        afterScheduleDraft: async () => {
          if (!cut) {
            cut = true;
            throw new Error('cut off');
          }
        },
      }),
    ).rejects.toThrow('cut off');
    expect((await counts(at.leagueId)).games).toBe(0);
    const resumed = await run(at, false);
    if (!resumed.ok) throw new Error(resumed.problem);
    expect(resumed.done.refused).toEqual([]);
    // The first season's two games were already in its draft: taken as made, not again.
    expect(resumed.done.found.games).toBe(2);
    expect(resumed.done.made.games).toBe(2);
    expect((await counts(at.leagueId)).games).toBe(4);
    // Three of the sample's four games are decided (the fourth is not played).
    expect(await decidedGames(at.leagueId)).toBe(3);
    const third = await run(at, false);
    if (!third.ok) throw new Error(third.problem);
    expect(third.done.made).toEqual(nothing);
  });

  it('refuses a league that holds people, teams or seasons in use it did not make (M2)', async () => {
    const own = await madeUpLeague();
    await pglite.query(
      `insert into people (league_id, first_name, last_name) values ($1, 'Sam', 'Lee')`,
      [own.leagueId],
    );
    expect(await run(own, true)).toEqual({ ok: false, problem: 'league-has-own-rows' });
    expect(await run(own, false)).toEqual({ ok: false, problem: 'league-has-own-rows' });
    const inUse = await madeUpLeague();
    const season = await one<{ id: string }>(
      pglite,
      `select id from seasons where league_id = $1 and slug = 'first'`,
      [inUse.leagueId],
    );
    await pglite.query(`insert into divisions (league_id, season_id, name) values ($1, $2, 'A')`, [
      inUse.leagueId,
      season.id,
    ]);
    const before = await counts(inUse.leagueId);
    expect(await run(inUse, false)).toEqual({ ok: false, problem: 'league-has-own-rows' });
    expect(await counts(inUse.leagueId)).toEqual(before);
  });

  it('stops when the league is published part-way, and publishes nothing more (Low)', async () => {
    const at = await madeUpLeague();
    const outcome = await run(at, false, {
      afterScheduleDraft: async () => {
        await pglite.query(`update leagues set status = 'live' where id = $1`, [at.leagueId]);
      },
    });
    expect(outcome).toMatchObject({ ok: false, problem: 'league-published' });
    expect((await counts(at.leagueId)).games).toBe(0);
  });

  it('records a game without the line of a refused roster place, and names it (fidelity)', async () => {
    const at = await madeUpLeague();
    // Ada's person is there but in the bin: her roster place is refused.
    await pglite.query(
      `insert into people (id, league_id, first_name, last_name, deleted_at)
       values ($1, $2, 'Ada', 'Lane', now())`,
      [await sourceTransferId(at.leagueId, 'person', ids.ada), at.leagueId],
    );
    const outcome = await run(at, false);
    if (!outcome.ok) throw new Error(outcome.problem);
    // Three of the sample's four games are decided (the fourth is not played).
    expect(await decidedGames(at.leagueId)).toBe(3);
    expect(outcome.done.refused).toContainEqual({
      what: 'line',
      name: 'Ada Lane in Fall 2025, week 1, Made-up Comets v Made-up Rockets',
      code: 'player-not-on-team',
    });
    expect(outcome.done.refused.some((r) => r.what === 'result')).toBe(false);
  });

  it('lists a broken lineage with both seasons, and counts what it skipped (fidelity, M3)', async () => {
    const at = await madeUpLeague();
    // An empty season of the league's own holds the first season's short name.
    await newSeason(pglite, at.leagueId, at.programId, { slug: 'fall2025' });
    const outcome = await run(at, false);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.refused).toContainEqual({
      what: 'season',
      name: 'Fall 2025',
      code: 'season-slug-taken',
    });
    expect(outcome.done.refused).toContainEqual({
      what: 'lineage',
      name: 'Made-up Rockets (Spring 2026) and Made-up Rockets (Fall 2025)',
      code: 'earlier-team-missing',
    });
    expect(outcome.done.made).toMatchObject({ seasons: 1, teams: 2, games: 2 });
    expect(outcome.done.skipped).toMatchObject({ divisions: 2, teams: 2, games: 2, results: 2 });
  });

  it('a second team of one lineage in a season is a plain refusal, not a crash (sameTeamAs)', async () => {
    const at = await madeUpLeague();
    const outcome = await run(at, false);
    if (!outcome.ok) throw new Error(outcome.problem);
    const taken = await one<{ season_id: string; lineage_id: string }>(
      pglite,
      'select season_id, lineage_id from teams where id = $1',
      [await sourceTransferId(at.leagueId, 'team', ids.teamA2)],
    );
    const db = createDatabase({ kind: 'pglite', pglite });
    try {
      const made = await withTransaction(db, { leagueId: at.leagueId }, (scope) =>
        insertTeam(scope, {
          seasonId: taken.season_id,
          divisionId: null,
          slug: 'another-comets',
          name: 'Another Comets',
          color: null,
          statsVisibility: 'everyone',
          lineageId: taken.lineage_id,
        }),
      );
      expect(made).toBe('lineage-taken');
    } finally {
      await db.close();
    }
  });
});
