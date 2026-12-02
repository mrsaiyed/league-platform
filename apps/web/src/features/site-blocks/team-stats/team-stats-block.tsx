// A team's statistics (step 2.307), as today; nothing in a sport that keeps none (S-293).
import type { TeamBlockData } from '../block-data.ts';

export function TeamStatsBlock({ data }: { readonly data: TeamBlockData }) {
  return <>{data.stats}</>;
}
