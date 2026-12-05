// The weeks an awards block keeps (step 2.307), and whether any awards block of a page
// keeps one: when none does, the awards page says there are no awards to show (fix round 1
// of 2.307), not its heading alone. Here, not in the blocks, so the page never imports them.
import type { BlockOptions, PageDocument } from '@srleagues/contracts';
import type { PublicAwardWeek } from '@srleagues/core';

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

/** True when at least one awards block of the page keeps a week to draw. */
export function pageShowsAwards(page: PageDocument, weeks: readonly PublicAwardWeek[]): boolean {
  return page.sections.some(
    (block) => block.type === 'awards' && awardWeeksShown(weeks, block.options).length > 0,
  );
}

/**
 * True when the page holds an awards block of the season's own awards (cadence season): it
 * draws them, so the awards page does not draw them again under its blocks (step 2.316).
 */
export function pageHoldsSeasonAwards(page: PageDocument): boolean {
  return page.sections.some(
    (block) => block.type === 'awards' && block.options.cadence === 'season',
  );
}
