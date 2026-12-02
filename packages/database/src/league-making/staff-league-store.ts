// The store of our staff's league actions (step 2.136: suspend, lift a suspension, take
// back a short name), bound to one transaction of the migration login that
// `staffTransaction` set to one league and one staff account. The league and the account
// are the transaction's own (current_league_id() and current_account_id()), never an
// argument, so an action can reach no other league. The security log (0051) is the
// tables' owner's alone; app_user cannot reach it.
import type { StaffLeagueStore } from '@srleagues/core';
import { leagueStatuses, type LeagueStatus } from '@srleagues/core';
import type { SqlSession } from '../migrations/index.ts';
import { constraintOf } from '../queries/constraint-of.ts';

const takenBy = new Set(['leagues_slug_key', 'leagues_slug_not_forwarding']);

function statusOf(value: string): LeagueStatus {
  const found = leagueStatuses.find((status) => status === value);
  if (found === undefined) throw new Error('A league has a state this code does not know.');
  return found;
}

export function staffLeagueStore(session: SqlSession): StaffLeagueStore {
  return {
    lockedLeague: async () => {
      const { rows } = await session.query<{ slug: string; status: string; version: number }>(
        `select slug, status, version from public.leagues
         where id = public.current_league_id() and deleted_at is null
         for update`,
      );
      const row = rows[0];
      if (row === undefined) return undefined;
      const former = await session.query<{ old_slug: string }>(
        `select old_slug from public.league_slug_history
         where league_id = public.current_league_id() and expires_at > now()
         order by old_slug`,
      );
      return {
        slug: row.slug,
        status: statusOf(row.status),
        version: row.version,
        formerSlugs: former.rows.map((r) => r.old_slug),
      };
    },
    setStatus: async (status, version) => {
      const { rows } = await session.query<{ version: number }>(
        `update public.leagues set status = $1
         where id = public.current_league_id() and version = $2 and deleted_at is null
         returning version`,
        [status, version],
      );
      return rows[0]?.version;
    },
    // No forwarding row (S-269): the old name is free at once for every other league
    // (the command keeps it from this one with withholdShortName). A name another league
    // holds, or that still forwards to another league, is refused by the database
    // (0003) inside a savepoint of its own, so the transaction stays usable.
    takeBackShortName: async (slug, version) => {
      await session.exec('savepoint take_back_short_name');
      try {
        const { rows } = await session.query<{ version: number }>(
          `update public.leagues set slug = $1
           where id = public.current_league_id() and version = $2 and deleted_at is null
           returning version`,
          [slug, version],
        );
        await session.exec('release savepoint take_back_short_name');
        return rows[0]?.version;
      } catch (error) {
        await session.exec('rollback to savepoint take_back_short_name');
        if (takenBy.has(constraintOf(error)?.constraint ?? '')) return 'taken';
        throw error;
      }
    },
    dropForward: async (slug) => {
      await session.query(
        `delete from public.league_slug_history
         where league_id = public.current_league_id() and old_slug = $1`,
        [slug],
      );
    },
    withholdShortName: async (slug) => {
      await session.query(
        `insert into platform.withheld_short_names (withheld_from_league_id, slug)
         values (public.current_league_id(), $1)
         on conflict do nothing`,
        [slug],
      );
    },
    // No actor: the line is by SR Leagues, not by an account of the league (S-272).
    recordLeagueActivity: async (entry) => {
      await session.query(
        `insert into public.activity_log
           (league_id, actor_account_id, action, target_type, target_id, summary, details)
         values (public.current_league_id(), null, $1, 'league', public.current_league_id(),
                 'activity.' || $1, $2::jsonb)`,
        [entry.action, JSON.stringify(entry.details)],
      );
    },
    recordSecurity: async (entry) => {
      const { rows } = await session.query<{ id: string }>(
        `insert into platform.security_log (kind, actor_account_id, about_league_id, reason, details)
         values ($1, public.current_account_id(), public.current_league_id(), $2, $3::jsonb)
         returning id::text as id`,
        [entry.kind, entry.reason, JSON.stringify(entry.details)],
      );
      const id = rows[0]?.id;
      if (id === undefined) throw new Error('The security log entry was not written.');
      return id;
    },
  };
}
