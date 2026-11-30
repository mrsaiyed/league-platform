// Step 2.268's Done test (S-226, T-823): a made-up export transferred, and the league
// published, shows its seasons, standings and a box score to a signed-out visitor with no
// other step: no rules set by hand, no standings worked out, no season opened. The seasons
// take the league's starting rules (its current season's); a season an admin has already
// given rules keeps them. The transfer never finishes a season: each it opens runs, the
// past ones left for the admin to finish (finishing cannot be undone, O-12). A re-run never
// opens again a season the admin hid (T-824), even once the export is fixed.
import { readFileSync, readdirSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { seasonRulesPreset } from '@srleagues/contracts';
import {
  createSeason,
  describeSourceTransfer,
  readStandings,
  sourceGameId,
  sourceTransferId,
  updateSeason,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { commandTransaction } from '../db/command-transaction.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { findPublicGameFacts } from '../queries/find-public-game-facts.ts';
import { listGameLines } from '../queries/list-game-lines.ts';
import { listPublicSeasons } from '../queries/list-public-seasons.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { activityLogStore } from '../stores/activity-log-store.ts';
import { standingsReadStore } from '../stores/index.ts';
import { leaguesStore } from '../stores/leagues-store.ts';
import { accessStore } from '../stores/access-store.ts';
import { divisionsStore } from '../stores/divisions-store.ts';
import { jobsStore } from '../stores/jobs-store.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
let db: DatabaseHandle;
const clock = { now: () => Date.UTC(2026, 10, 30, 12, 0, 0) };
// The league's starting rules: a preset other than the platform's starting set, so the
// test sees they are the league's own and not the defaults.
const starting = seasonRulesPreset('high-school');

beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

/** The admin's own commands, as League settings sends them. */
const deps = () => ({
  transaction: commandTransaction(db, (scope) => ({
    jobs: jobsStore(scope),
    leagues: leaguesStore(scope),
    divisions: divisionsStore(scope),
    access: accessStore(scope),
    activity: activityLogStore(scope),
  })),
  events: [],
  log: () => {},
  now: () => clock.now(),
});

/** A draft league with its own current season, holding the league's starting rules. */
async function draftLeague() {
  const league = await newLeague(pglite);
  const firstId = await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  await pglite.query('update seasons set rules = $2 where league_id = $1 and id = $3', [
    league.leagueId,
    JSON.stringify(starting),
    firstId,
  ]);
  const own = await one<{ slug: string; email: string }>(
    pglite,
    'select l.slug, a.email from leagues l, accounts a where l.id = $1 and a.id = $2',
    [league.leagueId, league.ownerId],
  );
  return { leagueId: league.leagueId, ownerId: league.ownerId, slug: own.slug, email: own.email };
}

/** What a signed-out visitor's reads see in the league (no account in the scope). */
const asVisitor = <T>(leagueId: string, work: (scope: LeagueScope) => Promise<T>) =>
  withTransaction(db, { leagueId }, work);

describe('a transferred history shows once the league is published (step 2.268)', () => {
  it('shows its seasons, standings and a box score with no other step', async () => {
    const league = await draftLeague();
    const outcome = await transferSourceExport({
      pglite,
      league: league.slug,
      actorEmail: league.email,
      data: sampleExport(),
      dryRun: false,
      clock,
    });
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.refused).toEqual([]);
    // The report says so in one line.
    const report = describeSourceTransfer(outcome.plan, outcome.done, false);
    expect(report.filter((l) => l.includes('so publishing the league shows them'))).toEqual([
      "Opened 2 seasons (Fall 2025, Spring 2026) so publishing the league shows them: the league's starting rules where a season had none, its standings worked out, each one running, the export's current season also the league's current one. Nothing was finished. Fall 2025 is a past season left running: finish each in League settings (the season) once you have checked it. Each season's rules, state and the current season stay yours to change in League settings.",
    ]);

    // The operations page shows that line as the report prints it, and says what the admin
    // may still change after the transfer.
    // The founder's transfer page under docs/operations: the one with its "After the transfer".
    const operations = new URL('../../../../docs/operations/', import.meta.url);
    const page =
      readdirSync(operations)
        .filter((name) => name.endsWith('.md'))
        .map((name) => readFileSync(new URL(name, operations), 'utf8'))
        .find((text) => text.includes('## After the transfer')) ?? '';
    const shownLine = report.find((l) => l.startsWith('Opened 2 seasons'));
    expect(shownLine).toBeDefined();
    expect(page.split('\n')).toContain(shownLine);
    const after = page.split('## After the transfer')[1]?.split('\n## ')[0] ?? '';
    for (const part of [
      '**Rules**',
      '**Standings**',
      '**Seasons shown**',
      '**A past season left running**',
      '**The league itself**',
    ]) {
      expect(after, part).toContain(part);
    }
    expect(after).toContain('League settings');

    // The admin publishes the league; nothing else.
    await pglite.query(`update leagues set status = 'live' where id = $1`, [league.leagueId]);

    const seasons = await asVisitor(league.leagueId, (scope) => listPublicSeasons(scope));
    expect(seasons.map((s) => ({ name: s.name, status: s.status, current: s.isCurrent }))).toEqual(
      expect.arrayContaining([
        { name: 'Fall 2025', status: 'active', current: false },
        { name: 'Spring 2026', status: 'active', current: true },
      ]),
    );
    expect(seasons).toHaveLength(2);
    // Nothing finished; the league's own starting season stops being the current one.
    const first = await one<{ status: string; is_current: boolean }>(
      pglite,
      `select status, is_current from seasons where league_id = $1 and slug = 'first'`,
      [league.leagueId],
    );
    expect(first).toEqual({ status: 'draft', is_current: false });

    for (const season of seasons) {
      // The league's starting rules, saved on the season.
      const saved = await one<{ rules: unknown }>(
        pglite,
        'select rules from seasons where league_id = $1 and id = $2',
        [league.leagueId, season.id],
      );
      expect(saved.rules, season.name).toEqual(starting);
      const standings = await asVisitor(league.leagueId, (scope) =>
        readStandings(standingsReadStore(scope), { seasonId: season.id }),
      );
      if (!standings.ok) throw new Error(standings.error.code);
      expect(standings.value.rankBy, season.name).not.toBeNull();
      expect(standings.value.columns.length, season.name).toBeGreaterThan(0);
      const lines = standings.value.tables.flatMap((t) => t.lines);
      expect(lines.length, season.name).toBe(2);
      expect(
        lines.reduce((n, l) => n + l.wins, 0),
        season.name,
      ).toBeGreaterThan(0);
    }

    // A scored game's box score, on its public page.
    const fall = seasons.find((s) => s.name === 'Fall 2025');
    if (fall === undefined) throw new Error('Fall 2025 not shown');
    const gameId = await sourceGameId(league.leagueId, ids.s1, ids.g1);
    const facts = await asVisitor(league.leagueId, (scope) =>
      findPublicGameFacts(scope, fall.id, gameId),
    );
    expect(facts).toBeDefined();
    const boxScore = await asVisitor(league.leagueId, (scope) => listGameLines(scope, gameId));
    expect(boxScore.length).toBeGreaterThan(0);
  });

  it('names a game it could not place, leaves its past season running, and keeps an admin’s rules', async () => {
    const league = await draftLeague();
    const data = sampleExport();
    const lost = {
      ...data.games[0]!,
      id: '00000000-0000-4000-8000-000000000999',
      week: 9,
      score: null,
      final: false,
      status: 'scheduled',
      scheduledAt: null,
    };
    const withLost = { ...data, games: [...data.games, lost] };
    const run = () =>
      transferSourceExport({
        pglite,
        league: league.slug,
        actorEmail: league.email,
        data: withLost,
        dryRun: false,
        clock,
      });
    const outcome = await run();
    if (!outcome.ok) throw new Error(outcome.problem);
    const report = describeSourceTransfer(outcome.plan, outcome.done, false).join('\n');
    expect(report).toMatch(
      /Could not place:\n(- .*\n)*- In Fall 2025, week 9, Made-up Comets v Made-up Rockets has no day, nor any game of its week: not added\./,
    );
    expect(outcome.done.seasonsLeftRunning).toEqual(['Fall 2025']);
    expect(report).toContain('Fall 2025 is a past season left running');
    const states = await pglite.query<{ slug: string; status: string; is_current: boolean }>(
      `select slug, status, is_current from seasons where league_id = $1 and slug <> 'first'
       order by slug`,
      [league.leagueId],
    );
    expect(states.rows).toEqual([
      { slug: 'fall2025', status: 'active', is_current: false },
      { slug: 'spring2026', status: 'active', is_current: true },
    ]);

    // The admin gives the season left running rules of their own (not the league's starting
    // ones); a second run keeps them, and does not finish it.
    const own = seasonRulesPreset('rec-league');
    expect(own).not.toEqual(starting);
    await pglite.query(`update seasons set rules = $2 where league_id = $1 and slug = 'fall2025'`, [
      league.leagueId,
      JSON.stringify(own),
    ]);
    const again = await run();
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.seasonsShown).toEqual([]);
    const fall = await one<{ rules: unknown; status: string }>(
      pglite,
      `select rules, status from seasons where league_id = $1 and slug = 'fall2025'`,
      [league.leagueId],
    );
    expect(fall).toEqual({ rules: own, status: 'active' });
  });

  it('opens a season a cut-off run made and left hidden', async () => {
    const league = await draftLeague();
    // A run cut off after making Fall 2025 and before opening it: the season is there,
    // hidden, and nobody has shown or hidden it (its log holds no state change).
    const asOwner = { leagueId: league.leagueId, accountId: league.ownerId, requestId: 'cut' };
    const made = await createSeason(
      asOwner,
      {
        slug: 'fall2025',
        name: 'Fall 2025',
        fixedId: await sourceTransferId(league.leagueId, 'season', ids.s1),
      },
      deps(),
    );
    expect(made.ok).toBe(true);
    const outcome = await transferSourceExport({
      pglite,
      league: league.slug,
      actorEmail: league.email,
      data: sampleExport(),
      dryRun: false,
      clock,
    });
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.found.seasons).toBe(1);
    expect(outcome.done.seasonsShown).toEqual(['Fall 2025', 'Spring 2026']);
    const states = await pglite.query<{ slug: string; status: string }>(
      `select slug, status from seasons where league_id = $1 and slug <> 'first' order by slug`,
      [league.leagueId],
    );
    expect(states.rows).toEqual([
      { slug: 'fall2025', status: 'active' },
      { slug: 'spring2026', status: 'active' },
    ]);
  });

  it('never opens again, nor finishes, a season the admin hid (review of 2.268)', async () => {
    const league = await draftLeague();
    const data = sampleExport();
    const lost = {
      ...data.games[0]!,
      id: '00000000-0000-4000-8000-000000000998',
      week: 9,
      score: null,
      final: false,
      status: 'scheduled',
      scheduledAt: null,
    };
    const run = (games: typeof data.games, dryRun = false) =>
      transferSourceExport({
        pglite,
        league: league.slug,
        actorEmail: league.email,
        data: { ...data, games },
        dryRun,
        clock,
      });
    const first = await run([...data.games, lost]);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.seasonsShown).toEqual(['Fall 2025', 'Spring 2026']);

    // The admin hides both, in League settings.
    const asOwner = { leagueId: league.leagueId, accountId: league.ownerId, requestId: 'hide' };
    for (const slug of ['fall2025', 'spring2026']) {
      const row = await one<{ id: string; version: number }>(
        pglite,
        'select id, version from seasons where league_id = $1 and slug = $2',
        [league.leagueId, slug],
      );
      const hidden = await updateSeason(
        asOwner,
        { seasonId: row.id, version: row.version, status: 'draft' },
        deps(),
      );
      expect(hidden.ok, slug).toBe(true);
    }

    // The export fixed (the lost game gone), a dry run then --apply again: both stay hidden.
    const preview = await run(data.games, true);
    if (!preview.ok) throw new Error(preview.problem);
    expect(preview.done.seasonsShown).toEqual([]);
    const again = await run(data.games);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.refused).toEqual([]);
    expect(again.done.seasonsShown).toEqual([]);
    expect(describeSourceTransfer(again.plan, again.done, false)).toContain(
      'No season was opened: each keeps the rules and state it has (League settings, the season).',
    );
    const states = await pglite.query<{ slug: string; status: string }>(
      `select slug, status from seasons where league_id = $1 and slug <> 'first' order by slug`,
      [league.leagueId],
    );
    expect(states.rows).toEqual([
      { slug: 'fall2025', status: 'draft' },
      { slug: 'spring2026', status: 'draft' },
    ]);
  });
});
