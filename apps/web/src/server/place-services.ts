// The server's one place finder and travel estimator (step 2.353, T-1092): the bundled
// Census tables are read on the first look-up, once per server process, never by a page's
// browser code. Wired into the transactions of the commands that save or read a place.
import { createPlaceFinder, createStraightLineEstimator } from '@srleagues/providers';

export const placeFinder = createPlaceFinder();
export const travelEstimator = createStraightLineEstimator();
