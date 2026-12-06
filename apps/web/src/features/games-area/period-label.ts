// A period of the tracked grid's "Period of the new plays" as the public game page names it:
// "Q1", "Half 2", "OT1" (step 2.341 fix, T-1068), from the same message keys as the
// play-by-play's tables, so the admin chooses the period by the name the page shows.
import { t } from '../../server/messages.ts';

export function periodLabel(period: number, periods: 2 | 4): string {
  if (period > periods) return t('game.periodOvertime', { number: period - periods });
  return t(periods === 2 ? 'game.periodHalf' : 'game.periodQuarter', { number: period });
}
