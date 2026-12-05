// Migration 0069 (step 2.124, T-233, T-991): who may listen to a live channel on the
// hosted Realtime service. The realtime schema exists only on Supabase, so this test
// puts a stand-in of it in place (realtime.messages with row-level security, and
// realtime.topic() reading the channel's name as Supabase's does), runs the migration
// again, and asks as Supabase's Realtime asks: as the browser's role, with the channel's
// name set, can it read a broadcast row of that channel (listen), can it write one (send).
//
// NOT the hosted service: what Realtime itself does with these answers, and the
// project's "Allow public access" setting, are tried only on the made-up test copy.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PGlite, Transaction } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  freshSchema,
  newGame,
  newLeague,
  newSeason,
  newStage,
  newTeam,
  type MadeLeague,
} from './schema.test-helper.ts';

const migrations = fileURLToPath(new URL('../../../../supabase/migrations/', import.meta.url));
const migrationText = () => {
  const file = readdirSync(migrations).find((name) => name.startsWith('0069_'));
  if (file === undefined) throw new Error('migration 0069 is missing');
  return readFileSync(path.join(migrations, file), 'utf8');
};

/** Supabase's realtime.messages and realtime.topic(), as far as the rules use them. */
const standIn = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  end $$;
  create schema realtime;
  create table realtime.messages (
    id bigserial primary key,
    topic text not null,
    extension text not null,
    event text,
    payload jsonb,
    private boolean default false
  );
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable
    as $f$ select nullif(current_setting('realtime.topic', true), '')::text $f$;
  grant usage on schema realtime to anon, authenticated;
  grant select, insert on realtime.messages to anon, authenticated;
  grant usage on sequence realtime.messages_id_seq to anon, authenticated;
  grant execute on function realtime.topic() to anon, authenticated;
`;

let db: PGlite;
let published: MadeLeague;
let game: string;
let draft: MadeLeague;
let draftGame: string;

async function leagueWithGame(status: string): Promise<[MadeLeague, string]> {
  const league = await newLeague(db);
  const season = await newSeason(db, league.leagueId, league.defaultProgramId);
  const stage = await newStage(db, league.leagueId, season);
  const home = await newTeam(db, league.leagueId, season);
  const away = await newTeam(db, league.leagueId, season);
  const gameId = await newGame(db, {
    leagueId: league.leagueId,
    seasonId: season,
    stageId: stage,
    homeTeamId: home,
    awayTeamId: away,
  });
  await db.query('update leagues set status = $1 where id = $2', [status, league.leagueId]);
  return [league, gameId];
}

beforeAll(async () => {
  db = await freshSchema();
  await db.exec(standIn);
  await db.exec(migrationText());
  [published, game] = await leagueWithGame('live');
  [draft, draftGame] = await leagueWithGame('draft');
});
afterAll(async () => {
  await db.close();
});

const gameTopic = (league: string, gameId: string) => `league:${league}:game:${gameId}`;
const scoresTopic = (league: string) => `league:${league}:live-scores`;

/** As Realtime asks: in a transaction it rolls back, as `role`, with the channel named. */
async function asked<T>(
  topic: string,
  role: string,
  work: (tx: Transaction) => Promise<T>,
): Promise<T> {
  let answer: T | undefined;
  await db
    .transaction(async (tx) => {
      // The service's own row of the channel, made before it takes the browser's role.
      await tx.query(
        `insert into realtime.messages (topic, extension, event, private)
         values ($1, 'broadcast', 'update', true)`,
        [topic],
      );
      await tx.query(`set local role ${role}`);
      await tx.query("select set_config('realtime.topic', $1, true)", [topic]);
      answer = await work(tx);
      throw new Error('roll back');
    })
    .catch((error: unknown) => {
      if (!(error instanceof Error) || error.message !== 'roll back') throw error;
    });
  if (answer === undefined) throw new Error('the question was not asked');
  return answer;
}

/** Whether a browser of `role` may listen on `topic`. */
const mayListen = (topic: string, role = 'anon') =>
  asked(topic, role, async (tx) => {
    const { rows } = await tx.query<{ n: number }>(
      `select count(*)::int as n from realtime.messages
       where topic = $1 and extension = 'broadcast'`,
      [topic],
    );
    return (rows[0]?.n ?? 0) > 0;
  });

/** Whether a browser of `role` may send on `topic`: the error it meets, or 'sent'. */
const send = (topic: string, role = 'anon') =>
  asked(topic, role, async (tx) => {
    try {
      await tx.query(
        `insert into realtime.messages (topic, extension, event, payload, private)
         values ($1, 'broadcast', 'update', '{}', true)`,
        [topic],
      );
      return 'sent';
    } catch (error) {
      return (error as { code?: string }).code ?? 'refused';
    }
  });

describe('listening to a live channel on the hosted service (T-233)', () => {
  it('lets a browser listen to a published league’s game and its live scores', async () => {
    expect(await mayListen(gameTopic(published.leagueId, game))).toBe(true);
    expect(await mayListen(scoresTopic(published.leagueId))).toBe(true);
    expect(await mayListen(gameTopic(published.leagueId, game), 'authenticated')).toBe(true);
  });

  it('lets a browser listen to an archived league, which visitors may still open', async () => {
    const [archived, archivedGame] = await leagueWithGame('archived');
    expect(await mayListen(gameTopic(archived.leagueId, archivedGame))).toBe(true);
  });

  it('refuses every browser broadcast, on a channel it may listen to as well', async () => {
    expect(await send(gameTopic(published.leagueId, game))).toBe('42501');
    expect(await send(scoresTopic(published.leagueId))).toBe('42501');
    expect(await send(gameTopic(published.leagueId, game), 'authenticated')).toBe('42501');
  });

  it('refuses a draft league’s channels', async () => {
    expect(await mayListen(gameTopic(draft.leagueId, draftGame))).toBe(false);
    expect(await mayListen(scoresTopic(draft.leagueId))).toBe(false);
    expect(await mayListen(scoresTopic(draft.leagueId), 'authenticated')).toBe(false);
  });

  it('refuses a suspended league and a league in the bin', async () => {
    const [suspended, suspendedGame] = await leagueWithGame('suspended');
    expect(await mayListen(gameTopic(suspended.leagueId, suspendedGame))).toBe(false);
    const [binned, binnedGame] = await leagueWithGame('live');
    expect(await mayListen(gameTopic(binned.leagueId, binnedGame))).toBe(true);
    await db.query('update leagues set deleted_at = now() where id = $1', [binned.leagueId]);
    expect(await mayListen(gameTopic(binned.leagueId, binnedGame))).toBe(false);
    expect(await mayListen(scoresTopic(binned.leagueId))).toBe(false);
  });

  it('refuses a published league’s channel for another league’s game, or a game in the bin', async () => {
    expect(await mayListen(gameTopic(published.leagueId, draftGame))).toBe(false);
    const [other, otherGame] = await leagueWithGame('live');
    await db.query('update games set deleted_at = now() where id = $1', [otherGame]);
    expect(await mayListen(gameTopic(other.leagueId, otherGame))).toBe(false);
    expect(await mayListen(scoresTopic(other.leagueId))).toBe(true);
  });

  it('refuses any name that is not one of ours', async () => {
    for (const topic of [
      `league:${published.leagueId}`,
      `league:${published.leagueId}:live-scores:more`,
      `league:${published.leagueId}:game:not-an-id`,
      `LEAGUE:${published.leagueId}:live-scores`,
      `team:${published.leagueId}:live-scores`,
      'league:not-an-id:live-scores',
    ]) {
      expect(await mayListen(topic), topic).toBe(false);
    }
  });

  it('allows nothing but broadcast: presence on a published league’s channel is refused', async () => {
    const topic = scoresTopic(published.leagueId);
    const seen = await asked(topic, 'anon', async (tx) => {
      const { rows } = await tx.query<{ n: number }>(
        "select count(*)::int as n from realtime.messages where extension = 'presence'",
      );
      return rows[0]?.n ?? -1;
    });
    expect(seen).toBe(0);
    await db.query(
      "insert into realtime.messages (topic, extension, private) values ($1, 'presence', true)",
      [topic],
    );
    const after = await asked(topic, 'anon', async (tx) => {
      const { rows } = await tx.query<{ n: number }>(
        "select count(*)::int as n from realtime.messages where extension = 'presence'",
      );
      return rows[0]?.n ?? -1;
    });
    expect(after).toBe(0);
  });

  it('gives the browser roles nothing else: no table of public, only the one function', async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select has_function_privilege('anon', 'live_listening.may_listen(text)', 'execute')
          and not has_table_privilege('anon', 'public.leagues', 'select')
          and not has_function_privilege('app_user', 'live_listening.may_listen(text)', 'execute')
          and not has_schema_privilege('app_user', 'live_listening', 'usage') as ok`,
    );
    expect(rows[0]?.ok).toBe(true);
  });

  it('stops where another policy lets a browser send or listen, or the table has no row-level security', async () => {
    await db.exec(
      'create policy anyone_sends on realtime.messages for insert to anon with check (true)',
    );
    await expect(db.exec(migrationText())).rejects.toThrow(/lets a browser send/);
    await db.exec('drop policy anyone_sends on realtime.messages');
    await db.exec('alter table realtime.messages disable row level security');
    await expect(db.exec(migrationText())).rejects.toThrow(/no row-level security/);
    await db.exec('alter table realtime.messages enable row level security');
    await db.exec(
      'create policy anyone_listens on realtime.messages for select to authenticated using (true)',
    );
    await expect(db.exec(migrationText())).rejects.toThrow(/another policy .* listen/);
    await db.exec('drop policy anyone_listens on realtime.messages');
    await db.exec(migrationText());
    expect(await mayListen(scoresTopic(published.leagueId))).toBe(true);
  });
});
