// A league its owner deleted, as the staff restore tool shows it before restoring
// (step 2.133, scripts/restore-league.mjs): its name, when it was deleted, until when it
// can be restored and whether that is past, by the database's own clock (restore_deleted_league,
// 0039, checks the same 30 days again under its lock). Read by the migration login.
import type { SqlSession } from '../migrations/index.ts';

export type DeletedLeagueFacts = {
  readonly leagueId: string;
  readonly slug: string;
  readonly name: string;
  /** When its owner deleted it (UTC, ISO), or null when it is not deleted. */
  readonly deletedAt: string | null;
  /** The end of its 30 days, or null when it is not deleted. */
  readonly restoreBy: string | null;
  readonly tooLate: boolean;
};

type Row = {
  slug: string;
  name: string;
  deleted_at: string | null;
  restore_by: string | null;
  too_late: boolean;
};

const iso = (column: string) =>
  `to_char((${column}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;

export async function deletedLeague(
  session: SqlSession,
  leagueId: string,
): Promise<DeletedLeagueFacts | undefined> {
  const { rows } = await session.query<Row>(
    `select slug, name, ${iso('deleted_at')} as deleted_at,
            ${iso("deleted_at + interval '30 days'")} as restore_by,
            coalesce(deleted_at <= now() - interval '30 days', false) as too_late
     from public.leagues where id = $1`,
    [leagueId],
  );
  const row = rows[0];
  if (row === undefined) return undefined;
  return {
    leagueId,
    slug: row.slug,
    name: row.name,
    deletedAt: row.deleted_at,
    restoreBy: row.restore_by,
    tooLate: row.too_late,
  };
}
