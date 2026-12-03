// Step 2.304 part b against the made-up database (T-201): the made-up export with the old
// site's playoff weeks 6 and 7 (`playoffs_by_week`) is transferred. The last marked week's
// games 1 and 2 become the semifinals, each between its game's two teams, and game 3 the
// final, between their winners; week 6 (a play-in) stays a week. A re-run changes nothing,
// and an admin's own bracket is never laid over.
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sampleExportWithBracket } from './source-transfer-sample.test-helper.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
let slug: string;
let email: string;
let leagueId: string;
const clock = { now: () => Date.UTC(2026, 11, 2, 12, 0, 0) };
const transfer = async () => {
  const outcome = await transferSourceExport({
    pglite,
    league: slug,
    actorEmail: email,
    data: sampleExportWithBracket(),
    dryRun: false,
    clock,
  });
  if (!outcome.ok || outcome.done.refused.length > 0) {
    throw new Error(`the transfer did not land: ${JSON.stringify(outcome)}`);
  }
};

beforeAll(async () => {
  pglite = await freshSchema();
  const league = await newLeague(pglite);
  leagueId = league.leagueId;
  await newSeason(pglite, leagueId, league.defaultProgramId, { slug: 'first', isCurrent: true });
  ({ slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    leagueId,
  ]));
  ({ email } = await one<{ email: string }>(pglite, 'select email from accounts where id = $1', [
    league.ownerId,
  ]));
  await transfer();
});
afterAll(async () => {
  await pglite.close();
});

/**
 * The bracket's slots as lines: "1-1 Made-up Comets v Made-up Meteors: Week 7 game 30-21",
 * the final's sides as the slots they take the winner of.
 */
const slots = async () =>
  (
    await pglite.query<{ line: string }>(
      `select b.round || '-' || b.position || ' ' ||
         coalesce(h.name, 'winner of ' || hs.round || '-' || hs.position) || ' v ' ||
         coalesce(a.name, 'winner of ' || as_.round || '-' || as_.position) || ': ' ||
         coalesce(r.label || ' game ' || g.home_score || '-' || g.away_score, 'no game') as line
       from bracket_slots b
       left join teams h on h.id = b.home_team_id
       left join teams a on a.id = b.away_team_id
       left join bracket_slots hs on hs.id = b.home_slot_id
       left join bracket_slots as_ on as_.id = b.away_slot_id
       left join games g on g.id = b.game_id
       left join rounds r on r.id = g.round_id
       where b.league_id = $1 order by b.round, b.position`,
      [leagueId],
    )
  ).rows.map((r) => r.line);

const layoutsLogged = async () =>
  (
    await one<{ n: number }>(
      pglite,
      `select count(*)::int as n from activity_log
       where league_id = $1 and action = 'scheduling.set_bracket'`,
      [leagueId],
    )
  ).n;

describe('the old site bracket, transferred', () => {
  it("the sample's week 7 becomes its bracket", async () => {
    expect(await slots()).toEqual([
      '1-1 Made-up Comets v Made-up Meteors: Week 7 game 30-21',
      '1-2 Made-up Rockets v Made-up Planets: Week 7 game 19-25',
      '2-1 winner of 1-1 v winner of 1-2: Week 7 game 22-27',
    ]);
    expect(await layoutsLogged()).toBe(1);
  });

  it('an earlier marked week stays a week of playoff games, out of the bracket', async () => {
    const playIn = await pglite.query<{ line: string }>(
      `select r.label || ': ' || st.type as line
       from games g join rounds r on r.id = g.round_id join stages st on st.id = g.stage_id
       where g.league_id = $1 and r.label = 'Week 6'
         and not exists (select 1 from bracket_slots b where b.game_id = g.id)`,
      [leagueId],
    );
    expect(playIn.rows.map((r) => r.line)).toEqual(['Week 6: playoff']);
  });

  it('a re-run changes nothing', async () => {
    const before = await slots();
    const ids = (
      await pglite.query<{ id: string }>(
        'select id from bracket_slots where league_id = $1 order by id',
        [leagueId],
      )
    ).rows;
    await transfer();
    expect(await slots()).toEqual(before);
    expect(
      (
        await pglite.query<{ id: string }>(
          'select id from bracket_slots where league_id = $1 order by id',
          [leagueId],
        )
      ).rows,
    ).toEqual(ids);
    expect(await layoutsLogged()).toBe(1);
  });

  it("an admin's own bracket stands: a re-run after it is taken away lays out none", async () => {
    // As the admin's empty layout leaves it; the transfer's own layout is already logged.
    await pglite.query('delete from bracket_slots where league_id = $1', [leagueId]);
    await transfer();
    expect(await slots()).toEqual([]);
  });
});
