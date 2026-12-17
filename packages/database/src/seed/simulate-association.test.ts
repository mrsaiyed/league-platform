// Step 2.294: a made-up association at start. The made-up database with
// `association: associationOn` (what LOCAL_SIMULATED_ASSOCIATION=on asks for) makes 6
// leagues owned by the association's owner, the first (the list's sport with a tracker) with
// two programs, each with its districts and played rounds, under-18s with the school
// preset's privacy, and every season passes the extended check; all of it under the stated
// start limit. Faults planted afterwards fail the new checks by name.
import { startingPagesOf } from '@srleagues/core';
import { seasonRulesPreset, sports, startingDesign, withSportRules } from '@srleagues/contracts';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';
import { applyMigrations, pgliteDriver } from '../migrations/index.ts';
import { countPlacedSchools } from './demo-places.ts';
import { madeUpDatabase } from './made-up-database.ts';
import {
  associationOn,
  associationOptionsFrom,
  associationOwner,
  planAssociation,
  simulateAssociationInto,
} from './simulate-association.ts';
import { checkSimulatedLeague } from './simulate-league-check.ts';
import { expectedTables } from './simulate-league-expected.ts';

/** The start's stated limit: "about two minutes" (STAGE-2 step 2.294). */
const startLimitSeconds = 120;

describe('the simulated association plan', () => {
  it('reads its size in the setting’s words and refuses what cannot be read', () => {
    expect(associationOptionsFrom([])).toEqual(associationOn);
    expect(associationOptionsFrom(['--schools', '40', '--leagues', '3'])).toEqual({
      ...associationOn,
      schools: 40,
      leagues: 3,
    });
    expect(associationOptionsFrom(['--teams', '4'])).toMatch(/^Not understood: --teams 4\./);
    expect(associationOptionsFrom(['--leagues', '0'])).toMatch(/leagues/);
    expect(associationOptionsFrom(['--schools', '5', '--districts', '4'])).toBe(
      'Each district needs at least 2 schools.',
    );
  });

  it('makes one league a sport, the first with two programs and season names unique in it', () => {
    const plans = planAssociation(associationOn);
    expect(plans).toHaveLength(7);
    const [boys, girls] = plans;
    expect(boys!.slug).toBe(girls!.slug);
    expect(boys!.sportKey).toBe(sports[0].key);
    expect([boys!.program, girls!.program]).toEqual([
      { slug: 'boys', name: 'Boys', default: true },
      { slug: 'girls', name: 'Girls', default: false },
    ]);
    expect(boys!.season.slug).not.toBe(girls!.season.slug);
    // The same schools in every league, 4 districts of 7.
    const schools = (i: number) => plans[i]!.divisions.flatMap((d) => d.teams.map((t) => t.name));
    for (let i = 1; i < plans.length; i += 1) expect(schools(i).sort()).toEqual(schools(0).sort());
    for (const plan of plans) {
      expect(plan.owner).toEqual(associationOwner);
      expect(plan.audience).toBe('youth');
      expect(plan.divisions.map((d) => d.teams.length)).toEqual([7, 7, 7, 7]);
      // Only a sport with a tracker has tracked games (box scores); the others final scores.
      const tracker = sports.find((s) => s.key === plan.sportKey)?.tracker === true;
      expect(plan.games.some((g) => g.plays !== null)).toBe(tracker);
    }
    expect(new Set(plans.map((p) => p.slug)).size).toBe(6);
  });

  it('scores each sport as it counts: volleyball in sets, American football in 7s and 3s', () => {
    const plans = planAssociation(associationOn);
    // Found by the list's own words (no sport is named in code): the one played in sets, and
    // the one with small scores played in quarters.
    const gamesOf = (periodWord: string) =>
      plans.find(
        (p, k) => k > 1 && sports.find((s) => s.key === p.sportKey)?.periodWord === periodWord,
      )!.games;
    for (const g of gamesOf('set')) {
      expect([g.homeScore, g.awayScore].sort()).toEqual([Math.min(g.homeScore, g.awayScore), 3]);
      expect(Math.min(g.homeScore, g.awayScore)).toBeLessThanOrEqual(2);
    }
    const madeOfSevensAndThrees = (n: number) =>
      Array.from({ length: n + 1 }, (_, t) => t).some((t) => 7 * t <= n && (n - 7 * t) % 3 === 0);
    const football = gamesOf('quarter');
    for (const g of football) {
      expect(madeOfSevensAndThrees(g.homeScore) && madeOfSevensAndThrees(g.awayScore)).toBe(true);
    }
    expect(football.some((g) => g.homeScore + g.awayScore >= 14)).toBe(true);
    // A game is drawn only in a sport that ends in a draw (S-327); every other game has a winner.
    for (const plan of plans) {
      const draws = sports.find((s) => s.key === plan.sportKey)?.ending === 'win-draw-loss';
      for (const g of plan.games) {
        if (!draws) expect(g.homeScore).not.toBe(g.awayScore);
      }
    }
  });

  it('ends some soccer games in a draw, the same ones every time, and counts it 1 point each', () => {
    const soccer = (plans: ReturnType<typeof planAssociation>) =>
      plans.find((p) => sports.find((s) => s.key === p.sportKey)?.ending === 'win-draw-loss')!;
    const plan = soccer(planAssociation(associationOn));
    const drawn = plan.games.filter((g) => g.homeScore === g.awayScore && g.callOff === null);
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.length).toBeLessThan(plan.games.length);
    // Repeatable: planned again from the same seed, the same games are drawn.
    const again = soccer(planAssociation(associationOn));
    expect(again.games.map((g) => [g.number, g.homeScore, g.awayScore])).toEqual(
      plan.games.map((g) => [g.number, g.homeScore, g.awayScore]),
    );
    // The worked-out table: each side of a draw has 1 point, a win 3 (the soccer row's own).
    const sport = sports.find((s) => s.key === plan.sportKey)!;
    expect([sport.points.win, sport.points.draw]).toEqual([3, 1]);
    const rules = withSportRules(seasonRulesPreset('high-school'), sport);
    const rows = expectedTables(plan, rules).flatMap((t) => [...t.rows.values()]);
    for (const row of rows) {
      expect(row.points).toBe(3 * row.wins + 1 * row.ties);
    }
    // A game called off has no result, so no draw to count.
    const drawnTeams = new Set(drawn.flatMap((g) => [g.home, g.away]));
    expect(
      rows
        .filter((r) => r.ties > 0)
        .map((r) => r.team)
        .sort(),
    ).toEqual([...drawnTeams].sort());
  });
});

// The start is timed against its 120 s limit; the file stays in vitest's one group so
// GitHub's --shard=k/3 can place it (step 2.294 fix 2, T-931). Its cases run one after the
// other, with a test limit (300 s) longer than the start's, so a slow start fails the
// 120 s check by name instead of timing out.
describe.sequential(
  'the practice site started with a simulated association',
  { timeout: 300_000 },
  () => {
    it('makes 6 leagues owned by one person, every season checked, under the start limit', async () => {
      const started = performance.now();
      const made = await madeUpDatabase({ association: associationOn });
      const seconds = (performance.now() - started) / 1000;
      try {
        const association = made.association!;
        // The start limit, for the whole made-up database with the association in it.
        expect(seconds).toBeLessThan(startLimitSeconds);
        expect(association.seconds).toBeLessThan(startLimitSeconds);
        for (const [k, report] of association.reports.entries()) {
          const failed = report.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`);
          expect(failed, association.played[k]!.plan.slug).toEqual([]);
          expect(report.checks.map((c) => c.name)).toEqual(
            expect.arrayContaining(['league-shape', 'privacy', 'box-scores', 'standings']),
          );
        }
        // 6 leagues, all owned by the association's owner (league-shape checks the owner per
        // season), the first with its two programs' seasons in one league.
        const leagueIds = association.played.map((p) => p.leagueId);
        expect(new Set(leagueIds).size).toBe(6);
        expect(leagueIds[0]).toBe(leagueIds[1]);
        expect(association.played.map((p) => p.plan.program?.name ?? null)).toEqual([
          'Boys',
          'Girls',
          null,
          null,
          null,
          null,
          null,
        ]);
        // Played rounds in every league; box scores (tracked games) in the first league only.
        for (const played of association.played) {
          expect(played.plan.games.filter((g) => g.callOff === null).length).toBeGreaterThan(0);
          const boxes = association.reports[association.played.indexOf(played)]!.checks.find(
            (c) => c.name === 'box-scores',
          );
          expect(boxes?.ok).toBe(true);
        }
        expect(
          association.played.filter((p) => p.plan.games.some((g) => g.plays !== null)),
        ).toHaveLength(2);
      } finally {
        await made.close();
      }
    }, 400_000);
  },
);

describe('the simulated association, placed (step 2.361)', () => {
  it('places every school at a made-up point, the same in both programs of a league', async () => {
    const pglite = new PGlite();
    try {
      const run = await applyMigrations(pgliteDriver(pglite));
      if (!run.ok) throw new Error(run.error.message);
      const small = {
        ...associationOn,
        schools: 8,
        leagues: 2,
        districts: 2,
        rounds: 1,
        tracked: 0,
      };
      const made = await simulateAssociationInto(pglite, small);
      const leagueIds = [...new Set(made.played.map((p) => p.leagueId))];
      expect(leagueIds).toHaveLength(2);
      for (const leagueId of leagueIds) {
        expect(await countPlacedSchools(pglite, leagueId)).toBe(8);
        const { rows } = await pglite.query<{ n: number }>(
          `select count(*)::int as n from teams t join venues v
             on v.league_id = t.league_id and v.id = t.home_venue_id
           where t.league_id = $1 and t.deleted_at is null and v.place_lat is not null
             and t.place_lat = v.place_lat and t.place_lon = v.place_lon`,
          [leagueId],
        );
        // League one holds two programs' teams of the same 8 schools: 16, then 8.
        expect(rows[0]!.n).toBe(leagueId === leagueIds[0] ? 16 : 8);
      }
    } finally {
      await pglite.close();
    }
  }, 300_000);
});

describe('the extended check', () => {
  it('fails league-shape and privacy by name when a fault is planted', async () => {
    const pglite = new PGlite();
    const run = await applyMigrations(pgliteDriver(pglite));
    if (!run.ok) throw new Error(`migrations failed: ${run.error.code}`);
    const size = { schools: 8, leagues: 2, districts: 2, rounds: 1, tracked: 1, seed: 3 };
    const { played } = await simulateAssociationInto(pglite, size);
    const programs = await pglite.query<{ n: number }>(
      'select count(*)::int as n from programs where league_id = $1',
      [played[0]!.leagueId],
    );
    expect(programs.rows[0]!.n).toBe(2);
    const girls = played[1]!;
    expect((await checkSimulatedLeague(pglite, girls)).passed).toBe(true);
    const boys = played[0]!;
    expect((await checkSimulatedLeague(pglite, boys)).passed).toBe(true);
    await pglite.query(
      `update people set is_minor = false where id = (select r.person_id from roster_entries r
         join teams t on t.id = r.team_id where t.season_id = $1 limit 1)`,
      [girls.seasonId],
    );
    await pglite.query('update programs set sport_key = $2 where league_id = $1', [
      girls.leagueId,
      sports[1].key,
    ]);
    const after = await checkSimulatedLeague(pglite, girls);
    expect(after.checks.filter((c) => !c.ok).map((c) => c.name)).toEqual([
      'league-shape',
      'privacy',
    ]);
    // The unticked player is found by the child count itself (read through isMinorSql, R-28).
    expect(after.checks.find((c) => c.name === 'privacy')?.detail).toContain(
      '1 rostered player(s) not marked minors',
    );
    // The league confirms showing children in full: privacy fails, naming the setting and
    // every kind of page a visitor reads a last name on (roster, game page, statistics).
    await pglite.query(
      `delete from setting_values where league_id = $1 and key = 'privacy.childrenInFullConfirmed'`,
      [boys.leagueId],
    );
    await pglite.query(
      `insert into setting_values (league_id, level, key, value)
       values ($1, 'league', 'privacy.childrenInFullConfirmed', '{"version": 1, "value": true}')`,
      [boys.leagueId],
    );
    const shown = await checkSimulatedLeague(pglite, boys);
    const privacy = shown.checks.find((c) => c.name === 'privacy');
    expect(privacy?.ok).toBe(false);
    for (const said of [
      'the league has confirmed showing children in full',
      'a roster shows',
      'a game page shows',
      'statistics shows',
      'leaders shows',
    ]) {
      expect(privacy?.detail).toContain(said);
    }
    // The association starts with its own pages in the draft (step 2.311): a draft holding
    // the rec pages instead fails league-shape by name.
    await pglite.query(
      `update sites set pages_draft = jsonb_build_object('version', 1, 'pages', $2::jsonb)
        where league_id = $1`,
      [boys.leagueId, JSON.stringify(startingPagesOf('recreational'))],
    );
    const shape = (await checkSimulatedLeague(pglite, boys)).checks.find(
      (c) => c.name === 'league-shape',
    );
    expect(shape?.detail).toContain(
      "the site's draft does not hold the association starting pages",
    );
    // And with its own design in the draft (part b): a draft design of crest fails by name.
    await pglite.query(
      `update sites set design_draft = $2::jsonb, starting_design = 'crest' where league_id = $1`,
      [boys.leagueId, JSON.stringify(startingDesign('crest'))],
    );
    expect(
      (await checkSimulatedLeague(pglite, boys)).checks.find((c) => c.name === 'league-shape')
        ?.detail,
    ).toContain("the site's draft design is not the association design");
    await pglite.close();
  }, 200_000);
});
