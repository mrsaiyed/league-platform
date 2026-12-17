// Miles and a rough time by car in the interface's words (T-1142, step 2.363; S-406, S-414,
// S-421). The figures are contracts' (`roundedMiles`, `roughMinutesByCar`); the words are
// the message files' (en/travel.ts), so a screen never holds them.
import { roughMinutesByCar, roundedMiles } from '@srleagues/contracts';
import type { MessageParams } from './translate.ts';
import type { enTravel } from './en/travel.ts';

/** A translator able to say the travel words (the server's `t` is one). */
export type SayTravel = (key: keyof typeof enTravel, params?: MessageParams) => string;

/** "about 7 miles", "about 1 mile", "about 35 miles"; under half a mile, "under a mile". */
export function aboutMiles(say: SayTravel, miles: number): string {
  const figure = roundedMiles(miles);
  if (figure === 0) return say('travel.underAMile');
  return figure === 1 ? say('travel.aboutMile') : say('travel.aboutMiles', { miles: figure });
}

const hourAnd = [
  'travel.roughly.hourAnd.1',
  'travel.roughly.hourAnd.2',
  'travel.roughly.hourAnd.3',
] as const;
const hoursAnd = [
  'travel.roughly.hoursAnd.1',
  'travel.roughly.hoursAnd.2',
  'travel.roughly.hoursAnd.3',
] as const;

/** "roughly 25 minutes by car", "roughly 1 hour by car", "roughly an hour and a half by car". */
export function roughTimeByCar(say: SayTravel, miles: number): string {
  const minutes = roughMinutesByCar(miles);
  if (minutes < 60) return say('travel.roughly.minutes', { minutes });
  const hours = Math.floor(minutes / 60);
  const quarters = (minutes % 60) / 15;
  if (quarters === 0) {
    return hours === 1 ? say('travel.roughly.hour') : say('travel.roughly.hours', { hours });
  }
  if (hours === 1) return say(hourAnd[quarters - 1] ?? hourAnd[0]);
  return say(hoursAnd[quarters - 1] ?? hoursAnd[0], { hours });
}
