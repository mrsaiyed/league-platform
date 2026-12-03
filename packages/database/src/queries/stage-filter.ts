// The one place a statistics read is narrowed to a stage of its season (step 2.303,
// S-298): "regular" or "playoff" keeps the games of that stage only; none keeps every
// game. The stage is the game's own, found by the game's league, season and stage id, so
// the query's league filter on `g` fences it (T-28) and it adds no filter of its own.
import { sql, type RawBuilder } from 'kysely';
import type { PlayedStage } from '@srleagues/core';

/** An `and …` to add to a where clause on the games table named `g`. */
export function stageFilter(stage: PlayedStage | undefined): RawBuilder<unknown> {
  return stage === undefined
    ? sql``
    : sql`and exists (select 1 from stages st
                       where st.league_id = g.league_id and st.season_id = g.season_id
                         and st.id = g.stage_id and st.type = ${stage})`;
}
