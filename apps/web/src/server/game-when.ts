// When a game is played, in words, for the admin's lists of games (the games area and a
// scorekeeper's games): in the league's own time zone and the page's language, so a
// game at 7 pm in Chicago reads 7 pm, not the hour in UTC. The words are in the
// message files (T-187).
import { t } from './messages.ts';

/** How a league writes its times: the page's language and the league's time zone. */
export type LeagueTimes = {
  readonly locale: string;
  /** An IANA zone name, such as `America/Chicago`. */
  readonly timeZone: string;
};

/**
 * A day of the league's own calendar in words, as the public pages write a day: "Fri, Oct 2"
 * for `2026-10-02`. The day is the league's already (a round's day, the day a player left:
 * worked out in its time zone when it was saved), so it is written as that calendar day
 * and no zone can move it to the day before. A value that is not a day is given back as
 * it is. The admin's pages write every such day through this (step 2.103).
 */
export function leagueDayText(day: string, locale: string): string {
  const at = new Date(`${day}T12:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(at.getTime())) return day;
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(at);
}

/** A time of day in the league's own zone: "7:42 PM", for a moment given in milliseconds. */
export function clockTimeText(at: number, times: LeagueTimes): string {
  return new Intl.DateTimeFormat(times.locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: times.timeZone,
  }).format(new Date(at));
}

/** "Sat, 5 Dec, 7:00 PM"; "Today, 7:00 PM" for a game the caller says is today. */
export function gameWhenText(
  startsAt: string | null,
  times: LeagueTimes,
  options: { readonly today?: boolean } = {},
): string {
  if (startsAt === null) return t('admin.games.noTime');
  const when = new Date(startsAt);
  const time = new Intl.DateTimeFormat(times.locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: times.timeZone,
  }).format(when);
  if (options.today === true) return t('admin.games.today', { time });
  const day = new Intl.DateTimeFormat(times.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: times.timeZone,
  }).format(when);
  return t('admin.games.when', { day, time });
}

/**
 * A clock time of the league's own day in words, "6:00 PM" for `18:00` (step 2.165). The
 * time is the league's already (a grid's or an import's time, typed and saved as the
 * league's own), so it is only written, never moved by a zone: the fixed zone below is
 * the one place a time of day is formatted without the league's zone, and it is not a
 * moment in time. A value that is not a time is given back as it is.
 */
export function leagueClockText(time: string, locale: string): string {
  const at = new Date(`1970-01-01T${time}:00.000Z`);
  if (!/^\d{2}:\d{2}$/.test(time) || Number.isNaN(at.getTime())) return time;
  return new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'UTC',
  }).format(at);
}

/**
 * A moment in the league's own zone, as the public pages write one: "Sun, Nov 22, 6:00 PM";
 * with `withYear`, "Sun, Nov 22, 2026, 6:00 PM" for a record that may be years old (the
 * activity log). Every admin page writes a moment through this or gameWhenText.
 */
export function momentText(
  at: string | number,
  times: LeagueTimes,
  options: { readonly withYear?: boolean } = {},
): string {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return String(at);
  const day = new Intl.DateTimeFormat(times.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(options.withYear === true ? { year: 'numeric' } : {}),
    timeZone: times.timeZone,
  }).format(when);
  return t('admin.games.when', { day, time: clockTimeText(when.getTime(), times) });
}

/** A day of the calendar at a moment, in the league's own zone: "Nov 22, 2026". */
export function momentDayText(at: string | number, times: LeagueTimes): string {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return String(at);
  return new Intl.DateTimeFormat(times.locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: times.timeZone,
  }).format(when);
}

/**
 * The league's zone in everyday words, "Central Time (Chicago)", from its stored IANA zone
 * (`America/Chicago`): the zone's own name in the page's language, then its city. A zone
 * with no city (`UTC`) is its name alone. No league is named here: it is the league's data.
 */
export function leagueZoneText(times: LeagueTimes): string {
  const slash = times.timeZone.lastIndexOf('/');
  const nameOf = (style: 'longGeneric' | 'long'): string =>
    new Intl.DateTimeFormat(times.locale, { timeZone: times.timeZone, timeZoneName: style })
      .formatToParts(new Date(0))
      .find((part) => part.type === 'timeZoneName')?.value ?? times.timeZone;
  if (slash < 0) return nameOf('long');
  const city = times.timeZone.slice(slash + 1).replaceAll('_', ' ');
  return t('common.zoneName', { zone: nameOf('longGeneric'), city });
}

/** The line a page shows once beside its times: "Times are Central Time (Chicago)." */
export function timesAreText(times: LeagueTimes): string {
  return t('common.timesAre', { zone: leagueZoneText(times) });
}
