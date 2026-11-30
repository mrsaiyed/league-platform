// Step 2.268's Done test (S-226, T-823): a made-up export transferred, and the league
// published, shows its seasons, standings and a box score to a signed-out visitor with no
// other step: no rules set by hand, no standings worked out, no season opened. The seasons
// take the league's starting rules (its current season's); a season an admin has already
// given rules keeps them. A game with no day and no other game in its week is named in the
// report under "Could not place", and its past season is left running, not finished, so
// the admin can still add it by hand (a finished season is read-only, O-12).
import { readFileSync, readdirSync } from 'node:fs';
import type { PGlite } from '@electric-sql/pglite';
import { seasonRulesPreset } from '@srleagues/contracts';
import { describeSourceTransfer, readStandings, sourceGameId } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { findPublicGameFacts } from '../queries/find-public-game-facts.ts';
import { listGameLines } from '../queries/list-game-lines.ts';
import { listPublicSeasons } from '../queries/list-public-seasons.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { standingsReadStore } from '../stores/index.ts';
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
  return { leagueId: league.leagueId, slug: own.slug, email: own.email };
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
      "Opened 2 seasons so publishing the league shows them: the league's starting rules where a season had none, its standings worked out, the current one running, the others finished. Each season's rules, state and the current season stay yours to change in League settings.",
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
        { name: 'Fall 2025', status: 'completed', current: false },
        { name: 'Spring 2026', status: 'active', current: true },
      ]),
    );
    expect(seasons).toHaveLength(2);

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
    expect(report).toContain(
      'except Fall 2025, left running because something of theirs is listed below',
    );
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
    // ones); a second run keeps them, and does not finish it behind the admin's back.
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
});
