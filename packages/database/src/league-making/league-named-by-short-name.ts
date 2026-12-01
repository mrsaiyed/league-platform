// The league a hosted terminal run names before its question (step 2.271 fix 1, review L3):
// its name and state, read as the migration login outside any league's fence, so the
// founder checks the league's NAME, not only the short name they typed.
import type { SqlSession } from '../migrations/index.ts';

/** A league's name and state ('draft', 'published' and so on), as the database holds them. */
export type LeagueNamed = { readonly name: string; readonly status: string };

/** The league with this short name, not deleted, or undefined. */
export async function leagueNamedByShortName(
  session: SqlSession,
  slug: string,
): Promise<LeagueNamed | undefined> {
  const { rows } = await session.query<{ name: string; status: string }>(
    'select name, status from public.leagues where slug = $1 and deleted_at is null',
    [slug],
  );
  const row = rows[0];
  return row === undefined ? undefined : { name: row.name, status: row.status };
}
