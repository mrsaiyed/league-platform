// A team's games and roster (step 2.307), laid out as today's team page lays them: which of
// the results, the schedule and the roster comes first follows the season and the roster's
// length, so the block takes the part the team page drew, whole.
import type { TeamBlockData } from '../block-data.ts';

export function TeamGamesBlock({ data }: { readonly data: TeamBlockData }) {
  return <>{data.games}</>;
}
