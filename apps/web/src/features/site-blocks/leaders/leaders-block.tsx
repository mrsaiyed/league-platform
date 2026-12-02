// The season's leaders across the page (step 2.307), as today: those that did not fit
// beside the standings, or one calm sentence saying when they appear (S-63). On a page with
// no standings beside the latest results, none stand beside, so every leader that fits
// across is drawn here (S-301).
import { HomeLeaders } from '../../schedule-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

export function LeadersBlock({
  data,
  paired,
}: {
  readonly data: HomeBlockData;
  /** The page stands its standings beside the latest results (and the leaders that fit there). */
  readonly paired: boolean;
}) {
  const shown = paired ? data.leadersAcross : data.leadersAlone;
  return (
    <HomeLeaders
      leaders={shown.leaders}
      levelCut={shown.levelCut}
      placing="across"
      statsHref={data.hrefs.stats}
      waitFor={data.leadersWaitFor}
    />
  );
}
