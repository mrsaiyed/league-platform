// The number tiles (step 2.307): the season in four numbers, as today.
import { StatStrip } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import type { HomeBlockData } from '../block-data.ts';

export function HeadlineNumbersBlock({ data }: { readonly data: HomeBlockData }) {
  return (
    <div className="home-numbers">
      <StatStrip label={t('home.numbers')} items={data.numbers} />
    </div>
  );
}
