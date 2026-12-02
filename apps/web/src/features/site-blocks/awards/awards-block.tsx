// A league's awards (step 2.307): every week's (the awards page's default), the season's
// (cadence season), the weekly ones (cadence round), or only the latest week's. On the
// awards page with no title it is today's list; elsewhere it stands under a title. Nothing
// is drawn when no award is left to show.
import type { BlockOptions } from '@srleagues/contracts';
import type { PublicAwardWeek } from '@srleagues/core';
import { Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { AwardWeeks } from '../../awards-pages/index.ts';

/** The weeks a block's options keep, in the order they came. */
export function awardWeeksShown(
  weeks: readonly PublicAwardWeek[],
  options: BlockOptions<'awards'>,
): readonly PublicAwardWeek[] {
  const cadence = options.cadence ?? 'all';
  const kept = weeks.filter((week) =>
    cadence === 'all'
      ? true
      : cadence === 'round'
        ? week.roundNumber !== null
        : week.roundNumber === null,
  );
  if (options.latest !== true) return kept;
  const rounds = kept.filter((week) => week.roundNumber !== null);
  if (rounds.length === 0) return kept;
  const latest = Math.max(...rounds.map((week) => week.roundNumber ?? 0));
  return kept.filter((week) => week.roundNumber === null || week.roundNumber === latest);
}

export function AwardsBlock({
  id,
  options,
  weeks,
  titled,
}: {
  readonly id: string;
  readonly options: BlockOptions<'awards'>;
  readonly weeks: readonly PublicAwardWeek[];
  /** Under a title of its own: always off the awards page, or when the admin named one. */
  readonly titled: boolean;
}) {
  const shown = awardWeeksShown(weeks, options);
  if (shown.length === 0) return null;
  // The awards page's own block keeps today's ids; another keeps its own.
  const list = <AwardWeeks weeks={shown} idPrefix={id === 'awards' ? undefined : `awards-${id}`} />;
  if (!titled && options.title === undefined) return list;
  return <Section title={options.title ?? t('awards.heading')}>{list}</Section>;
}
