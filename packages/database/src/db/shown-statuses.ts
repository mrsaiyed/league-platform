// What "public" and "decided" mean, written out once (step 2.231, D-L11, T-804). A season
// the public may read is active or completed; a decided game is final or forfeit. Every
// query that asks either question takes it from here, as a list for the query builder or
// as SQL text for a raw query; `shown-statuses.test.ts` fails if a query writes one out
// by hand. It lives in db/, not queries/, because it runs no SQL of its own. Other lists
// that happen to name these words (a game not yet started, one over or called off) mean
// something else and stay where they are.
import { sql, type RawBuilder } from 'kysely';

/** The seasons whose pages, standings, statistics and games the public may read. */
export const publicSeasonStatuses = ['active', 'completed'] as const;

/** An archived season (O-12): the completed state, not another one (T-376). */
export const archivedSeasonStatus = 'completed' as const;

/** A game whose result counts: played to the end, or decided by a forfeit. */
export const decidedGameStatuses = ['final', 'forfeit'] as const;

const listOf = (words: readonly string[]): RawBuilder<unknown> =>
  sql`(${sql.join(words.map((word) => sql.lit(word)))})`;

/** `('active', 'completed')`, for a raw query's `status in ...`. */
export const publicSeasonList = listOf(publicSeasonStatuses);

/** `('final', 'forfeit')`, for a raw query's `status in ...`. */
export const decidedGameList = listOf(decidedGameStatuses);
