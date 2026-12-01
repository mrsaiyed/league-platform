// "Waiting for a new date" on Admin → Games (step 2.158): its id is made with the schedule's
// (schedule-builder/waiting-anchor.ts), which "Give it a new date" belongs to.
export { newDateAnchor, waitingListAnchor } from '../schedule-builder/index.ts';

// The "Saved" line's own place (step 2.264, fix 1): a final score or a forfeit sends the
// browser here, since the line stays at the top when its game moves to Earlier games.
export const savedLineAnchor = 'saved';
