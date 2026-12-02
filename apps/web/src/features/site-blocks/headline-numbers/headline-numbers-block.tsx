// The number tiles (step 2.307): the season in four numbers, as today, or the tiles the
// admin chose, in their order. `progress` is the games still to play, or the points scored
// once none are left, whichever the season shows now.
import type { BlockOptions, NumberTile } from '@srleagues/contracts';
import { StatStrip } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import type { HomeBlockData } from '../block-data.ts';

const tileKeys: { readonly [T in NumberTile]: readonly string[] } = {
  teams: ['teams'],
  played: ['played'],
  progress: ['toPlay', 'scored'],
  rounds: ['rounds'],
};

/** The tiles a block's options keep, in the order the options name them. */
export function numbersShown(
  numbers: HomeBlockData['numbers'],
  options: BlockOptions<'headline-numbers'>,
): HomeBlockData['numbers'] {
  if (options.show === undefined) return numbers;
  return options.show.flatMap((tile) =>
    numbers.filter((item) => tileKeys[tile].includes(item.key)),
  );
}

export function HeadlineNumbersBlock({
  options,
  data,
}: {
  readonly options: BlockOptions<'headline-numbers'>;
  readonly data: HomeBlockData;
}) {
  return (
    <div className="home-numbers">
      <StatStrip label={t('home.numbers')} items={numbersShown(data.numbers, options)} />
    </div>
  );
}
