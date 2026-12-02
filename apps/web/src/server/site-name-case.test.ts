import { describe, expect, it } from 'vitest';
import { forwardedAddress, siteNamesWrittenSmall } from './site-name-case.ts';

describe('an address typed with capitals (step 2.172)', () => {
  it("writes the site's own word small, and nothing else", () => {
    expect(siteNamesWrittenSmall('/North-Valley/Schedule')).toBe('/North-Valley/schedule');
    expect(siteNamesWrittenSmall('/north-valley/STANDINGS/')).toBe('/north-valley/standings/');
    expect(siteNamesWrittenSmall('/north-valley/Teams/Owls')).toBe('/north-valley/teams/Owls');
    expect(siteNamesWrittenSmall('/north-valley/Admin/Games')).toBe('/north-valley/admin/games');
    // A page of a program: the program's name is left as typed.
    expect(siteNamesWrittenSmall('/north-valley/Boys/Schedule')).toBe(
      '/north-valley/Boys/schedule',
    );
  });

  it('leaves an address with nothing to change alone', () => {
    expect(siteNamesWrittenSmall('/North-Valley')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/schedule')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/Contact')).toBeNull();
    // About is a page of the site since step 2.285, so it is written small like Schedule.
    expect(siteNamesWrittenSmall('/north-valley/About')).toBe('/north-valley/about');
    expect(siteNamesWrittenSmall('/north-valley/invitation/AbC123')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/Boys/Owls')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/admin/games/AbC')).toBeNull();
    expect(siteNamesWrittenSmall('/')).toBeNull();
  });

  it("never touches the site's own pages outside a league", () => {
    expect(siteNamesWrittenSmall('/Account/Teams')).toBeNull();
    expect(siteNamesWrittenSmall('/api/Schedule')).toBeNull();
    expect(siteNamesWrittenSmall('/_next/static/Schedule')).toBeNull();
  });

  it('writes small every fixed word further in: my/leave, score/{game}/upload (fix 1)', () => {
    expect(siteNamesWrittenSmall('/north-valley/My/Leave')).toBe('/north-valley/my/leave');
    expect(siteNamesWrittenSmall('/north-valley/my/Leave')).toBe('/north-valley/my/leave');
    expect(siteNamesWrittenSmall('/north-valley/Score/AbC/Upload')).toBe(
      '/north-valley/score/AbC/upload',
    );
    // A game's id is never a site word, even when it reads like one.
    expect(siteNamesWrittenSmall('/north-valley/score/Upload')).toBeNull();
    expect(siteNamesWrittenSmall('/north-valley/Teams/Leave')).toBe('/north-valley/teams/Leave');
  });
});

describe('where a capitals address is forwarded (fix 1)', () => {
  const site = 'https://leagues.example';
  const at = (address: string) => new URL(address, 'http://evil.example');
  it("is built on the site's own address, never the request's Host, the query as typed", () => {
    expect(forwardedAddress('GET', at('/North-Valley/Schedule?season=Spring&round=R2'), site)).toBe(
      'https://leagues.example/North-Valley/schedule?season=Spring&round=R2',
    );
    expect(forwardedAddress('HEAD', at('/north-valley/Teams/Owls%20B'), site)).toBe(
      'https://leagues.example/north-valley/teams/Owls%20B',
    );
  });

  it('leaves a token, a POST and an address it cannot read alone', () => {
    expect(forwardedAddress('POST', at('/north-valley/Schedule'), site)).toBeNull();
    expect(forwardedAddress('GET', at('/north-valley/invitation/AbC123'), site)).toBeNull();
    expect(forwardedAddress('GET', at('/north-valley/Schedule'), undefined)).toBeNull();
  });

  it('never leaves the site for a backslash, %5C or a tab in the address', () => {
    for (const address of [
      '/\\evil.example/Schedule',
      '/%5C%5Cevil.example/Schedule',
      '/%5Cevil.example/Schedule',
      '/\tevil.example/Schedule',
      '//evil.example/Schedule',
    ]) {
      const forwarded = forwardedAddress('GET', at(address), site);
      if (forwarded !== null) expect(new URL(forwarded).origin).toBe(site);
    }
    expect(forwardedAddress('GET', at('/%5Cevil.example/Schedule'), site)).toBe(
      'https://leagues.example/%5Cevil.example/schedule',
    );
  });
});
