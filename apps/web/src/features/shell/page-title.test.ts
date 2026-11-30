import { leagueUrl } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { leaguePageMetadata, pageWordsAt, type PageViewer } from './page-title.ts';

const league = { slug: 'north-valley' };
const name = 'North Valley League';
const staff: PageViewer = { signedIn: true, runsTheLeague: true };
const visitor: PageViewer = { signedIn: false, runsTheLeague: false };
const wordsAt = (path: string, viewer: PageViewer = staff, leagueName = name) => {
  const words = pageWordsAt(league, leagueName, path, viewer);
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
    expect(pageWordsAt(league, name, admin, visitor)).toBeNull();
    expect(pageWordsAt(league, name, admin, { signedIn: true, runsTheLeague: false })).toBeNull();
    expect(pageWordsAt(league, name, leagueUrl(league, 'my'), visitor)).toBeNull();
    expect(pageWordsAt(league, name, leagueUrl(league, 'schedule'), visitor)?.name).toBe(
      'Schedule',
    );
  });

  it('builds every title whole, so no name is garbled by a template (review L4)', () => {
    const odd = "50%s Club $& A$'B";
    expect(titleAt(leagueUrl(league, 'schedule'), odd)).toBe(`Schedule · ${odd}`);
    expect(titleAt(leagueUrl(league, 'home'), odd)).toBe(odd);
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
