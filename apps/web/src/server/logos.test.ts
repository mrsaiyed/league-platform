import { describe, expect, it } from 'vitest';
import { crestAddress, isLogoAddress, logoAnswer, type LogosPorts } from './logos.ts';

const leagueId = '01900000-0000-7000-8000-000000000001';
const logoId = '01900000-0000-7000-8000-0000000000aa';
const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const asked: [string, string][] = [];
const ports: Pick<LogosPorts, 'logoFile'> = {
  logoFile: async (league, logo) => {
    asked.push([league, logo]);
    return league === leagueId && logo === logoId ? png : undefined;
  },
};

describe('logoAnswer', () => {
  it('answers the PNG with a long cache, its type and nosniff', async () => {
    const answer = await logoAnswer({ leagueId, signedIn: false }, logoId.toUpperCase(), ports);
    expect(answer.status).toBe(200);
    expect(new Uint8Array(await answer.arrayBuffer())).toEqual(png);
    expect(answer.headers.get('Content-Type')).toBe('image/png');
    expect(answer.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(answer.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(answer.headers.get('Content-Security-Policy')).toContain("default-src 'none'");
  });

  it('is kept by the browser only for someone signed in', async () => {
    const answer = await logoAnswer({ leagueId, signedIn: true }, logoId, ports);
    expect(answer.headers.get('Cache-Control')).toBe('private, max-age=31536000, immutable');
  });

  it("says not found for another league's logo, a hidden league and an id of the wrong shape", async () => {
    asked.length = 0;
    const otherLeague = '01900000-0000-7000-8000-000000000002';
    for (const answer of [
      await logoAnswer({ leagueId: otherLeague, signedIn: false }, logoId, ports),
      await logoAnswer(null, logoId, ports),
      await logoAnswer({ leagueId, signedIn: false }, '../secret', ports),
      await logoAnswer({ leagueId, signedIn: false }, `${logoId}.svg`, ports),
    ]) {
      expect(answer.status).toBe(404);
      expect(answer.headers.get('Content-Type')).not.toBe('image/png');
      expect(answer.headers.get('Cache-Control')).toBe('private, no-store');
    }
    // Only the first was asked of the database, and for its own league.
    expect(asked).toEqual([[otherLeague, logoId]]);
  });
});

describe('crestAddress', () => {
  it("gives the crest's address from the crest read alone, null for none (step 2.216 fix)", () => {
    const league = { slug: 'north-valley' };
    const crest = { id: logoId, teamId: null, width: 8, height: 8 };
    expect(crestAddress(league, crest)).toContain(`/logos/${logoId}`);
    expect(crestAddress(league, undefined)).toBeNull();
  });
});

describe('isLogoAddress', () => {
  it('is true for a logo address only, so the proxy gives it the logo policy', () => {
    expect(isLogoAddress('/north-valley/logos/00000000-0000-4000-8000-000000000000')).toBe(true);
    for (const other of ['/north-valley', '/north-valley/logos', '/a/logos/b/c', '/a/b/logos/c']) {
      expect(isLogoAddress(other)).toBe(false);
    }
  });
});
