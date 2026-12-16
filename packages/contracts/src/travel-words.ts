// Miles and a rough time by car, in words (T-1091, T-1108, S-406, S-414, S-421): one helper
// every screen uses. The figures are for staff only; a team's place is never public.

/**
 * Miles as the screens say them: under 10 the whole number, from 10 to the nearest 5.
 * A warning compares the exact figure, never this one.
 */
export function roundedMiles(miles: number): number {
  const safe = Number.isFinite(miles) && miles > 0 ? miles : 0;
  return safe < 10 ? Math.round(safe) : Math.round(safe / 5) * 5;
}

/** "about 7 miles", "about 1 mile", "about 35 miles"; under half a mile, "under a mile". */
export function aboutMiles(miles: number): string {
  const figure = roundedMiles(miles);
  if (figure === 0) return 'under a mile';
  return figure === 1 ? 'about 1 mile' : `about ${figure} miles`;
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

const quarterWords = ['', ' and a quarter', ' and a half', ' and three quarters'] as const;

/** "roughly 25 minutes by car", "roughly 1 hour by car", "roughly an hour and a half by car". */
export function roughTimeByCar(miles: number): string {
  const minutes = roughMinutesByCar(miles);
  if (minutes < 60) return `roughly ${minutes} minutes by car`;
  const hours = Math.floor(minutes / 60);
  const quarters = (minutes % 60) / 15;
  if (quarters === 0) return `roughly ${hours} ${hours === 1 ? 'hour' : 'hours'} by car`;
  const quarter = quarterWords[quarters] ?? '';
  if (hours === 1) return `roughly an hour${quarter} by car`;
  return `roughly ${hours}${quarter} hours by car`;
}

/** The sentence a screen with miles says once (S-406). */
export const straightLineNote = 'Miles are in a straight line; driving is longer.';
/** The sentence a screen with a time says once (S-414). */
export const roughTimeNote =
  'Times are rough: about 1.25 times the straight line at 45 miles an hour.';
