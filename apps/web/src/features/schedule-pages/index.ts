// The public home and schedule pages (step 2.42). Used only through this file.
export { HomePage } from './home-page.tsx';
export type { DrawPage, FittedLeaders, HomeBlockData } from './home-block-data.ts';
export { HomeLeaders } from './home-leaders.tsx';
export { SchedulePage } from './schedule-page.tsx';
export { GameList, scoringAddressOf } from './schedule-views.tsx';
export { homeNextTitle } from './home-lists.ts';
// "Score this game" for the signed-in person who may, read after the page (step 2.153).
export { GameCorrection, GameOffer } from './score-game-button.tsx';
export { offersAskedAtOnce, type ScoringOfferReply } from './scoring-offers.ts';
export { LatestResults, StandingsBeingCorrected } from './latest-results.tsx';
export { BeingCorrectedNote, countBeingCorrected } from './being-corrected-note.tsx';
export {
  buildHomeGames,
  buildScheduleView,
  comingOrder,
  gameTruth,
  gameView,
  hasResult,
  placeOf,
  seasonClock,
  yearShown,
  type GameView,
  type TeamLogoOf,
} from './build-schedule.ts';
export { PublicBracketSection } from './public-bracket.tsx';
export { LiveServiceMark } from './live-service-mark.tsx';
