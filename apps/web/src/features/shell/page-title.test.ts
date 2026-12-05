import { leagueUrl } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { shownWhen } from '../../server/releases.ts';
import { leaguePageMetadata, pageWordsAt, type PageViewer } from './page-title.ts';

const league = { slug: 'north-valley' };
const name = 'North Valley League';
const staff: PageViewer = { signedIn: true, runsTheLeague: true };
const visitor: PageViewer = { signedIn: false, runsTheLeague: false };
const all = shownWhen(true).adminArea;
const wordsAt = (path: string, viewer: PageViewer = staff, leagueName = name) => {
  const words = pageWordsAt(league, leagueName, path, () => viewer, all);
  if (words === null) throw new Error('no words');
  return words;
};
const titleAt = (path: string, leagueName = name): string => {
  const title = leaguePageMetadata(leagueName, wordsAt(path, staff, leagueName)).title;
  if (typeof title !== 'string') throw new Error('no whole title');
  return title;
};

describe('a league page tab title (step 2.134)', () => {
  it('reads "Page · League", and the league name alone on its home', () => {
    expect(titleAt(leagueUrl(league, 'home'))).toBe(name);
    expect(titleAt(leagueUrl(league, 'schedule'))).toBe(`Schedule · ${name}`);
    expect(titleAt(`${leagueUrl(league, 'standings')}?season=2025`)).toBe(`Standings · ${name}`);
    expect(titleAt(leagueUrl(league, 'stats'))).toBe(`Stats · ${name}`);
    expect(titleAt(leagueUrl(league, 'teams'))).toBe(`Teams · ${name}`);
    expect(titleAt(leagueUrl(league, 'team', { team: 'lions' }))).toBe(`Team · ${name}`);
    expect(titleAt(leagueUrl(league, 'player', { player: 'p1' }))).toBe(`Player · ${name}`);
    expect(titleAt(leagueUrl(league, 'my'))).toBe(`My team · ${name}`);
    expect(titleAt(`${leagueUrl(league, 'home')}/invitation`)).toBe(`Your invitation · ${name}`);
    expect(titleAt(`${leagueUrl(league, 'home')}/score/g1/upload`)).toBe(
      `Upload a copy of the game · ${name}`,
    );
  });

  it('gives no words for the admin or "my" pages to someone sent away from them (review L5)', () => {
    const admin = leagueUrl(league, 'admin-area', { area: 'people' });
    expect(pageWordsAt(league, name, admin, () => visitor, all)).toBeNull();
    expect(
      pageWordsAt(league, name, admin, () => ({ signedIn: true, runsTheLeague: false }), all),
    ).toBeNull();
    expect(pageWordsAt(league, name, leagueUrl(league, 'my'), () => visitor, all)).toBeNull();
    expect(pageWordsAt(league, name, leagueUrl(league, 'schedule'), () => visitor, all)?.name).toBe(
      'Schedule',
    );
  });

  it('names About and Rules only when written: an empty one is "not found" (step 2.285)', () => {
    const about = leagueUrl(league, 'about');
    const rules = leagueUrl(league, 'rules');
    expect(pageWordsAt(league, name, about, () => visitor, all)).toBeNull();
    expect(pageWordsAt(league, name, rules, () => visitor, all, ['about'])).toBeNull();
    expect(pageWordsAt(league, name, about, () => visitor, all, ['about'])).toEqual({
      name: 'About',
      sentence: 'About North Valley League: who it is.',
    });
    expect(pageWordsAt(league, name, rules, () => visitor, all, ['rules'])?.name).toBe('Rules');
  });

  it('builds every title whole, so no name is garbled by a template (review L4)', () => {
    const odd = "50%s Club $& A$'B";
    expect(titleAt(leagueUrl(league, 'schedule'), odd)).toBe(`Schedule · ${odd}`);
    expect(titleAt(leagueUrl(league, 'home'), odd)).toBe(odd);
  });

  it('names an admin area not built yet as no area where its page is not drawn (step 2.140)', () => {
    const at = (area: 'registration' | 'site' | 'messages' | 'zqxunknownzqx') =>
      `${leagueUrl(league, 'admin')}/${area}`;
    const released = shownWhen(false).adminArea;
    const nowhere = pageWordsAt(league, name, at('zqxunknownzqx'), () => staff, released);
    for (const area of ['registration', 'messages'] as const) {
      expect(pageWordsAt(league, name, at(area), () => staff, released)).toEqual(nowhere);
      expect(pageWordsAt(league, name, at(area), () => staff, all)?.name).not.toBe(nowhere?.name);
    }
    expect(
      pageWordsAt(league, name, `${leagueUrl(league, 'admin')}/teams`, () => staff, released)?.name,
    ).toBe(`Teams · Admin`);
    // Edit site has its screen since step 2.308 (S-307): named where released.
    expect(pageWordsAt(league, name, at('site'), () => staff, released)?.name).not.toBe(
      nowhere?.name,
    );
  });

  it('names an admin page by its area', () => {
    expect(titleAt(leagueUrl(league, 'admin'))).toBe(`Admin · ${name}`);
    expect(titleAt(leagueUrl(league, 'admin-area', { area: 'teams' }))).toBe(
      `Teams · Admin · ${name}`,
    );
    expect(titleAt(`${leagueUrl(league, 'admin-area', { area: 'settings' })}/activity`)).toBe(
      `League settings · Admin · ${name}`,
    );
  });

  it('previews with the title and a sentence', () => {
    const shown = leaguePageMetadata(name, wordsAt(leagueUrl(league, 'schedule')));
    expect(shown.title).toBe(`Schedule · ${name}`);
    expect(shown.openGraph).toMatchObject({
      title: `Schedule · ${name}`,
      siteName: name,
      description: `Every game of ${name}, with its day, time and place.`,
    });
    expect(shown.twitter).toMatchObject({ card: 'summary', title: `Schedule · ${name}` });
  });

  it('an address the league has no words for gets the league name alone', () => {
    expect(titleAt(`${leagueUrl(league, 'home')}/somewhere`)).toBe(name);
  });
});

describe("a public page's words are the same for everyone (step 2.176 part 2, T-995)", () => {
  it('never asks who is looking anywhere but the admin and "my" pages', () => {
    const asked = () => {
      throw new Error('asked who is looking');
    };
    const publicPaths = [
      leagueUrl(league, 'home'),
      leagueUrl(league, 'schedule'),
      `${leagueUrl(league, 'standings')}?season=2025`,
      leagueUrl(league, 'stats'),
      leagueUrl(league, 'teams'),
      leagueUrl(league, 'team', { team: 'lions' }),
      leagueUrl(league, 'player', { player: 'p1' }),
      `${leagueUrl(league, 'home')}/games/g1`,
      `${leagueUrl(league, 'home')}/nowhere`,
    ];
    for (const path of publicPaths) {
      expect(pageWordsAt(league, name, path, asked, all)).toEqual(wordsAt(path, staff));
      expect(pageWordsAt(league, name, path, asked, all)).toEqual(wordsAt(path, visitor));
    }
    expect(() => pageWordsAt(league, name, leagueUrl(league, 'admin'), asked, all)).toThrow();
    expect(() => pageWordsAt(league, name, leagueUrl(league, 'my'), asked, all)).toThrow();
  });
});
