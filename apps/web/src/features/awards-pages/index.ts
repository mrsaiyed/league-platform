// The awards pages (step 2.282): a season's awards by week, at the address helper's `awards`.
export { AwardsPage, AwardWeeks, type AwardsBlockData } from './awards-page.tsx';
export { awardsLinkOf } from './awards-link.ts';
export { awardWeeksShown, pageHoldsSeasonAwards, pageShowsAwards } from './award-weeks-shown.ts';
export { AwardMark, awardMarkOf, type AwardMarkKind } from './award-mark.tsx';
export { AwardCard, ChampionCard, SeasonAwards } from './season-awards.tsx';
export {
  championOf,
  championShown,
  championsOf,
  pageHoldsChampions,
  type ChampionTeam,
  type LeagueMark,
  type SeasonChampion,
} from './champions.ts';
