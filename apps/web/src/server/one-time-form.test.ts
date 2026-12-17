// Step 2.165 (audit H7, M19; review H1): every time a page writes goes through the one
// helper (game-when.ts and its device-safe part game-when-form.ts), in the league's own
// zone. Two checks, each over the source as text:
// - nowhere in the web app is a time of day written with a fixed zone ('UTC' or any other
//   written name), whatever the form: an options object (in the call or in a variable),
//   `toLocaleString`/`toLocaleTimeString`, `timeStyle`, the hours of a date;
// - outside the public pages, no file formats a date or a time at all, in any form:
//   `Intl.DateTimeFormat` with or without `new`, `toLocale(Date|Time)?String` on a date, an
//   options object with `hour`, `minute`, `timeStyle`, `dateStyle` or a written `timeZone`,
//   `getHours`/`getUTCHours`/`getMinutes`. Each exception is named below with its reason.
// - on the public pages (which write their times with the league's zone, T9 §3), no
//   `toLocale(Date|Time)?String` and no hours of a date: those never take the league's zone.
// A plain calendar day is not a moment: a day already the league's is written with a fixed
// zone on purpose (leagueDayText).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = join(import.meta.dirname, '..');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const sources = walk(src)
  .filter((path) => /\.tsx?$/.test(path) && !/\.test\.|test-helper/.test(path))
  .map((path) => ({ file: relative(src, path), text: readFileSync(path, 'utf8') }));

/** The one helper: the only files that format a time. */
const helper = ['server/game-when.ts', 'server/game-when-form.ts'];

const fixedZone = /\btimeZone\s*:\s*['"`]/;
/** Every way a file can write an hour. */
const writesHour = /\b(hour|timeStyle)\s*:|\.toLocale(Time)?String\s*\(|\.get(UTC)?Hours\s*\(/;
/** Every way a file can format a date or a time itself. */
const formForms: readonly RegExp[] = [
  /\bDateTimeFormat\s*\(/,
  /\.toLocale(Date|Time)?String\s*\(/,
  /\b(hour|minute|timeStyle|dateStyle)\s*:/,
  fixedZone,
  /\.get(UTC)?(Hours|Minutes)\s*\(/,
];

/** A file that writes an hour and has a written zone in it. */
const fixedHour = (text: string): boolean => fixedZone.test(text) && writesHour.test(text);
/** One options object holding both a written zone and an hour. */
const fixedHourObject = (text: string): boolean =>
  [...text.matchAll(/\{[^{}]*\}/g)].some(
    ([object]) => fixedZone.test(object) && /\b(hour|minute|timeStyle)\s*:/.test(object),
  );
const formats = (text: string): boolean => formForms.some((form) => form.test(text));
/** Forms that never take the league's zone from the page: refused on public pages too. */
const deviceForms = /\.toLocale(Date|Time)?String\s*\(|\.get(UTC)?(Hours|Minutes)\s*\(/;

/** Not a page: it writes an hour in a fixed zone and says so. */
const fixedExempt: Record<string, string> = {
  'server/sign-in/sign-in-mail.ts': 'an email that names its zone in words ("12:00 PM UTC")',
};

/** Where a written zone and an hour share a file, and why no hour is in a fixed zone. */
const fixedAllowed: Record<string, string> = {
  // Public pages: the hour in clock.timeZone, a written 'UTC' only for the league's own
  // calendar days. Each options object is still checked (fixedHourObject).
  'features/schedule-pages/build-schedule.ts': 'hours in the league zone, UTC for its days',
  'features/live-game/build-game.ts': 'hours in the league zone, UTC for its days',
};

/** The public pages: they write their times in the league's zone (T9 §3), checked above. */
const publicAreas = [
  'live-game',
  'player-pages',
  'schedule-pages',
  'sign-in',
  'stats-pages',
  'team-pages',
];

/** Outside the public pages: a file that formats a date itself, and why. */
const formAllowed: Record<string, string> = {
  'features/games-area/game-day-text.ts': 'a calendar day the league owns, not a moment',
  'features/season-settings/part-words.ts': 'a calendar day the league owns, not a moment',
  'features/settings-area/privacy-notes.ts': 'a date in the league zone, with no time',
  'features/settings-area/profile-form-answer.ts': 'timeZone is a field name here, not a zone',
  'features/schedule-builder/travel-panel.tsx':
    'a weekday’s name and a game’s calendar day, not a moment',
  'features/teams-area/roster-rule-notes.ts': 'a calendar day the league owns, not a moment',
  'features/tracker/game-copy-on-device.ts': 'a saved file’s name on the device, not shown',
};

/** The forms the review planted (H1), each of which must be caught. */
const planted = [
  "const opts = { hour: 'numeric', timeZone: 'UTC' };\nnew Intl.DateTimeFormat('en', opts);",
  "new Date(at).toLocaleTimeString('en', { timeZone: 'UTC' });",
  "Intl.DateTimeFormat('en', { hour: 'numeric', timeZone: 'UTC' }).format(at);",
  "const style = { timeStyle: 'short', timeZone: 'UTC' };",
  "new Date(at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' });",
  'const zone = { timeZone: "Etc/GMT+5" };\nconst h = new Date(at).getUTCHours();',
];

describe('times in one form, in the league’s zone (step 2.165)', () => {
  it('catches every planted form (the search is not blind)', () => {
    for (const text of planted) expect(formats(text), text).toBe(true);
    for (const text of planted.filter((p) => fixedZone.test(p) && writesHour.test(p))) {
      expect(fixedHour(text), text).toBe(true);
    }
    expect(fixedHourObject("x({ hour: 'numeric', timeZone: 'UTC' })")).toBe(true);
    expect(formats("Intl.DateTimeFormat('en')")).toBe(true);
    expect(formats('n.toLocaleString(locale)')).toBe(true);
    expect(formats('at.getHours()')).toBe(true);
    // A word made lower case is not a date.
    expect(formats("name.toLocaleLowerCase('en')")).toBe(false);
    const named = [helper, fixedExempt, fixedAllowed, formAllowed].flatMap((list) =>
      Array.isArray(list) ? list : Object.keys(list),
    );
    for (const file of named) {
      expect(
        sources.some((s) => s.file === file),
        file,
      ).toBe(true);
    }
  });

  it('no file writes a time of day with a fixed zone', () => {
    const fixed = sources
      .filter((s) => !helper.includes(s.file) && fixedExempt[s.file] === undefined)
      .filter((s) =>
        fixedAllowed[s.file] === undefined ? fixedHour(s.text) : fixedHourObject(s.text),
      )
      .map((s) => s.file);
    expect(fixed).toEqual([]);
  });

  it('no page formats a date or a time but the one helper (public pages: in the league zone)', () => {
    const own = sources
      .filter((s) => !helper.includes(s.file) && formAllowed[s.file] === undefined)
      .filter((s) => s.file.startsWith('features/'))
      .filter((s) =>
        publicAreas.some((area) => s.file.startsWith(`features/${area}/`))
          ? deviceForms.test(s.text)
          : formats(s.text),
      )
      .map((s) => s.file);
    expect(own).toEqual([]);
  });
});
