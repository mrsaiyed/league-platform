// Step 2.165 (audit H7, M19): a page of the admin writes every moment through the one
// helper (game-when.ts), in the league's own zone. This fails when a page formats a moment
// in time (an hour and a minute) with a fixed zone, or when an admin page formats a time
// of its own instead of asking the helper. A plain calendar date is not a moment: a day
// already the league's is written with a fixed zone on purpose (leagueDayText).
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

/** Each `new Intl.DateTimeFormat(...)` that writes an hour, with its options. */
function timeFormatsIn(text: string): string[] {
  return [...text.matchAll(/new Intl\.DateTimeFormat\(([^)]*?)\)/gs)]
    .map((match) => match[1] ?? '')
    .filter((options) => /\bhour\b/.test(options));
}

const fixedZone = /timeZone:\s*['"]/;

/** Where a fixed zone writes an hour, and why that is not a moment shown on a page. */
const fixedAllowed: Record<string, string> = {
  // leagueClockText: a clock time the league already owns ("18:00"), not a moment.
  'server/game-when.ts': 'a clock time of the league, not a moment',
  // An email, not a page: it says its zone in words ("12:00 PM UTC").
  'server/sign-in/sign-in-mail.ts': 'an email that names UTC',
};

/** The admin's areas: each writes a time only through server/game-when.ts. */
const adminAreas = [
  'access-area',
  'bin-area',
  'export-area',
  'fixture-import',
  'games-area',
  'people-area',
  'schedule-builder',
  'scorekeepers-area',
  'settings-area',
  'teams-area',
  'tracker',
];

describe('times in one form, in the league’s zone (step 2.165)', () => {
  it('finds the formats it checks (the search is not blind)', () => {
    expect(
      timeFormatsIn("new Intl.DateTimeFormat(l, { hour: 'numeric', timeZone: 'UTC' })"),
    ).toHaveLength(1);
    expect(sources.some((s) => s.file === 'server/game-when.ts')).toBe(true);
  });

  it('no page formats a moment in time with a fixed zone', () => {
    const fixed = sources
      .filter((s) => fixedAllowed[s.file] === undefined)
      .filter((s) => timeFormatsIn(s.text).some((options) => fixedZone.test(options)))
      .map((s) => s.file);
    expect(fixed).toEqual([]);
  });

  it('no admin page writes a time but through the one helper', () => {
    const own = sources
      .filter((s) => adminAreas.some((area) => s.file.startsWith(`features/${area}/`)))
      .filter((s) => timeFormatsIn(s.text).length > 0)
      .map((s) => s.file);
    expect(own).toEqual([]);
  });
});
