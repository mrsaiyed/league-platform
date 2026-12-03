// The games a statistics page counts (step 2.303, S-298): the regular season, the playoffs
// or all of them. Kept in the address as `stage`, so the plain form works with scripts
// off and a link shows the same numbers; the regular season when none is asked.
import { seasonStages, type SeasonStage } from '@srleagues/core';
import { t } from '../../server/messages.ts';

/** The choice's name in the address. */
export const stageParam = 'stage';

/** The choice asked in the address; the regular season for none or anything unknown. */
export function parseStage(value: string | undefined): SeasonStage {
  return seasonStages.find((stage) => stage === value) ?? 'regular';
}

/** The picker's choices, in the order the old site showed them. */
export function stageOptions(): { readonly value: SeasonStage; readonly label: string }[] {
  return seasonStages.map((value) => ({ value, label: t(`stats.stage.${value}`) }));
}

/** The choice as another picker keeps it in the address: nothing for the starting one. */
export function stageKeep(stage: SeasonStage): Readonly<Record<string, string>> {
  return stage === 'regular' ? {} : { [stageParam]: stage };
}
