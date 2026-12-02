// The season's leaders across the page (step 2.307), as today: those that did not fit
// beside the standings, or one calm sentence saying when they appear (S-63).
import { HomeLeaders } from '../../schedule-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

export function LeadersBlock({ data }: { readonly data: HomeBlockData }) {
  return (
    <HomeLeaders
      leaders={data.leadersAcross.leaders}
      levelCut={data.leadersAcross.levelCut}
      placing="across"
      statsHref={data.hrefs.stats}
      waitFor={data.leadersWaitFor}
    />
  );
}
