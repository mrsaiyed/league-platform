// The season the set-up makes for a league that has none (step 2.269, fix 1 and 2, M3): made
// and made current inside the caller's own command, so its other saves and the season stand
// or fall together. A season made earlier under the same short name, by a try that did not
// finish, is reused and made current, never refused as taken. Used by `leagues.choose_type`
// and `leagues.make_setup_divisions`.
import { recordActivity } from '../access/index.ts';
import type { CommandContext } from '../../command/index.ts';
import type { LeaguesTx } from './ports.ts';

export type NewSeasonInput = { readonly name: string; readonly slug: string };

export async function seasonMadeOrReused(
  tx: LeaguesTx,
  context: CommandContext,
  programId: string,
  newSeason: NewSeasonInput,
): Promise<{ seasonId: string; version: number } | 'season-slug-taken' | 'changed-since-read'> {
  const earlier = await tx.leagues.seasonWithSlug(programId, newSeason.slug);
  const made =
    earlier ??
    (await tx.leagues.createSeason({
      programId,
      slug: newSeason.slug,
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
