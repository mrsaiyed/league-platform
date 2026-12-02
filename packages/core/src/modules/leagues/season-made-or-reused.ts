// The season the set-up makes for a league that has none (step 2.269, fix 1 and 2, M3): made
// and made current inside the caller's own command, so its other saves and the season stand
// or fall together. A season made earlier under the same short name, by a try that did not
// finish, is reused and made current, never refused as taken. Used by `leagues.choose_type`
// and `leagues.make_setup_divisions`. Only such a leftover is reused (fix 3, M3): a season
// that is archived (O-12) or has a decided game is never taken over; a new season is made
// under the next free short name instead (`fall-2026-2`, `fall-2026-3`, ...).
import { recordActivity } from '../access/index.ts';
import type { CommandContext } from '../../command/index.ts';
import type { GamesStore } from '../games/index.ts';
import { archivedSeasonStatus } from './league-values.ts';
import type { LeaguesTx } from './ports.ts';

/** The leagues' transaction, and the decided games of a season (to know a leftover). */
export type SeasonMadeTx = LeaguesTx & { readonly games: Pick<GamesStore, 'listDecided'> };

/** How many short names are tried after the first (`-2` to `-100`). */
const triesAfterFirst = 99;

/** The short name `slug` with `-n` at its end, within the 60 characters a short name has. */
function numberedSlug(slug: string, n: number): string {
  const end = `-${String(n)}`;
  return `${slug.slice(0, 60 - end.length).replace(/-+$/, '')}${end}`;
}

/** A season the set-up may take over: neither archived nor with a game decided. */
async function isLeftover(tx: SeasonMadeTx, seasonId: string): Promise<boolean> {
  const season = await tx.leagues.findSeason(seasonId);
  if (season === undefined || season.status === archivedSeasonStatus) return false;
  return (await tx.games.listDecided(seasonId)).length === 0;
}

export type NewSeasonInput = { readonly name: string; readonly slug: string };

export async function seasonMadeOrReused(
  tx: SeasonMadeTx,
  context: CommandContext,
  programId: string,
  newSeason: NewSeasonInput,
): Promise<{ seasonId: string; version: number } | 'season-slug-taken' | 'changed-since-read'> {
  let earlier: string | undefined;
  let slug: string | undefined;
  for (let n = 1; n <= triesAfterFirst + 1 && slug === undefined; n += 1) {
    const candidate = n === 1 ? newSeason.slug : numberedSlug(newSeason.slug, n);
    // A short name another program's season has is passed over (step 2.293 fix 1, T-929).
    if (await tx.leagues.seasonSlugInOtherProgram(programId, candidate)) continue;
    const found = await tx.leagues.seasonWithSlug(programId, candidate);
    if (found === undefined) slug = candidate;
    else if (await isLeftover(tx, found)) {
      earlier = found;
      slug = candidate;
    }
  }
  if (slug === undefined) return 'season-slug-taken';
  const made =
    earlier ??
    (await tx.leagues.createSeason({
      programId,
      slug,
      name: newSeason.name,
      startsOn: null,
      endsOn: null,
    }));
  if (made === 'slug-taken') return 'season-slug-taken';
  const season = await tx.leagues.findSeason(made);
  if (season === undefined) throw new Error('seasonMadeOrReused: the season is gone.');
  const madeCurrent = await tx.leagues.updateSeason(made, { isCurrent: true }, season.version);
  if (typeof madeCurrent !== 'number') return 'changed-since-read';
  if (earlier === undefined) {
    await recordActivity(tx, context, {
      action: 'leagues.create_season',
      target: { type: 'season', id: made },
    });
  }
  await recordActivity(tx, context, {
    action: 'leagues.set_current_season',
    target: { type: 'season', id: made },
  });
  return { seasonId: made, version: madeCurrent };
}
