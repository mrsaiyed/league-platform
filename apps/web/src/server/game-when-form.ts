// The part of the one time helper (game-when.ts, step 2.165) that needs no message file, so
// a part drawn on the device (the held games of My games) writes a moment exactly as the
// server does, in the league's own zone. game-when.ts is the only other place a time is
// formatted (apps/web/src/server/one-time-form.test.ts). It reads nothing.

/** How a league writes its times: the page's language and the league's time zone. */
export type LeagueTimes = {
  readonly locale: string;
  /** An IANA zone name, such as `America/Chicago`. */
  readonly timeZone: string;
};

/** A time of day in the league's own zone: "7:42 PM", for a moment given in milliseconds. */
export function clockTimeText(at: number, times: LeagueTimes): string {
  return new Intl.DateTimeFormat(times.locale, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: times.timeZone,
  }).format(new Date(at));
}

/**
 * A moment's day and time in the league's own zone, "Sun, Nov 22" and "6:00 PM", to be put
 * together by the message `admin.games.when`; null for a value that is not a moment.
 */
export function momentParts(
  at: string | number,
  times: LeagueTimes,
  options: { readonly withYear?: boolean } = {},
): { readonly day: string; readonly time: string } | null {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return null;
  const day = new Intl.DateTimeFormat(times.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(options.withYear === true ? { year: 'numeric' } : {}),
    timeZone: times.timeZone,
  }).format(when);
  return { day, time: clockTimeText(when.getTime(), times) };
}

/**
 * The zone's own name in the page's language, as it is at the moment `at` (a zone's name
 * changes over the years: Lord Howe's was not its own in 1970). `style` 'long' is for a
 * zone with no city ("Coordinated Universal Time").
 */
export function zoneNameAt(times: LeagueTimes, at: number, style: 'longGeneric' | 'long'): string {
  return (
    new Intl.DateTimeFormat(times.locale, { timeZone: times.timeZone, timeZoneName: style })
      .formatToParts(new Date(at))
      .find((part) => part.type === 'timeZoneName')?.value ?? times.timeZone
  );
}
