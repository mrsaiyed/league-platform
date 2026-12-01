-- 0049: knowing whether an email arrived (step 2.137, N-10, T7 §2 `email.status` and §6,
-- T-139, T-863 to T-866).
--
--   public.email_deliveries: one row for every email a job hands to the email service,
--     in the job's league (T-863). Its job's id is unique in the league, so a job run twice
--     records one delivery (a retry that sent a second email moves the row to the newest
--     one). It holds the email service's id for the message, never the address itself:
--     only its key (the address trimmed, A to Z lower-cased, SHA-256 in hex, T-864), so a
--     bounce can block the address without this table keeping it. Its status starts
--     `sent` and moves when the email service calls back (`delivered`, `bounced`,
--     `complained`); `blocked` means it was never handed over because the address is
--     blocked (`blocked_for` says which block). A bounce or a complaint is never
--     overwritten by a later `delivered`, nor by the job run again. Erasing an account
--     empties the key of its address's rows (the rows stay, keyless).
--   email_status.blocked_addresses: the addresses not to email (N-10, T7 §6's
--     email_suppressions, S-251): a hard bounce blocks the key for every league (no
--     league), a complaint only in the league whose mail was complained about. The app
--     reaches it only through owner-run functions, never the table:
--     public.email_address_blocked(key) answers which block stops the transaction's
--     league's email to it, public.block_email_address(key, reason) blocks it (a second
--     block keeps the first reason and time), public.unblock_email_address(key) lifts
--     every block once its owner confirmed a change of email, and
--     public.lift_email_block(key, reason) lifts one: an admin's "Send again" a bounce
--     block, accepting an invitation of the league by its link the league's complaint.
--
-- league_rows and purge_deleted_league are 0046's with email_deliveries added (and the
-- league's complaint blocks removed); erase_account is 0041's with the address's key
-- removed. Nothing is dropped (T-183).

create table public.email_deliveries (
  id uuid primary key default public.uuid_v7(),
  league_id uuid not null references public.leagues (id),
  -- The queue's job that sent it (jobs are removed once done, so no foreign key).
  job_id uuid not null,
  kind text not null,
  -- The invitation an invitation email was for (kept after the invitation is gone).
  invitation_id uuid,
  -- Null once the account of that address was erased (erase_account).
  address_key text,
  service_message_id text,
  status text not null default 'sent',
  -- Which block stopped a `blocked` email: a hard bounce or this league's complaint.
  blocked_for text,
  status_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint email_deliveries_league_id_key unique (league_id, id),
  constraint email_deliveries_one_per_job unique (league_id, job_id),
  constraint email_deliveries_kind check (kind in ('invitation')),
  constraint email_deliveries_invitation_when check ((kind = 'invitation') = (invitation_id is not null)),
  constraint email_deliveries_address_key_form check (address_key is null or address_key ~ '^[0-9a-f]{64}$'),
  constraint email_deliveries_service_message_id_length check (
    service_message_id is null or length(service_message_id) between 1 and 200
  ),
  constraint email_deliveries_status check (
    status in ('sent', 'delivered', 'bounced', 'complained', 'blocked')
  ),
  constraint email_deliveries_handed_over check (
    (status = 'blocked') = (service_message_id is null)
  ),
  constraint email_deliveries_blocked_for check (
    (status = 'blocked') = (blocked_for is not null)
    and (blocked_for is null or blocked_for in ('bounced', 'complained'))
  ),
  constraint email_deliveries_version_positive check (version > 0)
);

create index email_deliveries_by_invitation on public.email_deliveries (league_id, invitation_id);
create index email_deliveries_by_message on public.email_deliveries (league_id, service_message_id);

comment on table public.email_deliveries is
  'A delivery row for every email a job sent, in its league (N-10, step 2.137): its job, its invitation, its address''s key (never the address), the email service''s id and what became of it.';

create trigger email_deliveries_on_update before update on public.email_deliveries
  for each row execute function public.on_row_update('job_id', 'kind', 'invitation_id');

grant select, insert, update on public.email_deliveries to app_user;
alter table public.email_deliveries enable row level security;
alter table public.email_deliveries force row level security;
create policy email_deliveries_league_fence on public.email_deliveries
  using (league_id = (select public.current_league_id()))
  with check (league_id = (select public.current_league_id()));

create schema email_status;
revoke all on schema email_status from public;

comment on schema email_status is
  'Addresses not to email (N-10, step 2.137). The app reaches it only through public.email_address_blocked, block_email_address and unblock_email_address.';

create table email_status.blocked_addresses (
  id uuid primary key default public.uuid_v7(),
  address_key text not null,
  reason text not null,
  -- Null for a hard bounce (the address is broken for every league); the league whose
  -- mail was complained about for a complaint (S-251).
  league_id uuid references public.leagues (id),
  blocked_at timestamptz not null default now(),
  constraint blocked_addresses_one_per_league unique nulls not distinct (address_key, league_id),
  constraint blocked_addresses_key_form check (address_key ~ '^[0-9a-f]{64}$'),
  constraint blocked_addresses_reason check (reason in ('bounced', 'complained')),
  constraint blocked_addresses_league_when check ((reason = 'complained') = (league_id is not null))
);

-- No role but its owner reads it (the functions below run as the owner): row-level
-- security on with no policy, so a role given it by mistake still sees no league's rows.
alter table email_status.blocked_addresses enable row level security;
alter table email_status.blocked_addresses force row level security;

comment on table email_status.blocked_addresses is
  'An address that hard-bounced (for every league) or complained (in one league), by its key only: not emailed again there until it is lifted (N-10, T7 §6, S-251).';

-- Which block stops the transaction's league's email to the key: 'bounced' (every league),
-- 'complained' (this league's), or null.
create function public.email_address_blocked(wanted text) returns text
language sql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
  select b.reason from email_status.blocked_addresses b
  where b.address_key = wanted
    and (b.league_id is null or b.league_id = public.current_league_id())
  order by b.league_id nulls first
  limit 1
$$;

create function public.block_email_address(wanted text, why text) returns void
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  league uuid := public.current_league_id();
begin
  if wanted is null or wanted !~ '^[0-9a-f]{64}$' then
    raise exception using errcode = 'invalid_parameter_value', message = 'not an address key';
  end if;
  if why is null or why not in ('bounced', 'complained') then
    raise exception using errcode = 'invalid_parameter_value', message = 'not a reason';
  end if;
  if why = 'complained' and league is null then
    raise exception using errcode = 'invalid_parameter_value', message = 'a complaint needs a league';
  end if;
  insert into email_status.blocked_addresses (address_key, reason, league_id)
  values (wanted, why, case when why = 'complained' then league end)
  on conflict do nothing;
end
$$;

create function public.unblock_email_address(wanted text) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  removed integer;
begin
  delete from email_status.blocked_addresses where address_key = wanted;
  get diagnostics removed = row_count;
  return removed > 0;
end
$$;

-- Lifts one block: a hard bounce's (an admin's "Send again", for that one try: a second
-- bounce blocks it again) or the transaction's league's complaint (the person accepted an
-- invitation of that league by its link). Whether one was there.
create function public.lift_email_block(wanted text, why text) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  league uuid := public.current_league_id();
  removed integer;
begin
  if why = 'bounced' then
    delete from email_status.blocked_addresses
    where address_key = wanted and reason = 'bounced' and league_id is null;
  elsif why = 'complained' and league is not null then
    delete from email_status.blocked_addresses
    where address_key = wanted and reason = 'complained' and league_id = league;
  else
    return false;
  end if;
  get diagnostics removed = row_count;
  return removed > 0;
end
$$;

-- After a confirmed change of email (T-875): the delivery rows of the address the account
-- held before stop keeping its key, in every league where no pending invitation is to that
-- address, unless an account holds it (the account's own new address, the same but for
-- case, among them). Refused with a league set, like change_own_email. How many rows.
create function public.forget_former_email_key(former text) returns integer
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  me uuid;
  wanted text;
  emptied integer;
begin
  perform public.require_view_of_every_league();
  me := public.current_account_id();
  if me is null then
    raise exception 'no account is set for this transaction'
      using errcode = 'insufficient_privilege';
  end if;
  if former is null then
    return 0;
  end if;
  wanted := lower(btrim(former) collate "C");
  if exists (
    select 1 from public.accounts a where lower(btrim(a.email) collate "C") = wanted
  ) then
    return 0;
  end if;
  update public.email_deliveries d set address_key = null
  where d.address_key = encode(sha256(convert_to(wanted, 'UTF8')), 'hex')
    and not exists (
      select 1 from public.invitations i
      where i.league_id = d.league_id
        and i.accepted_by_account_id is null
        and i.cancelled_at is null
        and lower(btrim(i.email) collate "C") = wanted);
  get diagnostics emptied = row_count;
  return emptied;
end
$$;

revoke all on function public.email_address_blocked(text) from public;
revoke all on function public.block_email_address(text, text) from public;
revoke all on function public.unblock_email_address(text) from public;
revoke all on function public.lift_email_block(text, text) from public;
revoke all on function public.forget_former_email_key(text) from public;
grant execute on function public.email_address_blocked(text) to app_user;
grant execute on function public.block_email_address(text, text) to app_user;
grant execute on function public.unblock_email_address(text) to app_user;
grant execute on function public.lift_email_block(text, text) to app_user;
grant execute on function public.forget_former_email_key(text) to app_user;

comment on function public.email_address_blocked(text) is
  'Which block stops the transaction''s league''s email to an address key: bounced (every league), complained (this league''s) or null (N-10, S-251, step 2.137).';
comment on function public.block_email_address(text, text) is
  'Blocks an address key for a hard bounce (every league) or a complaint (the transaction''s league); a second block keeps the first (N-10, S-251, step 2.137).';
comment on function public.unblock_email_address(text) is
  'Lifts every block on an address key once its owner confirmed a change of email; whether one was there (N-10, step 2.137).';
comment on function public.lift_email_block(text, text) is
  'Lifts one block on an address key: the hard bounce''s, or the transaction''s league''s complaint; whether one was there (N-10, S-251, step 2.137).';

-- 0046's league_rows, with email_deliveries in its list ----------------------------------------

create or replace function public.league_rows(wanted uuid)
returns table (table_name text, row_count bigint)
language plpgsql
stable
set search_path = pg_catalog, pg_temp
as $$
begin
  perform public.require_view_of_every_league();
  return query
            select 'public.activity_log', count(*) from public.activity_log where league_id = wanted
  union all select 'public.command_receipts', count(*) from public.command_receipts where league_id = wanted
  union all select 'public.courts', count(*) from public.courts where league_id = wanted
  union all select 'public.divisions', count(*) from public.divisions where league_id = wanted
  union all select 'public.email_deliveries', count(*) from public.email_deliveries where league_id = wanted
  union all select 'public.exports', count(*) from public.exports where league_id = wanted
  union all select 'public.game_assignments', count(*) from public.game_assignments where league_id = wanted
  union all select 'public.game_corrections', count(*) from public.game_corrections where league_id = wanted
  union all select 'public.game_events', count(*) from public.game_events where league_id = wanted
  union all select 'public.game_states', count(*) from public.game_states where league_id = wanted
  union all select 'public.games', count(*) from public.games where league_id = wanted
  union all select 'public.imports', count(*) from public.imports where league_id = wanted
  union all select 'public.invitations', count(*) from public.invitations where league_id = wanted
  union all select 'public.jobs', count(*) from public.jobs where league_id = wanted
  union all select 'public.league_features', count(*) from public.league_features where league_id = wanted
  union all select 'public.league_slug_history', count(*) from public.league_slug_history where league_id = wanted
  union all select 'public.logos', count(*) from public.logos where league_id = wanted
  union all select 'public.people', count(*) from public.people where league_id = wanted
  union all select 'public.player_game_stats', count(*) from public.player_game_stats where league_id = wanted
  union all select 'public.programs', count(*) from public.programs where league_id = wanted
  union all select 'public.role_grants', count(*) from public.role_grants where league_id = wanted
  union all select 'public.roster_entries', count(*) from public.roster_entries where league_id = wanted
  union all select 'public.rounds', count(*) from public.rounds where league_id = wanted
  union all select 'public.schedule_drafts', count(*) from public.schedule_drafts where league_id = wanted
  union all select 'public.schedule_revisions', count(*) from public.schedule_revisions where league_id = wanted
  union all select 'public.scoring_sessions', count(*) from public.scoring_sessions where league_id = wanted
  union all select 'public.season_player_totals', count(*) from public.season_player_totals where league_id = wanted
  union all select 'public.seasons', count(*) from public.seasons where league_id = wanted
  union all select 'public.setting_values', count(*) from public.setting_values where league_id = wanted
  union all select 'public.site_releases', count(*) from public.site_releases where league_id = wanted
  union all select 'public.sites', count(*) from public.sites where league_id = wanted
  union all select 'public.stages', count(*) from public.stages where league_id = wanted
  union all select 'public.standings_adjustments', count(*) from public.standings_adjustments where league_id = wanted
  union all select 'public.standings_coin_flips', count(*) from public.standings_coin_flips where league_id = wanted
  union all select 'public.standings_rows', count(*) from public.standings_rows where league_id = wanted
  union all select 'public.support_access_log', count(*) from public.support_access_log where league_id = wanted
  union all select 'public.teams', count(*) from public.teams where league_id = wanted
  union all select 'public.venues', count(*) from public.venues where league_id = wanted
  union all select 'email_status.blocked_addresses', count(*) from email_status.blocked_addresses where league_id = wanted;
end
$$;

revoke all on function public.league_rows(uuid) from public;

comment on function public.league_rows(uuid) is
  'How many rows each table with a league_id column holds for one league (step 2.150; sites and site_releases since 0020, standings_coin_flips since 0025, exports since 0036, logos since 0046, email_deliveries and email_status.blocked_addresses since 0049): a written list of the tables, which a test checks against the catalog. Table owner only.';

-- 0046's purge_deleted_league, with the league's email deliveries removed ------------------------

create or replace function public.purge_deleted_league(cutoff timestamptz)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  league uuid := public.current_league_id();
  found_league record;
  upto timestamptz;
begin
  if league is null or cutoff is null then
    return false;
  end if;
  -- Never sooner than 30 days by the database's own clock, whatever the cutoff says.
  upto := least(cutoff, now() - interval '30 days');
  -- Locked first: a restore waits for this transaction, and one that committed first
  -- is seen here and the league is left alone.
  -- Only the columns the log entry needs: never a whole row (R-28).
  select l.id, l.slug, l.name, l.owner_account_id, l.deleted_by_account_id, l.deleted_at
  into found_league from public.leagues l
  where l.id = league and l.deleted_at is not null and l.deleted_at <= upto
  for update;
  if not found then
    return false;
  end if;

  insert into platform.activity_log
    (action, removed_league_id, league_slug, league_name, actor_account_id, details)
  values (
    'leagues.purge_deleted', found_league.id, found_league.slug, found_league.name, null,
    jsonb_build_object(
      'ownerAccountId', found_league.owner_account_id,
      'deletedByAccountId', found_league.deleted_by_account_id,
      'deletedAt', found_league.deleted_at
    )
  );

  -- History first, by the one way it is ever removed (T-220): it checks the 30 days
  -- itself, so this cannot remove history any sooner.
  perform public.purge_league_history(league);

  -- Then everything else, the rows that point at others first: the order follows every
  -- foreign key into the league's tables as the catalogue lists them (fix round 2), so a
  -- grant or an invitation scoped to a team or a program goes before its team and its
  -- program, and a deleted league that has a coach's or captain's grant is erased too.
  -- The league column is named on every line: a purge never reaches another league.
  delete from public.email_deliveries where league_id = league;
  delete from email_status.blocked_addresses where league_id = league;
  delete from public.exports where league_id = league;
  -- 0046: a team's logo points at its team, so it goes before the teams.
  delete from public.logos where league_id = league;
  delete from public.jobs where league_id = league;
  delete from public.imports where league_id = league;
  delete from public.invitations where league_id = league;
  delete from public.role_grants where league_id = league;
  delete from public.standings_coin_flips where league_id = league;
  delete from public.standings_rows where league_id = league;
  delete from public.standings_adjustments where league_id = league;
  delete from public.season_player_totals where league_id = league;
  delete from public.player_game_stats where league_id = league;
  delete from public.game_states where league_id = league;
  delete from public.scoring_sessions where league_id = league;
  delete from public.game_assignments where league_id = league;
  delete from public.roster_entries where league_id = league;
  delete from public.games where league_id = league;
  delete from public.rounds where league_id = league;
  delete from public.stages where league_id = league;
  delete from public.courts where league_id = league;
  delete from public.teams where league_id = league;
  delete from public.people where league_id = league;
  delete from public.divisions where league_id = league;
  delete from public.venues where league_id = league;
  delete from public.setting_values where league_id = league;
  delete from public.league_features where league_id = league;
  delete from public.league_slug_history where league_id = league;
  update public.seasons set is_current = false where league_id = league and is_current;
  delete from public.seasons where league_id = league;
  delete from public.programs where league_id = league;
  delete from public.leagues where id = league;
  return true;
end
$$;

revoke all on function public.purge_deleted_league(timestamptz) from public;
grant execute on function public.purge_deleted_league(timestamptz) to app_user;

comment on function public.purge_deleted_league(timestamptz) is
  'Erases the transaction''s league once its owner deleted it more than 30 days ago and at or before the cutoff: history through purge_league_history, then every row it holds and the league; accounts stay (step 2.133, O-10, T-220).';

-- 0041's erase_account, with the address's key removed (step 2.137 fix 1) -------------------

create or replace function public.erase_account() returns text
language plpgsql
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  me uuid;
  link text;
  address text;
  gone_key text;
  going uuid[];
  linked record;
begin
  perform public.require_view_of_every_league();
  me := public.current_account_id();
  if me is null then
    raise exception 'no account is set for this transaction'
      using errcode = 'insufficient_privilege';
  end if;
  select a.sign_in_id, a.email into link, address from public.accounts a where a.id = me for update;
  if not found then
    raise exception 'the account set for this transaction does not exist'
      using errcode = 'foreign_key_violation';
  end if;
  -- Every league it owns, locked first, so a restore by our staff either committed
  -- before (and is seen below) or waits for this transaction (S-150).
  perform 1 from public.leagues l where l.owner_account_id = me order by l.id for update;
  -- A league it owns that is not deleted would have no one to run it (O-11).
  if exists (
    select 1 from public.leagues l where l.owner_account_id = me and l.deleted_at is null
  ) then
    return 'owns-a-league';
  end if;
  -- A league it owns that is deleted does not stop the erasure (S-150): its 30 days end
  -- now, so our staff can no longer put it back (restore_deleted_league answers
  -- 'too-late') and the next nightly purge erases it whole. Before its deleted_at moves,
  -- the platform log keeps the real time it was deleted and that this account's erasure
  -- ended the 30 days: the account's id only, which stays as an emptied row (T-630).
  -- A league already past its 30 days is not moved, so it gets no entry.
  insert into platform.activity_log
    (action, removed_league_id, league_slug, league_name, actor_account_id, details)
  select
    'leagues.erasure_ended_restore_window', l.id, l.slug, l.name, me,
    jsonb_build_object('deletedAt', l.deleted_at, 'erasedAccountId', me)
  from public.leagues l
  where l.owner_account_id = me
    and l.deleted_at is not null
    and l.deleted_at > now() - interval '30 days'
  order by l.id;
  update public.leagues l
  set deleted_at = least(l.deleted_at, now() - interval '30 days')
  where l.owner_account_id = me and l.deleted_at is not null;

  select coalesce(array_agg(mine.profile_id), '{}') into going
  from public.profile_access mine
  where mine.account_id = me
    and not exists (
      select 1 from public.profile_access other
      where other.profile_id = mine.profile_id and other.account_id <> me
    );
  -- Each league the person appeared in has its public pages cleared after commit (T-696):
  -- the league-wide cache.clear its pages use (clear-page-cache.ts), ids none (T-131).
  insert into public.jobs (league_id, type, ids)
  select distinct p.league_id, 'cache.clear', '{}'::jsonb
  from public.people p
  where p.profile_id = any (going);
  -- Each league's person first, in its own league (T-529).
  for linked in
    select p.league_id, p.id from public.people p
    where p.profile_id = any (going)
    order by p.league_id, p.id
  loop
    perform public.empty_person_in_place(linked.league_id, linked.id);
  end loop;

  delete from public.profile_access pa where pa.account_id = me;
  delete from public.profiles pr where pr.id = any (going);

  -- A grant made by a transaction that began after this one is dated later than
  -- now(); it still ends no earlier than it began (role_grants_revoked_after_granted).
  update public.role_grants g
  set revoked_at = greatest(now(), g.created_at), revoked_by_account_id = me
  where g.account_id = me and g.revoked_at is null;
  delete from public.game_assignments ga where ga.account_id = me;
  delete from public.scoring_sessions ss where ss.account_id = me;

  if link is not null then
    delete from sign_in.sessions s where s.user_id = link;
    delete from sign_in.devices d where d.user_id = link;
    delete from sign_in.users u where u.user_id = link;
    delete from sign_in.proofs p where p.user_id = link;
  end if;
  delete from sign_in.codes c where lower(c.email) = lower(address);
  delete from sign_in.proofs p where lower(p.email) = lower(address);
  -- The address's own counts, and a known device's: 'known-device <id> <address>'.
  delete from sign_in.code_requests r
  where r.scope = 'email'
    and (lower(r.subject) = lower(address)
      or (left(r.subject, 13) = 'known-device '
        and right(lower(r.subject), length(address) + 1) = ' ' || lower(address)));
  delete from sign_in.guesses g
  where g.scope = 'email'
    and (lower(g.subject) = lower(address)
      or (left(g.subject, 13) = 'known-device '
        and right(lower(g.subject), length(address) + 1) = ' ' || lower(address)));
  delete from sign_in.guess_locks l
  where l.scope = 'email'
    and (lower(l.subject) = lower(address)
      or (left(l.subject, 13) = 'known-device '
        and right(lower(l.subject), length(address) + 1) = ' ' || lower(address)));

  -- The address's key (0049, step 2.137): every league's delivery rows of it stay, keyless,
  -- and so do those of the invitations this account accepted, whatever address they were
  -- sent to (accepting does not compare addresses); then its blocks go. The deliveries
  -- first: emptying a row waits for a callback that is recording on it, so the block that
  -- callback made is committed, and seen, before the delete; a callback after meets a null
  -- key and blocks nothing (record-email-outcome.ts). The key as emailAddressKey makes it:
  -- trimmed, A to Z lower-cased.
  gone_key := encode(sha256(convert_to(lower(btrim(address) collate "C"), 'UTF8')), 'hex');
  update public.email_deliveries d set address_key = null
  where d.address_key = gone_key
     or (d.address_key is not null
       and exists (
         select 1 from public.invitations i
         where i.league_id = d.league_id
           and i.id = d.invitation_id
           and i.accepted_by_account_id = me));
  delete from email_status.blocked_addresses b where b.address_key = gone_key;

  -- Invitations to the address never accepted, in every league (T-529).
  update public.invitations i
  set email = i.id::text || '@erased.invalid',
      cancelled_at = coalesce(i.cancelled_at, now())
  where i.accepted_by_account_id is null
    and lower(i.email) = lower(address);

  update public.accounts a
  set email = me::text || '@erased.invalid',
      display_name = null,
      phone = null,
      last_seen_at = null,
      sign_in_id = null
  where a.id = me;
  -- After the account row, which check_invitation_email_fixed reads.
  update public.invitations i
  set email = me::text || '@erased.invalid'
  where i.accepted_by_account_id = me;
  -- The sign-in service's user is removed after commit (T-695): its id only, no address,
  -- committed with the erasure or not at all; the worker asks until the service answers.
  if link is not null then
    insert into sign_in.users_to_remove (user_id) values (link);
  end if;
  return 'erased';
end
$$;

comment on function public.erase_account() is
  'Erases the account set for this transaction, at its own request: the row emptied in place, its profiles, grants, game assignments, scoring sessions and sign-in rows gone, each league''s person linked to a profile that goes emptied in place (0035), its invitations'' email emptied, its address''s key gone from the blocked addresses and every delivery row, and from the delivery rows of the invitations it accepted (0049); refused while it owns a league that is not deleted, and a deleted league it owns has its 30 days ended, with a platform log entry keeping when it was deleted (record 052, T-52, T-220, T-529, S-150, T-630); the sign-in user queued for removal and every league the person appeared in queued a cache.clear, in the same transaction (T-695, T-696).';
