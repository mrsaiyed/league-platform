// The unfinished work of the transaction's league (step 2.133, T-626 as rewritten, T-628),
// read by restoreDeletedLeague before the deleted mark is cleared, in the removal's own
// transaction (removal-transaction.ts, the migration login set to that league). While
// the league was deleted its jobs did nothing, so its rows kept their unfinished state:
//   - an invitation still pending (not accepted, not cancelled, not expired) whose email
//     was not sent before the deletion: no `email.send` job of it was done before then,
//     and none is waiting or running now (T-628: one that cannot be shown sent is sent
//     again; a second email's link ends the first, record 014);
//   - an export still preparing;
//   - an import whose file is still being read.
import type { UnfinishedWork } from '@srleagues/core';
import type { SqlSession } from '../migrations/index.ts';

type Row = { invitation_ids: string[]; export_ids: string[]; import_ids: string[] };

export async function unfinishedWork(session: SqlSession): Promise<UnfinishedWork> {
  const { rows } = await session.query<Row>(
    `select
       array(select i.id::text from public.invitations i
             where i.league_id = l.id and i.accepted_at is null and i.cancelled_at is null
               and i.expires_at > now()
               and not exists (
                 select 1 from public.jobs j
                 where j.league_id = l.id and j.type = 'email.send'
                   and j.ids ->> 'invitationId' = i.id::text
                   and ((j.state = 'done' and j.finished_at < l.deleted_at)
                        or j.state in ('waiting', 'running')))
             order by i.id) as invitation_ids,
       array(select e.id::text from public.exports e
             where e.league_id = l.id and e.status = 'preparing' order by e.id) as export_ids,
       array(select m.id::text from public.imports m
             where m.league_id = l.id and m.status = 'reading' order by m.id) as import_ids
     from public.leagues l
     where l.id = public.current_league_id() and l.deleted_at is not null`,
  );
  const row = rows[0];
  return {
    invitationIds: row?.invitation_ids ?? [],
    exportIds: row?.export_ids ?? [],
    importIds: row?.import_ids ?? [],
  };
}
