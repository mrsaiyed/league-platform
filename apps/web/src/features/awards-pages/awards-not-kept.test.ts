// Step 2.329 part 1 (from 2.143's list): a kept copy of the awards pages. Names on them are
// worked out from the league's rules on every request (database-awards.ts reads the name
// setting in the page's own transaction), every page answers `private, no-store`
// (cache-headers.ts, T-66), and the one service worker the site has keeps only the
// tracker's game pages (T-115). So after the name setting turns off, no copy of an awards
// or player page that showed a name is left on the device or in a cache to be served.
import { leagueUrl } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { notKept } from '../../server/cache-headers.ts';
import { keptAddressOf } from '../tracker/tracker-worker-rules.ts';
import { awardsLinkOf } from './awards-link.ts';

const origin = 'https://site.test';
const league = { slug: 'north' };
const week = { roundNumber: 1, roundLabel: 'Week 1', awards: [] };

describe('no kept copy of an awards page (step 2.329)', () => {
  it("is kept by the tracker's worker for neither the awards page nor a player's page", () => {
    // The worker's scope is the league's tracker, as it registers it (tracker-worker-registration.ts).
    const scope = new URL('.', `${origin}${leagueUrl(league, 'tracker-manifest')}`).href;
    const awards = [
      awardsLinkOf(league, { slug: 's-1', isCurrent: true }, [week]),
      awardsLinkOf(league, { slug: 's-0', isCurrent: false }, [week]),
      leagueUrl(league, 'player', { player: 'AAAAAAAAAAAAAAAAAAAAAA' }),
    ];
    for (const path of awards) {
      expect(path).toBeDefined();
      for (const mode of ['navigate', 'cors', 'no-cors']) {
        expect(
          keptAddressOf({ url: `${origin}${path}`, method: 'GET', mode }, scope),
          path,
        ).toBeNull();
      }
    }
    // The worker does keep its own game pages: the scope above is the one it serves.
    expect(
      keptAddressOf({ url: `${scope}g-1`, method: 'GET', mode: 'navigate' }, scope),
    ).not.toBeNull();
  });

  it('tells every cache and the browser not to keep a page', () => {
    expect(notKept).toEqual({ 'Cache-Control': 'private, no-store' });
  });
});
