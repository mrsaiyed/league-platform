// Step 2.284, against the made-up database (T-201): the old site's play-by-play comes
// across. A log of 10 plays of a game lands as that game's 10 plays, each player named by
// the platform person's id, never by the log's names snapshot; the game's page shows them
// as the league's name rules show each person now (one shown by initials shows initials);
// a log with one unreadable play brings 9 and the report lists 1; a second run changes
// nothing; a game of an archived (completed) season takes its plays; league B cannot read
// league A's plays (the league fence).
import type { PGlite } from '@electric-sql/pglite';
import {
  defaultNamePolicy,
  describeSourceTransfer,
  publicViewer,
  readGamePage,
  sourceGameId,
  sourceTransferId,
  type SourceData,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { findOldSitePlays } from '../queries/index.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { gamesReadStore } from '../stores/index.ts';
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

type Made = { leagueId: string; slug: string; email: string };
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
  return { leagueId: league.leagueId, slug, email };
}

// The sample's first game: Ada (registration 61) and Cy (63) for the home team, Bo (62) away.
const reg = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [ADA, CY, BO] = [reg(61), reg(63), reg(62)];
const [HOME, AWAY] = [ids.teamA, ids.teamB];
const at = (n: number) => ({ period: 1, clock: 1200 - n * 10, elapsed: n * 10, at: n * 1000 });
// Ten events in the shape the old site's tracker saves them (its own types, team ids and
// registration ids, each stamped with period, clock, elapsed and the moment).
const tenPlays = (): unknown[] => [
  { type: 'score', teamId: HOME, playerId: ADA, points: 2, ...at(1) },
  { type: 'score', teamId: AWAY, playerId: BO, points: 3, ...at(2) },
  { type: 'foul', teamId: HOME, playerId: CY, ...at(3) },
  { type: 'lineup', teamId: HOME, playerIds: [ADA], ...at(4) },
  { type: 'score', teamId: HOME, playerId: CY, points: 1, ...at(5) },
  { type: 'timeout', teamId: AWAY, ...at(6) },
  { type: 'foul', teamId: AWAY, playerId: BO, ...at(7) },
  { type: 'score', teamId: HOME, playerId: ADA, points: 3, ...at(8) },
  { type: 'sub', teamId: HOME, playerInId: CY, playerOutId: ADA, ...at(9) },
  { ...at(10), type: 'period', period: 2 },
];
const snapshot = { [ADA]: 'Snapshotname Full', [CY]: 'Cysnap Shot', [BO]: 'Bosnap Shot' };

const withLog = (events: unknown[]): SourceData => ({
  ...sampleExport(),
  playLogs: [{ gameId: ids.g1, log: { version: 1, events, names: snapshot } }],
});

const run = (at: Made, data: SourceData) =>
  transferSourceExport({
    pglite,
    league: at.slug,
    actorEmail: at.email,
    data,
    dryRun: false,
    clock,
  });

const keptRows = async (leagueId: string) =>
  (
    await pglite.query<{ game_id: string; plays: unknown[] }>(
      'select game_id, plays from old_site_plays where league_id = $1',
      [leagueId],
    )
  ).rows;

describe('the old site’s play-by-play comes across (step 2.284)', () => {
  let a: Made;
  let gameId: string;

  it('brings a log of 10 plays as its game’s 10 plays, by person id, never the snapshot', async () => {
    a = await madeUpLeague();
    const first = await run(a, withLog(tenPlays()));
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.done.made.plays).toBe(1);
    gameId = await sourceGameId(a.leagueId, ids.s1, ids.g1);
    const rows = await keptRows(a.leagueId);
    expect(rows.map((r) => r.game_id)).toEqual([gameId]);
    expect(rows[0]?.plays).toHaveLength(10);
    const ada = await sourceTransferId(a.leagueId, 'person', ids.ada);
    expect(rows[0]?.plays[0]).toMatchObject({ type: 'score', playerId: ada, points: 2 });
    const kept = JSON.stringify(rows);
    expect(kept).not.toMatch(/snap/i);
    for (const id of [ADA, CY, BO]) expect(kept).not.toContain(id);
  });

  it('shows them on the game’s page with the platform’s names: initials stay initials', async () => {
    const ada = await sourceTransferId(a.leagueId, 'person', ids.ada);
    await pglite.query(
      `update people set visibility = 'initials' where league_id = $1 and id = $2`,
      [a.leagueId, ada],
    );
    const db = createDatabase({ kind: 'pglite', pglite });
    const viewing = {
      leagueId: a.leagueId,
      viewer: publicViewer(a.leagueId),
      audience: 'adult' as const,
      policy: defaultNamePolicy,
    };
    const page = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
      readGamePage(gamesReadStore(scope), { gameId }, viewing),
    );
    expect(page.ok).toBe(true);
    if (!page.ok) return;
    expect(page.value.playsFromOldSite).toBe(true);
    expect(page.value.plays).toHaveLength(10);
    const names = page.value.plays.map((p) => p.player?.name ?? null);
    expect(names[0]).not.toBeNull();
    expect(names[0]).not.toContain('Ada');
    expect(names[1]).toBe('Bo Reed');
    expect(JSON.stringify(page.value.plays)).not.toMatch(/snap/i);
    // The box score is the one the source transfer made: the plays change nothing of it.
    expect(page.value.scoreboard.home.score).toBe(10);
    expect(page.value.scoreboard.away.score).toBe(8);
  });

  it('changes nothing on a second run', async () => {
    const before = await keptRows(a.leagueId);
    const again = await run(a, withLog(tenPlays()));
    expect(again.ok && again.done.made.plays).toBe(0);
    expect(again.ok && again.done.found.plays).toBe(1);
    expect(await keptRows(a.leagueId)).toEqual(before);
  });

  it('brings 9 of a log with one unreadable play and lists the 1', async () => {
    const b = await madeUpLeague();
    const events = tenPlays();
    // A foul taken back before Bo had one: the old tracker refused it, so it is left out.
    events[4] = { type: 'unfoul', teamId: AWAY, playerId: BO, ...at(5) };
    const r = await run(b, withLog(events));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect((await keptRows(b.leagueId))[0]?.plays).toHaveLength(9);
    const words = describeSourceTransfer(r.plan, r.done, false).join('\n');
    expect(words).toContain('1 play of its play-by-play could not be read (play 5 of its log)');
  });

  it('brings a game’s plays into an archived (completed) season, as a transfer should (O-12, T-936)', async () => {
    const c = await madeUpLeague();
    const games = await run(c, sampleExport());
    expect(games.ok && games.done.made.plays).toBe(0);
    const game = await sourceGameId(c.leagueId, ids.s1, ids.g1);
    await pglite.query(
      `update seasons set status = 'completed' where id = (select season_id from games where id = $1)`,
      [game],
    );
    const plays = await run(c, withLog(tenPlays()));
    expect(plays.ok && plays.done.made.plays).toBe(1);
    expect((await keptRows(c.leagueId)).map((r) => [r.game_id, r.plays.length])).toEqual([
      [game, 10],
    ]);
    const { status } = await one<{ status: string }>(
      pglite,
      'select s.status from seasons s join games g on g.season_id = s.id where g.id = $1',
      [game],
    );
    expect(status).toBe('completed');
  });

  it('keeps league A’s plays from league B (the league fence)', async () => {
    const other = await madeUpLeague();
    const db = createDatabase({ kind: 'pglite', pglite });
    const seen = await withTransaction(db, { leagueId: other.leagueId }, (scope) =>
      findOldSitePlays(scope, gameId),
    );
    expect(seen).toBeUndefined();
    const own = await withTransaction(db, { leagueId: a.leagueId }, (scope) =>
      findOldSitePlays(scope, gameId),
    );
    expect(own).toHaveLength(10);
  });
});

// A correction after the transfer (S-296): the old plays follow the box score as it is now.
describe('the old site’s plays after a correction (S-296)', () => {
  const pageOf = async (at: Made, gameId: string) => {
    const db = createDatabase({ kind: 'pglite', pglite });
    const viewing = {
      leagueId: at.leagueId,
      viewer: publicViewer(at.leagueId),
      audience: 'adult' as const,
      policy: defaultNamePolicy,
    };
    const page = await withTransaction(db, { leagueId: at.leagueId }, (scope) =>
      readGamePage(gamesReadStore(scope), { gameId }, viewing),
    );
    if (!page.ok) throw new Error(`no page: ${page.error.code}`);
    return page.value;
  };

  it('names a person only while they still have a line in the game', async () => {
    const d = await madeUpLeague();
    expect((await run(d, withLog(tenPlays()))).ok).toBe(true);
    const game = await sourceGameId(d.leagueId, ids.s1, ids.g1);
    const before = await pageOf(d, game);
    expect(before.plays[1]?.player?.name).toBe('Bo Reed');
    const bo = await sourceTransferId(d.leagueId, 'person', ids.bo);
    // A correction took Bo's line out of the box score: the line goes with its correction,
    // in one transaction.
    await pglite.transaction(async (tx) => {
      await tx.query(
        `insert into game_corrections (league_id, game_id, account_id, reason, before, after)
         values ($1, $2, (select id from accounts where email = $3), 'Bo did not play',
           '{"version": 1}', '{"version": 1}')`,
        [d.leagueId, game, d.email],
      );
      await tx.query(
        'delete from player_game_stats where league_id = $1 and game_id = $2 and person_id = $3',
        [d.leagueId, game, bo],
      );
    });
    const after = await pageOf(d, game);
    expect(after.playsFromOldSite).toBe(true);
    expect(after.plays[1]).toMatchObject({ type: 'score', side: 'away', player: null });
    expect(after.plays[6]).toMatchObject({ type: 'foul', side: 'away', player: null });
    expect(JSON.stringify(after.plays)).not.toContain(bo);
    expect(JSON.stringify(after.plays)).not.toContain('Bo Reed');
    expect(after.plays[0]?.player?.name).not.toBeNull();
  });

  it('shows no old plays once a correction made the game a forfeit or a final score only', async () => {
    const e = await madeUpLeague();
    expect((await run(e, withLog(tenPlays()))).ok).toBe(true);
    const game = await sourceGameId(e.leagueId, ids.s1, ids.g1);
    expect((await pageOf(e, game)).plays).toHaveLength(10);
    await pglite.query(`update games set capture_mode = 'final' where id = $1`, [game]);
    const scoreOnly = await pageOf(e, game);
    expect(scoreOnly.playsFromOldSite).toBeUndefined();
    expect(scoreOnly.plays).toEqual([]);
    // The forfeit, written with its correction in one transaction as the database asks (S-7).
    await pglite.transaction(async (tx) => {
      await tx.query(
        `insert into game_corrections (league_id, game_id, account_id, reason, before, after)
         values ($1, $2, (select id from accounts where email = $3), 'Ruled a forfeit',
           '{"version": 1}', '{"version": 1}')`,
        [e.leagueId, game, e.email],
      );
      await tx.query(`update games set capture_mode = 'box', status = 'forfeit' where id = $1`, [
        game,
      ]);
    });
    const forfeit = await pageOf(e, game);
    expect(forfeit.playsFromOldSite).toBeUndefined();
    expect(forfeit.plays).toEqual([]);
  });
});
