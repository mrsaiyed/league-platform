// The unfinished work of the transaction's league (step 2.133, T-626 as rewritten, T-628),
// read by restoreDeletedLeague before the deleted mark is cleared, in the removal's own
// transaction (removal-transaction.ts, the migration login set to that league). While
// the league was deleted its jobs did nothing, so its rows kept their unfinished state:
//   - an invitation still pending (not accepted, not cancelled, not expired) whose email
//     was not sent before the deletion: no `email.send` job of it was done before then,
//     and none is waiting or running now (T-628: one that cannot be shown sent is sent
//     again; a second email's link ends the first, record 014);
//   - an export still preparing, and an import whose file is still being read, each
//     with no job of it waiting or running now (fix round 2: a job that still waits is
//     not queued twice);
//   - a schedule generation request still waiting in its season's draft (step 2.74 fix 2),
//     with no schedule.generate job of it waiting or running now.
// A job handed over to pg-boss (`handed_over`, staging and production) counts as waiting:
// pg-boss holds it, so it is not queued a second time (T-630).
// The league's row is locked first, in a statement of its own, and only then is the work
// read (fix round 2): a transaction that held the league (a purge, another restore)
// has committed by then, and this read, a new statement, sees what it did.
import type { UnfinishedWork } from '@srleagues/core';
import type { SqlSession } from '../migrations/index.ts';

type Row = {
  invitation_ids: string[];
  export_ids: string[];
  import_ids: string[];
  generations: { seasonId: string; generationId: string }[];
};

export async function unfinishedWork(session: SqlSession): Promise<UnfinishedWork> {
  await session.query(
    'select 1 from public.leagues l where l.id = public.current_league_id() for update',
  );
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
                        or j.state in ('waiting', 'running', 'handed_over')))
             order by i.id) as invitation_ids,
       array(select e.id::text from public.exports e
             where e.league_id = l.id and e.status = 'preparing'
               and not exists (
                 select 1 from public.jobs j
                 where j.league_id = l.id and j.type = 'exports.build'
                   and j.ids ->> 'exportId' = e.id::text and j.state in ('waiting', 'running', 'handed_over'))
             order by e.id) as export_ids,
       array(select m.id::text from public.imports m
             where m.league_id = l.id and m.status = 'reading'
               and not exists (
                 select 1 from public.jobs j
                 where j.league_id = l.id and j.type = 'imports.run'
                   and j.ids ->> 'importId' = m.id::text and j.state in ('waiting', 'running', 'handed_over'))
             order by m.id) as import_ids,
       coalesce((select jsonb_agg(jsonb_build_object(
                          'seasonId', d.season_id::text,
                          'generationId', d.changes -> 'generation' ->> 'id')
                        order by d.season_id)
                 from public.schedule_drafts d
                 where d.league_id = l.id
                   and d.changes -> 'generation' ->> 'status' = 'waiting'
                   and not exists (
                     select 1 from public.jobs j
                     where j.league_id = l.id and j.type = 'schedule.generate'
                       and j.ids ->> 'generationId' = d.changes -> 'generation' ->> 'id'
                       and j.state in ('waiting', 'running', 'handed_over'))),
                '[]'::jsonb) as generations
     from public.leagues l
     where l.id = public.current_league_id() and l.deleted_at is not null`,
  );
  const row = rows[0];
  return {
    invitationIds: row?.invitation_ids ?? [],
    exportIds: row?.export_ids ?? [],
    importIds: row?.import_ids ?? [],
    generations: row?.generations ?? [],
  };
}
