-- 0069: who may listen to live games on the hosted Realtime service (step 2.124; T6 §6;
-- T-117 to T-120, T-233, T-991; records 021 and 051).
--
-- On the hosted service a page's browser joins a private channel named by
-- packages/contracts (live-channels.ts): `league:<league id>:live-scores` for the Live
-- markers of the home and schedule pages, `league:<league id>:game:<game id>` for one
-- game. Supabase's Realtime asks the database whether a browser may join: as the
-- browser's own role (anon, or authenticated), with the channel's name in
-- realtime.topic(), it reads realtime.messages to listen and writes a row there to send.
-- So the rules are row-level policies on realtime.messages:
--
-- - Listening (SELECT) is allowed only on a broadcast channel of one of our names whose
--   league exists, is not in the bin and is open to every visitor: live or archived,
--   as the league's own pages are (mayOpenLeague). A game's channel also needs that
--   game, in that league, not in the bin. A draft or suspended league, a league in the
--   bin, any other name: refused. Its staff watch by asking again every 5 seconds
--   (T-119), as everyone does where the live service is not reached.
-- - Sending (INSERT, UPDATE, DELETE) is allowed to no browser: no policy allows it, so
--   row-level security refuses it (T-120). Only our server publishes, with the
--   service's secret key, which passes no policy at all.
--
-- The question is answered by live_listening.may_listen(topic), an owner-run function
-- in a schema of its own: Supabase's browser roles are given nothing in public (0005),
-- and this function is the one thing they may call. It answers yes or no for one
-- channel name and nothing more.
--
-- The realtime schema exists only on Supabase. In local PostgreSQL (and the tests'
-- database) this migration makes the function and leaves the policies out; the tests
-- put a stand-in of realtime.messages in place and run this file again, which it
-- allows: every statement can run twice. Where realtime.messages exists without
-- row-level security, or a policy on it lets anyone send, or any other policy lets anyone
-- listen, the migration stops, since the rules above would then not hold.
--
-- Not covered here, and a step before the platform's project is used: the project's
-- Realtime setting "Allow public access" must be off, so a public channel cannot be
-- used to go around these rules (T-233).

create schema if not exists live_listening;
revoke all on schema live_listening from public;

comment on schema live_listening is
  'Who may listen to a live channel of the hosted Realtime service (T-233, step 2.124).';

create or replace function live_listening.may_listen(topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, pg_temp
as $$
declare
  parts text[];
  league uuid;
  game uuid;
  uuid_shape constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  -- An owner who could not see every league would answer from a fenced view: refuse.
  if not exists (
    select 1 from pg_roles where rolname = current_user and (rolsuper or rolbypassrls)
  ) then
    return false;
  end if;
  if topic is null or length(topic) > 120 then
    return false;
  end if;
  parts := string_to_array(topic, ':');
  if parts[1] is distinct from 'league' or parts[2] !~ uuid_shape then
    return false;
  end if;
  league := parts[2]::uuid;
  if array_length(parts, 1) = 3 and parts[3] = 'live-scores' then
    game := null;
  elsif array_length(parts, 1) = 4 and parts[3] = 'game' and parts[4] ~ uuid_shape then
    game := parts[4]::uuid;
  else
    return false;
  end if;
  if not exists (
    select 1 from public.leagues l
    where l.id = league and l.deleted_at is null and l.status in ('live', 'archived')
  ) then
    return false;
  end if;
  return game is null or exists (
    select 1 from public.games g
    where g.id = game and g.league_id = league and g.deleted_at is null
  );
end
$$;

revoke all on function live_listening.may_listen(text) from public;

comment on function live_listening.may_listen(text) is
  'True only for a live channel of a live or archived league not in the bin (and, for a game, its game): T-233.';

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    grant usage on schema live_listening to anon;
    grant execute on function live_listening.may_listen(text) to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant usage on schema live_listening to authenticated;
    grant execute on function live_listening.may_listen(text) to authenticated;
  end if;
end
$$;

do $$
begin
  if to_regclass('realtime.messages') is null then
    return;
  end if;
  if not exists (
    select 1 from pg_class where oid = 'realtime.messages'::regclass and relrowsecurity
  ) then
    raise exception 'realtime.messages has no row-level security: browsers could send (T-120)';
  end if;

  drop policy if exists live_listen_visible_leagues on realtime.messages;
  if exists (
    select 1 from pg_policies
    where schemaname = 'realtime' and tablename = 'messages' and cmd <> 'SELECT'
  ) then
    raise exception 'a policy on realtime.messages lets a browser send: our rules refuse every browser broadcast (T-120)';
  end if;
  -- Policies of one command are joined by "or": any other listening policy would let a
  -- browser listen where ours refuses (a draft league's channel, T-233).
  if exists (
    select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages'
  ) then
    raise exception 'another policy on realtime.messages lets a browser listen: our rules must be the only ones (T-233)';
  end if;

  -- Supabase has both browser roles wherever it has realtime.messages.
  if (select count(*) from pg_roles where rolname in ('anon', 'authenticated')) < 2 then
    raise exception 'realtime.messages exists without the roles anon and authenticated';
  end if;
  create policy live_listen_visible_leagues on realtime.messages
    for select to anon, authenticated
    using (extension = 'broadcast' and live_listening.may_listen(realtime.topic()));
end
$$;
