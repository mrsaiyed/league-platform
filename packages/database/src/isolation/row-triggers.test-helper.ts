// Holding the rows' own triggers inside a transaction that will be rolled back, for the
// harness's arrange and its "B's rows gone" reading (isolation-harness.test-helper.ts,
// database-rows.test-helper.ts). Call these as the session's own login (after `reset role`).
//
// On PGlite the login is a superuser: `session_replication_role = replica` holds every
// trigger, the foreign-key checks too. On step 2.202's PostgreSQL (the door, T-685) the
// login is the tables' owner, who is no superuser and may not set that: each public table's
// own triggers are switched off with `alter table … disable trigger user`, which the owner
// may do and the rollback undoes. The foreign-key checks stay on there (they are the
// system's triggers), and each such table is locked until the transaction ends, so the door
// runs one test file at a time (T-686).
import { sql, type Transaction } from 'kysely';
import type { Database } from '../db/schema-types.ts';

async function isSuperuser(trx: Transaction<Database>): Promise<boolean> {
  const { rows } = await sql<{
    on: string;
  }>`select current_setting('is_superuser') as on`.execute(trx);
  return rows[0]?.on === 'on';
}

/** Every public table's own triggers on (`enable`) or off (`disable`), as their owner. */
const switchOwnTriggers = (trx: Transaction<Database>, to: 'enable' | 'disable') =>
  sql`do $$
    declare t text;
    begin
      for t in select distinct c.relname from pg_catalog.pg_trigger g
          join pg_catalog.pg_class c on c.oid = g.tgrelid
          where c.relnamespace = 'public'::regnamespace and not g.tgisinternal
          order by 1
      loop
        execute format('alter table public.%I ${sql.raw(to)} trigger user', t);
      end loop;
    end $$`.execute(trx);

/** The rows' own triggers held until `releaseRowTriggers` (or the rollback). */
export async function holdRowTriggers(trx: Transaction<Database>): Promise<void> {
  if (await isSuperuser(trx)) await sql`set local session_replication_role = replica`.execute(trx);
  else await switchOwnTriggers(trx, 'disable');
}

/** The rows' own triggers back on. */
export async function releaseRowTriggers(trx: Transaction<Database>): Promise<void> {
  if (await isSuperuser(trx)) await sql`set local session_replication_role = origin`.execute(trx);
  else await switchOwnTriggers(trx, 'enable');
}
