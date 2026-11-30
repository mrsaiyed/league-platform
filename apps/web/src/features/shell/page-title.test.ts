import { leagueUrl } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { leaguePageMetadata, pageWordsAt } from './page-title.ts';

const league = { slug: 'north-valley' };
const name = 'North Valley League';
const titleAt = (path: string): string => {
  const title = leaguePageMetadata(name, pageWordsAt(league, name, path)).title;
  if (typeof title !== 'object' || title === null || !('default' in title))
    throw new Error('no title');
  return title.default;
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

  it('ends a page’s own title with the league name, and previews with a sentence', () => {
    const shown = leaguePageMetadata(
      name,
      pageWordsAt(league, name, leagueUrl(league, 'schedule')),
    );
    expect(shown.title).toMatchObject({ template: `%s · ${name}` });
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
