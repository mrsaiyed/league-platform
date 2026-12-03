// Admin → Schedule (step 2.52): the hand-editing grid of rounds and games.
export { backToTeamParam, publishAnchor } from './back-to-team.ts';
export { ScheduleBuilderPage } from './schedule-page.tsx';
export {
  mayGiveNewDates,
  NewDateForm,
  readNewDates,
  takeBackNewDate,
  type NewDates,
} from './new-date-form.tsx';
export { newDateAnchor, waitingListAnchor } from './waiting-anchor.ts';
// The bracket's slot names, shared with the public schedule's bracket (step 2.304 part b).
export { slotName } from './bracket-words.ts';
