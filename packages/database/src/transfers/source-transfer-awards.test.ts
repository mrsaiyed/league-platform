// Step 2.282, against the made-up database (T-201): a season's awards come across. The
// sample's two weeks of awards land, each name a person, a team or a kept note (never
// dropped), on its week's round; a second run finds them all ("Already there"); an admin
// renames an award type and a later run leaves the new name; league B can neither read
// nor rename league A's awards (the league fence, row-level security).
import type { PGlite } from '@electric-sql/pglite';
import {
  defaultNamePolicy,
  describeSourceTransfer,
  publicSeasonAwards,
  eventHandlers,
  renameAwardType,
  sourceTransferId,
  type CommandDeps,
  type ContentTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { transactionOf } from '../db/transaction-scope.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { accessStore, activityLogStore, contentStore, jobsStore } from '../stores/index.ts';
import { listSeasonAwards } from '../queries/index.ts';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
const clock = { now: () => Date.UTC(2026, 11, 2, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
});
afterAll(async () => {
  await pglite.close();
});

type Made = { leagueId: string; ownerId: string; slug: string; email: string };
async function madeUpLeague(): Promise<Made> {
  const league = await newLeague(pglite);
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
  return { leagueId: league.leagueId, ownerId: league.ownerId, slug, email };
}

const run = (at: Made, dryRun = false, data = sampleExport()) =>
  transferSourceExport({
    pglite,
    league: at.slug,
    actorEmail: at.email,
    data,
    dryRun,
    clock,
  });

type AwardRow = {
  type: string;
  source_key: string;
  round: string | null;
  person: string | null;
  team: string | null;
  note: string | null;
};
const awardsOf = async (leagueId: string): Promise<AwardRow[]> =>
  (
    await pglite.query<AwardRow>(
      `select t.name as type, t.source_key, r.label as round,
         p.first_name || ' ' || p.last_name as person, tm.name as team, a.note
       from awards a
       join award_types t on t.league_id = a.league_id and t.id = a.award_type_id
       left join rounds r on r.league_id = a.league_id and r.id = a.round_id
       left join people p on p.league_id = a.league_id and p.id = a.person_id
       left join teams tm on tm.league_id = a.league_id and tm.id = a.team_id
       where a.league_id = $1
       order by r.label, t.sort_order, a.sort_order`,
      [leagueId],
    )
  ).rows;

const w = (
  type: string,
  source_key: string,
  round: string | null,
  winner: { person?: string; team?: string; note?: string },
): AwardRow => ({
  type,
  source_key,
  round,
  person: winner.person ?? null,
  team: winner.team ?? null,
  note: winner.note ?? null,
});

const cadencesOf = async (leagueId: string): Promise<Record<string, string>> =>
  Object.fromEntries(
    (
      await pglite.query<{ source_key: string; cadence: string }>(
        `select source_key, cadence from award_types where league_id = $1 order by source_key`,
        [leagueId],
      )
    ).rows.map((row) => [row.source_key, row.cadence]),
  );

describe('a season’s awards come across (step 2.282)', () => {
  it('brings two weeks of awards, each a person, a team or a kept note, then finds them again', async () => {
    const at = await madeUpLeague();
    const dry = await run(at, true);
    if (!dry.ok) throw new Error(dry.problem);
    expect(dry.done.made.awards).toBe(7);

    const first = await run(at);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.made.awards).toBe(7);
    expect(first.done.found.awards).toBe(0);
    // The champion, MVP and scoring leader are the season's own, on no week, with the site
    // text's Playoffs MVP and Defensive Player of the Year (step 2.305).
    expect(await awardsOf(at.leagueId)).toEqual([
      w('Player of the match', 'motm', 'Week 1', { person: 'Bo Reed' }),
      w('Akhlaq', 'akhlaq', 'Week 2', { person: 'Cy Moss' }),
      w('Championship', 'champ', null, { team: 'Made-up Comets' }),
      w('Most Valuable Player', 'mvp', null, { person: 'Ada Lane' }),
      w('Scoring Leader', 'scoring', null, { note: 'Old Name Nobody' }),
      w('Playoffs MVP', 'playoffs_mvp', null, { person: 'Bo Reed' }),
      w('Defensive Player of the Year', 'dpoy', null, { person: 'Cy Moss' }),
    ]);
    expect(await cadencesOf(at.leagueId)).toEqual({
      akhlaq: 'round',
      champ: 'season',
      dpoy: 'season',
      motm: 'round',
      mvp: 'season',
      playoffs_mvp: 'season',
      scoring: 'season',
    });
    // The kept name is listed in the report, never dropped.
    const words = describeSourceTransfer(first.plan, first.done, false).join('\n');
    expect(words).toContain('"Old Name Nobody" matches no one player or team of the season');
    expect(words).toContain('7 awards');

    const again = await run(at);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.made.awards).toBe(0);
    expect(again.done.found.awards).toBe(7);
    expect(describeSourceTransfer(again.plan, again.done, false).join('\n')).toMatch(
      /Already there from an earlier run, left as they are: .*, 7 awards, 3 sponsors and the play-by-play of 0 games\./,
    );
    expect(await awardsOf(at.leagueId)).toHaveLength(7);
  });

  it('lets an admin rename an award type, which a later run leaves; league B can neither read nor rename it', async () => {
    const a = await madeUpLeague();
    const b = await madeUpLeague();
    const ran = await run(a);
    if (!ran.ok) throw new Error(ran.problem);
    const typeId = await sourceTransferId(a.leagueId, 'award-type', 'akhlaq');
    const db = createDatabase({ kind: 'pglite', pglite });
    const deps: CommandDeps<ContentTx> = {
      transaction: commandTransaction(db, (scope) => ({
        jobs: jobsStore(scope),
        access: accessStore(scope),
        activity: activityLogStore(scope),
        content: contentStore(scope),
      })),
      events: [],
      log: () => {},
      now: () => clock.now(),
    };
    // League B's owner, in league B: the row is not there for them (the fence).
    const fromB = await renameAwardType(
      { leagueId: b.leagueId, accountId: b.ownerId, requestId: 'test' },
      { awardTypeId: typeId, name: 'Taken', version: 1 },
      deps,
    );
    expect(fromB).toEqual({ ok: false, error: { code: 'award-type-not-found' } });
    // League B's owner naming league A: refused before anything is read.
    const crossed = await renameAwardType(
      { leagueId: a.leagueId, accountId: b.ownerId, requestId: 'test' },
      { awardTypeId: typeId, name: 'Taken', version: 1 },
      deps,
    );
    expect(crossed.ok).toBe(false);
    const seenByB = await withTransaction(db, { leagueId: b.leagueId }, async (scope) => ({
      types: await transactionOf(scope).selectFrom('award_types').select('id').execute(),
      awards: await transactionOf(scope).selectFrom('awards').select('id').execute(),
    }));
    expect(seenByB).toEqual({ types: [], awards: [] });

    const renamed = await renameAwardType(
      { leagueId: a.leagueId, accountId: a.ownerId, requestId: 'test' },
      { awardTypeId: typeId, name: '  Good character ', version: 1 },
      deps,
    );
    expect(renamed).toEqual({ ok: true, value: { version: 2 } });
    const stale = await renameAwardType(
      { leagueId: a.leagueId, accountId: a.ownerId, requestId: 'test' },
      { awardTypeId: typeId, name: 'Again', version: 1 },
      deps,
    );
    expect(stale).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    const again = await run(a);
    if (!again.ok) throw new Error(again.problem);
    expect(
      (await one<{ name: string }>(pglite, 'select name from award_types where id = $1', [typeId]))
        .name,
    ).toBe('Good character');
    expect(ids.s1).toBeTruthy();
  });

  it('brings the award of a matched winner with no roster place in the season with no winner and no note, and the rest (2.299 fix 1, T-921)', async () => {
    const at = await madeUpLeague();
    const data = sampleExport();
    // Eve Hart comes over (a roster place in the second season) and is registered in the
    // first too, but on none of its teams: her first-season award has no place to link to.
    const eve = '00000000-0000-4000-8000-000000000038';
    const reg = (n: number, seasonId: string) => ({
      id: `00000000-0000-4000-8000-0000000000${n}`,
      seasonId,
      personId: eve,
      name: 'Eve Hart',
      jerseyNumber: null,
    });
    const withEve = {
      ...data,
      people: [...data.people, { id: eve }],
      players: [...data.players, reg(70, ids.s1), reg(71, ids.s2)],
      rosters: [
        ...data.rosters,
        { playerId: '00000000-0000-4000-8000-000000000071', teamId: ids.teamA2, sortOrder: 3 },
      ],
      awards: [...data.awards, { seasonId: ids.s1, week: 2, field: 'motm1', name: 'Eve Hart' }],
    };
    const first = await run(at, false, withEve);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.made.awards).toBe(8);
    expect(first.done.skipped.awards).toBe(0);
    const rows = await awardsOf(at.leagueId);
    // Linked as before: Ada Lane's MVP, the season's own (2.305).
    expect(rows).toContainEqual({
      type: 'Most Valuable Player',
      source_key: 'mvp',
      round: null,
      person: 'Ada Lane',
      team: null,
      note: null,
    });
    // Eve Hart's award: linked to no one and no note, since the typed name is a known
    // person's that the person rule would hide (fix 1, Medium 1).
    expect(rows).toContainEqual({
      type: 'Player of the match',
      source_key: 'motm',
      round: 'Week 2',
      person: null,
      team: null,
      note: null,
    });
    expect(JSON.stringify(rows)).not.toContain('Eve Hart');
    // The public awards page of an adults' league showing full names, where a kept note is
    // shown: Eve's award reads "not matched", and her name is nowhere on it.
    await pglite.query(`update leagues set audience = 'adult' where id = $1`, [at.leagueId]);
    const seasonId = await sourceTransferId(at.leagueId, 'season', ids.s1);
    await pglite.query(`update seasons set status = 'active' where league_id = $1 and id = $2`, [
      at.leagueId,
      seasonId,
    ]);
    const db = createDatabase({ kind: 'pglite', pglite });
    const seasonRows = await withTransaction(db, { leagueId: at.leagueId }, (scope) =>
      listSeasonAwards(scope, seasonId),
    );
    const weeks = publicSeasonAwards(seasonRows, {
      leagueId: at.leagueId,
      audience: 'adult',
      policy: { ...defaultNamePolicy, names: 'full_name' },
    });
    const week2 = weeks.find((week) => week.roundNumber === 2);
    expect(week2?.awards.find((a) => a.typeName === 'Player of the match')?.winners).toContainEqual(
      { kind: 'not-matched' },
    );
    expect(JSON.stringify(weeks)).not.toContain('Eve Hart');
    expect(first.done.refused.filter((r) => r.what === 'award')).toEqual([
      {
        what: 'award',
        name: expect.stringContaining('week 2, Player of the match'),
        code: 'winner-not-in-season',
      },
    ]);
    const words = describeSourceTransfer(first.plan, first.done, false).join('\n');
    expect(words).toContain('week 2, Player of the match');
    expect(words).toContain('holds no roster place in this season: brought with no winner');
    // The award's line names it by season, week and award, never by the person's name.
    const awardLines = words.split('\n').filter((line) => line.includes('Player of the match'));
    expect(awardLines.length).toBeGreaterThan(0);
    expect(awardLines.join('\n')).not.toContain('Eve Hart');
    expect(words).not.toMatch(/Season .*: a week or team it names is not of this season/);
  });

  it('brings with no winner the award of one placed only in an earlier season, and the later season’s other awards come (2.299)', async () => {
    const at = await madeUpLeague();
    const data = sampleExport();
    // Eve Hart has a place in the first season and is registered in the second on no team;
    // the second season's award to her once refused that season's awards as a whole.
    const eve = '00000000-0000-4000-8000-000000000038';
    const reg = (n: number, seasonId: string) => ({
      id: `00000000-0000-4000-8000-0000000000${n}`,
      seasonId,
      personId: eve,
      name: 'Eve Hart',
      jerseyNumber: null,
    });
    const reversed = {
      ...data,
      people: [...data.people, { id: eve }],
      players: [...data.players, reg(70, ids.s1), reg(71, ids.s2)],
      rosters: [
        ...data.rosters,
        { playerId: '00000000-0000-4000-8000-000000000070', teamId: ids.teamA, sortOrder: 3 },
      ],
      awards: [
        ...data.awards,
        { seasonId: ids.s2, week: 1, field: 'mvp', name: 'Eve Hart' },
        { seasonId: ids.s2, week: 1, field: 'champ', name: 'Made-up Rockets' },
      ],
    };
    const first = await run(at, false, reversed);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.made.awards).toBe(9);
    expect(first.done.skipped.awards).toBe(0);
    const rows = await awardsOf(at.leagueId);
    expect(rows.filter((row) => row.team === 'Made-up Rockets')).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain('Eve Hart');
    expect(first.done.refused.filter((r) => r.what === 'season' || r.what === 'award')).toEqual([
      {
        what: 'award',
        name: expect.stringContaining('week 1, Most Valuable Player'),
        code: 'winner-not-in-season',
      },
    ]);
  });

  it('names an award whose winner’s planned place is gone with a code of its own, never "not ready" (2.299 fix 1, Low 3)', async () => {
    const at = await madeUpLeague();
    const data = sampleExport();
    // Eve Hart holds a place on a first-season team; a first run brings her and her place.
    const eve = '00000000-0000-4000-8000-000000000038';
    const withEve = {
      ...data,
      people: [...data.people, { id: eve }],
      players: [
        ...data.players,
        {
          id: '00000000-0000-4000-8000-000000000070',
          seasonId: ids.s1,
          personId: eve,
          name: 'Eve Hart',
          jerseyNumber: null,
        },
      ],
      rosters: [
        ...data.rosters,
        { playerId: '00000000-0000-4000-8000-000000000070', teamId: ids.teamA, sortOrder: 3 },
      ],
    };
    const first = await run(at, false, withEve);
    if (!first.ok) throw new Error(first.problem);
    // Then her place is removed and she is put in the bin, so the place cannot come back.
    const person = await sourceTransferId(at.leagueId, 'person', eve);
    await pglite.query(`delete from roster_entries where league_id = $1 and person_id = $2`, [
      at.leagueId,
      person,
    ]);
    await pglite.query(`update people set deleted_at = now() where league_id = $1 and id = $2`, [
      at.leagueId,
      person,
    ]);
    const second = await run(at, false, {
      ...withEve,
      awards: [...withEve.awards, { seasonId: ids.s1, week: 2, field: 'motm1', name: 'Eve Hart' }],
    });
    if (!second.ok) throw new Error(second.problem);
    expect(second.done.refused.filter((r) => r.what === 'award')).toEqual([
      {
        what: 'award',
        name: expect.stringContaining('week 2, Player of the match'),
        code: 'winner-place-gone',
      },
    ]);
    const words = describeSourceTransfer(second.plan, second.done, false).join('\n');
    expect(words).toContain('no longer holds the roster place this season gave them');
  });

  it('gives the awards of a week whose round a published schedule removed to the season, as removing it later would (merge, T-921)', async () => {
    const at = await madeUpLeague();
    const seasonId = await sourceTransferId(at.leagueId, 'season', ids.s1);
    const week2 = await sourceTransferId(at.leagueId, 'round', `${ids.s1}/2`);
    await pglite.query(
      `insert into activity_log (league_id, action, summary, target_type, target_id, details)
       values ($1, 'scheduling.publish_schedule', 'Published', 'season', $2, $3)`,
      [at.leagueId, seasonId, JSON.stringify({ roundsRemoved: week2 })],
    );
    const first = await run(at);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.made.awards).toBe(7);
    expect(first.done.refused.filter((r) => r.what === 'award')).toEqual([]);
    const rows = await awardsOf(at.leagueId);
    // Only week 1's Player of the match is on a round: the season's own five never are.
    expect(rows.map((row) => row.round).sort()).toEqual([
      'Week 1',
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    // A run after it finds them and writes nothing new; the week is never made again.
    const again = await run(at);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.made.awards).toBe(0);
    expect(again.done.refused.filter((r) => r.what === 'award')).toEqual([]);
  });
  it('gives a later season’s week with awards but no games a round of its own with no day, so its awards stay that week’s on the public page (2.317, T-966)', async () => {
    const at = await madeUpLeague();
    const data = sampleExport();
    // The later season's games are all in week 1; its awards are in weeks 1 and 3, as a
    // real export's later season may have them.
    const withWeekly = {
      ...data,
      awards: [
        ...data.awards,
        { seasonId: ids.s2, week: 1, field: 'akhlaq', name: 'Bo Reed' },
        { seasonId: ids.s2, week: 3, field: 'akhlaq', name: 'Zed' },
        { seasonId: ids.s2, week: 3, field: 'motm1', name: 'Bo Reed' },
        { seasonId: ids.s2, week: 3, field: 'mvp', name: 'Bo Reed' },
      ],
    };
    const first = await run(at, false, withWeekly);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.refused).toEqual([]);
    expect(first.done.made.awards).toBe(11);
    const seasonId = await sourceTransferId(at.leagueId, 'season', ids.s2);
    const rounds = await pglite.query<{ label: string; date: string | null }>(
      `select label, date::text as date from rounds where league_id = $1 and season_id = $2
       order by number`,
      [at.leagueId, seasonId],
    );
    expect(rounds.rows.map((r) => r.label)).toEqual(['Week 1', 'Week 3']);
    expect(rounds.rows[1]?.date).toBeNull();
    const db = createDatabase({ kind: 'pglite', pglite });
    const rows = await withTransaction(db, { leagueId: at.leagueId }, (scope) =>
      listSeasonAwards(scope, seasonId),
    );
    const weeks = publicSeasonAwards(rows, {
      leagueId: at.leagueId,
      audience: 'adult',
      policy: defaultNamePolicy,
    });
    // Every weekly award is on its week, newest first; none is left on no week.
    expect(weeks.map((w) => [w.roundLabel, w.awards.map((a) => a.typeName)])).toEqual([
      ['Week 3', ['Akhlaq', 'Player of the match']],
      ['Week 1', ['Akhlaq']],
    ]);
    // A second run makes nothing again.
    const again = await run(at, false, withWeekly);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.made.awards).toBe(0);
    expect(again.done.refused).toEqual([]);
  });
});
