// Pages drawn from their documents (step 2.307, T-937): the default home and awards
// documents draw the pages in today's order; a league's own document draws its blocks in
// its order, Faraj's banner badge and a right-to-left line among them, its text as text.
import { defaultPages, type PageDocument } from '@srleagues/contracts';
import type { PublicAwardWeek } from '@srleagues/core';
import { startingDesign } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { awardWeeksShown } from '../awards-pages/index.ts';
import { AwardsBlocks, HomeBlocks, type HomeBlockData } from './index.ts';

const week = (roundNumber: number | null, typeName: string, text: string): PublicAwardWeek => ({
  roundNumber,
  roundLabel: null,
  awards: [{ typeName, winners: [{ kind: 'person', text }] }],
});
const weeks = [
  week(1, 'Player of the week', 'Ana One'),
  week(2, 'Player of the week', 'Ben Two'),
  week(null, 'Most valuable player', 'Cy Season'),
];

const data: HomeBlockData = {
  name: 'Harbor City League',
  description: undefined,
  seasonName: 'Fall 2026',
  colors: startingDesign('crest').colors,
  leagueId: '01900000-0000-7000-8000-000000000001',
  live: [],
  next: [],
  coming: [],
  nextTitle: 'home.upcoming',
  awaiting: [],
  recent: [],
  results: [],
  empty: true,
  manyTables: false,
  hasStandings: false,
  tables: [],
  compacted: [],
  keyColumns: [],
  beingCorrected: 0,
  shortened: false,
  numbers: [{ key: 'teams', label: 'Teams', value: '8' }],
  timesText: 'Times are in New York time.',
  leadersBeside: { leaders: [] },
  leadersAcross: { leaders: [] },
  leadersAlone: { leaders: [] },
  leadersWaitFor: null,
  sponsors: [],
  awardWeeks: weeks,
  champions: [],
  bracket: undefined,
  hrefs: {
    schedule: '/harbor-city/schedule',
    standings: '/harbor-city/standings',
    teams: '/harbor-city/teams',
    stats: '/harbor-city/stats',
    sponsors: '/harbor-city/sponsors',
    awards: '/harbor-city/awards',
  },
  yourTeam: createElement('p', { id: 'your-team-mark' }, 'Your team'),
};

const home = (page: PageDocument) =>
  renderToStaticMarkup(createElement(HomeBlocks, { page, data }));
/** Where each mark first stands in the drawn page, so their order can be compared. */
const at = (drawn: string, mark: string) => {
  const found = drawn.indexOf(mark);
  if (found < 0) throw new Error(`${mark} is not drawn`);
  return found;
};

describe('HomeBlocks', () => {
  it("draws the default document as today's home: banner, then one column in today's order", () => {
    const drawn = home(defaultPages.home);
    expect(drawn.startsWith('<main class="site-wide"><header class="ui-hero"')).toBe(true);
    // One column, opened once, after the banner, with "your team" first in it.
    expect(drawn.split('<div class="site-column">').length - 1).toBe(1);
    const marks = ['ui-hero', 'your-team-mark', 'home-numbers', 'home-pair', 'ui-call-band'].map(
      (mark) => at(drawn, mark),
    );
    expect([...marks].sort((a, b) => a - b)).toEqual(marks);
    // Nothing of the new blocks' unless placed.
    expect(drawn).not.toContain('ui-hero-badge');
    expect(drawn).not.toContain('data-block="text"');
    expect(drawn).not.toContain('Player of the week');
  });

  it("draws a league's own document in its order: a text first, the banner's badge and a right-to-left line, the latest week's awards", () => {
    const line = 'دوري الأبطال';
    const drawn = home({
      sections: [
        { id: 'hello', type: 'text', options: { title: 'Welcome', body: '<script>x</script> Hi' } },
        { id: 'top', type: 'banner', options: { badge: 'Season 7', line, buttons: false } },
        { id: 'week', type: 'awards', options: { cadence: 'round', latest: true } },
      ],
    });
    expect(at(drawn, 'data-block="text"')).toBeLessThan(at(drawn, 'ui-hero'));
    expect(at(drawn, 'ui-hero')).toBeLessThan(at(drawn, 'Ben Two'));
    expect(drawn).toContain('<p class="ui-hero-badge" dir="auto">Season 7</p>');
    expect(drawn).toContain(`<p class="ui-hero-line" dir="auto">${line}</p>`);
    // Text is drawn as text, never as markup.
    expect(drawn).toContain('&lt;script&gt;x&lt;/script&gt; Hi');
    expect(drawn).not.toContain('<script>');
    expect(drawn).not.toContain('ui-hero-actions');
    expect(drawn).not.toContain('Ana One');
    expect(drawn).not.toContain('Cy Season');
    // "Your team" stands at the top of the first column, before the banner here.
    expect(at(drawn, 'your-team-mark')).toBeLessThan(at(drawn, 'ui-hero'));
    expect(drawn.split('your-team-mark').length - 1).toBe(1);
  });
});

describe('AwardsBlocks and the awards block', () => {
  it("draws the default awards document as today's list, every week, with today's ids", () => {
    const drawn = renderToStaticMarkup(
      createElement(AwardsBlocks, {
        page: defaultPages.awards,
        data: { awardWeeks: weeks, champions: [] },
      }),
    );
    expect(drawn.startsWith('<div class="awards-weeks" data-awards="weeks">')).toBe(true);
    for (const name of ['Ana One', 'Ben Two', 'Cy Season']) expect(drawn).toContain(name);
    expect(drawn).toContain('id="awards-week-1"');
  });

  it('keeps the weeks its options ask for', () => {
    const names = (options: Parameters<typeof awardWeeksShown>[1]) =>
      awardWeeksShown(weeks, options).map((w) => w.roundNumber);
    expect(names({})).toEqual([1, 2, null]);
    expect(names({ cadence: 'round' })).toEqual([1, 2]);
    expect(names({ cadence: 'season' })).toEqual([null]);
    expect(names({ cadence: 'round', latest: true })).toEqual([2]);
    expect(names({ latest: true })).toEqual([2, null]);
  });

  it('a second awards list on a page keeps ids of its own', () => {
    const drawn = renderToStaticMarkup(
      createElement(AwardsBlocks, {
        page: {
          sections: [
            { id: 'awards', type: 'awards', options: { cadence: 'round' } },
            { id: 'season', type: 'awards', options: { cadence: 'season', title: 'Season' } },
          ],
        },
        data: { awardWeeks: weeks, champions: [] },
      }),
    );
    expect(drawn).toContain('id="awards-week-1"');
    expect(drawn).toContain('id="awards-block-season-1"');
    expect(drawn.split('id="awards-week-1"').length - 1).toBe(1);
  });

  it("a block named `week` beside today's list draws no heading id twice (fix round 1)", () => {
    const drawn = renderToStaticMarkup(
      createElement(AwardsBlocks, {
        page: {
          sections: [
            { id: 'awards', type: 'awards', options: {} },
            { id: 'week', type: 'awards', options: { title: 'Again' } },
          ],
        },
        data: { awardWeeks: weeks, champions: [] },
      }),
    );
    const ids = [...drawn.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids.length).toBe(6);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });
});
