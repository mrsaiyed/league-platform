// The league's live stats switch (step 2.174, S-331; P4 §6, T6): off, a game not yet under
// way is not offered "Live" and its scoring session is refused; its result is entered in
// Games. A game already under way is finished live, and every play kept stays.
import { isFeatureOff, lookupSetting, siteLiveStats } from '../leagues/index.ts';
import type { GamesStore } from './ports.ts';

/** Whether the league has switched live stats off (a value that cannot be read: on, the start). */
export async function liveStatsOff(tx: {
  readonly games: Pick<GamesStore, 'leagueSettingRows'>;
}): Promise<boolean> {
  const rows = await tx.games.leagueSettingRows(siteLiveStats.key);
  return isFeatureOff(lookupSetting(siteLiveStats, rows).value);
}
