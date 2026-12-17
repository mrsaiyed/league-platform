// Miles and a rough time by car as figures (T-1091, T-1108, S-406, S-414, S-421): one helper
// every screen uses. The words that say them are in the message files (T-1142): the site
// package's `aboutMiles` and `roughTimeByCar`. The figures are for staff only; a team's place is never public.

/**
 * Miles as the screens say them: under 10 the whole number, from 10 to the nearest 5.
 * A warning compares the exact figure, never this one.
 */
export function roundedMiles(miles: number): number {
  const safe = Number.isFinite(miles) && miles > 0 ? miles : 0;
  return safe < 10 ? Math.round(safe) : Math.round(safe / 5) * 5;
}

/** Road miles are taken as this many times the straight line (S-414). */
export const roadToStraightLine = 1.25;
/** The speed a trip is taken at, in miles an hour (S-414). */
export const tripMilesAnHour = 45;

/**
 * A rough time by car in minutes (S-414, S-421): worked out from the miles as said (the
 * rounded figure, so the time never disagrees with the words beside it), at
 * 1.25 times the straight line and 45 miles an hour. Under an hour it is to the nearest 5
 * minutes (at least 5); an hour or more, to the nearest quarter hour.
 */
export function roughMinutesByCar(miles: number): number {
  const raw = ((roundedMiles(miles) * roadToStraightLine) / tripMilesAnHour) * 60;
  const five = Math.max(5, Math.round(raw / 5) * 5);
  if (five < 60) return five;
  return Math.max(60, Math.round(raw / 15) * 15);
}
