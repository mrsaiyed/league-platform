import { describe, expect, it } from 'vitest';
import {
  gameWhenText,
  leagueClockText,
  leagueDayText,
  leagueZoneText,
  momentDayText,
  momentText,
  timesAreText,
  weekdayText,
} from './game-when.ts';

describe('weekdayText', () => {
  it('names the day of the week the generator counts, 0 as Sunday, in any zone', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((day) => weekdayText(day, 'en'))).toEqual([
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
    ]);
  });
});

describe('leagueDayText', () => {
  it('writes a day of the league’s calendar as the public pages write a day', () => {
    expect(leagueDayText('2026-10-02', 'en')).toBe('Fri, Oct 2');
    expect(leagueDayText('2027-01-24', 'en')).toBe('Sun, Jan 24');
    // The first and the last day of a year stay themselves: no zone moves a calendar day.
    expect(leagueDayText('2027-01-01', 'en')).toBe('Fri, Jan 1');
    expect(leagueDayText('2026-12-31', 'en')).toBe('Thu, Dec 31');
  });

  it('gives back a value that is not a day as it is', () => {
    expect(leagueDayText('', 'en')).toBe('');
    expect(leagueDayText('soon', 'en')).toBe('soon');
    expect(leagueDayText('2026-13-40', 'en')).toBe('2026-13-40');
  });
});

describe('gameWhenText', () => {
  const chicago = { locale: 'en', timeZone: 'America/Chicago' };

  it("writes the time in the league's time zone, not in UTC", () => {
    // 01:00 UTC on 6 December is 7 pm on 5 December in Chicago.
    expect(gameWhenText('2026-12-06T01:00:00.000Z', chicago)).toBe('Sat, Dec 5, 7:00 PM');
    expect(gameWhenText('2026-12-06T01:00:00.000Z', { locale: 'en', timeZone: 'UTC' })).toBe(
      'Sun, Dec 6, 1:00 AM',
    );
  });

  it('writes a game of today as today, and a game with no time as that', () => {
    expect(gameWhenText('2026-12-06T01:00:00.000Z', chicago, { today: true })).toBe(
      'Today, 7:00 PM',
    );
    expect(gameWhenText(null, chicago)).toBe('No time set');
  });

  it("uses the page's language", () => {
    // British English puts the day before the month (the exact commas vary by ICU version).
    expect(gameWhenText('2026-12-06T01:00:00.000Z', { locale: 'en-GB', timeZone: 'UTC' })).toMatch(
      /^Sun,? 6 Dec, /,
    );
  });
});

// Step 2.165: every time of the admin in the public pages' form, in the league's zone.
const chicago = { locale: 'en', timeZone: 'America/Chicago' };

describe('leagueClockText', () => {
  it('writes the league’s own clock time as the public pages write it', () => {
    expect(leagueClockText('19:00', 'en')).toBe('7:00 PM');
    expect(leagueClockText('18:00', 'en')).toBe('6:00 PM');
    expect(leagueClockText('00:05', 'en')).toBe('12:05 AM');
  });
  it('gives back a value that is not a time as it is', () => {
    expect(leagueClockText('', 'en')).toBe('');
    expect(leagueClockText('7pm', 'en')).toBe('7pm');
    expect(leagueClockText('25:00', 'en')).toBe('25:00');
  });
});

describe('momentText', () => {
  it('writes a moment in the league’s zone, not the server’s or UTC', () => {
    // 01:00 UTC on Nov 23 is 7:00 PM on Sunday Nov 22 in Chicago.
    expect(momentText('2026-11-23T01:00:00.000Z', chicago)).toBe('Sun, Nov 22, 7:00 PM');
    expect(momentText(Date.parse('2026-11-23T01:00:00.000Z'), chicago, { withYear: true })).toBe(
      'Sun, Nov 22, 2026, 7:00 PM',
    );
    expect(momentText('2026-11-23T01:00:00.000Z', { locale: 'en', timeZone: 'Asia/Dubai' })).toBe(
      'Mon, Nov 23, 5:00 AM',
    );
  });
  it('writes the same moment as the games list does', () => {
    const at = '2026-12-06T01:00:00.000Z';
    expect(momentText(at, chicago)).toBe(gameWhenText(at, chicago));
  });
  it('writes the day of a moment in the league’s zone', () => {
    expect(momentDayText('2026-11-23T01:00:00.000Z', chicago)).toBe('Nov 22, 2026');
  });
});

describe('leagueZoneText and timesAreText', () => {
  it('names the league’s zone in everyday words with its city', () => {
    expect(leagueZoneText(chicago)).toBe('Central Time (Chicago)');
    expect(leagueZoneText({ locale: 'en', timeZone: 'America/New_York' })).toBe(
      'Eastern Time (New York)',
    );
    expect(timesAreText(chicago)).toBe('Times are Central Time (Chicago).');
  });
  // Step 2.328 (from 2.165): a league kept as Asia/Kolkata is shown as Kolkata, as chosen.
  it('names Asia/Kolkata by its own city, not by the old name Calcutta', () => {
    const kolkata = { locale: 'en', timeZone: 'Asia/Kolkata' };
    expect(leagueZoneText(kolkata)).toBe('India Standard Time (Kolkata)');
  });
  it('names a zone with no city by its name alone', () => {
    expect(leagueZoneText({ locale: 'en', timeZone: 'UTC' })).toBe('Coordinated Universal Time');
  });
  it('names a zone as it is named at the time shown, not in 1970 (review M1)', () => {
    const lordHowe = { locale: 'en', timeZone: 'Australia/Lord_Howe' };
    const at = Date.parse('2026-11-22T08:00:00.000Z');
    expect(leagueZoneText(lordHowe, at)).toBe('Lord Howe Time (Lord Howe)');
    expect(timesAreText(lordHowe, at)).toBe('Times are Lord Howe Time (Lord Howe).');
    // Today's name by default: Lord Howe has been its own zone's name for decades.
    expect(leagueZoneText(lordHowe)).toBe('Lord Howe Time (Lord Howe)');
    // South of the equator, in its summer.
    expect(leagueZoneText({ locale: 'en', timeZone: 'Australia/Sydney' }, at)).toBe(
      'Australian Eastern Time (Sydney)',
    );
  });
});
